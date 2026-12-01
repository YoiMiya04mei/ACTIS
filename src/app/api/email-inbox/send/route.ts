import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/security";
import { requireEmailInboxAuth, getInboxClientIp } from "@/lib/emailInboxAuth";
import {
  sendEmailAndArchive,
  type EmailGatewayAttachmentInput,
} from "@/lib/emailGatewayService";
import { parseEmailAddressList } from "@/lib/emailGatewayTypes";
import { recordActivity, parseUserAgent } from "@/lib/activityLogService";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await requireEmailInboxAuth(request);
  if (!auth.ok) return auth.response;

  const rate = checkRateLimit(`email_compose:${auth.user.id}`, 30, 60);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: `Batas pengiriman email sementara tercapai. Tunggu ${rate.retryAfter || 60} detik.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = (await request.json().catch(() => null)) as {
      senderAccountId?: string;
      to?: string | string[];
      cc?: string | string[];
      replyTo?: string;
      subject?: string;
      bodyText?: string;
      htmlBody?: string;
      category?: string;
      documentNumber?: string;
      attachmentFilename?: string;
      attachmentBase64?: string;
      attachmentContentType?: string;
    } | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Payload pengiriman email tidak valid." },
        { status: 400 }
      );
    }

    const attachments: EmailGatewayAttachmentInput[] = [];
    if (body.attachmentBase64 && typeof body.attachmentBase64 === "string") {
      attachments.push({
        filename: body.attachmentFilename || "lampiran-actis.bin",
        contentBase64: body.attachmentBase64,
        contentType: body.attachmentContentType || "application/octet-stream",
      });
    }

    const result = await sendEmailAndArchive({
      senderAccountId: body.senderAccountId,
      to: body.to || "",
      cc: body.cc,
      replyTo: body.replyTo,
      subject: body.subject || "",
      bodyText: body.bodyText || "",
      htmlBody: body.htmlBody,
      attachments,
      category: body.category || "compose",
      documentNumber: body.documentNumber || null,
      sentByName: auth.user.nama,
      sentById: auth.user.id,
    });

    const recipientsText = parseEmailAddressList(body.to).join(", ");
    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: getInboxClientIp(request),
      tipe: "DOCUMENT",
      aktifitas: `Mengirim email baru '${String(body.subject || "").slice(0, 80)}' ke ${recipientsText} via ${result.usedSenderEmail}`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: `Email berhasil dikirim via ${result.usedSenderEmail} ke ${recipientsText}.`,
      data: result,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal mengirim email." },
      { status: 400 }
    );
  }
}
