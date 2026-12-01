import { NextRequest, NextResponse } from "next/server";
import { requireEmailInboxAuth, getInboxClientIp } from "@/lib/emailInboxAuth";
import {
  createEmailInboxAccount,
  listEmailInboxAccounts,
  syncEmailInboxAccount,
  testImapConnectionConfig,
  type SaveEmailAccountInput,
} from "@/lib/emailInboxService";
import { testAccountSmtpConnection } from "@/lib/emailGatewayService";
import { recordActivity, parseUserAgent } from "@/lib/activityLogService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireEmailInboxAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const accounts = await listEmailInboxAccounts();
    return NextResponse.json({ success: true, data: accounts });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat daftar akun email." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireEmailInboxAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as
      | (SaveEmailAccountInput & {
          action?: string;
          existingAccountId?: string;
          syncNow?: boolean;
        })
      | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Payload data akun email tidak valid." },
        { status: 400 }
      );
    }

    if (body.action === "test_smtp_connection") {
      await testAccountSmtpConnection({
        smtpHost: body.smtpHost || "",
        smtpPort: body.smtpPort,
        smtpEncryption: body.smtpEncryption,
        smtpRejectUnauthorized: body.smtpRejectUnauthorized,
        smtpUsername: body.smtpUsername || body.username || body.emailAddress || "",
        smtpPassword: body.smtpPassword,
        fallbackImapPassword: body.password,
        fromEmail: body.emailAddress,
        existingAccountId: body.existingAccountId,
      });

      return NextResponse.json({
        success: true,
        message: "Koneksi SMTP keluar berhasil diverifikasi!",
      });
    }

    if (body.action === "test_connection") {
      const res = await testImapConnectionConfig({
        imapHost: body.imapHost || "",
        imapPort: body.imapPort,
        imapEncryption: body.imapEncryption,
        imapRejectUnauthorized: body.imapRejectUnauthorized,
        username: body.username || body.emailAddress || "",
        password: body.password,
        existingAccountId: body.existingAccountId,
        folderName: body.folderName,
      });

      return NextResponse.json({
        success: true,
        message: `Koneksi IMAP berhasil ke folder '${res.folderName}' (${res.totalMessages} pesan tersedia di server).`,
        data: res,
      });
    }

    const created = await createEmailInboxAccount(body, auth.user.nama);

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: getInboxClientIp(request),
      tipe: "SETTING_UPDATE",
      aktifitas: `Menambahkan akun penerima email terpusat: ${created.label} (${created.emailAddress})`,
      detail: `IMAP=${created.imapHost}:${created.imapPort} | Pemilik=${created.ownerName || "-"}`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    let initialSync: Awaited<ReturnType<typeof syncEmailInboxAccount>> | null = null;
    if (body.syncNow) {
      initialSync = await syncEmailInboxAccount(created.id, { mode: "recent" });
    }

    return NextResponse.json({
      success: true,
      message: initialSync
        ? initialSync.success
          ? `Akun '${created.emailAddress}' ditambahkan & ${initialSync.inserted} email awal berhasil ditarik.`
          : `Akun '${created.emailAddress}' disimpan, namun sinkron awal gagal: ${initialSync.error}`
        : `Akun email '${created.emailAddress}' berhasil ditambahkan.`,
      data: created,
      syncResult: initialSync,
    });
  } catch (err: any) {
    const message =
      err?.code === "P2002"
        ? "Kombinasi alamat email, host IMAP, dan username tersebut sudah terdaftar."
        : err?.message || "Gagal memproses akun email.";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
