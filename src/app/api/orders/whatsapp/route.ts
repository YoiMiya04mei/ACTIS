import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/security";
import { parseUserAgent, recordActivity } from "@/lib/activityLogService";
import {
  connectBuiltinWa,
  disconnectBuiltinWa,
  fetchBuiltinWaGroups,
  getBuiltinWaStatus,
  getDiscoveredBuiltinGroups,
  requestBuiltinPairingCode,
  resolveBuiltinGroupInvite,
} from "@/lib/waGatewayBuiltin";
import {
  fetchAndPersistProviderGroups,
  getTicketWaPublicConfig,
  getTicketWaSendLogs,
  saveTicketWaConfig,
  sendManualOrdersWhatsApp,
  sendTicketWaTestNotification,
  syncDiscoveredBuiltinGroups,
} from "@/lib/waGatewayService";

export const dynamic = "force-dynamic";

function getClientIp(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "103.155.196.63"
  );
}

/**
 * GET /api/orders/whatsapp
 * Mengambil konfigurasi WA Gateway antrean layanan ISP (secret tersamarkan), status koneksi Built-in, & log kirim terbaru.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  try {
    let [config, builtinStatus, logs] = await Promise.all([
      getTicketWaPublicConfig(),
      Promise.resolve(getBuiltinWaStatus()),
      getTicketWaSendLogs(),
    ]);
    let syncError: string | null = builtinStatus.lastGroupSyncError ?? null;

    if (config.provider === "actis_builtin") {
      // Sambungkan sesi tersimpan otomatis jika gateway belum terkoneksi saat modal dibuka
      if (
        builtinStatus.hasStoredCreds &&
        (builtinStatus.status === "disconnected" ||
          builtinStatus.status === "connecting")
      ) {
        try {
          builtinStatus = await connectBuiltinWa({ waitMs: 5500 });
        } catch (connErr) {
          syncError =
            connErr instanceof Error
              ? connErr.message
              : "Gagal menyambungkan sesi WA Built-in ACTIS.";
        }
      }

      // Sinkronkan grup baru secara live bila WA Built-in ACTIS sudah terhubung
      if (builtinStatus.status === "connected") {
        try {
          const outcome = await Promise.race([
            fetchBuiltinWaGroups().then((groups) => ({
              kind: "ok" as const,
              groups,
            })),
            new Promise<{ kind: "timeout" }>((resolve) =>
              setTimeout(() => resolve({ kind: "timeout" }), 10_000)
            ),
          ]);

          if (outcome.kind === "ok") {
            syncError = null;
            if (outcome.groups.length > 0) {
              const synced = await syncDiscoveredBuiltinGroups(outcome.groups);
              config = { ...config, savedGroups: synced.savedGroups };
            }
          } else {
            syncError =
              "Sinkronisasi daftar grup membutuhkan waktu lebih lama (>10 detik). Klik Ambil Daftar Grup WA bila grup terbaru belum muncul.";
            const cachedGroups = getDiscoveredBuiltinGroups();
            if (cachedGroups.length > 0) {
              const synced = await syncDiscoveredBuiltinGroups(cachedGroups);
              config = { ...config, savedGroups: synced.savedGroups };
            }
          }
        } catch (err) {
          syncError =
            err instanceof Error
              ? err.message
              : "Gagal menyinkronkan daftar grup WhatsApp secara otomatis.";
          const fallbackGroups = getDiscoveredBuiltinGroups();
          if (fallbackGroups.length > 0) {
            const synced = await syncDiscoveredBuiltinGroups(fallbackGroups);
            config = { ...config, savedGroups: synced.savedGroups };
          }
        }
        builtinStatus = getBuiltinWaStatus();
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        config,
        builtinStatus,
        logs,
        syncError,
        isAdmin: auth.user.role === "admin",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat konfigurasi WA Gateway.";
    console.error("GET /api/orders/whatsapp error:", err);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

/**
 * POST /api/orders/whatsapp
 * Router aksi WA Gateway:
 * - Admin only: save, connect, pairing_code, disconnect, fetch_groups
 * - Test: admin only jika mengirim override endpoint/credential kustom; auth user untuk tes dengan config tersimpan
 * - send_ticket: auth user untuk mengirim tiket antrean ke grup WhatsApp yang dipilih
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action : "";

    if (action === "send_ticket") {
      const auth = await requireAuth(request);
      if (!auth.ok) return auth.response;

      const orderIds = Array.isArray(body.orderIds)
        ? body.orderIds.map((id) => String(id))
        : typeof body.orderId === "string"
        ? [body.orderId]
        : [];

      const result = await sendManualOrdersWhatsApp({
        orderIds,
        targets: body.targets,
        targetGroupId:
          typeof body.targetGroupId === "string" ? body.targetGroupId : undefined,
        targetGroupName:
          typeof body.targetGroupName === "string"
            ? body.targetGroupName
            : undefined,
        customNote:
          typeof body.customNote === "string" ? body.customNote : undefined,
        actorName: auth.user.nama,
      });

      if (!result.success) {
        return NextResponse.json(
          {
            success: false,
            error:
              result.error ||
              "Gagal mengirim pesan tiket ke grup WhatsApp tujuan.",
          },
          { status: 400 }
        );
      }

      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email || null,
        ip_address: getClientIp(request),
        tipe: "SETTING_UPDATE",
        aktifitas: `Mengirim ${result.sentCount} pesan tiket antrean ke WhatsApp (${result.targetName})`,
        detail: `Berhasil: ${result.sentCount}, Gagal: ${result.failedCount}`,
        user_agent: parseUserAgent(request.headers.get("user-agent")),
      }).catch(() => {});

      const logs = await getTicketWaSendLogs();
      return NextResponse.json({
        success: true,
        message: `${result.sentCount} pesan tiket berhasil dikirim ke WhatsApp (${result.targetName})${
          result.failedCount > 0 ? ` (${result.failedCount} gagal)` : ""
        }.`,
        data: { ...result, logs },
      });
    }

    if (action === "test") {
      const hasCredentialOverride = Boolean(
        body.provider ||
          body.baseUrl ||
          body.apiKey ||
          body.secretToken ||
          body.deviceId ||
          body.onPremiseEngine
      );
      const auth = await requireAuth(request, {
        requireAdmin: hasCredentialOverride,
      });
      if (!auth.ok) return auth.response;

      const result = await sendTicketWaTestNotification({
        override: hasCredentialOverride
          ? {
              provider: body.provider,
              onPremiseEngine: body.onPremiseEngine,
              baseUrl: body.baseUrl,
              deviceId: body.deviceId,
              apiKey: body.apiKey,
              secretToken: body.secretToken,
              templateName: body.templateName,
              templateLang: body.templateLang,
            }
          : undefined,
        targets: body.targets,
        targetId:
          typeof body.targetGroupId === "string" ? body.targetGroupId : undefined,
        targetName:
          typeof body.targetGroupName === "string"
            ? body.targetGroupName
            : undefined,
        actorName: auth.user.nama,
      });

      if (!result.success) {
        return NextResponse.json(
          {
            success: false,
            error:
              result.error ||
              "Gagal mengirim pesan tes WA Gateway. Periksa kembali koneksi atau kredensial.",
          },
          { status: 400 }
        );
      }

      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email || null,
        ip_address: getClientIp(request),
        tipe: "SETTING_UPDATE",
        aktifitas: "Menguji pengiriman WA Gateway Antrean Layanan ISP",
        detail: `Tujuan (${result.sentCount} terkirim): ${result.target || "-"}`,
        user_agent: parseUserAgent(request.headers.get("user-agent")),
      }).catch(() => {});

      const logs = await getTicketWaSendLogs();
      return NextResponse.json({
        success: true,
        message: `Pesan tes berhasil dikirim ke ${result.sentCount} grup (${result.target})${
          result.failedCount > 0 ? ` (${result.failedCount} gagal)` : ""
        }!`,
        data: { logs },
      });
    }

    // Semua aksi konfigurasi & sesi WhatsApp butuh role Administrator
    const adminAuth = await requireAuth(request, { requireAdmin: true });
    if (!adminAuth.ok) return adminAuth.response;

    if (action === "connect") {
      const resetSession = Boolean(body.resetSession);
      const builtinStatus = await connectBuiltinWa({ resetSession, waitMs: 9000 });
      return NextResponse.json({
        success: true,
        data: { builtinStatus },
      });
    }

    if (action === "pairing_code") {
      const phoneNumber =
        typeof body.phoneNumber === "string" ? body.phoneNumber : "";
      const result = await requestBuiltinPairingCode(phoneNumber);
      recordActivity({
        nama_lengkap: adminAuth.user.nama,
        email: adminAuth.user.email || null,
        ip_address: getClientIp(request),
        tipe: "SETTING_UPDATE",
        aktifitas: "Meminta Pairing Code WA Gateway Built-in ACTIS",
        detail: `Nomor WA: ${phoneNumber}`,
        user_agent: parseUserAgent(request.headers.get("user-agent")),
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        message: `Kode pairing siap dimasukkan di WhatsApp Perangkat Tertaut: ${result.formattedCode}`,
        data: {
          pairingCode: result.formattedCode,
          builtinStatus: result.state,
        },
      });
    }

    if (action === "disconnect") {
      const logout = Boolean(body.logout);
      const builtinStatus = await disconnectBuiltinWa(logout);
      recordActivity({
        nama_lengkap: adminAuth.user.nama,
        email: adminAuth.user.email || null,
        ip_address: getClientIp(request),
        tipe: "SETTING_UPDATE",
        aktifitas: logout
          ? "Logout & hapus sesi WA Gateway Built-in ACTIS"
          : "Memutuskan sementara koneksi WA Gateway Built-in ACTIS",
        detail: logout ? "Session cleared" : "Socket disconnected",
        user_agent: parseUserAgent(request.headers.get("user-agent")),
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        message: logout
          ? "Perangkat WhatsApp berhasil di-logout dan sesi dibersihkan."
          : "Koneksi WA Gateway ACTIS diputuskan sementara.",
        data: { builtinStatus },
      });
    }

    if (action === "resolve_group") {
      const inviteLink =
        typeof body.inviteLink === "string" ? body.inviteLink.trim() : "";
      if (!inviteLink) {
        return NextResponse.json(
          { success: false, error: "Link undangan grup wajib diisi." },
          { status: 400 }
        );
      }

      const resolved = await resolveBuiltinGroupInvite(inviteLink);
      const synced = await syncDiscoveredBuiltinGroups([resolved]);

      return NextResponse.json({
        success: true,
        message: `Grup "${resolved.name}" (${resolved.id}) berhasil dikenali dan ditambahkan.`,
        data: {
          group: resolved,
          savedGroups: synced.savedGroups,
          builtinStatus: getBuiltinWaStatus(),
        },
      });
    }

    if (action === "fetch_groups") {
      const res = await fetchAndPersistProviderGroups({
        provider: body.provider,
        onPremiseEngine: body.onPremiseEngine,
        baseUrl: body.baseUrl,
        deviceId: body.deviceId,
        apiKey: body.apiKey,
        secretToken: body.secretToken,
      });

      if (!res.success) {
        return NextResponse.json(
          {
            success: false,
            error: res.error || "Gagal mengambil daftar grup WhatsApp.",
            data: {
              groups: res.savedGroups,
              builtinStatus: getBuiltinWaStatus(),
            },
          },
          { status: 400 }
        );
      }

      const newInfo =
        res.newlyAddedCount > 0
          ? ` (${res.newlyAddedCount} grup baru ditambahkan)`
          : " (seluruh grup aktif sudah terbaru)";

      return NextResponse.json({
        success: true,
        message: `Berhasil memuat ${res.groups.length} grup WhatsApp${newInfo}.`,
        data: {
          groups: res.groups,
          savedGroups: res.savedGroups,
          newlyAddedCount: res.newlyAddedCount,
          builtinStatus: getBuiltinWaStatus(),
        },
      });
    }

    // Default / action === "save"
    const updated = await saveTicketWaConfig({
      enabled: body.enabled !== undefined ? Boolean(body.enabled) : undefined,
      provider: typeof body.provider === "string" ? body.provider : undefined,
      onPremiseEngine:
        typeof body.onPremiseEngine === "string"
          ? body.onPremiseEngine
          : undefined,
      baseUrl: typeof body.baseUrl === "string" ? body.baseUrl : undefined,
      deviceId: typeof body.deviceId === "string" ? body.deviceId : undefined,
      apiKey: typeof body.apiKey === "string" ? body.apiKey : undefined,
      secretToken:
        typeof body.secretToken === "string" ? body.secretToken : undefined,
      templateName:
        typeof body.templateName === "string" ? body.templateName : undefined,
      templateLang:
        typeof body.templateLang === "string" ? body.templateLang : undefined,
      targetGroupId:
        typeof body.targetGroupId === "string" ? body.targetGroupId : undefined,
      targetGroupName:
        typeof body.targetGroupName === "string"
          ? body.targetGroupName
          : undefined,
      additionalTargets: body.additionalTargets,
      selectedTargets: body.selectedTargets,
      savedGroups: body.savedGroups,
      notifyOnCreated:
        body.notifyOnCreated !== undefined
          ? Boolean(body.notifyOnCreated)
          : undefined,
      notifyOnStatusChange:
        body.notifyOnStatusChange !== undefined
          ? Boolean(body.notifyOnStatusChange)
          : undefined,
      notifyOnCompleted:
        body.notifyOnCompleted !== undefined
          ? Boolean(body.notifyOnCompleted)
          : undefined,
      includeSpecs:
        body.includeSpecs !== undefined ? Boolean(body.includeSpecs) : undefined,
      includeNotes:
        body.includeNotes !== undefined ? Boolean(body.includeNotes) : undefined,
    });

    recordActivity({
      nama_lengkap: adminAuth.user.nama,
      email: adminAuth.user.email || null,
      ip_address: getClientIp(request),
      tipe: "SETTING_UPDATE",
      aktifitas: "Memperbarui pengaturan WA Gateway Antrean Layanan ISP",
      detail: `Provider: ${updated.provider}, Status: ${
        updated.enabled ? "Aktif" : "Nonaktif"
      }, Target: ${updated.targetGroupName || updated.targetGroupId || "-"}`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: "Pengaturan WA Gateway Antrean Layanan ISP berhasil disimpan.",
      data: {
        config: updated,
        builtinStatus: getBuiltinWaStatus(),
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memproses permintaan WA Gateway.";
    console.error("POST /api/orders/whatsapp error:", err);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
