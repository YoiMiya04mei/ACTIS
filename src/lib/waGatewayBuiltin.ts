import fs from "fs";
import path from "path";
import pino from "pino";
import QRCode from "qrcode";
import type {
  WaBuiltinConnectionState,
  WaGroupInfo,
} from "@/lib/waGatewayTypes";
import {
  normalizeIndonesianPhoneDigits,
  toWhatsAppJid,
} from "@/lib/waGatewayTypes";

type BaileysModule = typeof import("@whiskeysockets/baileys");
type BaileysSocket = ReturnType<BaileysModule["default"]>;

interface BuiltinWaRuntime {
  sock: BaileysSocket | null;
  state: WaBuiltinConnectionState;
  manualDisconnect: boolean;
  reconnectAttempts: number;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  connectPromise: Promise<WaBuiltinConnectionState> | null;
  eventWaiters: Array<() => void>;
  discoveredGroups: Map<string, WaGroupInfo>;
  hydratingJids: Map<string, number>;
  persistTimer: ReturnType<typeof setTimeout> | null;
}

const SESSION_DIR = path.join(process.cwd(), "data", "wa-gateway-session");
const CREDS_FILE = path.join(SESSION_DIR, "creds.json");
const KNOWN_GROUPS_FILE = path.join(SESSION_DIR, "known-groups.json");

const silentLogger = pino({ level: "silent" });

function hasStoredCredsOnDisk(): boolean {
  try {
    return fs.existsSync(CREDS_FILE);
  } catch {
    return false;
  }
}

function loadKnownGroupsFromDisk(): Map<string, WaGroupInfo> {
  const map = new Map<string, WaGroupInfo>();
  try {
    if (!fs.existsSync(KNOWN_GROUPS_FILE)) return map;
    const raw = fs.readFileSync(KNOWN_GROUPS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (!item || typeof item !== "object") continue;
        const row = item as Record<string, unknown>;
        const id = String(row.id || "").trim();
        if (!id.endsWith("@g.us")) continue;
        map.set(id, {
          id,
          name: String(row.name || id).trim() || id,
          participantsCount:
            typeof row.participantsCount === "number"
              ? row.participantsCount
              : undefined,
          source: "actis_builtin",
          addedAt:
            typeof row.addedAt === "string"
              ? row.addedAt
              : new Date().toISOString(),
        });
      }
    }
  } catch (err) {
    console.warn("[WA-Builtin] Failed to read known-groups cache:", err);
  }
  return map;
}

function writeKnownGroupsToDisk(groups: Map<string, WaGroupInfo>): void {
  try {
    fs.mkdirSync(SESSION_DIR, { recursive: true });
    const list = Array.from(groups.values())
      .sort((a, b) => a.name.localeCompare(b.name, "id-ID"))
      .slice(0, 200);
    fs.writeFileSync(KNOWN_GROUPS_FILE, JSON.stringify(list, null, 2), "utf8");
  } catch (err) {
    console.warn("[WA-Builtin] Failed to write known-groups cache:", err);
  }
}

function createInitialState(): WaBuiltinConnectionState {
  return {
    status: "disconnected",
    qrDataUrl: null,
    pairingCode: null,
    connectedJid: null,
    connectedPhone: null,
    connectedName: null,
    hasStoredCreds: hasStoredCredsOnDisk(),
    lastConnectedAt: null,
    lastError: null,
  };
}

const globalForWa = globalThis as unknown as {
  __actisWaBuiltin?: BuiltinWaRuntime;
};

function getRuntime(): BuiltinWaRuntime {
  if (!globalForWa.__actisWaBuiltin) {
    globalForWa.__actisWaBuiltin = {
      sock: null,
      state: createInitialState(),
      manualDisconnect: false,
      reconnectAttempts: 0,
      reconnectTimer: null,
      connectPromise: null,
      eventWaiters: [],
      discoveredGroups: loadKnownGroupsFromDisk(),
      hydratingJids: new Map(),
      persistTimer: null,
    };
  }
  return globalForWa.__actisWaBuiltin;
}

function schedulePersistGroupsToDb(rt: BuiltinWaRuntime): void {
  if (rt.persistTimer) {
    clearTimeout(rt.persistTimer);
  }
  rt.persistTimer = setTimeout(async () => {
    rt.persistTimer = null;
    try {
      const liveGroups = getDiscoveredBuiltinGroups();
      if (liveGroups.length === 0) return;
      const { syncDiscoveredBuiltinGroups } = await import(
        "@/lib/waGatewayService"
      );
      await syncDiscoveredBuiltinGroups(liveGroups);
    } catch (err) {
      console.warn("[WA-Builtin] Background group sync deferred:", err);
    }
  }, 1200);
}

function recordDiscoveredGroup(
  rt: BuiltinWaRuntime,
  input: {
    id?: string | null;
    name?: string | null;
    participantsCount?: number;
  },
  syncToDb = true
): boolean {
  const id = String(input.id || "").trim();
  if (!id || !id.endsWith("@g.us")) return false;

  const incomingName = typeof input.name === "string" ? input.name.trim() : "";
  const prev = rt.discoveredGroups.get(id);

  // Jangan timpa nama grup asli dengan JID mentah
  const resolvedName =
    incomingName && incomingName !== id
      ? incomingName
      : prev?.name || id;

  const nextCount =
    typeof input.participantsCount === "number" && input.participantsCount > 0
      ? input.participantsCount
      : prev?.participantsCount;

  const changed =
    !prev ||
    prev.name !== resolvedName ||
    prev.participantsCount !== nextCount;

  rt.discoveredGroups.set(id, {
    id,
    name: resolvedName,
    participantsCount: nextCount,
    source: "actis_builtin",
    addedAt: prev?.addedAt || new Date().toISOString(),
  });

  if (changed) {
    writeKnownGroupsToDisk(rt.discoveredGroups);
    if (syncToDb) {
      schedulePersistGroupsToDb(rt);
    }
  }
  return changed;
}

async function hydrateGroupMetadata(
  rt: BuiltinWaRuntime,
  sock: BaileysSocket,
  jid: string,
  force = false
): Promise<WaGroupInfo | null> {
  const cleanJid = jid.trim();
  if (!cleanJid.endsWith("@g.us")) return null;

  const lastAttempt = rt.hydratingJids.get(cleanJid) || 0;
  if (!force && Date.now() - lastAttempt < 20_000) {
    return rt.discoveredGroups.get(cleanJid) || null;
  }

  rt.hydratingJids.set(cleanJid, Date.now());
  try {
    const meta = await sock.groupMetadata(cleanJid);
    if (meta?.id) {
      recordDiscoveredGroup(rt, {
        id: meta.id,
        name: meta.subject || meta.id,
        participantsCount: Array.isArray(meta.participants)
          ? meta.participants.length
          : meta.size,
      });
      return rt.discoveredGroups.get(meta.id) || null;
    }
  } catch {
    // Abaikan jika grup sudah keluar atau metadata belum tersedia
  }
  return rt.discoveredGroups.get(cleanJid) || null;
}

function notifyWaiters(rt: BuiltinWaRuntime): void {
  const waiters = rt.eventWaiters.splice(0, rt.eventWaiters.length);
  for (const resolve of waiters) {
    resolve();
  }
}

function waitForStateChange(rt: BuiltinWaRuntime, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        resolve();
      }
    }, timeoutMs);

    rt.eventWaiters.push(() => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

function clearReconnectTimer(rt: BuiltinWaRuntime): void {
  if (rt.reconnectTimer) {
    clearTimeout(rt.reconnectTimer);
    rt.reconnectTimer = null;
  }
}

function clearSessionDir(): void {
  try {
    if (fs.existsSync(SESSION_DIR)) {
      fs.rmSync(SESSION_DIR, { recursive: true, force: true });
    }
  } catch (err) {
    console.warn("[WA-Builtin] Failed to remove session directory:", err);
  }
}

function extractPhoneFromJid(jid?: string | null): string | null {
  if (!jid) return null;
  const userPart = jid.split("@")[0] || "";
  const phone = userPart.split(":")[0] || "";
  return phone || null;
}

function teardownSocket(rt: BuiltinWaRuntime): void {
  if (rt.sock) {
    try {
      const events = [
        "connection.update",
        "creds.update",
        "groups.upsert",
        "groups.update",
        "group-participants.update",
        "chats.upsert",
        "chats.update",
        "messaging-history.set",
        "messages.upsert",
      ] as const;
      for (const evName of events) {
        rt.sock.ev.removeAllListeners(evName);
      }
      rt.sock.ws.close();
    } catch {
      // Ignore cleanup errors on already-closed sockets
    }
    rt.sock = null;
  }
}

function registerGroupDiscoveryListeners(
  rt: BuiltinWaRuntime,
  sock: BaileysSocket
): void {
  // 1. Grup baru dibuat atau bot ditambahkan ke grup baru
  sock.ev.on("groups.upsert", (groups) => {
    if (rt.sock !== sock) return;
    for (const grp of groups || []) {
      const saved = recordDiscoveredGroup(rt, {
        id: grp.id,
        name: grp.subject || grp.id,
        participantsCount: Array.isArray(grp.participants)
          ? grp.participants.length
          : grp.size,
      });
      if ((!grp.subject || !grp.participants?.length) && grp.id) {
        hydrateGroupMetadata(rt, sock, grp.id, saved).catch(() => {});
      }
    }
  });

  // 2. Perubahan nama/metadata grup atau dirty-bit auto refresh
  sock.ev.on("groups.update", (updates) => {
    if (rt.sock !== sock) return;
    for (const upd of updates || []) {
      if (!upd.id) continue;
      recordDiscoveredGroup(rt, {
        id: upd.id,
        name: upd.subject || undefined,
        participantsCount: Array.isArray(upd.participants)
          ? upd.participants.length
          : upd.size,
      });
      const existing = rt.discoveredGroups.get(upd.id);
      if (!existing || existing.name === existing.id) {
        hydrateGroupMetadata(rt, sock, upd.id).catch(() => {});
      }
    }
  });

  // 3. Anggota ditambahkan/keluar dari grup -> pastikan grup baru ikut tercatat & terhidrasi
  sock.ev.on("group-participants.update", (ev) => {
    if (rt.sock !== sock || !ev.id) return;
    const existing = rt.discoveredGroups.get(ev.id);
    if (!existing || existing.name === existing.id) {
      hydrateGroupMetadata(rt, sock, ev.id, true).catch(() => {});
    }
  });

  // 4. Sinkronisasi chat baru / update chat grup
  const handleChatsList = (
    chats: Array<{ id?: string | null; name?: string | null }>
  ) => {
    if (rt.sock !== sock) return;
    for (const chat of chats || []) {
      const chatId = chat.id || "";
      if (!chatId.endsWith("@g.us")) continue;
      recordDiscoveredGroup(rt, {
        id: chatId,
        name: chat.name || chatId,
      });
      const existing = rt.discoveredGroups.get(chatId);
      if (!existing || existing.name === existing.id) {
        hydrateGroupMetadata(rt, sock, chatId).catch(() => {});
      }
    }
  };

  sock.ev.on("chats.upsert", (chats) => handleChatsList(chats));
  sock.ev.on("chats.update", (chats) => handleChatsList(chats));

  // 5. History sync (INITIAL_BOOTSTRAP / RECENT) membawa chat grup terkini
  sock.ev.on("messaging-history.set", ({ chats }) => {
    if (rt.sock !== sock) return;
    handleChatsList(chats || []);
  });

  // 6. Setiap pesan/stub baru di grup (termasuk pembuatan grup di HP) langsung deteksi grupnya
  sock.ev.on("messages.upsert", ({ messages }) => {
    if (rt.sock !== sock) return;
    for (const msg of messages || []) {
      const jid = msg.key?.remoteJid || "";
      if (!jid.endsWith("@g.us")) continue;
      const stubSubject =
        typeof msg.messageStubParameters?.[0] === "string" &&
        msg.messageStubParameters[0] &&
        !msg.messageStubParameters[0].startsWith("{")
          ? msg.messageStubParameters[0]
          : undefined;
      if (stubSubject) {
        recordDiscoveredGroup(rt, { id: jid, name: stubSubject });
      }
      const existing = rt.discoveredGroups.get(jid);
      if (!existing || existing.name === existing.id) {
        hydrateGroupMetadata(rt, sock, jid).catch(() => {});
      }
    }
  });
}

async function openBaileysSocket(rt: BuiltinWaRuntime): Promise<void> {
  clearReconnectTimer(rt);
  teardownSocket(rt);

  fs.mkdirSync(SESSION_DIR, { recursive: true });

  const baileys = await import("@whiskeysockets/baileys");
  const makeWASocket = baileys.default || baileys.makeWASocket;
  const {
    useMultiFileAuthState,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore,
    DisconnectReason,
    Browsers,
  } = baileys;

  const { state: authState, saveCreds } = await useMultiFileAuthState(SESSION_DIR);

  let version: [number, number, number] | undefined;
  try {
    const versionInfo = await fetchLatestBaileysVersion({
      signal: AbortSignal.timeout(2500),
    } as RequestInit);
    version = versionInfo.version;
  } catch {
    version = undefined;
  }

  rt.manualDisconnect = false;
  rt.state = {
    ...rt.state,
    status: "connecting",
    hasStoredCreds: hasStoredCredsOnDisk(),
    lastError: null,
  };
  notifyWaiters(rt);

  const sock = makeWASocket({
    ...(version ? { version } : {}),
    auth: {
      creds: authState.creds,
      keys: makeCacheableSignalKeyStore(authState.keys, silentLogger),
    },
    logger: silentLogger,
    browser: Browsers.ubuntu("ACTIS Gateway"),
    syncFullHistory: false,
    markOnlineOnConnect: false,
    generateHighQualityLinkPreview: false,
    connectTimeoutMs: 25_000,
    defaultQueryTimeoutMs: 20_000,
    keepAliveIntervalMs: 25_000,
  });

  rt.sock = sock;
  registerGroupDiscoveryListeners(rt, sock);

  sock.ev.on("creds.update", async () => {
    try {
      await saveCreds();
      rt.state.hasStoredCreds = hasStoredCredsOnDisk();
    } catch (err) {
      console.error("[WA-Builtin] saveCreds error:", err);
    }
  });

  sock.ev.on("connection.update", async (update) => {
    if (rt.sock !== sock) return;

    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      try {
        const qrDataUrl = await QRCode.toDataURL(qr, {
          width: 280,
          margin: 2,
          color: {
            dark: "#0f172a",
            light: "#ffffff",
          },
        });
        rt.state = {
          ...rt.state,
          status: "qr_ready",
          qrDataUrl,
          lastError: null,
        };
      } catch (qrErr) {
        console.error("[WA-Builtin] QR generation error:", qrErr);
        rt.state = {
          ...rt.state,
          status: "error",
          lastError: "Gagal merender gambar QR Code WhatsApp.",
        };
      }
      notifyWaiters(rt);
    }

    if (connection === "open") {
      rt.reconnectAttempts = 0;
      const connectedJid = sock.user?.id || null;
      rt.state = {
        status: "connected",
        qrDataUrl: null,
        pairingCode: null,
        connectedJid,
        connectedPhone: extractPhoneFromJid(connectedJid),
        connectedName: sock.user?.name || "ACTIS WhatsApp Gateway",
        hasStoredCreds: true,
        lastConnectedAt: new Date().toISOString(),
        lastError: null,
      };
      notifyWaiters(rt);

      // Sinkronkan daftar grup terbaru segera setelah socket terhubung
      fetchBuiltinWaGroups()
        .then(() => schedulePersistGroupsToDb(rt))
        .catch(() => {});
      return;
    }

    if (connection === "close") {
      const boomErr = lastDisconnect?.error as
        | { output?: { statusCode?: number }; message?: string }
        | undefined;
      const statusCode = boomErr?.output?.statusCode;
      const isLoggedOut =
        statusCode === DisconnectReason.loggedOut || statusCode === 401;
      const isRestartRequired = statusCode === DisconnectReason.restartRequired;

      if (rt.manualDisconnect) {
        rt.sock = null;
        rt.state = {
          ...rt.state,
          status: "disconnected",
          qrDataUrl: null,
          pairingCode: null,
          hasStoredCreds: hasStoredCredsOnDisk(),
        };
        notifyWaiters(rt);
        return;
      }

      if (isLoggedOut) {
        teardownSocket(rt);
        clearSessionDir();
        rt.discoveredGroups.clear();
        rt.reconnectAttempts = 0;
        rt.state = {
          status: "disconnected",
          qrDataUrl: null,
          pairingCode: null,
          connectedJid: null,
          connectedPhone: null,
          connectedName: null,
          hasStoredCreds: false,
          lastConnectedAt: rt.state.lastConnectedAt,
          lastError:
            "Perangkat WhatsApp keluar (Logged Out). Klik Hubungkan Ulang untuk memindai QR Code baru.",
        };
        notifyWaiters(rt);
        return;
      }

      const canRetry = isRestartRequired || rt.reconnectAttempts < 6;
      if (canRetry) {
        if (!isRestartRequired) {
          rt.reconnectAttempts += 1;
        }
        const delayMs = isRestartRequired
          ? 800
          : Math.min(1500 * rt.reconnectAttempts, 10_000);
        rt.state = {
          ...rt.state,
          status: "connecting",
          lastError: isRestartRequired
            ? null
            : boomErr?.message || `Menyambungkan ulang (${rt.reconnectAttempts}/6)...`,
        };
        notifyWaiters(rt);
        clearReconnectTimer(rt);
        rt.reconnectTimer = setTimeout(() => {
          openBaileysSocket(rt).catch((err) => {
            console.error("[WA-Builtin] Reconnect failed:", err);
            rt.state = {
              ...rt.state,
              status: "error",
              lastError:
                err instanceof Error
                  ? err.message
                  : "Gagal menyambungkan ulang sesi WhatsApp.",
            };
            notifyWaiters(rt);
          });
        }, delayMs);
      } else {
        teardownSocket(rt);
        rt.state = {
          ...rt.state,
          status: "error",
          qrDataUrl: null,
          lastError:
            boomErr?.message ||
            "Koneksi WhatsApp terputus berulang kali. Silakan klik Hubungkan WhatsApp lagi.",
          hasStoredCreds: hasStoredCredsOnDisk(),
        };
        notifyWaiters(rt);
      }
    }
  });
}

/**
 * Mengembalikan cache grup WhatsApp yang ditemukan real-time pada sesi ACTIS Built-in.
 */
export function getDiscoveredBuiltinGroups(): WaGroupInfo[] {
  const rt = getRuntime();
  return Array.from(rt.discoveredGroups.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "id-ID")
  );
}

/**
 * Mengembalikan status terkini WhatsApp Gateway internal ACTIS (termasuk QR data URL bila siap dipindai).
 */
export function getBuiltinWaStatus(): WaBuiltinConnectionState {
  const rt = getRuntime();
  return {
    ...rt.state,
    hasStoredCreds: hasStoredCredsOnDisk(),
  };
}

/**
 * Membuka / memulai ulang sesi WhatsApp Built-in ACTIS dan menunggu hingga QR ready / connected.
 */
export async function connectBuiltinWa(options?: {
  resetSession?: boolean;
  waitMs?: number;
}): Promise<WaBuiltinConnectionState> {
  const rt = getRuntime();

  if (options?.resetSession) {
    rt.manualDisconnect = true;
    clearReconnectTimer(rt);
    teardownSocket(rt);
    clearSessionDir();
    rt.discoveredGroups.clear();
    rt.reconnectAttempts = 0;
    rt.state = createInitialState();
  }

  if (rt.state.status === "connected" && rt.sock && !options?.resetSession) {
    return getBuiltinWaStatus();
  }

  if (!rt.connectPromise) {
    rt.connectPromise = (async () => {
      try {
        await openBaileysSocket(rt);
        const deadline = Date.now() + (options?.waitMs ?? 9000);
        while (Date.now() < deadline) {
          if (
            rt.state.status === "qr_ready" ||
            rt.state.status === "connected" ||
            rt.state.status === "error" ||
            rt.state.status === "disconnected"
          ) {
            break;
          }
          await waitForStateChange(rt, Math.min(1200, deadline - Date.now()));
        }
        return getBuiltinWaStatus();
      } finally {
        rt.connectPromise = null;
      }
    })();
  }

  return rt.connectPromise;
}

/**
 * Meminta 8-digit Pairing Code WhatsApp tanpa perlu kamera QR.
 */
export async function requestBuiltinPairingCode(
  phoneNumber: string
): Promise<{ code: string; formattedCode: string; state: WaBuiltinConnectionState }> {
  const digits = normalizeIndonesianPhoneDigits(phoneNumber);
  if (digits.length < 8 || digits.length > 15) {
    throw new Error(
      "Nomor WhatsApp untuk Pairing Code tidak valid (contoh: 6281234567890)."
    );
  }

  const rt = getRuntime();
  if (rt.state.status === "connected" && rt.sock) {
    throw new Error(
      "WhatsApp ACTIS sudah terhubung. Putuskan perangkat terlebih dahulu bila ingin menautkan nomor baru."
    );
  }

  // Pairing Code hanya berlaku untuk sesi baru yang belum teregistrasi
  await connectBuiltinWa({ resetSession: true, waitMs: 5000 });

  if (!rt.sock) {
    throw new Error("Socket WhatsApp gagal diinisialisasi.");
  }

  await new Promise((r) => setTimeout(r, 1200));

  const code = await rt.sock.requestPairingCode(digits);
  const formattedCode =
    code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;

  rt.state = {
    ...rt.state,
    status: "pairing_ready",
    pairingCode: formattedCode,
    qrDataUrl: null,
    lastError: null,
  };
  notifyWaiters(rt);

  return {
    code,
    formattedCode,
    state: getBuiltinWaStatus(),
  };
}

/**
 * Menutup koneksi WhatsApp Built-in ACTIS, dengan opsi logout & hapus sesi.
 */
export async function disconnectBuiltinWa(
  logout = false
): Promise<WaBuiltinConnectionState> {
  const rt = getRuntime();
  rt.manualDisconnect = true;
  clearReconnectTimer(rt);
  rt.reconnectAttempts = 0;

  if (logout && rt.sock) {
    try {
      await rt.sock.logout();
    } catch {
      // Abaikan jika socket sudah terputus sebelum logout
    }
  }

  teardownSocket(rt);

  if (logout) {
    clearSessionDir();
    rt.discoveredGroups.clear();
  }

  rt.state = {
    status: "disconnected",
    qrDataUrl: null,
    pairingCode: null,
    connectedJid: null,
    connectedPhone: null,
    connectedName: null,
    hasStoredCreds: hasStoredCredsOnDisk(),
    lastConnectedAt: rt.state.lastConnectedAt,
    lastError: null,
  };
  notifyWaiters(rt);
  return getBuiltinWaStatus();
}

/**
 * Mengambil seluruh daftar Grup WhatsApp yang diikuti oleh nomor gateway ACTIS,
 * menggabungkan query participating groups, communities, serta live-discovered groups + groupMetadata hydration.
 */
export async function fetchBuiltinWaGroups(): Promise<WaGroupInfo[]> {
  const rt = getRuntime();

  if (rt.state.status !== "connected" || !rt.sock) {
    if (hasStoredCredsOnDisk()) {
      await connectBuiltinWa({ waitMs: 8000 });
    }
  }

  if (rt.state.status !== "connected" || !rt.sock) {
    throw new Error(
      "WA Gateway ACTIS belum terhubung. Silakan scan QR Code atau masukkan Pairing Code terlebih dahulu."
    );
  }

  const sock = rt.sock;
  const freshIds = new Set<string>();

  type ParticipatingMap = Awaited<
    ReturnType<BaileysSocket["groupFetchAllParticipating"]>
  >;

  const emptyMap: ParticipatingMap = {};
  const [groupMap, communityMap] = await Promise.all([
    sock.groupFetchAllParticipating(),
    typeof sock.communityFetchAllParticipating === "function"
      ? sock.communityFetchAllParticipating().catch(() => emptyMap)
      : Promise.resolve(emptyMap),
  ]);

  for (const grp of [
    ...Object.values(groupMap || {}),
    ...Object.values(communityMap || {}),
  ]) {
    if (!grp?.id) continue;
    freshIds.add(grp.id);
    recordDiscoveredGroup(
      rt,
      {
        id: grp.id,
        name: grp.subject || grp.id,
        participantsCount: Array.isArray(grp.participants)
          ? grp.participants.length
          : grp.size,
      },
      false
    );
  }

  // Hidrasi grup yang ditemukan lewat event pesan/chat/notifikasi tapi belum ikut returned dari participating IQ
  const unhydratedOrMissing = Array.from(rt.discoveredGroups.values())
    .filter((g) => !freshIds.has(g.id) || g.name === g.id)
    .slice(0, 12);

  if (unhydratedOrMissing.length > 0) {
    await Promise.all(
      unhydratedOrMissing.map((item) =>
        hydrateGroupMetadata(rt, sock, item.id, true)
      )
    );
  }

  writeKnownGroupsToDisk(rt.discoveredGroups);
  return getDiscoveredBuiltinGroups();
}

/**
 * Mengubah link undangan grup WhatsApp (https://chat.whatsapp.com/...) menjadi ID grup (@g.us) dan nama grupnya.
 */
export async function resolveBuiltinGroupInvite(
  inviteLinkOrCode: string
): Promise<WaGroupInfo> {
  const match = inviteLinkOrCode
    .trim()
    .match(/(?:chat\.whatsapp\.com\/(?:invite\/)?)?([A-Za-z0-9]{15,40})/i);

  if (!match?.[1]) {
    throw new Error(
      "Format link undangan grup WhatsApp tidak valid (contoh: https://chat.whatsapp.com/ABCdef...)."
    );
  }

  const rt = getRuntime();
  if (rt.state.status !== "connected" || !rt.sock) {
    if (hasStoredCredsOnDisk()) {
      await connectBuiltinWa({ waitMs: 8000 });
    }
  }

  if (rt.state.status !== "connected" || !rt.sock) {
    throw new Error(
      "WA Gateway ACTIS harus berstatus TERHUBUNG untuk membaca link undangan grup."
    );
  }

  const meta = await rt.sock.groupGetInviteInfo(match[1]);
  if (!meta?.id) {
    throw new Error("Grup tidak ditemukan dari link undangan tersebut.");
  }

  recordDiscoveredGroup(
    rt,
    {
      id: meta.id,
      name: meta.subject || meta.id,
      participantsCount: Array.isArray(meta.participants)
        ? meta.participants.length
        : meta.size,
    },
    true
  );

  return (
    rt.discoveredGroups.get(meta.id) || {
      id: meta.id,
      name: meta.subject || meta.id,
      participantsCount: meta.size,
      source: "actis_builtin",
      addedAt: new Date().toISOString(),
    }
  );
}

/**
 * Mengirim pesan WhatsApp ke Grup (@g.us) maupun Nomor Pribadi melalui engine internal ACTIS.
 */
export async function sendBuiltinWaMessage(
  target: string,
  text: string
): Promise<{ success: boolean; messageId?: string; jid?: string; error?: string }> {
  const jid = toWhatsAppJid(target);
  if (!jid) {
    return {
      success: false,
      error: "Target grup atau nomor WhatsApp tujuan tidak valid.",
    };
  }

  const rt = getRuntime();
  if (rt.state.status !== "connected" || !rt.sock) {
    if (hasStoredCredsOnDisk()) {
      await connectBuiltinWa({ waitMs: 9000 });
    }
  }

  if (rt.state.status !== "connected" || !rt.sock) {
    return {
      success: false,
      error:
        rt.state.lastError ||
        "WA Gateway internal ACTIS belum terhubung. Buka modal WA Gateway Tiket untuk scan QR Code.",
    };
  }

  try {
    const sent = await rt.sock.sendMessage(jid, { text });
    if (jid.endsWith("@g.us") && !rt.discoveredGroups.has(jid)) {
      hydrateGroupMetadata(rt, rt.sock, jid, true).catch(() => {});
    }
    return {
      success: true,
      jid,
      messageId: sent?.key?.id ?? undefined,
    };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Gagal mengirim pesan melalui WhatsApp ACTIS.";
    console.error("[WA-Builtin] sendMessage error:", err);
    return {
      success: false,
      jid,
      error: msg,
    };
  }
}

/**
 * Dipanggil saat server boot via instrumentation.ts:
 * Menyambungkan ulang WA Built-in otomatis bila sesi pernah tertaut agar grup baru terus tersinkronkan real-time.
 */
export async function ensureWaGatewayAutoConnect(): Promise<void> {
  if (!hasStoredCredsOnDisk()) return;

  try {
    const { getTicketWaRawConfig } = await import("@/lib/waGatewayService");
    const cfg = await getTicketWaRawConfig();
    if (cfg.provider === "actis_builtin") {
      connectBuiltinWa({ waitMs: 4000 }).catch((err) => {
        console.warn("[WA-Builtin] Startup auto-connect deferred:", err);
      });
    }
  } catch (err) {
    console.warn("[WA-Builtin] Auto-connect check skipped:", err);
  }
}
