import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/security";
import { requireEmailInboxAuth, getInboxClientIp } from "@/lib/emailInboxAuth";
import { sendEmailAndArchive } from "@/lib/emailGatewayService";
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
      senderAccountId?: string;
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
          select: { id: true, label: true, email_address: true },
        },
      },
    });

    if (!original) {
      return NextResponse.json(
        { success: false, error: "Email asal tidak ditemukan." },
        { status: 404 }
      );
    }

    const chosenAccountId =
      body.senderAccountId !== undefined ? body.senderAccountId : original.account_id;

    const result = await sendEmailAndArchive({
      senderAccountId: chosenAccountId,
      to: body.to?.trim() || original.from_email,
      cc: body.cc || "",
      replyTo: body.replyTo?.trim() || undefined,
      subject: body.subject?.trim() || `Re: ${original.subject}`,
      bodyText: body.bodyText || "",
      category: "reply",
      sentByName: auth.user.nama,
      sentById: auth.user.id,
    });

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: getInboxClientIp(request),
      tipe: "DOCUMENT",
      aktifitas: `Membalas email '${original.subject}' ke ${body.to?.trim() || original.from_email} via ${result.usedSenderEmail}`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: `Balasan berhasil dikirim via ${result.usedSenderEmail} ke ${body.to?.trim() || original.from_email}.`,
      data: result,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal mengirim balasan email." },
      { status: 400 }
    );
  }
}
