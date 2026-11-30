import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/security";
import { requireEmailInboxAuth, getInboxClientIp } from "@/lib/emailInboxAuth";
import {
  syncAllActiveEmailAccounts,
  syncEmailInboxAccount,
} from "@/lib/emailInboxService";
import { recordActivity, parseUserAgent } from "@/lib/activityLogService";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await requireEmailInboxAuth(request);
  if (!auth.ok) return auth.response;

  const rate = checkRateLimit(`email_sync:${auth.user.id}`, 12, 60);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: `Sinkronisasi terlalu sering. Tunggu ${rate.retryAfter || 30} detik lalu coba lagi.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      accountId?: string;
      mode?: "incremental" | "recent";
      limit?: number;
    };

    if (body?.accountId && body.accountId !== "ALL") {
      const result = await syncEmailInboxAccount(body.accountId, {
        mode: body.mode === "recent" ? "recent" : "incremental",
        limit: body.limit,
      });

      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email,
        ip_address: getInboxClientIp(request),
        tipe: "SYSTEM",
        aktifitas: result.success
          ? `Sinkronisasi kotak masuk '${result.emailAddress}': ${result.inserted} email baru`
          : `Gagal sinkronisasi kotak masuk '${result.emailAddress}'`,
        detail: result.error,
        user_agent: parseUserAgent(request.headers.get("user-agent")),
      }).catch(() => {});

      if (!result.success) {
        return NextResponse.json(
          { success: false, error: result.error || "Sinkronisasi gagal.", data: result },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        message: `Sinkronisasi '${result.label}' selesai (${result.inserted} email baru ditarik).`,
        data: result,
      });
    }

    const summary = await syncAllActiveEmailAccounts(false);

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: getInboxClientIp(request),
      tipe: "SYSTEM",
      aktifitas: `Sinkronisasi massal kotak masuk (${summary.checked} akun): ${summary.totalInserted} email baru`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message:
        summary.checked === 0
          ? "Belum ada akun email aktif yang dikonfigurasi."
          : `Sinkronisasi selesai (${summary.succeeded}/${summary.checked} akun sukses, ${summary.totalInserted} email baru).`,
      data: summary,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal menjalankan sinkronisasi email." },
      { status: 500 }
    );
  }
}
