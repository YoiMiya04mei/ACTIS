import { prisma } from "@/lib/prisma";
import { getGDrivePublicConfig, uploadTextArtifactToGDrive } from "@/lib/gdriveSyncService";
import { parseAddressEntriesJson, formatEmailAddressDisplay } from "@/lib/emailInboxTypes";

export const EMAIL_ARCHIVE_GDRIVE_SETTING_KEY = "email_archive_gdrive_v1";

export interface EmailGDriveArchiveSettings {
  enabled: boolean;
  autoSyncInbox: boolean;
  autoSyncSent: boolean;
  folderId: string;
  rootFolderName: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

export const DEFAULT_EMAIL_GDRIVE_SETTINGS: EmailGDriveArchiveSettings = {
  enabled: true,
  autoSyncInbox: true,
  autoSyncSent: true,
  folderId: "",
  rootFolderName: "ACTIS-Email-Archive",
  updatedAt: null,
  updatedBy: null,
};

export async function getEmailGDriveSettings(): Promise<EmailGDriveArchiveSettings> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: EMAIL_ARCHIVE_GDRIVE_SETTING_KEY },
  });

  if (!row?.value) {
    return { ...DEFAULT_EMAIL_GDRIVE_SETTINGS };
  }

  try {
    const parsed = JSON.parse(row.value) as Partial<EmailGDriveArchiveSettings>;
    return {
      enabled: parsed.enabled !== false,
      autoSyncInbox: parsed.autoSyncInbox !== false,
      autoSyncSent: parsed.autoSyncSent !== false,
      folderId: typeof parsed.folderId === "string" ? parsed.folderId.trim() : "",
      rootFolderName:
        typeof parsed.rootFolderName === "string" && parsed.rootFolderName.trim()
          ? parsed.rootFolderName.trim().slice(0, 80)
          : "ACTIS-Email-Archive",
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : row.updated_at.toISOString(),
      updatedBy: typeof parsed.updatedBy === "string" ? parsed.updatedBy : null,
    };
  } catch {
    return { ...DEFAULT_EMAIL_GDRIVE_SETTINGS };
  }
}

export async function saveEmailGDriveSettings(
  input: Partial<EmailGDriveArchiveSettings>,
  actorName?: string | null
): Promise<EmailGDriveArchiveSettings> {
  const prev = await getEmailGDriveSettings();
  const next: EmailGDriveArchiveSettings = {
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : prev.enabled,
    autoSyncInbox:
      input.autoSyncInbox !== undefined ? Boolean(input.autoSyncInbox) : prev.autoSyncInbox,
    autoSyncSent:
      input.autoSyncSent !== undefined ? Boolean(input.autoSyncSent) : prev.autoSyncSent,
    folderId:
      input.folderId !== undefined ? String(input.folderId).trim() : prev.folderId,
    rootFolderName:
      input.rootFolderName !== undefined && String(input.rootFolderName).trim()
        ? String(input.rootFolderName).trim().slice(0, 80)
        : prev.rootFolderName,
    updatedAt: new Date().toISOString(),
    updatedBy: actorName || "Administrator",
  };

  await prisma.systemSetting.upsert({
    where: { key: EMAIL_ARCHIVE_GDRIVE_SETTING_KEY },
    update: { value: JSON.stringify(next) },
    create: { key: EMAIL_ARCHIVE_GDRIVE_SETTING_KEY, value: JSON.stringify(next) },
  });

  return next;
}

export function buildEmailArchiveFilename(
  direction: "INBOX" | "SENT",
  timestamp: Date,
  subject: string,
  shortId: string
): string {
  const wibMs = timestamp.getTime() + 7 * 60 * 60 * 1000;
  const wibDate = new Date(wibMs);
  const stamp = wibDate.toISOString().slice(0, 16).replace("T", "_").replace(":", "-");
  const slug = (subject || "tanpa-subjek")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "email";
  const tail = shortId.slice(0, 8);
  return `${stamp}_${direction}_${slug}_${tail}.txt`;
}

export function formatReceivedEmailForGDrive(row: any): string {
  const toList = parseAddressEntriesJson(row.to_addresses);
  const ccList = parseAddressEntriesJson(row.cc_addresses);
  const acc = row.account || {};
  const atts = Array.isArray(row.attachments) ? row.attachments : [];

  const bodyText =
    row.text_body?.trim() ||
    (row.html_body_safe
      ? row.html_body_safe.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
      : "(Kosong)");

  const lines = [
    "============================================================",
    "ACTIS EMAIL ARCHIVE — KOTAK MASUK (INBOX)",
    "============================================================",
    `Tanggal Diterima : ${new Date(row.received_at).toISOString()}`,
    `Subjek           : ${row.subject || "(Tanpa Subjek)"}`,
    `Dari (Pengirim)  : ${row.from_raw || row.from_email}`,
    `Akun Penerima    : ${acc.label || "-"} <${acc.email_address || "-"}>${acc.owner_name ? ` (PIC: ${acc.owner_name})` : ""}`,
    `Kepada (To)      : ${toList.map(formatEmailAddressDisplay).join(", ") || acc.email_address || "-"}`,
    ...(ccList.length > 0 ? [`CC               : ${ccList.map(formatEmailAddressDisplay).join(", ")}`] : []),
    ...(row.delivered_to ? [`Delivered-To     : ${row.delivered_to}`] : []),
    ...(row.message_id_header ? [`Message-ID       : ${row.message_id_header}`] : []),
    `Folder IMAP      : ${row.folder_name || "INBOX"} (UID ${String(row.imap_uid || "")})`,
    `Status Baca      : ${row.is_read ? `Sudah Dibaca${row.read_by ? ` oleh ${row.read_by}` : ""}` : "Belum Dibaca"}`,
    `Lampiran (${atts.length}) : ${atts.length > 0 ? atts.map((a: any) => `${a.filename} (${a.size_bytes} B)`).join(", ") : "Tidak ada"}`,
    "------------------------------------------------------------",
    "",
    bodyText,
    "",
  ];
  return lines.join("\n");
}

export function formatSentEmailForGDrive(row: any): string {
  const atts: string[] = (() => {
    try {
      const parsed = JSON.parse(row.attachment_names || "[]");
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  })();

  const lines = [
    "============================================================",
    "ACTIS EMAIL ARCHIVE — EMAIL TERKIRIM (SENT)",
    "============================================================",
    `Tanggal Kirim    : ${new Date(row.sent_at).toISOString()}`,
    `Status Kirim     : ${row.status}${row.error_message ? ` (${row.error_message})` : ""}`,
    `Pengirim (Akun)  : ${row.sender_name} <${row.sender_email}>`,
    `Kepada (To)      : ${row.recipient_summary || row.to_addresses}`,
    ...(row.reply_to ? [`Reply-To         : ${row.reply_to}`] : []),
    `Kategori         : ${row.category || "compose"}${row.document_number ? ` | No Dokumen: ${row.document_number}` : ""}`,
    `Dikirim Oleh     : ${row.sent_by}`,
    `Subjek           : ${row.subject}`,
    ...(row.message_id ? [`Message-ID       : ${row.message_id}`] : []),
    `Lampiran (${atts.length}) : ${atts.length > 0 ? atts.join(", ") : "Tidak ada"}`,
    "------------------------------------------------------------",
    "",
    row.body_text || "(Kosong)",
    "",
  ];
  return lines.join("\n");
}

export async function syncReceivedEmailToGDrive(emailId: string) {
  const [settings, gdrivePublic, row] = await Promise.all([
    getEmailGDriveSettings(),
    getGDrivePublicConfig(),
    prisma.receivedEmail.findUnique({
      where: { id: emailId },
      include: {
        account: {
          select: {
            id: true,
            label: true,
            email_address: true,
            owner_name: true,
            gdrive_sync_enabled: true,
          },
        },
        attachments: {
          select: { filename: true, size_bytes: true },
        },
      },
    }),
  ]);

  if (!row) throw new Error("Email masuk tidak ditemukan.");

  if (!settings.enabled || !gdrivePublic.enabled || !row.account.gdrive_sync_enabled) {
    await prisma.receivedEmail.update({
      where: { id: emailId },
      data: { gdrive_status: "SKIPPED", gdrive_error: null },
    });
    return { status: "SKIPPED" as const };
  }

  const content = formatReceivedEmailForGDrive(row);
  const fileName = buildEmailArchiveFilename(
    "INBOX",
    new Date(row.received_at),
    row.subject,
    row.id
  );
  const accFolder = `${row.account.email_address || row.account.label}`;

  const uploadRes = await uploadTextArtifactToGDrive({
    subfolderParts: [settings.rootFolderName, accFolder, "Inbox"],
    fileName,
    content,
    folderIdOverride: settings.folderId || undefined,
    description: `ACTIS Inbox Archive | From: ${row.from_email} | Subj: ${row.subject}`,
  });

  await prisma.receivedEmail.update({
    where: { id: emailId },
    data: {
      gdrive_status: uploadRes.status,
      gdrive_file_id: uploadRes.fileId ?? row.gdrive_file_id,
      gdrive_file_url: uploadRes.fileUrl ?? row.gdrive_file_url,
      gdrive_synced_at: uploadRes.status === "SYNCED" ? new Date() : row.gdrive_synced_at,
      gdrive_error: uploadRes.status === "FAILED" ? uploadRes.error || "Sync GDrive gagal" : null,
    },
  });

  return uploadRes;
}

export async function syncSentEmailToGDrive(sentId: string) {
  const [settings, gdrivePublic, row] = await Promise.all([
    getEmailGDriveSettings(),
    getGDrivePublicConfig(),
    prisma.sentEmail.findUnique({
      where: { id: sentId },
    }),
  ]);

  if (!row) throw new Error("Riwayat email terkirim tidak ditemukan.");

  if (!settings.enabled || !gdrivePublic.enabled) {
    await prisma.sentEmail.update({
      where: { id: sentId },
      data: { gdrive_status: "SKIPPED", gdrive_error: null },
    });
    return { status: "SKIPPED" as const };
  }

  const content = formatSentEmailForGDrive(row);
  const fileName = buildEmailArchiveFilename(
    "SENT",
    new Date(row.sent_at),
    row.subject,
    row.id
  );
  const accFolder = row.sender_email || "Gateway-Global";

  const uploadRes = await uploadTextArtifactToGDrive({
    subfolderParts: [settings.rootFolderName, accFolder, "Sent"],
    fileName,
    content,
    folderIdOverride: settings.folderId || undefined,
    description: `ACTIS Sent Archive | To: ${row.recipient_summary} | Subj: ${row.subject}`,
  });

  await prisma.sentEmail.update({
    where: { id: sentId },
    data: {
      gdrive_status: uploadRes.status,
      gdrive_file_id: uploadRes.fileId ?? row.gdrive_file_id,
      gdrive_file_url: uploadRes.fileUrl ?? row.gdrive_file_url,
      gdrive_synced_at: uploadRes.status === "SYNCED" ? new Date() : row.gdrive_synced_at,
      gdrive_error: uploadRes.status === "FAILED" ? uploadRes.error || "Sync GDrive gagal" : null,
    },
  });

  return uploadRes;
}

export async function syncPendingEmailsToGDrive(maxPerBatch = 15) {
  const [settings, gdrivePublic] = await Promise.all([
    getEmailGDriveSettings(),
    getGDrivePublicConfig(),
  ]);

  if (!settings.enabled) {
    return {
      enabled: false,
      attempted: 0,
      synced: 0,
      failed: 0,
      error: "Arsip Email ke Google Drive sedang dinonaktifkan.",
    };
  }

  if (!gdrivePublic.is_configured) {
    return {
      enabled: settings.enabled,
      attempted: 0,
      synced: 0,
      failed: 0,
      error:
        "Koneksi Google Drive ACTIS belum aktif/terkonfigurasi. Aktifkan Google Drive terlebih dahulu.",
    };
  }

  const [pendingInbox, pendingSent] = await Promise.all([
    prisma.receivedEmail.findMany({
      where: {
        gdrive_status: { in: ["PENDING", "FAILED"] },
        account: { gdrive_sync_enabled: true },
      },
      orderBy: { received_at: "desc" },
      take: maxPerBatch,
      select: { id: true },
    }),
    prisma.sentEmail.findMany({
      where: {
        status: "SENT",
        gdrive_status: { in: ["PENDING", "FAILED"] },
      },
      orderBy: { sent_at: "desc" },
      take: maxPerBatch,
      select: { id: true },
    }),
  ]);

  let synced = 0;
  let failed = 0;

  for (const item of pendingInbox) {
    try {
      const res = await syncReceivedEmailToGDrive(item.id);
      if (res.status === "SYNCED") synced += 1;
      else if (res.status === "FAILED") failed += 1;
    } catch {
      failed += 1;
    }
  }

  for (const item of pendingSent) {
    try {
      const res = await syncSentEmailToGDrive(item.id);
      if (res.status === "SYNCED") synced += 1;
      else if (res.status === "FAILED") failed += 1;
    } catch {
      failed += 1;
    }
  }

  return {
    enabled: true,
    attempted: pendingInbox.length + pendingSent.length,
    synced,
    failed,
  };
}
