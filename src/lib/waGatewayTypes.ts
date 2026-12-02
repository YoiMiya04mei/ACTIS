export type WaGatewayProvider =
  | "actis_builtin"
  | "meta"
  | "qontak"
  | "watzap"
  | "mobichat"
  | "on_premise"
  | "pushwa"
  | "fonnte";

export type OnPremiseEngine = "waha" | "gowa" | "custom";

export type WaTicketEventType =
  | "CREATED"
  | "STATUS_CHANGED"
  | "COMPLETED"
  | "CANCELLED"
  | "MANUAL"
  | "TEST";

export interface WaGroupInfo {
  id: string;
  name: string;
  participantsCount?: number;
  source: WaGatewayProvider | "manual";
  addedAt?: string;
}

export interface WaTargetItem {
  id: string;
  name: string;
}

export type WaAdditionalTarget = WaTargetItem;

export interface TicketWaGatewayStoredConfig {
  enabled: boolean;
  provider: WaGatewayProvider;
  onPremiseEngine: OnPremiseEngine;
  baseUrl: string;
  deviceId: string;
  apiKeyEnc: string;
  secretTokenEnc: string;
  templateName: string;
  templateLang: string;
  targetGroupId: string;
  targetGroupName: string;
  additionalTargets: WaAdditionalTarget[];
  savedGroups: WaGroupInfo[];
  notifyOnCreated: boolean;
  notifyOnStatusChange: boolean;
  notifyOnCompleted: boolean;
  includeSpecs: boolean;
  includeNotes: boolean;
}

export interface TicketWaGatewayPublicConfig {
  enabled: boolean;
  provider: WaGatewayProvider;
  onPremiseEngine: OnPremiseEngine;
  baseUrl: string;
  deviceId: string;
  apiKeyMasked: string;
  hasApiKey: boolean;
  secretTokenMasked: string;
  hasSecretToken: boolean;
  templateName: string;
  templateLang: string;
  targetGroupId: string;
  targetGroupName: string;
  additionalTargets: WaAdditionalTarget[];
  selectedTargets: WaTargetItem[];
  savedGroups: WaGroupInfo[];
  notifyOnCreated: boolean;
  notifyOnStatusChange: boolean;
  notifyOnCompleted: boolean;
  includeSpecs: boolean;
  includeNotes: boolean;
}

export interface WaBuiltinConnectionState {
  status:
    | "disconnected"
    | "connecting"
    | "qr_ready"
    | "pairing_ready"
    | "connected"
    | "error";
  qrDataUrl: string | null;
  pairingCode: string | null;
  connectedJid: string | null;
  connectedPhone: string | null;
  connectedName: string | null;
  hasStoredCreds: boolean;
  lastConnectedAt: string | null;
  lastError: string | null;
  lastGroupSyncAt?: string | null;
  lastGroupSyncError?: string | null;
}

export interface TicketWaSendLog {
  id: string;
  timestamp: string;
  provider: WaGatewayProvider;
  eventType: WaTicketEventType;
  ticketNumber?: string;
  targetId: string;
  targetName: string;
  success: boolean;
  error?: string;
  actor?: string;
}

export interface WaProviderCatalogItem {
  id: WaGatewayProvider;
  label: string;
  shortLabel: string;
  badge: string;
  category: "builtin" | "official" | "third_party" | "self_hosted";
  supportsGroupTarget: boolean;
  supportsGroupFetch: boolean;
  description: string;
  defaultBaseUrl: string;
}

export const WA_GATEWAY_PROVIDERS: readonly WaProviderCatalogItem[] = [
  {
    id: "actis_builtin",
    label: "ACTIS Built-in Gateway (Buat Sendiri • Multi-Device)",
    shortLabel: "ACTIS Built-in",
    badge: "Buat Sendiri • Gratis & Pilih Grup",
    category: "builtin",
    supportsGroupTarget: true,
    supportsGroupFetch: true,
    description:
      "Engine WhatsApp gateway internal ACTIS langsung di server (Scan QR / Pairing Code). Mendukung ambil daftar grup otomatis & kirim pesan ke grup tanpa biaya pihak ke-3.",
    defaultBaseUrl: "",
  },
  {
    id: "meta",
    label: "META Cloud API (API Resmi & Recommended)",
    shortLabel: "META",
    badge: "API Resmi & Recommended",
    category: "official",
    supportsGroupTarget: false,
    supportsGroupFetch: false,
    description:
      "WhatsApp Business Platform resmi dari Meta Graph API. Cocok untuk nomor WhatsApp personal/PIC resmi (catatan: Meta Cloud API standar hanya mengirim ke nomor HP, bukan ke Grup WA biasa).",
    defaultBaseUrl: "https://graph.facebook.com/v21.0",
  },
  {
    id: "qontak",
    label: "QONTAK Mekari (API Resmi)",
    shortLabel: "QONTAK",
    badge: "API Resmi",
    category: "official",
    supportsGroupTarget: false,
    supportsGroupFetch: false,
    description:
      "Mekari Qontak WhatsApp Business API resmi menggunakan template terdaftar & Channel Integration ID.",
    defaultBaseUrl:
      "https://service-chat.qontak.com/api/open/v1/broadcasts/whatsapp/direct",
  },
  {
    id: "watzap",
    label: "WATZAP (API Resmi & Grup)",
    shortLabel: "WATZAP",
    badge: "API Resmi • Support Grup",
    category: "official",
    supportsGroupTarget: true,
    supportsGroupFetch: true,
    description:
      "WatZap.id gateway menggunakan API Key & Number Key. Mendukung kirim ke nomor WhatsApp maupun Grup WhatsApp (send_message_group) dan ambil daftar grup otomatis.",
    defaultBaseUrl: "https://api.watzap.id/v1",
  },
  {
    id: "mobichat",
    label: "MOBICHAT (API Resmi)",
    shortLabel: "MOBICHAT",
    badge: "API Resmi",
    category: "official",
    supportsGroupTarget: true,
    supportsGroupFetch: false,
    description:
      "Mobichat API Gateway menggunakan Bearer/API Token dan Device/Sender ID.",
    defaultBaseUrl: "https://api.mobichat.id/api/v1/messages/send",
  },
  {
    id: "on_premise",
    label: "ON-PREMISE (WAHA / GoWA / Gateway Sendiri)",
    shortLabel: "ON-PREMISE",
    badge: "Self-Hosted • Support Grup",
    category: "self_hosted",
    supportsGroupTarget: true,
    supportsGroupFetch: true,
    description:
      "Server WA Gateway On-Premise milik Anda sendiri (seperti WAHA, GoWA, atau HTTP API JSON kustom). Mendukung ambil daftar grup untuk WAHA & GoWA.",
    defaultBaseUrl: "http://127.0.0.1:3001",
  },
  {
    id: "pushwa",
    label: "PUSHWA",
    shortLabel: "PUSHWA",
    badge: "Pihak Ke-3 • Support Grup",
    category: "third_party",
    supportsGroupTarget: true,
    supportsGroupFetch: false,
    description:
      "Gateway PushWA menggunakan Token API dengan dukungan kirim pesan ke nomor maupun ID Grup WhatsApp (@g.us).",
    defaultBaseUrl: "https://dash.pushwa.com/api/kirimPesan",
  },
  {
    id: "fonnte",
    label: "FONNTE",
    shortLabel: "FONNTE",
    badge: "Pihak Ke-3 • Support Grup",
    category: "third_party",
    supportsGroupTarget: true,
    supportsGroupFetch: true,
    description:
      "Gateway Fonnte menggunakan Account/Device Token. Mendukung kirim ke nomor & Grup WhatsApp (@g.us) serta ambil daftar grup otomatis.",
    defaultBaseUrl: "https://api.fonnte.com/send",
  },
] as const;

export const DEFAULT_TICKET_WA_STORED_CONFIG: TicketWaGatewayStoredConfig = {
  enabled: false,
  provider: "actis_builtin",
  onPremiseEngine: "waha",
  baseUrl: "",
  deviceId: "default",
  apiKeyEnc: "",
  secretTokenEnc: "",
  templateName: "",
  templateLang: "id",
  targetGroupId: "",
  targetGroupName: "",
  additionalTargets: [],
  savedGroups: [],
  notifyOnCreated: true,
  notifyOnStatusChange: true,
  notifyOnCompleted: true,
  includeSpecs: true,
  includeNotes: true,
};

export function isValidWaProvider(value: unknown): value is WaGatewayProvider {
  return (
    typeof value === "string" &&
    WA_GATEWAY_PROVIDERS.some((item) => item.id === value)
  );
}

export function getWaProviderMeta(
  provider: WaGatewayProvider
): WaProviderCatalogItem {
  return (
    WA_GATEWAY_PROVIDERS.find((p) => p.id === provider) ||
    WA_GATEWAY_PROVIDERS[0]
  );
}

export function isWaGroupTarget(target: string): boolean {
  const trimmed = target.trim();
  if (!trimmed) return false;
  if (/@g\.us$/i.test(trimmed)) return true;
  // Legacy WA group JID format: 628xxx-1612345678
  if (/^\d{8,16}-\d{8,14}$/.test(trimmed)) return true;
  // Newer WhatsApp group ID prefix when user omits @g.us (typically 18+ digits starting with 120363)
  if (/^120363\d{10,20}$/.test(trimmed)) return true;
  return false;
}

export function normalizeIndonesianPhoneDigits(raw: string): string {
  const cleaned = raw.trim().replace(/@(s\.whatsapp\.net|c\.us)$/i, "");
  const digits = cleaned.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) {
    return `62${digits.slice(1)}`;
  }
  return digits;
}

export function toWhatsAppJid(target: string): string {
  const trimmed = target.trim();
  if (!trimmed) return "";
  if (/@(g\.us|s\.whatsapp\.net|lid)$/i.test(trimmed)) {
    return trimmed;
  }
  if (isWaGroupTarget(trimmed)) {
    return `${trimmed}@g.us`;
  }
  const digits = normalizeIndonesianPhoneDigits(trimmed);
  return digits ? `${digits}@s.whatsapp.net` : trimmed;
}

export function isMaskedWaSecretInput(value?: string | null): boolean {
  const trimmed = (value || "").trim();
  return !trimmed || trimmed.includes("••••") || trimmed.includes("****");
}
