import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret, maskSecret } from "@/lib/backupCrypto";
import { formatOtbCoreLabel, formatRackPositionLabel } from "@/lib/dcimUtils";
import {
  DEFAULT_TICKET_WA_STORED_CONFIG,
  getWaProviderMeta,
  isMaskedWaSecretInput,
  isValidWaProvider,
  type OnPremiseEngine,
  type TicketWaGatewayPublicConfig,
  type TicketWaGatewayStoredConfig,
  type TicketWaSendLog,
  type WaAdditionalTarget,
  type WaGroupInfo,
  type WaTargetItem,
  type WaTicketEventType,
} from "@/lib/waGatewayTypes";
import {
  fetchGroupsViaWaProvider,
  sendViaWaProvider,
  type WaDispatchCredentials,
} from "@/lib/waGatewayProviders";

const WA_CONFIG_KEY = "ticket_wa_gateway_config";
const WA_LOGS_KEY = "ticket_wa_gateway_logs";
const MAX_WA_LOGS = 20;

export interface OrderRecordForWhatsApp {
  id?: string;
  ticket_number: string;
  tipe_order: string;
  status?: string | null;
  kategori_layanan?: string | null;
  sub_layanan?: string | null;
  nama_pic: string;
  nama_perusahaan?: string | null;
  kontak_pic?: string | string[] | null;
  alamat_instalasi?: string | null;
  layanan_dedicated?: string | null;
  kapasitas_layanan?: string | null;
  tipe_layanan_collo?: string | null;
  ip_public?: string | null;
  ip_private?: string | null;
  vlan?: number | string | null;
  server?: string | null;
  infrastruktur?: string | null;
  media_koneksi?: string | null;
  backhaul?: string | null;
  sid?: string | null;
  ao?: string | null;
  nomor_order?: string | null;
  rack_code?: string | null;
  rack_unit_start?: number | null;
  rack_unit_end?: number | null;
  otb_code?: string | null;
  otb_core_numbers?: string | null;
  pop_site_id?: string | null;
  catatan_tambahan?: string | null;
  completed_at?: Date | string | null;
}

function getFormattedWibTime(date = new Date()): string {
  return `${date.toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })} WIB`;
}

function parseKontakPicList(kontak?: string | string[] | null): string {
  if (!kontak) return "-";
  if (Array.isArray(kontak)) {
    const cleaned = kontak.map((k) => String(k).trim()).filter(Boolean);
    return cleaned.length > 0 ? cleaned.join(", ") : "-";
  }
  try {
    const parsed = JSON.parse(kontak);
    if (Array.isArray(parsed)) {
      const cleaned = parsed.map((k) => String(k).trim()).filter(Boolean);
      return cleaned.length > 0 ? cleaned.join(", ") : "-";
    }
  } catch {
    // Plain text fallback
  }
  return kontak.trim() || "-";
}

function normalizeOnPremiseEngine(value: unknown): OnPremiseEngine {
  return value === "gowa" || value === "custom" ? value : "waha";
}

function sanitizeSavedGroups(input: unknown): WaGroupInfo[] {
  if (!Array.isArray(input)) return [];
  const map = new Map<string, WaGroupInfo>();
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const id = String(row.id || "").trim();
    const name = String(row.name || id).trim();
    if (!id) continue;
    const rawSource = row.source;
    const source = isValidWaProvider(rawSource) ? rawSource : "manual";
    map.set(id, {
      id,
      name: name || id,
      participantsCount:
        typeof row.participantsCount === "number"
          ? row.participantsCount
          : undefined,
      source,
      addedAt: typeof row.addedAt === "string" ? row.addedAt : undefined,
    });
  }
  return Array.from(map.values()).slice(0, 150);
}

function sanitizeTargetItems(input: unknown): WaTargetItem[] {
  if (!Array.isArray(input)) return [];
  const map = new Map<string, WaTargetItem>();
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const id = String(row.id || "").trim();
    if (!id) continue;
    const name = String(row.name || id).trim();
    map.set(id, { id, name: name || id });
  }
  return Array.from(map.values()).slice(0, 50);
}

export function mergeSavedGroups(
  existing: WaGroupInfo[],
  incoming: WaGroupInfo[]
): WaGroupInfo[] {
  const map = new Map<string, WaGroupInfo>();
  for (const grp of existing) {
    if (grp.id) map.set(grp.id, grp);
  }
  for (const grp of incoming) {
    if (!grp.id) continue;
    const prev = map.get(grp.id);
    map.set(grp.id, {
      id: grp.id,
      name: grp.name || prev?.name || grp.id,
      participantsCount: grp.participantsCount ?? prev?.participantsCount,
      source: grp.source || prev?.source || "manual",
      addedAt: grp.addedAt || prev?.addedAt || new Date().toISOString(),
    });
  }
  return Array.from(map.values())
    .sort((a, b) => a.name.localeCompare(b.name, "id-ID"))
    .slice(0, 150);
}

/**
 * Mengambil konfigurasi WA Gateway Tiket mentah (beserta secret terenkripsi) dari system_settings.
 */
export async function getTicketWaRawConfig(): Promise<TicketWaGatewayStoredConfig> {
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: WA_CONFIG_KEY },
    });
    if (!row?.value) {
      return { ...DEFAULT_TICKET_WA_STORED_CONFIG };
    }
    const parsed = JSON.parse(row.value) as Record<string, unknown>;
    return {
      enabled: Boolean(parsed.enabled),
      provider: isValidWaProvider(parsed.provider)
        ? parsed.provider
        : "actis_builtin",
      onPremiseEngine: normalizeOnPremiseEngine(parsed.onPremiseEngine),
      baseUrl: typeof parsed.baseUrl === "string" ? parsed.baseUrl : "",
      deviceId:
        typeof parsed.deviceId === "string" && parsed.deviceId.trim()
          ? parsed.deviceId
          : "default",
      apiKeyEnc: typeof parsed.apiKeyEnc === "string" ? parsed.apiKeyEnc : "",
      secretTokenEnc:
        typeof parsed.secretTokenEnc === "string" ? parsed.secretTokenEnc : "",
      templateName:
        typeof parsed.templateName === "string" ? parsed.templateName : "",
      templateLang:
        typeof parsed.templateLang === "string" && parsed.templateLang.trim()
          ? parsed.templateLang
          : "id",
      targetGroupId:
        typeof parsed.targetGroupId === "string" ? parsed.targetGroupId : "",
      targetGroupName:
        typeof parsed.targetGroupName === "string" ? parsed.targetGroupName : "",
      additionalTargets: sanitizeTargetItems(parsed.additionalTargets),
      savedGroups: sanitizeSavedGroups(parsed.savedGroups),
      notifyOnCreated: parsed.notifyOnCreated !== false,
      notifyOnStatusChange: parsed.notifyOnStatusChange !== false,
      notifyOnCompleted: parsed.notifyOnCompleted !== false,
      includeSpecs: parsed.includeSpecs !== false,
      includeNotes: parsed.includeNotes !== false,
    };
  } catch (err) {
    console.error("Error reading WA Gateway config:", err);
    return { ...DEFAULT_TICKET_WA_STORED_CONFIG };
  }
}

export function toPublicWaConfig(
  stored: TicketWaGatewayStoredConfig
): TicketWaGatewayPublicConfig {
  const plainApiKey = decryptSecret(stored.apiKeyEnc) || "";
  const plainSecretToken = decryptSecret(stored.secretTokenEnc) || "";

  return {
    enabled: stored.enabled,
    provider: stored.provider,
    onPremiseEngine: stored.onPremiseEngine,
    baseUrl: stored.baseUrl,
    deviceId: stored.deviceId,
    apiKeyMasked: plainApiKey ? maskSecret(plainApiKey) : "",
    hasApiKey: Boolean(plainApiKey),
    secretTokenMasked: plainSecretToken ? maskSecret(plainSecretToken) : "",
    hasSecretToken: Boolean(plainSecretToken),
    templateName: stored.templateName,
    templateLang: stored.templateLang,
    targetGroupId: stored.targetGroupId,
    targetGroupName: stored.targetGroupName,
    additionalTargets: stored.additionalTargets,
    selectedTargets: collectTargetList(stored),
    savedGroups: stored.savedGroups,
    notifyOnCreated: stored.notifyOnCreated,
    notifyOnStatusChange: stored.notifyOnStatusChange,
    notifyOnCompleted: stored.notifyOnCompleted,
    includeSpecs: stored.includeSpecs,
    includeNotes: stored.includeNotes,
  };
}

export async function getTicketWaPublicConfig(): Promise<TicketWaGatewayPublicConfig> {
  const stored = await getTicketWaRawConfig();
  return toPublicWaConfig(stored);
}

function buildDispatchCredentials(
  stored: TicketWaGatewayStoredConfig,
  override?: {
    provider?: unknown;
    onPremiseEngine?: unknown;
    baseUrl?: unknown;
    deviceId?: unknown;
    apiKey?: unknown;
    secretToken?: unknown;
    templateName?: unknown;
    templateLang?: unknown;
  }
): WaDispatchCredentials {
  const provider = isValidWaProvider(override?.provider)
    ? override.provider
    : stored.provider;

  const storedApiKey = decryptSecret(stored.apiKeyEnc) || "";
  const storedSecretToken = decryptSecret(stored.secretTokenEnc) || "";

  const rawApiKey =
    typeof override?.apiKey === "string" && !isMaskedWaSecretInput(override.apiKey)
      ? override.apiKey.trim()
      : storedApiKey;

  const rawSecretToken =
    typeof override?.secretToken === "string" &&
    !isMaskedWaSecretInput(override.secretToken)
      ? override.secretToken.trim()
      : storedSecretToken;

  return {
    provider,
    onPremiseEngine: override?.onPremiseEngine
      ? normalizeOnPremiseEngine(override.onPremiseEngine)
      : stored.onPremiseEngine,
    baseUrl:
      typeof override?.baseUrl === "string"
        ? override.baseUrl.trim()
        : stored.baseUrl,
    deviceId:
      typeof override?.deviceId === "string"
        ? override.deviceId.trim() || "default"
        : stored.deviceId || "default",
    apiKey: rawApiKey,
    secretToken: rawSecretToken,
    templateName:
      typeof override?.templateName === "string"
        ? override.templateName.trim()
        : stored.templateName,
    templateLang:
      typeof override?.templateLang === "string"
        ? override.templateLang.trim() || "id"
        : stored.templateLang || "id",
  };
}

export interface SaveTicketWaInput {
  enabled?: boolean;
  provider?: string;
  onPremiseEngine?: string;
  baseUrl?: string;
  deviceId?: string;
  apiKey?: string;
  secretToken?: string;
  templateName?: string;
  templateLang?: string;
  targetGroupId?: string;
  targetGroupName?: string;
  additionalTargets?: unknown;
  selectedTargets?: unknown;
  savedGroups?: unknown;
  notifyOnCreated?: boolean;
  notifyOnStatusChange?: boolean;
  notifyOnCompleted?: boolean;
  includeSpecs?: boolean;
  includeNotes?: boolean;
}

export async function saveTicketWaConfig(
  input: SaveTicketWaInput
): Promise<TicketWaGatewayPublicConfig> {
  const current = await getTicketWaRawConfig();

  let nextApiKeyEnc = current.apiKeyEnc;
  if (typeof input.apiKey === "string") {
    const trimmed = input.apiKey.trim();
    if (!trimmed) {
      nextApiKeyEnc = "";
    } else if (!isMaskedWaSecretInput(trimmed)) {
      nextApiKeyEnc = encryptSecret(trimmed) || "";
    }
  }

  let nextSecretTokenEnc = current.secretTokenEnc;
  if (typeof input.secretToken === "string") {
    const trimmed = input.secretToken.trim();
    if (!trimmed) {
      nextSecretTokenEnc = "";
    } else if (!isMaskedWaSecretInput(trimmed)) {
      nextSecretTokenEnc = encryptSecret(trimmed) || "";
    }
  }

  const nextProvider = isValidWaProvider(input.provider)
    ? input.provider
    : current.provider;

  let targetGroupId =
    typeof input.targetGroupId === "string"
      ? input.targetGroupId.trim()
      : current.targetGroupId;
  let targetGroupName =
    typeof input.targetGroupName === "string"
      ? input.targetGroupName.trim()
      : current.targetGroupName;
  let additionalTargets =
    input.additionalTargets !== undefined
      ? sanitizeTargetItems(input.additionalTargets)
      : current.additionalTargets;

  if (input.selectedTargets !== undefined) {
    const cleanSelected = sanitizeTargetItems(input.selectedTargets);
    targetGroupId = cleanSelected[0]?.id || "";
    targetGroupName = cleanSelected[0]?.name || "";
    additionalTargets = cleanSelected.slice(1);
  }

  let nextSavedGroups =
    input.savedGroups !== undefined
      ? sanitizeSavedGroups(input.savedGroups)
      : current.savedGroups;

  const targetsToMerge: WaGroupInfo[] = [
    ...(targetGroupId
      ? [
          {
            id: targetGroupId,
            name: targetGroupName || targetGroupId,
            source: nextProvider,
          },
        ]
      : []),
    ...additionalTargets.map((item) => ({
      id: item.id,
      name: item.name || item.id,
      source: nextProvider,
    })),
  ];
  if (targetsToMerge.length > 0) {
    nextSavedGroups = mergeSavedGroups(nextSavedGroups, targetsToMerge);
  }

  const nextConfig: TicketWaGatewayStoredConfig = {
    enabled:
      input.enabled !== undefined ? Boolean(input.enabled) : current.enabled,
    provider: nextProvider,
    onPremiseEngine:
      input.onPremiseEngine !== undefined
        ? normalizeOnPremiseEngine(input.onPremiseEngine)
        : current.onPremiseEngine,
    baseUrl:
      typeof input.baseUrl === "string" ? input.baseUrl.trim() : current.baseUrl,
    deviceId:
      typeof input.deviceId === "string"
        ? input.deviceId.trim() || "default"
        : current.deviceId,
    apiKeyEnc: nextApiKeyEnc,
    secretTokenEnc: nextSecretTokenEnc,
    templateName:
      typeof input.templateName === "string"
        ? input.templateName.trim()
        : current.templateName,
    templateLang:
      typeof input.templateLang === "string"
        ? input.templateLang.trim() || "id"
        : current.templateLang,
    targetGroupId,
    targetGroupName: targetGroupName || targetGroupId,
    additionalTargets,
    savedGroups: nextSavedGroups,
    notifyOnCreated:
      input.notifyOnCreated !== undefined
        ? Boolean(input.notifyOnCreated)
        : current.notifyOnCreated,
    notifyOnStatusChange:
      input.notifyOnStatusChange !== undefined
        ? Boolean(input.notifyOnStatusChange)
        : current.notifyOnStatusChange,
    notifyOnCompleted:
      input.notifyOnCompleted !== undefined
        ? Boolean(input.notifyOnCompleted)
        : current.notifyOnCompleted,
    includeSpecs:
      input.includeSpecs !== undefined
        ? Boolean(input.includeSpecs)
        : current.includeSpecs,
    includeNotes:
      input.includeNotes !== undefined
        ? Boolean(input.includeNotes)
        : current.includeNotes,
  };

  await prisma.systemSetting.upsert({
    where: { key: WA_CONFIG_KEY },
    update: { value: JSON.stringify(nextConfig) },
    create: { key: WA_CONFIG_KEY, value: JSON.stringify(nextConfig) },
  });

  return toPublicWaConfig(nextConfig);
}

export async function getTicketWaSendLogs(): Promise<TicketWaSendLog[]> {
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: WA_LOGS_KEY },
    });
    if (!row?.value) return [];
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? (parsed as TicketWaSendLog[]) : [];
  } catch {
    return [];
  }
}

async function appendTicketWaSendLog(entry: Omit<TicketWaSendLog, "id" | "timestamp">): Promise<void> {
  try {
    const existing = await getTicketWaSendLogs();
    const record: TicketWaSendLog = {
      id: `wa-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    const next = [record, ...existing].slice(0, MAX_WA_LOGS);
    await prisma.systemSetting.upsert({
      where: { key: WA_LOGS_KEY },
      update: { value: JSON.stringify(next) },
      create: { key: WA_LOGS_KEY, value: JSON.stringify(next) },
    });
  } catch (err) {
    console.warn("Failed to append WA Gateway log:", err);
  }
}

export async function syncDiscoveredBuiltinGroups(
  liveGroups: WaGroupInfo[]
): Promise<{ savedGroups: WaGroupInfo[]; newlyAddedCount: number }> {
  const stored = await getTicketWaRawConfig();
  if (stored.provider !== "actis_builtin" || liveGroups.length === 0) {
    return { savedGroups: stored.savedGroups, newlyAddedCount: 0 };
  }

  const prevIds = new Set(stored.savedGroups.map((g) => g.id));
  const newlyAddedCount = liveGroups.filter((g) => !prevIds.has(g.id)).length;
  const merged = mergeSavedGroups(stored.savedGroups, liveGroups);

  const hasDiff =
    newlyAddedCount > 0 ||
    merged.length !== stored.savedGroups.length ||
    merged.some((grp, idx) => {
      const prev = stored.savedGroups[idx];
      return (
        !prev ||
        prev.id !== grp.id ||
        prev.name !== grp.name ||
        prev.participantsCount !== grp.participantsCount
      );
    });

  if (hasDiff) {
    const updated = await saveTicketWaConfig({ savedGroups: merged });
    return { savedGroups: updated.savedGroups, newlyAddedCount };
  }

  return { savedGroups: stored.savedGroups, newlyAddedCount: 0 };
}

export async function fetchAndPersistProviderGroups(override?: {
  provider?: unknown;
  onPremiseEngine?: unknown;
  baseUrl?: unknown;
  deviceId?: unknown;
  apiKey?: unknown;
  secretToken?: unknown;
}) {
  const stored = await getTicketWaRawConfig();
  const creds = buildDispatchCredentials(stored, override);
  const res = await fetchGroupsViaWaProvider(creds);

  if (res.success && res.groups.length > 0) {
    const prevIds = new Set(stored.savedGroups.map((g) => g.id));
    const newlyAddedCount = res.groups.filter((g) => !prevIds.has(g.id)).length;
    const merged = mergeSavedGroups(stored.savedGroups, res.groups);
    await saveTicketWaConfig({ savedGroups: merged });
    return {
      success: true,
      groups: res.groups,
      savedGroups: merged,
      newlyAddedCount,
    };
  }

  return {
    success: res.success,
    groups: res.groups,
    savedGroups: stored.savedGroups,
    newlyAddedCount: 0,
    error: res.error,
  };
}

/**
 * Mengirim pesan tes koneksi WA Gateway ke satu atau lebih grup / nomor target yang dipilih.
 */
export async function sendTicketWaTestNotification(params: {
  override?: {
    provider?: unknown;
    onPremiseEngine?: unknown;
    baseUrl?: unknown;
    deviceId?: unknown;
    apiKey?: unknown;
    secretToken?: unknown;
    templateName?: unknown;
    templateLang?: unknown;
  };
  targets?: unknown;
  targetId?: string;
  targetName?: string;
  actorName?: string;
}): Promise<{
  success: boolean;
  sentCount: number;
  failedCount: number;
  error?: string;
  target?: string;
}> {
  const stored = await getTicketWaRawConfig();
  const creds = buildDispatchCredentials(stored, params.override);
  const targets = collectTargetList(
    stored,
    sanitizeTargetItems(params.targets),
    params.targetId,
    params.targetName
  );

  if (targets.length === 0) {
    return {
      success: false,
      sentCount: 0,
      failedCount: 0,
      error: "Pilih minimal 1 Grup WhatsApp atau nomor tujuan terlebih dahulu.",
    };
  }

  const meta = getWaProviderMeta(creds.provider);
  const targetLabel = targets.map((t) => t.name || t.id).join(", ");
  const message = [
    `*[TEST NOTIFIKASI] ACTIS WA GATEWAY ANTREAN ISP*`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `WhatsApp Gateway *ACTIS* berhasil terhubung!`,
    ``,
    `• *Provider:* ${meta.shortLabel}`,
    `• *Grup Tujuan (${targets.length}):* ${targetLabel}`,
    `• *Event Aktif:*`,
    `  ${stored.notifyOnCreated ? "✅" : "⬜"} Tiket Baru Masuk Antrean`,
    `  ${stored.notifyOnStatusChange ? "✅" : "⬜"} Perubahan Status / Pembatalan`,
    `  ${stored.notifyOnCompleted ? "✅" : "⬜"} Tiket Selesai (Completed)`,
    ``,
    `🕒 *Waktu Uji:* ${getFormattedWibTime()}`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `_ACTIS NOC Provisioning Notification_`,
  ].join("\n");

  let sentCount = 0;
  let failedCount = 0;
  let lastError: string | undefined;

  for (const target of targets) {
    const result = await sendViaWaProvider(creds, target.id, message);
    if (result.success) {
      sentCount += 1;
    } else {
      failedCount += 1;
      lastError = result.error;
    }

    await appendTicketWaSendLog({
      provider: creds.provider,
      eventType: "TEST",
      targetId: target.id,
      targetName: target.name || target.id,
      success: result.success,
      error: result.error,
      actor: params.actorName,
    });
  }

  return {
    success: sentCount > 0,
    sentCount,
    failedCount,
    error: sentCount === 0 ? lastError : undefined,
    target: targetLabel,
  };
}

function getEventHeadline(eventType: WaTicketEventType, tipeOrder: string): string {
  const upperTipe = (tipeOrder || "Aktivasi Baru").toUpperCase();
  switch (eventType) {
    case "CREATED":
      return `🆕 *[TIKET BARU MASUK ANTREAN - ${upperTipe}]*`;
    case "COMPLETED":
      return `✅ *[TIKET SELESAI - ${upperTipe}]*`;
    case "CANCELLED":
      return `🚫 *[TIKET DIBATALKAN - ${upperTipe}]*`;
    case "STATUS_CHANGED":
      return `🔄 *[UPDATE STATUS ANTREAN - ${upperTipe}]*`;
    case "MANUAL":
      return `🎫 *[INFO TIKET ANTREAN ISP - ${upperTipe}]*`;
    default:
      return `🎫 *[NOTIFIKASI TIKET - ${upperTipe}]*`;
  }
}

export function buildTicketWaMessage(params: {
  eventType: WaTicketEventType;
  order: OrderRecordForWhatsApp;
  siteCode?: string | null;
  statusLabel?: string | null;
  actorName?: string | null;
  note?: string | null;
  testCount?: number;
  includeSpecs?: boolean;
  includeNotes?: boolean;
  timestampDate?: Date | string | null;
}): string {
  const { order, eventType } = params;
  const parsedDate = params.timestampDate ? new Date(params.timestampDate) : new Date();
  const timestamp = Number.isNaN(parsedDate.getTime())
    ? getFormattedWibTime()
    : getFormattedWibTime(parsedDate);

  const kategoriDisplay = order.sub_layanan
    ? `${order.kategori_layanan || "Enterprise"} (${order.sub_layanan})`
    : order.kategori_layanan || "POP Site";

  const picDisplay = order.nama_perusahaan
    ? `${order.nama_pic} (${order.nama_perusahaan})`
    : order.nama_pic;

  const kontakDisplay = parseKontakPicList(order.kontak_pic);

  const lines: string[] = [
    getEventHeadline(eventType, order.tipe_order),
    `━━━━━━━━━━━━━━━━━━━━`,
    `🎫 *No. Tiket:* \`${order.ticket_number}\``,
  ];

  if (params.siteCode) {
    lines.push(`🆔 *Site ID:* \`${params.siteCode}\``);
  }

  lines.push(
    `📌 *Status:* ${params.statusLabel || order.status || "Antrian Aktivasi"}`,
    `🏢 *Kategori:* ${kategoriDisplay}`,
    `👤 *PIC / Pelanggan:* ${picDisplay}`,
    `📞 *Kontak PIC:* ${kontakDisplay}`
  );

  if (order.alamat_instalasi?.trim()) {
    lines.push(`📍 *Lokasi:* ${order.alamat_instalasi.trim()}`);
  }

  if (params.includeSpecs !== false) {
    const serviceName =
      order.layanan_dedicated ||
      order.kapasitas_layanan ||
      order.tipe_layanan_collo;
    const specLines: string[] = [];

    if (serviceName?.trim()) {
      specLines.push(`⚡ *Layanan / BW:* ${serviceName.trim()}`);
    }
    if (order.ip_public?.trim()) {
      specLines.push(`🌐 *IP Public:* \`${order.ip_public.trim()}\``);
    }
    if (order.ip_private?.trim()) {
      specLines.push(`🔌 *IP Private:* \`${order.ip_private.trim()}\``);
    }
    if (
      order.vlan !== undefined &&
      order.vlan !== null &&
      String(order.vlan).trim() !== ""
    ) {
      specLines.push(`🖧 *VLAN ID:* \`${order.vlan}\``);
    }
    if (order.server?.trim()) {
      specLines.push(`🖥️ *Server / BRAS:* ${order.server.trim()}`);
    }
    if (order.infrastruktur?.trim() || order.media_koneksi?.trim()) {
      const infra = [order.infrastruktur, order.media_koneksi]
        .filter((v) => v && v.trim() !== "")
        .join(" / ");
      specLines.push(`🏗️ *Infra / Media:* ${infra}`);
    }
    if (
      order.backhaul?.trim() ||
      order.sid?.trim() ||
      order.ao?.trim() ||
      order.nomor_order?.trim()
    ) {
      const refParts: string[] = [];
      if (order.backhaul?.trim()) refParts.push(`Backhaul: ${order.backhaul.trim()}`);
      if (order.sid?.trim()) refParts.push(`SID: ${order.sid.trim()}`);
      if (order.ao?.trim()) refParts.push(`AO: ${order.ao.trim()}`);
      if (order.nomor_order?.trim()) refParts.push(`Order: ${order.nomor_order.trim()}`);
      specLines.push(`📦 *Ref Provider:* ${refParts.join(" | ")}`);
    }
    const rackPos = formatRackPositionLabel(
      order.rack_code,
      order.rack_unit_start,
      order.rack_unit_end
    );
    if (rackPos !== "-") {
      specLines.push(`🗄️ *Rack 3D:* \`${rackPos}\``);
    }
    const otbPos = formatOtbCoreLabel(order.otb_code, order.otb_core_numbers);
    if (otbPos !== "-") {
      specLines.push(`🔌 *OTB Core 3D:* \`${otbPos}\``);
    }

    if (specLines.length > 0) {
      lines.push("", ...specLines);
    }
  }

  if (params.includeNotes !== false) {
    const noteText = params.note?.trim() || order.catatan_tambahan?.trim();
    if (
      (typeof params.testCount === "number" && params.testCount > 0) ||
      noteText
    ) {
      lines.push("");
    }
    if (typeof params.testCount === "number" && params.testCount > 0) {
      lines.push(`📎 *Bukti Hasil Test:* ${params.testCount} file terunggah`);
    }
    if (noteText) {
      const shortNote =
        noteText.length > 350 ? `${noteText.slice(0, 347)}...` : noteText;
      lines.push(`📝 *Catatan:* ${shortNote}`);
    }
  }

  lines.push(
    "",
    `👷 *Oleh:* ${params.actorName || "NOC Engineer"}`,
    `🕒 *Waktu:* ${timestamp}`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `_ACTIS ISP Provisioning WA Gateway_`
  );

  return lines.join("\n");
}

function collectTargetList(
  stored: TicketWaGatewayStoredConfig,
  overrideTargets?: WaTargetItem[],
  overrideTargetId?: string,
  overrideTargetName?: string
): WaTargetItem[] {
  if (overrideTargets && overrideTargets.length > 0) {
    return overrideTargets;
  }

  if (overrideTargetId?.trim()) {
    return [
      {
        id: overrideTargetId.trim(),
        name: (overrideTargetName || overrideTargetId).trim(),
      },
    ];
  }

  const map = new Map<string, WaTargetItem>();
  if (stored.targetGroupId.trim()) {
    map.set(stored.targetGroupId.trim(), {
      id: stored.targetGroupId.trim(),
      name: stored.targetGroupName.trim() || stored.targetGroupId.trim(),
    });
  }
  for (const extra of stored.additionalTargets) {
    if (extra.id.trim()) {
      map.set(extra.id.trim(), {
        id: extra.id.trim(),
        name: extra.name.trim() || extra.id.trim(),
      });
    }
  }
  return Array.from(map.values());
}

/**
 * Mengirim notifikasi otomatis antrean tiket layanan ISP ke Grup WhatsApp pilihan admin.
 */
export async function notifyOrderWhatsApp(params: {
  eventType: "CREATED" | "STATUS_CHANGED" | "COMPLETED" | "CANCELLED";
  order: OrderRecordForWhatsApp;
  siteCode?: string | null;
  popSiteId?: string | null;
  statusLabel?: string | null;
  actorName?: string | null;
  note?: string | null;
  testCount?: number;
  timestampDate?: Date | string | null;
}): Promise<{ sent: boolean; error?: string }> {
  const stored = await getTicketWaRawConfig();
  if (!stored.enabled) {
    return { sent: false };
  }

  if (params.eventType === "CREATED" && !stored.notifyOnCreated) {
    return { sent: false };
  }
  if (
    (params.eventType === "STATUS_CHANGED" ||
      params.eventType === "CANCELLED") &&
    !stored.notifyOnStatusChange
  ) {
    return { sent: false };
  }
  if (params.eventType === "COMPLETED" && !stored.notifyOnCompleted) {
    return { sent: false };
  }

  const targets = collectTargetList(stored);
  if (targets.length === 0) {
    return { sent: false };
  }

  let resolvedSiteCode = params.siteCode ?? null;
  const targetSiteId = params.popSiteId ?? params.order.pop_site_id ?? null;
  if (!resolvedSiteCode && targetSiteId) {
    try {
      const popSite = await prisma.popSite.findUnique({
        where: { id: targetSiteId },
        select: { site_id: true },
      });
      resolvedSiteCode = popSite?.site_id ?? null;
    } catch {
      resolvedSiteCode = null;
    }
  }

  const message = buildTicketWaMessage({
    eventType: params.eventType,
    order: params.order,
    siteCode: resolvedSiteCode,
    statusLabel: params.statusLabel ?? params.order.status,
    actorName: params.actorName,
    note: params.note,
    testCount: params.testCount,
    includeSpecs: stored.includeSpecs,
    includeNotes: stored.includeNotes,
    timestampDate: params.timestampDate ?? params.order.completed_at,
  });

  const creds = buildDispatchCredentials(stored);
  let anySent = false;
  let lastError: string | undefined;

  for (const target of targets) {
    const res = await sendViaWaProvider(creds, target.id, message);
    if (res.success) {
      anySent = true;
    } else if (res.error) {
      lastError = res.error;
    }

    await appendTicketWaSendLog({
      provider: creds.provider,
      eventType: params.eventType,
      ticketNumber: params.order.ticket_number,
      targetId: target.id,
      targetName: target.name,
      success: res.success,
      error: res.error,
      actor: params.actorName || undefined,
    });
  }

  return { sent: anySent, error: lastError };
}

/**
 * Mengirim 1 atau lebih tiket antrean secara manual ke Grup WhatsApp yang dipilih pengguna di menu /queue.
 */
export async function sendManualOrdersWhatsApp(params: {
  orderIds: string[];
  targets?: unknown;
  targetGroupId?: string;
  targetGroupName?: string;
  customNote?: string;
  actorName?: string;
}): Promise<{
  success: boolean;
  sentCount: number;
  failedCount: number;
  targetName: string;
  error?: string;
}> {
  const cleanIds = Array.from(
    new Set(params.orderIds.map((id) => String(id).trim()).filter(Boolean))
  ).slice(0, 20);

  if (cleanIds.length === 0) {
    return {
      success: false,
      sentCount: 0,
      failedCount: 0,
      targetName: "",
      error: "Pilih minimal 1 tiket antrean yang ingin dikirim ke WhatsApp.",
    };
  }

  const stored = await getTicketWaRawConfig();
  const targets = collectTargetList(
    stored,
    sanitizeTargetItems(params.targets),
    params.targetGroupId,
    params.targetGroupName
  );
  if (targets.length === 0) {
    return {
      success: false,
      sentCount: 0,
      failedCount: cleanIds.length,
      targetName: "",
      error:
        "Grup WhatsApp tujuan belum dipilih. Atur grup tujuan terlebih dahulu di WA Gateway Tiket.",
    };
  }

  const orders = await prisma.popSiteOrder.findMany({
    where: { id: { in: cleanIds } },
    include: {
      pop_site: { select: { site_id: true } },
      _count: { select: { test_results: true } },
    },
    orderBy: { created_at: "asc" },
  });

  if (orders.length === 0) {
    return {
      success: false,
      sentCount: 0,
      failedCount: cleanIds.length,
      targetName: targets[0].name,
      error: "Data tiket tidak ditemukan.",
    };
  }

  const creds = buildDispatchCredentials(stored);
  let sentCount = 0;
  let failedCount = 0;
  let lastError: string | undefined;

  for (const order of orders) {
    const message = buildTicketWaMessage({
      eventType: "MANUAL",
      order,
      siteCode: order.pop_site?.site_id ?? null,
      statusLabel: order.status,
      actorName: params.actorName,
      note: params.customNote?.trim() || order.catatan_tambahan,
      testCount: order._count.test_results,
      includeSpecs: stored.includeSpecs,
      includeNotes: stored.includeNotes,
    });

    for (const target of targets) {
      const res = await sendViaWaProvider(creds, target.id, message);
      if (res.success) {
        sentCount += 1;
      } else {
        failedCount += 1;
        lastError = res.error;
      }

      await appendTicketWaSendLog({
        provider: creds.provider,
        eventType: "MANUAL",
        ticketNumber: order.ticket_number,
        targetId: target.id,
        targetName: target.name,
        success: res.success,
        error: res.error,
        actor: params.actorName,
      });
    }
  }

  return {
    success: sentCount > 0,
    sentCount,
    failedCount,
    targetName: targets.map((t) => t.name).join(", "),
    error: sentCount === 0 ? lastError : undefined,
  };
}
