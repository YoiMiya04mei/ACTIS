import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/security";
import { requireEmailInboxAuth, getInboxClientIp } from "@/lib/emailInboxAuth";
import { sendGatewayEmail } from "@/lib/emailGatewayService";
import { recordActivity, parseUserAgent } from "@/lib/activityLogService";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await requireEmailInboxAuth(request);
  if (!auth.ok) return auth.response;

  const rate = checkRateLimit(`email_reply:${auth.user.id}`, 30, 60);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: `Batas pengiriman balasan sementara tercapai. Tunggu ${rate.retryAfter || 60} detik.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = (await request.json().catch(() => null)) as {
      messageId?: string;
      to?: string;
      cc?: string;
      replyTo?: string;
      subject?: string;
      bodyText?: string;
    } | null;

    if (!body || !body.messageId) {
      return NextResponse.json(
        { success: false, error: "ID email asal wajib disertakan." },
        { status: 400 }
      );
    }

    const original = await prisma.receivedEmail.findUnique({
      where: { id: body.messageId },
      include: {
        account: {
          select: { label: true, email_address: true },
        },
      },
    });

    if (!original) {
      return NextResponse.json(
        { success: false, error: "Email asal tidak ditemukan." },
        { status: 404 }
      );
    }

    const result = await sendGatewayEmail({
      to: body.to?.trim() || original.from_email,
      cc: body.cc || "",
      replyTo: body.replyTo?.trim() || original.account.email_address,
      subject: body.subject?.trim() || `Re: ${original.subject}`,
      bodyText: body.bodyText || "",
    });

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: getInboxClientIp(request),
      tipe: "DOCUMENT",
      aktifitas: `Membalas email '${original.subject}' ke ${body.to?.trim() || original.from_email} (via akun penerima ${original.account.email_address})`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: `Balasan berhasil dikirim ke ${body.to?.trim() || original.from_email}.`,
      data: result,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal mengirim balasan email." },
      { status: 400 }
    );
  }
}
