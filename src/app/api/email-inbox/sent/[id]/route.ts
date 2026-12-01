import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEmailInboxAuth, getInboxClientIp } from "@/lib/emailInboxAuth";
import { getSentEmailDetailById } from "@/lib/emailInboxService";
import { recordActivity, parseUserAgent } from "@/lib/activityLogService";

export const dynamic = "force-dynamic";

const NO_CACHE = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireEmailInboxAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const detail = await getSentEmailDetailById(id);
    if (!detail) {
      return NextResponse.json(
        { success: false, error: "Riwayat email terkirim tidak ditemukan." },
        { status: 404, headers: NO_CACHE }
      );
    }

    return NextResponse.json({ success: true, data: detail }, { headers: NO_CACHE });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat detail email terkirim." },
      { status: 500, headers: NO_CACHE }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireEmailInboxAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const existing = await prisma.sentEmail.findUnique({
      where: { id },
      select: { id: true, subject: true, recipient_summary: true },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Riwayat email terkirim tidak ditemukan." },
        { status: 404 }
      );
    }

    await prisma.sentEmail.delete({ where: { id } });

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: getInboxClientIp(request),
      tipe: "DELETE_DATA",
      aktifitas: `Menghapus arsip email terkirim '${existing.subject}' (${existing.recipient_summary})`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: "Riwayat email terkirim berhasil dihapus dari database lokal ACTIS.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal menghapus email terkirim." },
      { status: 500 }
    );
  }
}
