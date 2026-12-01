export type EmailInboxEncryptionMode = "ssl" | "tls" | "none";

export type EmailInboxProviderPreset =
  | "gmail"
  | "office365"
  | "cpanel"
  | "zimbra"
  | "custom";

export type EmailAccountColorTag =
  | "blue"
  | "indigo"
  | "emerald"
  | "amber"
  | "rose"
  | "purple"
  | "cyan";

export interface EmailAddressEntry {
  name: string;
  address: string;
}

export interface EmailInboxAccountPublic {
  id: string;
  label: string;
  emailAddress: string;
  ownerName: string;
  providerPreset: EmailInboxProviderPreset;
  imapHost: string;
  imapPort: number;
  imapEncryption: EmailInboxEncryptionMode;
  imapRejectUnauthorized: boolean;
  username: string;
  hasPassword: boolean;
  passwordMasked: string;
  smtpHost: string;
  smtpPort: number;
  smtpEncryption: EmailInboxEncryptionMode;
  smtpRejectUnauthorized: boolean;
  smtpUsername: string;
  hasSmtpPassword: boolean;
  smtpPasswordMasked: string;
  smtpFromName: string;
  isDefaultSender: boolean;
  gdriveSyncEnabled: boolean;
  folderName: string;
  colorTag: EmailAccountColorTag;
  isActive: boolean;
  autoSyncEnabled: boolean;
  syncIntervalMinutes: number;
  initialFetchLimit: number;
  lastUid: number;
  lastSyncAt: string | null;
  lastSyncStatus: "IDLE" | "SYNCING" | "SUCCESS" | "FAILED";
  lastSyncError: string | null;
  totalSynced: number;
  storedCount: number;
  unreadCount: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReceivedEmailAttachmentMeta {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  contentId: string | null;
  contentDisposition: string | null;
  storageOmitted: boolean;
}

export interface ReceivedEmailSummary {
  id: string;
  accountId: string;
  account: {
    id: string;
    label: string;
    emailAddress: string;
    ownerName: string;
    colorTag: EmailAccountColorTag;
  };
  imapUid: number;
  folderName: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  fromRaw: string;
  toAddresses: EmailAddressEntry[];
  ccAddresses: EmailAddressEntry[];
  deliveredTo: string | null;
  recipientSummary: string;
  snippet: string;
  attachmentCount: number;
  hasAttachments: boolean;
  isRead: boolean;
  isStarred: boolean;
  receivedAt: string;
  syncedAt: string;
  gdriveStatus: "PENDING" | "SYNCED" | "FAILED" | "SKIPPED";
  gdriveFileId: string | null;
  gdriveFileUrl: string | null;
  gdriveSyncedAt: string | null;
  gdriveError: string | null;
}

export interface SentEmailSummary {
  id: string;
  accountId: string | null;
  account: {
    id: string;
    label: string;
    emailAddress: string;
    ownerName: string;
    colorTag: EmailAccountColorTag;
  } | null;
  senderName: string;
  senderEmail: string;
  replyTo: string | null;
  toAddresses: EmailAddressEntry[];
  ccAddresses: EmailAddressEntry[];
  recipientSummary: string;
  subject: string;
  category: string | null;
  documentNumber: string | null;
  snippet: string;
  attachmentNames: string[];
  attachmentCount: number;
  messageId: string | null;
  status: "SENT" | "FAILED";
  errorMessage: string | null;
  sentBy: string;
  sentAt: string;
  gdriveStatus: "PENDING" | "SYNCED" | "FAILED" | "SKIPPED";
  gdriveFileId: string | null;
  gdriveFileUrl: string | null;
  gdriveSyncedAt: string | null;
  gdriveError: string | null;
}

export interface SentEmailDetail extends SentEmailSummary {
  bodyText: string;
  htmlBodySafe: string | null;
}

export interface ReceivedEmailDetail extends ReceivedEmailSummary {
  messageIdHeader: string | null;
  inReplyTo: string | null;
  replyToAddresses: EmailAddressEntry[];
  textBody: string | null;
  htmlBodySafe: string | null;
  readBy: string | null;
  readAt: string | null;
  attachments: ReceivedEmailAttachmentMeta[];
}

export interface SenderAggregateItem {
  fromEmail: string;
  fromName: string;
  count: number;
  unreadCount: number;
  latestAt: string;
  recipientAccounts: Array<{
    accountId: string;
    label: string;
    emailAddress: string;
    ownerName: string;
    colorTag: EmailAccountColorTag;
    count: number;
  }>;
}

export const ACCOUNT_COLOR_STYLES: Record<
  EmailAccountColorTag,
  { badge: string; dot: string; ring: string }
> = {
  blue: {
    badge:
      "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800",
    dot: "bg-blue-500",
    ring: "ring-blue-500/30",
  },
  indigo: {
    badge:
      "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800",
    dot: "bg-indigo-500",
    ring: "ring-indigo-500/30",
  },
  emerald: {
    badge:
      "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
    dot: "bg-emerald-500",
    ring: "ring-emerald-500/30",
  },
  amber: {
    badge:
      "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800",
    dot: "bg-amber-500",
    ring: "ring-amber-500/30",
  },
  rose: {
    badge:
      "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800",
    dot: "bg-rose-500",
    ring: "ring-rose-500/30",
  },
  purple: {
    badge:
      "bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800",
    dot: "bg-purple-500",
    ring: "ring-purple-500/30",
  },
  cyan: {
    badge:
      "bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800",
    dot: "bg-cyan-500",
    ring: "ring-cyan-500/30",
  },
};

export const IMAP_PROVIDER_PRESETS: Array<{
  id: EmailInboxProviderPreset;
  label: string;
  host: string;
  port: number;
  encryption: EmailInboxEncryptionMode;
  smtpHost: string;
  smtpPort: number;
  smtpEncryption: EmailInboxEncryptionMode;
  hint: string;
}> = [
  {
    id: "gmail",
    label: "Gmail / Google Workspace",
    host: "imap.gmail.com",
    port: 993,
    encryption: "ssl",
    smtpHost: "smtp.gmail.com",
    smtpPort: 587,
    smtpEncryption: "tls",
    hint: "Aktifkan IMAP di Gmail & gunakan App Password (16 karakter) bila 2FA aktif.",
  },
  {
    id: "office365",
    label: "Microsoft 365 / Outlook",
    host: "outlook.office365.com",
    port: 993,
    encryption: "ssl",
    smtpHost: "smtp.office365.com",
    smtpPort: 587,
    smtpEncryption: "tls",
    hint: "Pastikan akses IMAP & Authenticated SMTP diizinkan pada mailbox Microsoft 365.",
  },
  {
    id: "cpanel",
    label: "Webmail Corporate (SSL 993 / 465)",
    host: "mail.jembatandata.com",
    port: 993,
    encryption: "ssl",
    smtpHost: "mail.jembatandata.com",
    smtpPort: 465,
    smtpEncryption: "ssl",
    hint: "Server email kantor (cPanel, Roundcube, Postfix/Dovecot) IMAPS 993 & SMTPS 465.",
  },
  {
    id: "zimbra",
    label: "Zimbra / STARTTLS (143 / 587)",
    host: "mail.jembatandata.com",
    port: 143,
    encryption: "tls",
    smtpHost: "mail.jembatandata.com",
    smtpPort: 587,
    smtpEncryption: "tls",
    hint: "Menggunakan port 143 (IMAP) dan 587 (SMTP) dengan upgrade STARTTLS.",
  },
  {
    id: "custom",
    label: "Custom IMAP & SMTP Server",
    host: "",
    port: 993,
    encryption: "ssl",
    smtpHost: "",
    smtpPort: 465,
    smtpEncryption: "ssl",
    hint: "Konfigurasi host, port, dan mode enkripsi IMAP serta SMTP secara manual.",
  },
];

export function inferSmtpHostFromImap(
  imapHost?: string | null,
  preset?: string | null
): string {
  const clean = (imapHost || "").trim().toLowerCase();
  if (preset === "gmail" || clean === "imap.gmail.com") return "smtp.gmail.com";
  if (preset === "office365" || clean === "outlook.office365.com") {
    return "smtp.office365.com";
  }
  if (clean.startsWith("imap.")) return `smtp.${clean.slice(5)}`;
  return (imapHost || "").trim();
}

export function normalizeAccountColorTag(raw?: unknown): EmailAccountColorTag {
  if (
    raw === "blue" ||
    raw === "indigo" ||
    raw === "emerald" ||
    raw === "amber" ||
    raw === "rose" ||
    raw === "purple" ||
    raw === "cyan"
  ) {
    return raw;
  }
  return "blue";
}

export function normalizeImapEncryption(
  raw?: unknown,
  port?: number
): EmailInboxEncryptionMode {
  if (raw === "ssl" || raw === "tls" || raw === "none") return raw;
  return port === 993 ? "ssl" : "tls";
}

export function normalizeImapPort(
  raw?: unknown,
  encryption?: EmailInboxEncryptionMode
): number {
  const num = Number(raw);
  if (Number.isInteger(num) && num >= 1 && num <= 65535) return num;
  return encryption === "ssl" ? 993 : 143;
}

export function parseAddressEntriesJson(raw?: string | null): EmailAddressEntry[] {
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x.address === "string" && x.address.trim() !== "")
      .map((x) => ({
        name: typeof x.name === "string" ? x.name.trim() : "",
        address: String(x.address).trim().toLowerCase(),
      }));
  } catch {
    return [];
  }
}

export function formatEmailAddressDisplay(entry: {
  name?: string | null;
  address?: string | null;
}): string {
  const addr = (entry.address || "").trim();
  const name = (entry.name || "").trim();
  if (name && addr && name.toLowerCase() !== addr.toLowerCase()) {
    return `${name} <${addr}>`;
  }
  return addr || name || "-";
}

export function buildRecipientSummaryText(
  toList: EmailAddressEntry[],
  ccList: EmailAddressEntry[],
  deliveredTo?: string | null,
  fallbackAccountEmail?: string | null
): string {
  const seen = new Set<string>();
  const addrs: string[] = [];

  for (const item of [...toList, ...ccList]) {
    const clean = item.address.trim().toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      addrs.push(item.name ? `${item.name} <${clean}>` : clean);
    }
  }

  const delivered = (deliveredTo || "").trim().toLowerCase();
  if (delivered && !seen.has(delivered)) {
    seen.add(delivered);
    addrs.push(delivered);
  }

  if (addrs.length === 0 && fallbackAccountEmail) {
    return fallbackAccountEmail.trim().toLowerCase();
  }

  return addrs.join(", ");
}

export function formatFileSizeBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function sanitizeAttachmentFilename(rawName?: string | null): string {
  const fallback = "lampiran.bin";
  if (!rawName || typeof rawName !== "string") return fallback;
  const cleaned = rawName
    .replace(/[\r\n\0/\\]+/g, "_")
    .replace(/["<>:|?*]+/g, "_")
    .trim();
  return cleaned ? cleaned.slice(0, 180) : fallback;
}

export function escapeHtmlBasic(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Aggregates centralized email rows by sender (fromEmail) along with which recipient
 * accounts received mail from that sender.
 */
export function buildSenderAggregates(
  messages: Array<
    Pick<
      ReceivedEmailSummary,
      "fromEmail" | "fromName" | "isRead" | "receivedAt" | "accountId" | "account"
    >
  >
): SenderAggregateItem[] {
  const senderMap = new Map<
    string,
    {
      fromEmail: string;
      fromName: string;
      count: number;
      unreadCount: number;
      latestAt: string;
      accountMap: Map<
        string,
        {
          accountId: string;
          label: string;
          emailAddress: string;
          ownerName: string;
          colorTag: EmailAccountColorTag;
          count: number;
        }
      >;
    }
  >();

  for (const msg of messages) {
    const key = (msg.fromEmail || "").trim().toLowerCase() || "(tidak diketahui)";
    let entry = senderMap.get(key);
    if (!entry) {
      entry = {
        fromEmail: key,
        fromName: msg.fromName || key,
        count: 0,
        unreadCount: 0,
        latestAt: msg.receivedAt,
        accountMap: new Map(),
      };
      senderMap.set(key, entry);
    }

    entry.count += 1;
    if (!msg.isRead) entry.unreadCount += 1;
    if (msg.receivedAt > entry.latestAt) {
      entry.latestAt = msg.receivedAt;
      if (msg.fromName && msg.fromName !== key) {
        entry.fromName = msg.fromName;
      }
    }

    const accExisting = entry.accountMap.get(msg.accountId);
    if (accExisting) {
      accExisting.count += 1;
    } else {
      entry.accountMap.set(msg.accountId, {
        accountId: msg.accountId,
        label: msg.account.label,
        emailAddress: msg.account.emailAddress,
        ownerName: msg.account.ownerName,
        colorTag: msg.account.colorTag,
        count: 1,
      });
    }
  }

  return Array.from(senderMap.values())
    .map((entry) => ({
      fromEmail: entry.fromEmail,
      fromName: entry.fromName,
      count: entry.count,
      unreadCount: entry.unreadCount,
      latestAt: entry.latestAt,
      recipientAccounts: Array.from(entry.accountMap.values()).sort(
        (a, b) => b.count - a.count
      ),
    }))
    .sort((a, b) => (b.latestAt > a.latestAt ? 1 : b.latestAt < a.latestAt ? -1 : 0));
}
