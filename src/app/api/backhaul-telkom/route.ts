import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/security";
import { parseUserAgent, recordActivity } from "@/lib/activityLogService";
import {
  canManageBackhaulTelkom,
  getBackhaulTelkomOptions,
  getBackhaulTelkomOverview,
  saveBackhaulTelkomOptions,
} from "@/lib/backhaulTelkomStore";
import { DEFAULT_BACKHAUL_OPTIONS } from "@/lib/ticketUtils";

export const dynamic = "force-dynamic";

function getClientIp(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "103.155.196.63"
  );
}

/**
 * GET /api/backhaul-telkom
 * Mengambil daftar pilihan Backhaul Telkom beserta statistik pemakaian di POP Site & Tiket Order.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const [overview, canManage] = await Promise.all([
      getBackhaulTelkomOverview(),
      canManageBackhaulTelkom(auth.user),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        ...overview,
        canManage,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal memuat data Backhaul Telkom.";
    console.error("GET /api/backhaul-telkom error:", err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

/**
 * POST /api/backhaul-telkom
 * Menambahkan pilihan Backhaul Telkom baru (atau mengembalikan default) dari sub-menu Backhaul Telkom.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  if (!(await canManageBackhaulTelkom(auth.user))) {
    return NextResponse.json(
      {
        success: false,
        error: "Anda tidak memiliki izin mengelola daftar Backhaul Telkom.",
      },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      name?: string;
    };

    const current = await getBackhaulTelkomOptions();

    if (body.action === "seed_defaults") {
      const merged = await saveBackhaulTelkomOptions([
        ...current,
        ...DEFAULT_BACKHAUL_OPTIONS,
      ]);
      const overview = await getBackhaulTelkomOverview();

      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email || null,
        ip_address: getClientIp(request),
        tipe: "SETTING_UPDATE",
        aktifitas: "Memuat pilihan default Backhaul Telkom",
        detail: `Total pilihan sekarang: ${merged.length}`,
        user_agent: parseUserAgent(request.headers.get("user-agent")),
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        message: `Pilihan default berhasil dimuat (${merged.length} Backhaul aktif).`,
        data: { ...overview, canManage: true },
      });
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) {
      return NextResponse.json(
        { success: false, error: "Nama Backhaul Telkom wajib diisi." },
        { status: 400 }
      );
    }

    if (current.some((item) => item.toLowerCase() === name.toLowerCase())) {
      return NextResponse.json(
        {
          success: false,
          error: `Backhaul Telkom "${name}" sudah terdaftar dalam daftar.`,
        },
        { status: 400 }
      );
    }

    await saveBackhaulTelkomOptions([...current, name]);
    const overview = await getBackhaulTelkomOverview();

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email || null,
      ip_address: getClientIp(request),
      tipe: "SETTING_UPDATE",
      aktifitas: `Menambahkan pilihan Backhaul Telkom: ${name}`,
      detail: `Menu Backhaul Telkom -> Tambah [${name}]`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: `Backhaul Telkom "${name}" berhasil ditambahkan dan langsung tersedia di pilihan form.`,
      data: { ...overview, canManage: true },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal menambahkan Backhaul Telkom.";
    console.error("POST /api/backhaul-telkom error:", err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

/**
 * PATCH /api/backhaul-telkom
 * Mengubah nama pilihan Backhaul Telkom (beserta sinkronisasi record site/order jika diminta).
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  if (!(await canManageBackhaulTelkom(auth.user))) {
    return NextResponse.json(
      {
        success: false,
        error: "Anda tidak memiliki izin mengubah daftar Backhaul Telkom.",
      },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      oldName?: string;
      newName?: string;
      syncRecords?: boolean;
    };

    const oldName = typeof body.oldName === "string" ? body.oldName.trim() : "";
    const newName = typeof body.newName === "string" ? body.newName.trim() : "";

    if (!oldName || !newName) {
      return NextResponse.json(
        { success: false, error: "Nama lama dan nama baru Backhaul wajib diisi." },
        { status: 400 }
      );
    }

    const current = await getBackhaulTelkomOptions();
    if (!current.includes(oldName)) {
      return NextResponse.json(
        { success: false, error: `Backhaul "${oldName}" tidak ditemukan.` },
        { status: 404 }
      );
    }

    if (
      oldName.toLowerCase() !== newName.toLowerCase() &&
      current.some((item) => item.toLowerCase() === newName.toLowerCase())
    ) {
      return NextResponse.json(
        {
          success: false,
          error: `Backhaul "${newName}" sudah terdaftar dalam daftar.`,
        },
        { status: 400 }
      );
    }

    const updated = current.map((item) => (item === oldName ? newName : item));
    await saveBackhaulTelkomOptions(updated);

    if (body.syncRecords !== false && oldName !== newName) {
      await Promise.all([
        prisma.popSite.updateMany({
          where: { backhaul: oldName },
          data: { backhaul: newName },
        }),
        prisma.popSiteOrder.updateMany({
          where: { backhaul: oldName },
          data: { backhaul: newName },
        }),
      ]);
    }

    const overview = await getBackhaulTelkomOverview();

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email || null,
      ip_address: getClientIp(request),
      tipe: "SETTING_UPDATE",
      aktifitas: `Mengubah nama Backhaul Telkom: ${oldName} -> ${newName}`,
      detail: `Sync existing records: ${body.syncRecords !== false}`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: `Backhaul Telkom "${oldName}" berhasil diperbarui menjadi "${newName}".`,
      data: { ...overview, canManage: true },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal memperbarui Backhaul Telkom.";
    console.error("PATCH /api/backhaul-telkom error:", err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

/**
 * DELETE /api/backhaul-telkom
 * Menghapus pilihan Backhaul Telkom dari daftar dropdown form (tidak menghapus riwayat site/tiket).
 */
export async function DELETE(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  if (!(await canManageBackhaulTelkom(auth.user))) {
    return NextResponse.json(
      {
        success: false,
        error: "Anda tidak memiliki izin menghapus daftar Backhaul Telkom.",
      },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { name?: string };
    const name =
      typeof body.name === "string"
        ? body.name.trim()
        : request.nextUrl.searchParams.get("name")?.trim() || "";

    if (!name) {
      return NextResponse.json(
        { success: false, error: "Nama Backhaul yang akan dihapus wajib diisi." },
        { status: 400 }
      );
    }

    const current = await getBackhaulTelkomOptions();
    if (!current.includes(name)) {
      return NextResponse.json(
        { success: false, error: `Backhaul "${name}" tidak ditemukan di daftar.` },
        { status: 404 }
      );
    }

    const updated = current.filter((item) => item !== name);
    await saveBackhaulTelkomOptions(updated);
    const overview = await getBackhaulTelkomOverview();

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email || null,
      ip_address: getClientIp(request),
      tipe: "SETTING_UPDATE",
      aktifitas: `Menghapus pilihan Backhaul Telkom: ${name}`,
      detail: `Sisa pilihan: ${updated.length}`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: `Backhaul Telkom "${name}" berhasil dihapus dari pilihan dropdown.`,
      data: { ...overview, canManage: true },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal menghapus Backhaul Telkom.";
    console.error("DELETE /api/backhaul-telkom error:", err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
