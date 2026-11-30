import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEmailInboxAuth, getInboxClientIp } from "@/lib/emailInboxAuth";
import { getReceivedEmailDetailById } from "@/lib/emailInboxService";
import { recordActivity, parseUserAgent } from "@/lib/activityLogService";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireEmailInboxAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const shouldMarkRead = searchParams.get("markRead") !== "0";

    const detail = await getReceivedEmailDetailById(id);
    if (!detail) {
      return NextResponse.json(
        { success: false, error: "Email tidak ditemukan." },
        { status: 404 }
      );
    }

    if (shouldMarkRead && !detail.isRead) {
      const now = new Date();
      await prisma.receivedEmail.update({
        where: { id },
        data: { is_read: true, read_by: auth.user.nama, read_at: now },
      });
      detail.isRead = true;
      detail.readBy = auth.user.nama;
      detail.readAt = now.toISOString();
    }

    return NextResponse.json({ success: true, data: detail });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat detail email." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireEmailInboxAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      isRead?: boolean;
      isStarred?: boolean;
    } | null;

    const existing = await prisma.receivedEmail.findUnique({
      where: { id },
      select: { id: true, is_read: true, is_starred: true },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Email tidak ditemukan." },
        { status: 404 }
      );
    }

    const updateData: any = {};
    if (typeof body?.isRead === "boolean") {
      updateData.is_read = body.isRead;
      updateData.read_by = body.isRead ? auth.user.nama : null;
      updateData.read_at = body.isRead ? new Date() : null;
    }
    if (typeof body?.isStarred === "boolean") {
      updateData.is_starred = body.isStarred;
    }

    const updated = await prisma.receivedEmail.update({
      where: { id },
      data: updateData,
      select: { id: true, is_read: true, is_starred: true, read_by: true, read_at: true },
    });

    return NextResponse.json({
      success: true,
      data: {
        id: updated.id,
        isRead: updated.is_read,
        isStarred: updated.is_starred,
        readBy: updated.read_by,
        readAt: updated.read_at ? updated.read_at.toISOString() : null,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memperbarui status email." },
      { status: 500 }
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
    const existing = await prisma.receivedEmail.findUnique({
      where: { id },
      select: { id: true, subject: true, from_email: true },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Email tidak ditemukan." },
        { status: 404 }
      );
    }

    await prisma.receivedEmail.delete({ where: { id } });

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: getInboxClientIp(request),
      tipe: "DELETE_DATA",
      aktifitas: `Menghapus arsip email masuk '${existing.subject}' dari ${existing.from_email}`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: "Arsip email berhasil dihapus dari ACTIS.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal menghapus email." },
      { status: 500 }
    );
  }
}
