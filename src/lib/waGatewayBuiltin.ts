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
}

const SESSION_DIR = path.join(process.cwd(), "data", "wa-gateway-session");
const CREDS_FILE = path.join(SESSION_DIR, "creds.json");

const silentLogger = pino({ level: "silent" });

function hasStoredCredsOnDisk(): boolean {
  try {
    return fs.existsSync(CREDS_FILE);
  } catch {
    return false;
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
    };
  }
  return globalForWa.__actisWaBuiltin;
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
      rt.sock.ev.removeAllListeners("connection.update");
      rt.sock.ev.removeAllListeners("creds.update");
      rt.sock.ws.close();
    } catch {
      // Ignore cleanup errors on already-closed sockets
    }
    rt.sock = null;
  }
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
    shouldSyncHistoryMessage: () => false,
    connectTimeoutMs: 25_000,
    defaultQueryTimeoutMs: 20_000,
    keepAliveIntervalMs: 25_000,
  });

  rt.sock = sock;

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

  // Beri jeda singkat agar handshake awal selesai sebelum requestPairingCode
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
 * Mengambil seluruh daftar Grup WhatsApp yang diikuti oleh nomor gateway ACTIS.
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

  const groupMap = await rt.sock.groupFetchAllParticipating();
  const list: WaGroupInfo[] = Object.values(groupMap || {}).map((grp) => ({
    id: grp.id,
    name: grp.subject || grp.id,
    participantsCount: Array.isArray(grp.participants)
      ? grp.participants.length
      : undefined,
    source: "actis_builtin",
    addedAt: new Date().toISOString(),
  }));

  list.sort((a, b) => a.name.localeCompare(b.name, "id-ID"));
  return list;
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
 * Menyambungkan ulang WA Built-in otomatis hanya jika sebelumnya sudah pernah tertaut dan aktif.
 */
export async function ensureWaGatewayAutoConnect(): Promise<void> {
  if (!hasStoredCredsOnDisk()) return;

  try {
    const { getTicketWaRawConfig } = await import("@/lib/waGatewayService");
    const cfg = await getTicketWaRawConfig();
    if (cfg.enabled && cfg.provider === "actis_builtin") {
      connectBuiltinWa({ waitMs: 4000 }).catch((err) => {
        console.warn("[WA-Builtin] Startup auto-connect deferred:", err);
      });
    }
  } catch (err) {
    console.warn("[WA-Builtin] Auto-connect check skipped:", err);
  }
}
