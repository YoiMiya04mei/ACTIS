import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEmailInboxAuth, getInboxClientIp } from "@/lib/emailInboxAuth";
import { queryCentralizedEmails } from "@/lib/emailInboxService";
import { getDocumentUserEmailGatewayStatus } from "@/lib/emailGatewayService";
import { getEmailGDriveSettings } from "@/lib/emailGdriveSyncService";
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
    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get("accountId") || "ALL";
    const sender = searchParams.get("sender") || "ALL";
    const readFilterRaw = (searchParams.get("readFilter") || "ALL").toUpperCase();
    const readFilter =
      readFilterRaw === "UNREAD" ||
      readFilterRaw === "READ" ||
      readFilterRaw === "STARRED" ||
      readFilterRaw === "HAS_ATTACHMENT"
        ? readFilterRaw
        : "ALL";
    const search = (searchParams.get("search") || "").trim();
    const limit = Math.min(
      200,
      Math.max(10, parseInt(searchParams.get("limit") || "80", 10) || 80)
    );
    const offset = Math.max(0, parseInt(searchParams.get("offset") || "0", 10) || 0);

    const isAdmin = auth.user.role === "admin";
    const [inboxData, gatewayStatus, emailGDriveSettings, gdrivePublic, users] =
      await Promise.all([
        queryCentralizedEmails({
          accountId,
          sender,
          readFilter,
          search,
          limit,
          offset,
        }),
        getDocumentUserEmailGatewayStatus(),
        getEmailGDriveSettings(),
        getGDrivePublicConfig(),
        isAdmin
          ? prisma.user.findMany({
              orderBy: { nama: "asc" },
              select: { id: true, nama: true, email: true, role: true },
            })
          : Promise.resolve([]),
      ]);

    const safeAccounts = isAdmin
      ? inboxData.accounts
      : inboxData.accounts.map((acc) => ({
          id: acc.id,
          label: acc.label,
          emailAddress: acc.emailAddress,
          ownerName: acc.ownerName,
          colorTag: acc.colorTag,
          isActive: acc.isActive,
          isDefaultSender: acc.isDefaultSender,
          gdriveSyncEnabled: acc.gdriveSyncEnabled,
          lastSyncAt: acc.lastSyncAt,
          lastSyncStatus: acc.lastSyncStatus,
          totalSynced: acc.totalSynced,
          storedCount: acc.storedCount,
          unreadCount: acc.unreadCount,
        }));

    return NextResponse.json(
      {
        success: true,
        canManageAccounts: isAdmin,
        data: {
          ...inboxData,
          accounts: safeAccounts,
          gatewayStatus,
          gdriveArchive: {
            settings: emailGDriveSettings,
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
          actisUsers: users,
        },
      },
      { headers: NO_CACHE }
    );
  } catch (err: any) {
    console.error("GET /api/email-inbox error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat kotak masuk email terpusat." },
      { status: 500, headers: NO_CACHE }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireEmailInboxAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      accountId?: string;
      messageIds?: string[];
    } | null;

    const action = body?.action || "";

    if (action === "mark_all_read") {
      const accountFilter =
        body?.accountId && body.accountId !== "ALL"
          ? { account_id: body.accountId }
          : {};
      const updated = await prisma.receivedEmail.updateMany({
        where: { is_read: false, ...accountFilter },
        data: {
          is_read: true,
          read_by: auth.user.nama,
          read_at: new Date(),
        },
      });
      return NextResponse.json({
        success: true,
        message: `${updated.count} email ditandai sudah dibaca.`,
        updatedCount: updated.count,
      });
    }

    const ids = Array.isArray(body?.messageIds)
      ? body.messageIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      : [];

    if (ids.length === 0) {
      return NextResponse.json(
        { success: false, error: "Aksi tidak valid atau belum ada email terpilih." },
        { status: 400 }
      );
    }

    if (action === "mark_selected_read") {
      const updated = await prisma.receivedEmail.updateMany({
        where: { id: { in: ids } },
        data: { is_read: true, read_by: auth.user.nama, read_at: new Date() },
      });
      return NextResponse.json({
        success: true,
        message: `${updated.count} email ditandai sudah dibaca.`,
      });
    }

    if (action === "mark_selected_unread") {
      const updated = await prisma.receivedEmail.updateMany({
        where: { id: { in: ids } },
        data: { is_read: false, read_by: null, read_at: null },
      });
      return NextResponse.json({
        success: true,
        message: `${updated.count} email ditandai belum dibaca.`,
      });
    }

    if (action === "delete_selected") {
      if (auth.user.role !== "admin") {
        return NextResponse.json(
          { success: false, error: "Hanya Administrator yang dapat menghapus email tersimpan." },
          { status: 403 }
        );
      }
      const deleted = await prisma.receivedEmail.deleteMany({
        where: { id: { in: ids } },
      });
      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email,
        ip_address: getInboxClientIp(request),
        tipe: "DELETE_DATA",
        aktifitas: `Menghapus ${deleted.count} arsip email masuk dari kotak masuk terpusat ACTIS`,
        user_agent: parseUserAgent(request.headers.get("user-agent")),
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        message: `${deleted.count} email berhasil dihapus dari arsip lokal ACTIS.`,
      });
    }

    return NextResponse.json({ success: false, error: "Action tidak dikenali." }, { status: 400 });
  } catch (err: any) {
    console.error("POST /api/email-inbox error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memproses aksi kotak masuk." },
      { status: 500 }
    );
  }
}
