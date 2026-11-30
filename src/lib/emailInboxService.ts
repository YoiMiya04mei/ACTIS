import { ImapFlow, type FetchMessageObject } from "imapflow";
import { simpleParser, type AddressObject, type EmailAddress, type ParsedMail } from "mailparser";
import sanitizeHtml from "sanitize-html";
import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret, maskSecret } from "@/lib/backupCrypto";
import { isRestrictedNetworkTarget } from "@/lib/networkSafety";
import { isValidEmailAddress, sanitizeEmailHeader } from "@/lib/emailGatewayTypes";
import {
  buildRecipientSummaryText,
  normalizeAccountColorTag,
  normalizeImapEncryption,
  normalizeImapPort,
  parseAddressEntriesJson,
  sanitizeAttachmentFilename,
  type EmailAccountColorTag,
  type EmailAddressEntry,
  type EmailInboxAccountPublic,
  type EmailInboxEncryptionMode,
  type EmailInboxProviderPreset,
  type ReceivedEmailDetail,
  type ReceivedEmailSummary,
} from "@/lib/emailInboxTypes";

const MASKED_PASS_SENTINEL = "••••••••••••";
const MAX_STORED_ATTACHMENT_BYTES = 8 * 1024 * 1024; // 8 MB per attachment
const MAX_STORED_HTML_CHARS = 1_500_000;
const MAX_STORED_TEXT_CHARS = 500_000;
const MAX_MESSAGES_PER_INCREMENTAL_SYNC = 80;

const globalInboxRef = globalThis as unknown as {
  __actisEmailInboxSyncLocks?: Set<string>;
  __actisEmailInboxSchedulerStarted?: boolean;
};
const syncLocks = globalInboxRef.__actisEmailInboxSyncLocks || new Set<string>();
globalInboxRef.__actisEmailInboxSyncLocks = syncLocks;

function isPlaceholderMask(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed === MASKED_PASS_SENTINEL || /^•{4,}$/.test(trimmed);
}

/**
 * Sanitizes untrusted incoming HTML email payloads against XSS, script injection,
 * embedded frames/objects, and dangerous URI protocols.
 */
export function sanitizeIncomingEmailHtml(rawHtml: string | null | undefined): string {
  if (!rawHtml || typeof rawHtml !== "string") return "";
  const clipped = rawHtml.slice(0, MAX_STORED_HTML_CHARS);

  return sanitizeHtml(clipped, {
    allowedTags: [
      "a",
      "abbr",
      "address",
      "b",
      "blockquote",
      "br",
      "caption",
      "center",
      "cite",
      "code",
      "col",
      "colgroup",
      "dd",
      "del",
      "details",
      "div",
      "dl",
      "dt",
      "em",
      "font",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "hr",
      "i",
      "img",
      "ins",
      "kbd",
      "label",
      "li",
      "mark",
      "ol",
      "p",
      "pre",
      "q",
      "s",
      "small",
      "span",
      "strong",
      "sub",
      "summary",
      "sup",
      "table",
      "tbody",
      "td",
      "tfoot",
      "th",
      "thead",
      "tr",
      "u",
      "ul",
    ],
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      img: ["src", "alt", "title", "width", "height"],
      table: ["border", "cellpadding", "cellspacing", "width", "align"],
      td: ["colspan", "rowspan", "width", "align", "valign"],
      th: ["colspan", "rowspan", "width", "align", "valign"],
      col: ["span", "width"],
      colgroup: ["span"],
      font: ["color", "size", "face"],
      "*": ["style", "align", "dir"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: {
      a: ["http", "https", "mailto", "tel"],
      img: ["http", "https", "data"],
    },
    allowProtocolRelative: false,
    disallowedTagsMode: "discard",
    allowedStyles: {
      "*": {
        color: [/^#[0-9a-f]{3,8}$/i, /^rgb\(/i, /^rgba\(/i, /^[a-z]+$/i],
        "background-color": [/^#[0-9a-f]{3,8}$/i, /^rgb\(/i, /^rgba\(/i, /^[a-z]+$/i],
        "text-align": [/^(left|right|center|justify)$/i],
        "font-size": [/^\d+(px|pt|em|rem|%)$/i],
        "font-weight": [/^(normal|bold|bolder|lighter|\d{3})$/i],
        "font-style": [/^(normal|italic|oblique)$/i],
        "text-decoration": [/^(none|underline|line-through)$/i],
        padding: [/^[\d\s.%a-z]+$/i],
        margin: [/^[\d\s.%a-z-]+$/i],
        border: [/^[\w\s#%().,-]+$/i],
        width: [/^(\d+(px|%|em|rem)|auto)$/i],
        "max-width": [/^(\d+(px|%|em|rem)|none)$/i],
      },
    },
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: {
          ...attribs,
          target: "_blank",
          rel: "noopener noreferrer",
        },
      }),
    },
  });
}

function flattenAddressObjects(
  input?: AddressObject | AddressObject[] | null
): EmailAddressEntry[] {
  if (!input) return [];
  const objs = Array.isArray(input) ? input : [input];
  const out: EmailAddressEntry[] = [];
  const seen = new Set<string>();

  const pushEntry = (addr: EmailAddress) => {
    if (addr.group && addr.group.length > 0) {
      addr.group.forEach(pushEntry);
      return;
    }
    const cleanAddr = sanitizeEmailHeader(addr.address || "").toLowerCase();
    const cleanName = sanitizeEmailHeader(addr.name || "");
    if (!cleanAddr) return;
    if (seen.has(cleanAddr)) return;
    seen.add(cleanAddr);
    out.push({ name: cleanName, address: cleanAddr });
  };

  for (const obj of objs) {
    if (Array.isArray(obj?.value)) {
      obj.value.forEach(pushEntry);
    }
  }
  return out;
}

function extractDeliveredToHeader(parsed: ParsedMail): string | null {
  const delivered = parsed.headers.get("delivered-to") || parsed.headers.get("x-original-to");
  if (!delivered) return null;
  if (typeof delivered === "string") {
    return sanitizeEmailHeader(delivered).slice(0, 254) || null;
  }
  if (Array.isArray(delivered) && delivered.length > 0) {
    return sanitizeEmailHeader(String(delivered[0])).slice(0, 254) || null;
  }
  if (typeof delivered === "object" && "text" in delivered && typeof delivered.text === "string") {
    return sanitizeEmailHeader(delivered.text).slice(0, 254) || null;
  }
  return null;
}

function makeSnippet(textBody: string | null, htmlBody: string | null): string {
  const source =
    (textBody && textBody.trim()) ||
    (htmlBody ? htmlBody.replace(/<[^>]+>/g, " ") : "") ||
    "";
  const collapsed = source.replace(/\s+/g, " ").trim();
  if (collapsed.length <= 220) return collapsed;
  return `${collapsed.slice(0, 217)}...`;
}

function createImapClient(params: {
  imapHost: string;
  imapPort: number;
  imapEncryption: EmailInboxEncryptionMode;
  imapRejectUnauthorized: boolean;
  username: string;
  password: string;
}): ImapFlow {
  const host = params.imapHost.trim();
  if (!host) {
    throw new Error("Host server IMAP wajib diisi.");
  }
  if (isRestrictedNetworkTarget(host)) {
    throw new Error(
      "Host IMAP ditolak demi keamanan (alamat loopback/metadata/internal terlarang)."
    );
  }

  return new ImapFlow({
    host,
    port: params.imapPort,
    secure: params.imapEncryption === "ssl",
    doSTARTTLS:
      params.imapEncryption === "tls"
        ? true
        : params.imapEncryption === "none"
          ? false
          : undefined,
    auth: {
      user: params.username,
      pass: params.password,
    },
    tls: {
      rejectUnauthorized: params.imapRejectUnauthorized,
    },
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 15_000,
    greetingTimeout: 12_000,
    socketTimeout: 35_000,
  });
}

export function serializeInboxAccountSafe(
  acc: any,
  counts?: { storedCount?: number; unreadCount?: number }
): EmailInboxAccountPublic {
  const hasPassword = Boolean(acc.password_enc);
  return {
    id: acc.id,
    label: acc.label,
    emailAddress: acc.email_address,
    ownerName: acc.owner_name || "",
    providerPreset: (acc.provider_preset || "custom") as EmailInboxProviderPreset,
    imapHost: acc.imap_host,
    imapPort: acc.imap_port,
    imapEncryption: normalizeImapEncryption(acc.imap_encryption, acc.imap_port),
    imapRejectUnauthorized: acc.imap_reject_unauthorized !== false,
    username: acc.username,
    hasPassword,
    passwordMasked: hasPassword ? maskSecret(acc.password_enc) : "",
    folderName: acc.folder_name || "INBOX",
    colorTag: normalizeAccountColorTag(acc.color_tag),
    isActive: acc.is_active !== false,
    autoSyncEnabled: acc.auto_sync_enabled !== false,
    syncIntervalMinutes: acc.sync_interval_minutes ?? 5,
    initialFetchLimit: acc.initial_fetch_limit ?? 50,
    lastUid: Number(acc.last_uid || 0),
    lastSyncAt: acc.last_sync_at ? new Date(acc.last_sync_at).toISOString() : null,
    lastSyncStatus: (acc.last_sync_status || "IDLE") as EmailInboxAccountPublic["lastSyncStatus"],
    lastSyncError: acc.last_sync_error || null,
    totalSynced: acc.total_synced ?? 0,
    storedCount: counts?.storedCount ?? acc._count?.messages ?? 0,
    unreadCount: counts?.unreadCount ?? 0,
    createdBy: acc.created_by || null,
    createdAt: new Date(acc.created_at).toISOString(),
    updatedAt: new Date(acc.updated_at).toISOString(),
  };
}

export function serializeReceivedEmailSummary(row: any): ReceivedEmailSummary {
  const acc = row.account || {};
  const toAddresses = parseAddressEntriesJson(row.to_addresses);
  const ccAddresses = parseAddressEntriesJson(row.cc_addresses);
  return {
    id: row.id,
    accountId: row.account_id,
    account: {
      id: acc.id || row.account_id,
      label: acc.label || acc.email_address || "-",
      emailAddress: acc.email_address || "",
      ownerName: acc.owner_name || "",
      colorTag: normalizeAccountColorTag(acc.color_tag),
    },
    imapUid: Number(row.imap_uid || 0),
    folderName: row.folder_name || "INBOX",
    subject: row.subject || "(Tanpa Subjek)",
    fromName: row.from_name || row.from_email || "",
    fromEmail: row.from_email || "",
    fromRaw: row.from_raw || row.from_email || "",
    toAddresses,
    ccAddresses,
    deliveredTo: row.delivered_to || null,
    recipientSummary:
      row.recipient_summary ||
      buildRecipientSummaryText(toAddresses, ccAddresses, row.delivered_to, acc.email_address),
    snippet: row.snippet || "",
    attachmentCount: row.attachment_count ?? 0,
    hasAttachments: Boolean(row.has_attachments),
    isRead: Boolean(row.is_read),
    isStarred: Boolean(row.is_starred),
    receivedAt: new Date(row.received_at).toISOString(),
    syncedAt: new Date(row.synced_at).toISOString(),
  };
}

export interface SaveEmailAccountInput {
  label: string;
  emailAddress: string;
  ownerName?: string | null;
  providerPreset?: EmailInboxProviderPreset;
  imapHost: string;
  imapPort?: number | string;
  imapEncryption?: EmailInboxEncryptionMode;
  imapRejectUnauthorized?: boolean;
  username: string;
  password?: string;
  folderName?: string;
  colorTag?: EmailAccountColorTag;
  isActive?: boolean;
  autoSyncEnabled?: boolean;
  syncIntervalMinutes?: number | string;
  initialFetchLimit?: number | string;
}

export async function testImapConnectionConfig(params: {
  imapHost: string;
  imapPort?: number | string;
  imapEncryption?: EmailInboxEncryptionMode;
  imapRejectUnauthorized?: boolean;
  username: string;
  password?: string;
  existingAccountId?: string;
  folderName?: string;
}): Promise<{
  ok: true;
  folderName: string;
  totalMessages: number;
  uidNext: number | null;
}> {
  const enc = normalizeImapEncryption(params.imapEncryption, Number(params.imapPort));
  const port = normalizeImapPort(params.imapPort, enc);
  const host = sanitizeEmailHeader(params.imapHost || "");
  const username = sanitizeEmailHeader(params.username || "");
  const folder = sanitizeEmailHeader(params.folderName || "INBOX") || "INBOX";

  let password =
    typeof params.password === "string" && !isPlaceholderMask(params.password)
      ? params.password
      : "";

  if (!password && params.existingAccountId) {
    const existing = await prisma.emailInboxAccount.findUnique({
      where: { id: params.existingAccountId },
      select: { password_enc: true },
    });
    password = decryptSecret(existing?.password_enc) || "";
  }

  if (!host || !username || !password) {
    throw new Error("Host IMAP, Username, dan Password wajib diisi untuk tes koneksi.");
  }

  const client = createImapClient({
    imapHost: host,
    imapPort: port,
    imapEncryption: enc,
    imapRejectUnauthorized: params.imapRejectUnauthorized !== false,
    username,
    password,
  });

  try {
    await client.connect();
    const lock = await client.getMailboxLock(folder);
    try {
      const mbox = client.mailbox;
      return {
        ok: true,
        folderName: folder,
        totalMessages: mbox ? mbox.exists : 0,
        uidNext: mbox && mbox.uidNext !== undefined ? Number(mbox.uidNext) : null,
      };
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => client.close());
  }
}

export async function listEmailInboxAccounts(): Promise<EmailInboxAccountPublic[]> {
  const [accounts, totalCounts, unreadCounts] = await Promise.all([
    prisma.emailInboxAccount.findMany({
      orderBy: [{ label: "asc" }, { created_at: "asc" }],
    }),
    prisma.receivedEmail.groupBy({
      by: ["account_id"],
      _count: { _all: true },
    }),
    prisma.receivedEmail.groupBy({
      by: ["account_id"],
      where: { is_read: false },
      _count: { _all: true },
    }),
  ]);

  const totalMap = new Map(totalCounts.map((r) => [r.account_id, r._count._all]));
  const unreadMap = new Map(unreadCounts.map((r) => [r.account_id, r._count._all]));

  return accounts.map((acc) =>
    serializeInboxAccountSafe(acc, {
      storedCount: totalMap.get(acc.id) ?? 0,
      unreadCount: unreadMap.get(acc.id) ?? 0,
    })
  );
}

export async function createEmailInboxAccount(
  input: SaveEmailAccountInput,
  actorName?: string | null
): Promise<EmailInboxAccountPublic> {
  const label = sanitizeEmailHeader(input.label || "");
  const emailAddress = sanitizeEmailHeader(input.emailAddress || "").toLowerCase();
  const ownerName = sanitizeEmailHeader(input.ownerName || "") || null;
  const enc = normalizeImapEncryption(input.imapEncryption, Number(input.imapPort));
  const port = normalizeImapPort(input.imapPort, enc);
  const imapHost = sanitizeEmailHeader(input.imapHost || "");
  const username = sanitizeEmailHeader(input.username || "") || emailAddress;
  const folderName = sanitizeEmailHeader(input.folderName || "INBOX") || "INBOX";

  if (!label) throw new Error("Label akun email wajib diisi.");
  if (!isValidEmailAddress(emailAddress)) {
    throw new Error("Format alamat email penerima tidak valid.");
  }
  if (!imapHost) throw new Error("Host server IMAP wajib diisi.");
  if (isRestrictedNetworkTarget(imapHost)) {
    throw new Error("Host IMAP ditolak demi keamanan (alamat internal/loopback terlarang).");
  }
  if (!username) throw new Error("Username login IMAP wajib diisi.");

  const rawPass = typeof input.password === "string" ? input.password : "";
  if (!rawPass.trim() || isPlaceholderMask(rawPass)) {
    throw new Error("Password / App Password email wajib diisi.");
  }
  const encryptedPass = encryptSecret(rawPass);
  if (!encryptedPass) {
    throw new Error("Gagal mengenkripsi password akun email.");
  }

  const syncIntervalMinutes = Math.max(
    1,
    Math.min(1440, parseInt(String(input.syncIntervalMinutes ?? 5), 10) || 5)
  );
  const initialFetchLimit = Math.max(
    10,
    Math.min(200, parseInt(String(input.initialFetchLimit ?? 50), 10) || 50)
  );

  const created = await prisma.emailInboxAccount.create({
    data: {
      label,
      email_address: emailAddress,
      owner_name: ownerName,
      provider_preset: input.providerPreset || "custom",
      imap_host: imapHost,
      imap_port: port,
      imap_encryption: enc,
      imap_reject_unauthorized: input.imapRejectUnauthorized !== false,
      username,
      password_enc: encryptedPass,
      folder_name: folderName,
      color_tag: normalizeAccountColorTag(input.colorTag),
      is_active: input.isActive !== false,
      auto_sync_enabled: input.autoSyncEnabled !== false,
      sync_interval_minutes: syncIntervalMinutes,
      initial_fetch_limit: initialFetchLimit,
      created_by: actorName || null,
    },
  });

  return serializeInboxAccountSafe(created, { storedCount: 0, unreadCount: 0 });
}

export async function updateEmailInboxAccount(
  id: string,
  input: Partial<SaveEmailAccountInput>
): Promise<EmailInboxAccountPublic> {
  const existing = await prisma.emailInboxAccount.findUnique({ where: { id } });
  if (!existing) {
    throw new Error("Akun email tidak ditemukan.");
  }

  const label =
    input.label !== undefined ? sanitizeEmailHeader(input.label) : existing.label;
  const emailAddress =
    input.emailAddress !== undefined
      ? sanitizeEmailHeader(input.emailAddress).toLowerCase()
      : existing.email_address;
  const ownerName =
    input.ownerName !== undefined
      ? sanitizeEmailHeader(input.ownerName || "") || null
      : existing.owner_name;
  const enc = normalizeImapEncryption(
    input.imapEncryption ?? existing.imap_encryption,
    Number(input.imapPort ?? existing.imap_port)
  );
  const port = normalizeImapPort(input.imapPort ?? existing.imap_port, enc);
  const imapHost =
    input.imapHost !== undefined
      ? sanitizeEmailHeader(input.imapHost)
      : existing.imap_host;
  const username =
    input.username !== undefined
      ? sanitizeEmailHeader(input.username)
      : existing.username;
  const folderName =
    input.folderName !== undefined
      ? sanitizeEmailHeader(input.folderName || "INBOX") || "INBOX"
      : existing.folder_name;

  if (!label) throw new Error("Label akun email tidak boleh kosong.");
  if (!isValidEmailAddress(emailAddress)) {
    throw new Error("Format alamat email tidak valid.");
  }
  if (!imapHost || isRestrictedNetworkTarget(imapHost)) {
    throw new Error("Host IMAP tidak valid atau termasuk target jaringan terlarang.");
  }
  if (!username) throw new Error("Username login IMAP tidak boleh kosong.");

  let nextPassEnc = existing.password_enc;
  if (
    typeof input.password === "string" &&
    input.password.trim() !== "" &&
    !isPlaceholderMask(input.password)
  ) {
    const encrypted = encryptSecret(input.password);
    if (encrypted) nextPassEnc = encrypted;
  }

  const folderChanged = folderName !== existing.folder_name;
  const serverChanged = imapHost !== existing.imap_host || username !== existing.username;

  const updated = await prisma.emailInboxAccount.update({
    where: { id },
    data: {
      label,
      email_address: emailAddress,
      owner_name: ownerName,
      provider_preset: input.providerPreset ?? existing.provider_preset,
      imap_host: imapHost,
      imap_port: port,
      imap_encryption: enc,
      imap_reject_unauthorized:
        input.imapRejectUnauthorized !== undefined
          ? Boolean(input.imapRejectUnauthorized)
          : existing.imap_reject_unauthorized,
      username,
      password_enc: nextPassEnc,
      folder_name: folderName,
      color_tag:
        input.colorTag !== undefined
          ? normalizeAccountColorTag(input.colorTag)
          : existing.color_tag,
      is_active:
        input.isActive !== undefined ? Boolean(input.isActive) : existing.is_active,
      auto_sync_enabled:
        input.autoSyncEnabled !== undefined
          ? Boolean(input.autoSyncEnabled)
          : existing.auto_sync_enabled,
      sync_interval_minutes:
        input.syncIntervalMinutes !== undefined
          ? Math.max(1, Math.min(1440, parseInt(String(input.syncIntervalMinutes), 10) || 5))
          : existing.sync_interval_minutes,
      initial_fetch_limit:
        input.initialFetchLimit !== undefined
          ? Math.max(10, Math.min(200, parseInt(String(input.initialFetchLimit), 10) || 50))
          : existing.initial_fetch_limit,
      ...(folderChanged || serverChanged
        ? { last_uid: BigInt(0), last_uid_validity: null }
        : {}),
    },
  });

  const [storedCount, unreadCount] = await Promise.all([
    prisma.receivedEmail.count({ where: { account_id: id } }),
    prisma.receivedEmail.count({ where: { account_id: id, is_read: false } }),
  ]);

  return serializeInboxAccountSafe(updated, { storedCount, unreadCount });
}

interface RawFetchedImapMessage {
  uid: number;
  seenOnServer: boolean;
  flaggedOnServer: boolean;
  internalDate: Date;
  source: Buffer;
}

export async function syncEmailInboxAccount(
  accountId: string,
  options?: { mode?: "incremental" | "recent"; limit?: number }
): Promise<{
  accountId: string;
  label: string;
  emailAddress: string;
  success: boolean;
  fetched: number;
  inserted: number;
  error?: string;
}> {
  const account = await prisma.emailInboxAccount.findUnique({ where: { id: accountId } });
  if (!account) {
    return {
      accountId,
      label: "-",
      emailAddress: "-",
      success: false,
      fetched: 0,
      inserted: 0,
      error: "Akun email tidak ditemukan.",
    };
  }

  if (syncLocks.has(accountId)) {
    return {
      accountId,
      label: account.label,
      emailAddress: account.email_address,
      success: false,
      fetched: 0,
      inserted: 0,
      error: "Sinkronisasi untuk akun ini sedang berjalan.",
    };
  }

  syncLocks.add(accountId);
  const folderName = account.folder_name || "INBOX";

  try {
    await prisma.emailInboxAccount.update({
      where: { id: accountId },
      data: { last_sync_status: "SYNCING", last_sync_error: null },
    });

    const password = decryptSecret(account.password_enc);
    if (!password) {
      throw new Error("Kredensial password akun email tidak dapat didekripsi. Silakan simpan ulang password.");
    }

    const client = createImapClient({
      imapHost: account.imap_host,
      imapPort: account.imap_port,
      imapEncryption: normalizeImapEncryption(account.imap_encryption, account.imap_port),
      imapRejectUnauthorized: account.imap_reject_unauthorized !== false,
      username: account.username,
      password,
    });

    const rawMessages: RawFetchedImapMessage[] = [];
    let currentUidValidity = BigInt(0);
    let highestSeenUid = account.last_uid;

    try {
      await client.connect();
      const lock = await client.getMailboxLock(folderName);
      try {
        const mbox = client.mailbox;
        if (!mbox || mbox.exists === 0) {
          await prisma.emailInboxAccount.update({
            where: { id: accountId },
            data: {
              last_sync_at: new Date(),
              last_sync_status: "SUCCESS",
              last_sync_error: null,
            },
          });
          return {
            accountId,
            label: account.label,
            emailAddress: account.email_address,
            success: true,
            fetched: 0,
            inserted: 0,
          };
        }

        currentUidValidity = mbox.uidValidity ? BigInt(mbox.uidValidity) : BigInt(0);
        const uidValidityChanged =
          account.last_uid_validity !== null &&
          currentUidValidity !== BigInt(0) &&
          account.last_uid_validity !== currentUidValidity;

        const useRecentMode =
          options?.mode === "recent" ||
          account.last_uid <= BigInt(0) ||
          uidValidityChanged;

        if (uidValidityChanged) {
          highestSeenUid = BigInt(0);
        }

        if (useRecentMode) {
          const totalExists = mbox.exists;
          const fetchLimit = Math.max(
            1,
            Math.min(200, options?.limit ?? account.initial_fetch_limit ?? 50)
          );
          const startSeq = Math.max(1, totalExists - fetchLimit + 1);
          const seqRange = `${startSeq}:${totalExists}`;

          for await (const msg of client.fetch(seqRange, {
            uid: true,
            flags: true,
            internalDate: true,
            source: true,
          })) {
            if (!msg.source || !msg.uid) continue;
            rawMessages.push({
              uid: msg.uid,
              seenOnServer: Boolean(msg.flags?.has("\\Seen")),
              flaggedOnServer: Boolean(msg.flags?.has("\\Flagged")),
              internalDate: msg.internalDate ? new Date(msg.internalDate) : new Date(),
              source: msg.source,
            });
          }
        } else {
          const serverUidNext = mbox.uidNext ? BigInt(mbox.uidNext) : null;
          if (!serverUidNext || serverUidNext > account.last_uid + BigInt(1)) {
            const minUidToFetch = account.last_uid + BigInt(1);
            const candidateUids: number[] = [];

            for await (const meta of client.fetch(
              `${minUidToFetch.toString()}:*`,
              { uid: true },
              { uid: true }
            )) {
              if (meta.uid && BigInt(meta.uid) > account.last_uid) {
                candidateUids.push(meta.uid);
              }
            }

            candidateUids.sort((a, b) => a - b);
            const sliceUids = candidateUids.slice(0, MAX_MESSAGES_PER_INCREMENTAL_SYNC);

            if (sliceUids.length > 0) {
              for await (const msg of client.fetch(
                sliceUids,
                { uid: true, flags: true, internalDate: true, source: true },
                { uid: true }
              )) {
                if (!msg.source || !msg.uid) continue;
                if (BigInt(msg.uid) <= account.last_uid) continue;
                rawMessages.push({
                  uid: msg.uid,
                  seenOnServer: Boolean(msg.flags?.has("\\Seen")),
                  flaggedOnServer: Boolean(msg.flags?.has("\\Flagged")),
                  internalDate: msg.internalDate ? new Date(msg.internalDate) : new Date(),
                  source: msg.source,
                });
              }
            }
          }
        }
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => client.close());
    }

    let inserted = 0;

    for (const rawMsg of rawMessages) {
      const uidBig = BigInt(rawMsg.uid);
      if (uidBig > highestSeenUid) highestSeenUid = uidBig;

      const parsed = await simpleParser(rawMsg.source, {
        maxHtmlLengthToParse: 500_000,
      });

      const fromList = flattenAddressObjects(parsed.from);
      const primaryFrom = fromList[0] || {
        name: "",
        address: sanitizeEmailHeader(parsed.from?.text || "").toLowerCase() || "(tidak diketahui)",
      };
      const fromEmail = primaryFrom.address || "(tidak diketahui)";
      const fromName = primaryFrom.name || fromEmail;
      const fromRaw = sanitizeEmailHeader(parsed.from?.text || "") || fromEmail;

      const toList = flattenAddressObjects(parsed.to);
      const ccList = flattenAddressObjects(parsed.cc);
      const replyToList = flattenAddressObjects(parsed.replyTo);
      const deliveredTo = extractDeliveredToHeader(parsed);
      const recipientSummary = buildRecipientSummaryText(
        toList,
        ccList,
        deliveredTo,
        account.email_address
      );

      const textBody =
        typeof parsed.text === "string" && parsed.text.length > 0
          ? parsed.text.slice(0, MAX_STORED_TEXT_CHARS)
          : null;
      const htmlBodySafe =
        typeof parsed.html === "string" && parsed.html.length > 0
          ? sanitizeIncomingEmailHtml(parsed.html)
          : null;
      const snippet = makeSnippet(textBody, htmlBodySafe);

      const subject =
        sanitizeEmailHeader(parsed.subject || "") || "(Tanpa Subjek)";
      const receivedAt =
        parsed.date instanceof Date && !Number.isNaN(parsed.date.getTime())
          ? parsed.date
          : rawMsg.internalDate;

      const parsedAttachments = Array.isArray(parsed.attachments)
        ? parsed.attachments
        : [];

      const existsAlready = await prisma.receivedEmail.findUnique({
        where: {
          account_id_folder_name_uid_validity_imap_uid: {
            account_id: accountId,
            folder_name: folderName,
            uid_validity: currentUidValidity,
            imap_uid: uidBig,
          },
        },
        select: { id: true },
      });

      if (existsAlready) {
        continue;
      }

      await prisma.receivedEmail.create({
        data: {
          account_id: accountId,
          imap_uid: uidBig,
          uid_validity: currentUidValidity,
          folder_name: folderName,
          message_id_header: parsed.messageId
            ? sanitizeEmailHeader(parsed.messageId).slice(0, 320)
            : null,
          in_reply_to:
            typeof parsed.inReplyTo === "string"
              ? sanitizeEmailHeader(parsed.inReplyTo).slice(0, 320)
              : null,
          subject: subject.slice(0, 500),
          from_name: fromName.slice(0, 254),
          from_email: fromEmail.slice(0, 254),
          from_raw: fromRaw.slice(0, 500),
          to_addresses: JSON.stringify(toList),
          cc_addresses: JSON.stringify(ccList),
          reply_to_addresses: JSON.stringify(replyToList),
          delivered_to: deliveredTo,
          recipient_summary: recipientSummary.slice(0, 2000),
          snippet,
          text_body: textBody,
          html_body_safe: htmlBodySafe,
          attachment_count: parsedAttachments.length,
          has_attachments: parsedAttachments.length > 0,
          is_read: rawMsg.seenOnServer,
          is_starred: rawMsg.flaggedOnServer,
          received_at: receivedAt,
          attachments:
            parsedAttachments.length > 0
              ? {
                  create: parsedAttachments.map((att) => {
                    const buf = Buffer.isBuffer(att.content)
                      ? att.content
                      : Buffer.from(att.content || "");
                    const tooLarge = buf.byteLength > MAX_STORED_ATTACHMENT_BYTES;
                    return {
                      filename: sanitizeAttachmentFilename(att.filename),
                      content_type: sanitizeEmailHeader(
                        att.contentType || "application/octet-stream"
                      ).slice(0, 120),
                      size_bytes: buf.byteLength,
                      content_id: att.contentId
                        ? sanitizeEmailHeader(att.contentId).slice(0, 255)
                        : null,
                      content_disposition: att.contentDisposition
                        ? sanitizeEmailHeader(att.contentDisposition).slice(0, 60)
                        : null,
                      content_bytes: tooLarge ? null : buf,
                      storage_omitted: tooLarge,
                    };
                  }),
                }
              : undefined,
        },
      });
      inserted += 1;
    }

    await prisma.emailInboxAccount.update({
      where: { id: accountId },
      data: {
        last_uid: highestSeenUid,
        last_uid_validity: currentUidValidity,
        last_sync_at: new Date(),
        last_sync_status: "SUCCESS",
        last_sync_error: null,
        total_synced: { increment: inserted },
      },
    });

    return {
      accountId,
      label: account.label,
      emailAddress: account.email_address,
      success: true,
      fetched: rawMessages.length,
      inserted,
    };
  } catch (err: any) {
    const errMsg = err instanceof Error ? err.message : "Gagal sinkronisasi IMAP.";
    await prisma.emailInboxAccount
      .update({
        where: { id: accountId },
        data: {
          last_sync_at: new Date(),
          last_sync_status: "FAILED",
          last_sync_error: errMsg.slice(0, 1000),
        },
      })
      .catch(() => {});

    return {
      accountId,
      label: account.label,
      emailAddress: account.email_address,
      success: false,
      fetched: 0,
      inserted: 0,
      error: errMsg,
    };
  } finally {
    syncLocks.delete(accountId);
  }
}

export async function syncAllActiveEmailAccounts(onlyDueAutoSync = false) {
  const now = Date.now();
  const accounts = await prisma.emailInboxAccount.findMany({
    where: {
      is_active: true,
      ...(onlyDueAutoSync ? { auto_sync_enabled: true } : {}),
    },
    orderBy: { label: "asc" },
  });

  const targetAccounts = onlyDueAutoSync
    ? accounts.filter((acc) => {
        if (!acc.last_sync_at) return true;
        const elapsedMs = now - new Date(acc.last_sync_at).getTime();
        const intervalMs = Math.max(1, acc.sync_interval_minutes || 5) * 60 * 1000;
        return elapsedMs >= intervalMs;
      })
    : accounts;

  const results = [];
  for (const acc of targetAccounts) {
    results.push(await syncEmailInboxAccount(acc.id));
  }

  return {
    checked: targetAccounts.length,
    succeeded: results.filter((r) => r.success).length,
    failed: results.filter((r) => !r.success).length,
    totalInserted: results.reduce((sum, r) => sum + r.inserted, 0),
    results,
  };
}

let isInboxTickRunning = false;
export function ensureEmailInboxSchedulerStarted(intervalSec = 60) {
  if (typeof window !== "undefined") return;
  if (globalInboxRef.__actisEmailInboxSchedulerStarted) return;
  globalInboxRef.__actisEmailInboxSchedulerStarted = true;

  const runTick = async () => {
    if (isInboxTickRunning) return;
    isInboxTickRunning = true;
    try {
      await syncAllActiveEmailAccounts(true);
    } catch (err) {
      console.error("Email inbox auto-sync tick error:", err);
    } finally {
      isInboxTickRunning = false;
    }
  };

  setInterval(runTick, intervalSec * 1000);
}

export interface ListCentralizedEmailsParams {
  accountId?: string;
  sender?: string;
  readFilter?: "ALL" | "UNREAD" | "READ" | "STARRED" | "HAS_ATTACHMENT";
  search?: string;
  limit?: number;
  offset?: number;
}

export async function queryCentralizedEmails(params: ListCentralizedEmailsParams) {
  ensureEmailInboxSchedulerStarted(60);

  const limit = Math.min(200, Math.max(10, params.limit || 80));
  const offset = Math.max(0, params.offset || 0);
  const where: any = {};

  if (params.accountId && params.accountId !== "ALL") {
    where.account_id = params.accountId;
  }
  if (params.sender && params.sender !== "ALL") {
    where.from_email = { equals: params.sender.trim().toLowerCase(), mode: "insensitive" };
  }
  if (params.readFilter === "UNREAD") where.is_read = false;
  else if (params.readFilter === "READ") where.is_read = true;
  else if (params.readFilter === "STARRED") where.is_starred = true;
  else if (params.readFilter === "HAS_ATTACHMENT") where.has_attachments = true;

  const search = (params.search || "").trim();
  if (search) {
    where.OR = [
      { subject: { contains: search, mode: "insensitive" } },
      { from_email: { contains: search, mode: "insensitive" } },
      { from_name: { contains: search, mode: "insensitive" } },
      { recipient_summary: { contains: search, mode: "insensitive" } },
      { delivered_to: { contains: search, mode: "insensitive" } },
      { snippet: { contains: search, mode: "insensitive" } },
      { account: { label: { contains: search, mode: "insensitive" } } },
      { account: { email_address: { contains: search, mode: "insensitive" } } },
      { account: { owner_name: { contains: search, mode: "insensitive" } } },
    ];
  }

  const [
    accounts,
    rows,
    filteredTotal,
    overallTotal,
    overallUnread,
    senderDistinctRows,
    senderGroupRaw,
  ] = await Promise.all([
    listEmailInboxAccounts(),
    prisma.receivedEmail.findMany({
      where,
      orderBy: [{ received_at: "desc" }, { imap_uid: "desc" }],
      skip: offset,
      take: limit,
      include: {
        account: {
          select: {
            id: true,
            label: true,
            email_address: true,
            owner_name: true,
            color_tag: true,
          },
        },
      },
    }),
    prisma.receivedEmail.count({ where }),
    prisma.receivedEmail.count(),
    prisma.receivedEmail.count({ where: { is_read: false } }),
    prisma.receivedEmail.findMany({
      distinct: ["from_email"],
      select: { from_email: true },
    }),
    prisma.receivedEmail.groupBy({
      by: ["from_email", "account_id"],
      _count: { _all: true },
      _max: { received_at: true },
      orderBy: { _max: { received_at: "desc" } },
      take: 200,
    }),
  ]);

  const accountLookup = new Map(accounts.map((a) => [a.id, a]));
  const senderLookupMap = new Map<
    string,
    {
      fromEmail: string;
      count: number;
      latestAt: string;
      recipientAccountLabels: string[];
    }
  >();

  for (const grp of senderGroupRaw) {
    const emailKey = grp.from_email;
    const acc = accountLookup.get(grp.account_id);
    const accDisplay = acc ? `${acc.label} (${acc.emailAddress})` : grp.account_id;
    const latestIso = grp._max.received_at
      ? new Date(grp._max.received_at).toISOString()
      : new Date().toISOString();

    const cur = senderLookupMap.get(emailKey);
    if (cur) {
      cur.count += grp._count._all;
      if (latestIso > cur.latestAt) cur.latestAt = latestIso;
      if (!cur.recipientAccountLabels.includes(accDisplay)) {
        cur.recipientAccountLabels.push(accDisplay);
      }
    } else {
      senderLookupMap.set(emailKey, {
        fromEmail: emailKey,
        count: grp._count._all,
        latestAt: latestIso,
        recipientAccountLabels: [accDisplay],
      });
    }
  }

  return {
    accounts,
    messages: rows.map(serializeReceivedEmailSummary),
    filteredTotal,
    summary: {
      totalAccounts: accounts.length,
      activeAccounts: accounts.filter((a) => a.isActive).length,
      failedAccounts: accounts.filter((a) => a.lastSyncStatus === "FAILED").length,
      totalMessages: overallTotal,
      unreadCount: overallUnread,
      uniqueSenders: senderDistinctRows.length,
    },
    senderDirectory: Array.from(senderLookupMap.values()).sort((a, b) =>
      b.latestAt > a.latestAt ? 1 : -1
    ),
  };
}

export async function getReceivedEmailDetailById(
  id: string
): Promise<ReceivedEmailDetail | null> {
  const row = await prisma.receivedEmail.findUnique({
    where: { id },
    include: {
      account: {
        select: {
          id: true,
          label: true,
          email_address: true,
          owner_name: true,
          color_tag: true,
        },
      },
      attachments: {
        select: {
          id: true,
          filename: true,
          content_type: true,
          size_bytes: true,
          content_id: true,
          content_disposition: true,
          storage_omitted: true,
        },
      },
    },
  });

  if (!row) return null;

  const base = serializeReceivedEmailSummary(row);
  return {
    ...base,
    messageIdHeader: row.message_id_header || null,
    inReplyTo: row.in_reply_to || null,
    replyToAddresses: parseAddressEntriesJson(row.reply_to_addresses),
    textBody: row.text_body ?? null,
    htmlBodySafe: row.html_body_safe ?? null,
    readBy: row.read_by || null,
    readAt: row.read_at ? new Date(row.read_at).toISOString() : null,
    attachments: row.attachments.map((att) => ({
      id: att.id,
      filename: att.filename,
      contentType: att.content_type,
      sizeBytes: att.size_bytes,
      contentId: att.content_id || null,
      contentDisposition: att.content_disposition || null,
      storageOmitted: att.storage_omitted,
    })),
  };
}
