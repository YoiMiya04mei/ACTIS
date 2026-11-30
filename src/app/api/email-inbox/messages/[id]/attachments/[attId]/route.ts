import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEmailInboxAuth } from "@/lib/emailInboxAuth";
import { sanitizeAttachmentFilename } from "@/lib/emailInboxTypes";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; attId: string }> }
) {
  const auth = await requireEmailInboxAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const { id, attId } = await context.params;
    const attachment = await prisma.receivedEmailAttachment.findFirst({
      where: { id: attId, email_id: id },
    });

    if (!attachment) {
      return NextResponse.json(
        { success: false, error: "Lampiran email tidak ditemukan." },
        { status: 404 }
      );
    }

    if (attachment.storage_omitted || !attachment.content_bytes) {
      return NextResponse.json(
        {
          success: false,
          error:
            "File lampiran terlalu besar (>8 MB) sehingga tidak diarsipkan di database lokal. Buka melalui webmail akun terkait.",
        },
        { status: 413 }
      );
    }

    const safeFilename = sanitizeAttachmentFilename(attachment.filename);
    const bytes = new Uint8Array(attachment.content_bytes);

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": attachment.content_type || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${safeFilename}"`,
        "Content-Length": String(bytes.byteLength),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal mengunduh lampiran email." },
      { status: 500 }
    );
  }
}
