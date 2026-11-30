import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import { prisma } from "@/lib/prisma";
import { requireBackupAuth } from "@/lib/backupAuth";
import { buildBackupFileName } from "@/lib/backupVendorProfiles";
import {
  deviceMatchesGroupFilter,
  formatDeviceGroupLabel,
  normalizeDeviceGroupName,
} from "@/lib/backupGroupUtils";

export async function GET(request: NextRequest) {
  const auth = await requireBackupAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const deviceId = searchParams.get("deviceId");
    const groupFilter = (searchParams.get("group") || "").trim();

    const devicesRaw = await prisma.networkDevice.findMany({
      where: deviceId && deviceId !== "ALL" ? { id: deviceId } : undefined,
      orderBy: { name: "asc" },
      include: {
        backups: {
          where: { status: "SUCCESS" },
          orderBy: { created_at: "desc" },
          take: 1,
        },
      },
    });

    const devices =
      groupFilter && groupFilter !== "ALL"
        ? devicesRaw.filter((dev) => deviceMatchesGroupFilter(dev, groupFilter))
        : devicesRaw;

    const zip = new JSZip();
    let count = 0;

    for (const dev of devices) {
      const latest = dev.backups[0];
      if (!latest || !latest.config_content) continue;
      const deviceFolder = `${dev.vendor.toUpperCase()}_${dev.name.replace(/[^a-zA-Z0-9._-]+/g, "-")}`;
      const normalizedGroup = normalizeDeviceGroupName(dev.device_group);
      const groupFolder = normalizedGroup
        ? normalizedGroup.replace(/[^a-zA-Z0-9._-]+/g, "-")
        : null;
      const folderPath = groupFolder ? `${groupFolder}/${deviceFolder}` : deviceFolder;
      const fileName = buildBackupFileName(dev.name, dev.vendor, latest.created_at);
      zip.file(`${folderPath}/${fileName}`, latest.config_content);
      count++;
    }

    if (count === 0) {
      return NextResponse.json(
        { success: false, error: "Belum ada backup konfigurasi sukses yang dapat diekspor." },
        { status: 404 }
      );
    }

    const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    const stamp = new Date().toISOString().slice(0, 10);
    const safeGroupSuffix =
      groupFilter && groupFilter !== "ALL"
        ? `_${formatDeviceGroupLabel(groupFilter).replace(/[^a-zA-Z0-9._-]+/g, "-")}`
        : "";

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="ACTIS_Network_Configs${safeGroupSuffix}_${stamp}.zip"`,
      },
    });
  } catch (err: any) {
    console.error("GET /api/backups/export-zip error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Gagal membuat arsip ZIP konfigurasi." },
      { status: 500 }
    );
  }
}

