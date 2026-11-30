import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEmailInboxAuth, getInboxClientIp } from "@/lib/emailInboxAuth";
import {
  updateEmailInboxAccount,
  type SaveEmailAccountInput,
} from "@/lib/emailInboxService";
import { recordActivity, parseUserAgent } from "@/lib/activityLogService";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireEmailInboxAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as
      | Partial<SaveEmailAccountInput>
      | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Data pembaruan akun email tidak valid." },
        { status: 400 }
      );
    }

    const updated = await updateEmailInboxAccount(id, body);

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: getInboxClientIp(request),
      tipe: "UPDATE_DATA",
      aktifitas: `Memperbarui konfigurasi akun penerima email: ${updated.label} (${updated.emailAddress})`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: `Akun email '${updated.emailAddress}' berhasil diperbarui.`,
      data: updated,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memperbarui akun email." },
      { status: 400 }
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
    const existing = await prisma.emailInboxAccount.findUnique({
      where: { id },
      select: { id: true, label: true, email_address: true },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Akun email tidak ditemukan." },
        { status: 404 }
      );
    }

    await prisma.emailInboxAccount.delete({ where: { id } });

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: getInboxClientIp(request),
      tipe: "DELETE_DATA",
      aktifitas: `Menghapus akun penerima email dari ACTIS: ${existing.label} (${existing.email_address})`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: `Akun '${existing.email_address}' dan salinan kotak masuk lokalnya telah dihapus (email di server asli tetap aman).`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal menghapus akun email." },
      { status: 500 }
    );
  }
}
