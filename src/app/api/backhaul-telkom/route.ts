import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/security";
import { parseUserAgent, recordActivity } from "@/lib/activityLogService";
import {
  canManageBackhaulTelkom,
  formatBandwidthMbps,
  getBackhaulCapacityConfig,
  getBackhaulTelkomOptions,
  getBackhaulTelkomOverview,
  saveBackhaulCapacityConfig,
  saveBackhaulTelkomOptions,
} from "@/lib/backhaulTelkomStore";
import {
  DEFAULT_BACKHAUL_OPTIONS,
  classifyBackhaulServiceCategory,
  parseBandwidthToMbps,
} from "@/lib/ticketUtils";

export const dynamic = "force-dynamic";

function getClientIp(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "103.155.196.63"
  );
}

/**
 * GET /api/backhaul-telkom
 * Mengambil daftar pilihan Backhaul Telkom, kapasitas total/per-link, breakdown bandwidth POP Site / LocalLoop / Enterprise Dedicated,
 * daftar alokasi layanan, serta notifikasi peringatan utilisasi.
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
    const msg =
      err instanceof Error ? err.message : "Gagal memuat data Backhaul Telkom.";
    console.error("GET /api/backhaul-telkom error:", err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

/**
 * POST /api/backhaul-telkom
 * Menambahkan pilihan Backhaul Telkom baru (opsional beserta kapasitas awalnya) atau memuat pilihan default.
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
      capacityMbps?: number;
      warningThresholdPct?: number;
      notes?: string;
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

    const capMbps = Number(body.capacityMbps);
    if (Number.isFinite(capMbps) && capMbps > 0) {
      const cfg = await getBackhaulCapacityConfig();
      cfg.items[name] = {
        capacityMbps: capMbps,
        warningThresholdPct:
          body.warningThresholdPct !== undefined
            ? Number(body.warningThresholdPct)
            : undefined,
        notes: typeof body.notes === "string" ? body.notes.trim() : "",
      };
      cfg.global.updatedBy = auth.user.nama;
      await saveBackhaulCapacityConfig(cfg);
    }

    const overview = await getBackhaulTelkomOverview();

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email || null,
      ip_address: getClientIp(request),
      tipe: "SETTING_UPDATE",
      aktifitas: `Menambahkan pilihan Backhaul Telkom: ${name}`,
      detail:
        Number.isFinite(capMbps) && capMbps > 0
          ? `Kapasitas awal: ${formatBandwidthMbps(capMbps)}`
          : `Menu Backhaul Telkom -> Tambah [${name}]`,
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
 * Router update manajemen Backhaul Telkom:
 * - action="update_global_config": atur kapasitas Backhaul secara total (Mbps) & minimum warning threshold (%)
 * - action="update_backhaul_config": atur kapasitas & threshold warning per link Backhaul
 * - action="update_service_bandwidth": atur assignment Backhaul & kapasitas bandwidth layanan POP Site / LocalLoop / Enterprise Dedicated
 * - default / action="rename": ubah nama pilihan Backhaul
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  if (!(await canManageBackhaulTelkom(auth.user))) {
    return NextResponse.json(
      {
        success: false,
        error: "Anda tidak memiliki izin mengubah manajemen Backhaul Telkom.",
      },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action : "rename";

    if (action === "update_global_config") {
      const totalCapacityMbps = Number(body.totalCapacityMbps ?? 0);
      const warningThresholdPct = Number(body.warningThresholdPct ?? 80);
      const criticalThresholdPct = Number(body.criticalThresholdPct ?? 95);
      const notes = typeof body.notes === "string" ? body.notes.trim() : "";

      if (!Number.isFinite(totalCapacityMbps) || totalCapacityMbps < 0) {
        return NextResponse.json(
          { success: false, error: "Kapasitas total Backhaul tidak valid." },
          { status: 400 }
        );
      }

      const cfg = await getBackhaulCapacityConfig();
      cfg.global = {
        totalCapacityMbps,
        warningThresholdPct,
        criticalThresholdPct,
        notes,
        updatedAt: new Date().toISOString(),
        updatedBy: auth.user.nama,
      };
      await saveBackhaulCapacityConfig(cfg);
      const overview = await getBackhaulTelkomOverview();

      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email || null,
        ip_address: getClientIp(request),
        tipe: "SETTING_UPDATE",
        aktifitas: "Memperbarui kapasitas total & threshold warning Backhaul Telkom",
        detail: `Total: ${formatBandwidthMbps(totalCapacityMbps)} | Min Warning: ${cfg.global.warningThresholdPct}% | Kritis: ${cfg.global.criticalThresholdPct}%`,
        user_agent: parseUserAgent(request.headers.get("user-agent")),
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        message: "Pengaturan kapasitas total & threshold warning Backhaul Telkom berhasil disimpan.",
        data: { ...overview, canManage: true },
      });
    }

    if (action === "update_backhaul_config") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name) {
        return NextResponse.json(
          { success: false, error: "Nama Backhaul wajib diisi." },
          { status: 400 }
        );
      }

      const capacityMbps = Number(body.capacityMbps ?? 0);
      const rawWarn = body.warningThresholdPct;
      const warningThresholdPct =
        rawWarn !== undefined && rawWarn !== null && String(rawWarn).trim() !== ""
          ? Number(rawWarn)
          : undefined;
      const notes = typeof body.notes === "string" ? body.notes.trim() : "";

      const cfg = await getBackhaulCapacityConfig();
      cfg.items[name] = {
        capacityMbps: Number.isFinite(capacityMbps) && capacityMbps >= 0 ? capacityMbps : 0,
        warningThresholdPct,
        notes,
      };
      cfg.global.updatedBy = auth.user.nama;
      await saveBackhaulCapacityConfig(cfg);
      const overview = await getBackhaulTelkomOverview();

      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email || null,
        ip_address: getClientIp(request),
        tipe: "SETTING_UPDATE",
        aktifitas: `Mengatur kapasitas Backhaul Telkom [${name}]`,
        detail: `Kapasitas: ${formatBandwidthMbps(cfg.items[name].capacityMbps)}${
          warningThresholdPct !== undefined ? ` | Warning: ${warningThresholdPct}%` : ""
        }`,
        user_agent: parseUserAgent(request.headers.get("user-agent")),
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        message: `Kapasitas Backhaul "${name}" berhasil diperbarui.`,
        data: { ...overview, canManage: true },
      });
    }

    if (action === "update_service_bandwidth") {
      const siteId = typeof body.siteId === "string" ? body.siteId.trim() : "";
      const nextBandwidth =
        typeof body.bandwidth === "string" ? body.bandwidth.trim() : "";
      const hasBackhaulField = typeof body.backhaul === "string";
      const nextBackhaul = hasBackhaulField
        ? (body.backhaul as string).trim() || null
        : undefined;
      const catatan =
        typeof body.catatan === "string" && body.catatan.trim()
          ? body.catatan.trim()
          : "Penyesuaian Bandwidth / Backhaul Telkom melalui menu Manajemen Backhaul Telkom";

      if (!siteId) {
        return NextResponse.json(
          { success: false, error: "ID site wajib dipilih." },
          { status: 400 }
        );
      }

      if (!nextBandwidth || parseBandwidthToMbps(nextBandwidth) <= 0) {
        return NextResponse.json(
          {
            success: false,
            error: "Kapasitas bandwidth wajib valid (contoh: 100Mbps, 500Mbps, 1G, 2,5G).",
          },
          { status: 400 }
        );
      }

      const site = await prisma.popSite.findUnique({ where: { id: siteId } });
      if (!site) {
        return NextResponse.json(
          { success: false, error: "Data POP Site / Enterprise tidak ditemukan." },
          { status: 404 }
        );
      }

      const category = classifyBackhaulServiceCategory(
        site.kategori_layanan,
        site.sub_layanan
      );

      const updateData: {
        backhaul?: string | null;
        kapasitas_layanan?: string | null;
        layanan_dedicated?: string | null;
      } = {};
      const diffs: Array<{
        field: string;
        label: string;
        old_value: string;
        new_value: string;
      }> = [];

      if (hasBackhaulField && (site.backhaul || null) !== nextBackhaul) {
        updateData.backhaul = nextBackhaul ?? null;
        diffs.push({
          field: "backhaul",
          label: "Backhaul (Telkom / Metronexia)",
          old_value: site.backhaul || "-",
          new_value: nextBackhaul || "-",
        });
      }

      if (category === "localloop") {
        if ((site.kapasitas_layanan || "") !== nextBandwidth) {
          updateData.kapasitas_layanan = nextBandwidth;
          diffs.push({
            field: "kapasitas_layanan",
            label: "Kapasitas Bandwidth LocalLoop",
            old_value: site.kapasitas_layanan || site.layanan_dedicated || "-",
            new_value: nextBandwidth,
          });
        }
      } else {
        if ((site.layanan_dedicated || "") !== nextBandwidth) {
          updateData.layanan_dedicated = nextBandwidth;
          diffs.push({
            field: "layanan_dedicated",
            label:
              category === "enterprise_dedicated"
                ? "Bandwidth Enterprise Dedicated"
                : "Bandwidth POP Site",
            old_value: site.layanan_dedicated || "-",
            new_value: nextBandwidth,
          });
        }
      }

      if (diffs.length > 0) {
        await prisma.$transaction([
          prisma.popSite.update({
            where: { id: site.id },
            data: updateData,
          }),
          prisma.siteDataChangeLog.create({
            data: {
              pop_site_id: site.id,
              user_id: auth.user.id,
              changes: JSON.stringify(diffs),
              catatan,
            },
          }),
        ]);

        recordActivity({
          nama_lengkap: auth.user.nama,
          email: auth.user.email || null,
          ip_address: getClientIp(request),
          tipe: "SETTING_UPDATE",
          aktifitas: `Mengubah bandwidth & Backhaul site ${site.site_id}`,
          detail: diffs.map((d) => `${d.label}: ${d.old_value} -> ${d.new_value}`).join("; "),
          user_agent: parseUserAgent(request.headers.get("user-agent")),
        }).catch(() => {});
      }

      const overview = await getBackhaulTelkomOverview();
      return NextResponse.json({
        success: true,
        message:
          diffs.length > 0
            ? `Bandwidth & Backhaul untuk ${site.site_id} berhasil diperbarui (${nextBandwidth}).`
            : `Tidak ada perubahan pada ${site.site_id}.`,
        data: { ...overview, canManage: true },
      });
    }

    // Default: rename option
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

    const cfg = await getBackhaulCapacityConfig();
    if (cfg.items[oldName] && oldName !== newName) {
      cfg.items[newName] = cfg.items[oldName];
      delete cfg.items[oldName];
      await saveBackhaulCapacityConfig(cfg);
    }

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

    const cfg = await getBackhaulCapacityConfig();
    if (cfg.items[name]) {
      delete cfg.items[name];
      await saveBackhaulCapacityConfig(cfg);
    }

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
