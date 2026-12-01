import { NextRequest, NextResponse } from "next/server";
import { requireEmailInboxAuth, getInboxClientIp } from "@/lib/emailInboxAuth";
import {
  getEmailGDriveSettings,
  saveEmailGDriveSettings,
  syncPendingEmailsToGDrive,
  syncReceivedEmailToGDrive,
  syncSentEmailToGDrive,
} from "@/lib/emailGdriveSyncService";
import { getGDrivePublicConfig } from "@/lib/gdriveSyncService";
import { recordActivity, parseUserAgent } from "@/lib/activityLogService";

export const dynamic = "force-dynamic";

const NO_CACHE = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export async function GET(request: NextRequest) {
  const auth = await requireEmailInboxAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const [settings, gdrivePublic] = await Promise.all([
      getEmailGDriveSettings(),
      getGDrivePublicConfig(),
    ]);

    return NextResponse.json(
      {
        success: true,
        data: {
          settings,
          connection: {
            enabled: gdrivePublic.enabled,
            method: gdrivePublic.method,
            isConfigured: gdrivePublic.is_configured,
            defaultFolderId: gdrivePublic.folder_id,
            accountHint:
              gdrivePublic.method === "service_account"
                ? gdrivePublic.sa_client_email
                : gdrivePublic.method === "oauth2"
                  ? gdrivePublic.oauth_client_id
                  : gdrivePublic.apps_script_url,
          },
        },
      },
      { headers: NO_CACHE }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat pengaturan Arsip Google Drive." },
      { status: 500, headers: NO_CACHE }
    );
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireEmailInboxAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      enabled?: boolean;
      autoSyncInbox?: boolean;
      autoSyncSent?: boolean;
      folderId?: string;
      rootFolderName?: string;
    } | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Payload pengaturan Arsip Google Drive tidak valid." },
        { status: 400 }
      );
    }

    const saved = await saveEmailGDriveSettings(body, auth.user.nama);

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: getInboxClientIp(request),
      tipe: "SETTING_UPDATE",
      aktifitas: `Memperbarui pengaturan Arsip Google Drive Email (enabled=${saved.enabled ? "YA" : "TIDAK"}, folder='${saved.rootFolderName}')`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: "Pengaturan arsip Google Drive untuk riwayat email berhasil disimpan.",
      data: saved,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal menyimpan pengaturan Arsip Google Drive." },
      { status: 400 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireEmailInboxAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      direction?: "INBOX" | "SENT";
      id?: string;
      maxBatch?: number;
    } | null;

    const action = body?.action || "";

    if (action === "sync_single") {
      if (!body?.id || (body.direction !== "INBOX" && body.direction !== "SENT")) {
        return NextResponse.json(
          { success: false, error: "Parameter direction dan id email wajib diisi." },
          { status: 400 }
        );
      }

      const res =
        body.direction === "SENT"
          ? await syncSentEmailToGDrive(body.id)
          : await syncReceivedEmailToGDrive(body.id);

      return NextResponse.json({
        success: res.status === "SYNCED",
        message:
          res.status === "SYNCED"
            ? "Email berhasil diarsipkan ke Google Drive."
            : res.status === "SKIPPED"
              ? "Arsip Google Drive saat ini sedang dinonaktifkan."
              : res.error || "Gagal upload arsip email ke Google Drive.",
        data: res,
      });
    }

    if (action === "sync_all_pending") {
      const limit = Math.max(5, Math.min(50, Number(body?.maxBatch) || 25));
      const summary = await syncPendingEmailsToGDrive(limit);

      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email,
        ip_address: getInboxClientIp(request),
        tipe: "SYSTEM",
        aktifitas: `Sinkronisasi arsip riwayat email ke Google Drive (${summary.synced} berhasil, ${summary.failed} gagal)`,
        user_agent: parseUserAgent(request.headers.get("user-agent")),
      }).catch(() => {});

      if (summary.error) {
        return NextResponse.json(
          { success: false, error: summary.error, data: summary },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        message:
          summary.attempted === 0
            ? "Semua riwayat email sudah tersinkronisasi ke Google Drive."
            : `${summary.synced} riwayat email berhasil diarsipkan ke Google Drive${
                summary.failed > 0 ? ` (${summary.failed} gagal).` : "."
              }`,
        data: summary,
      });
    }

    return NextResponse.json(
      { success: false, error: "Action tidak dikenali." },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal melakukan sinkronisasi Google Drive." },
      { status: 500 }
    );
  }
}
