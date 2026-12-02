import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildPayloadForOrder, dispatchSheetsSync } from "@/lib/sheetsSync";
import { recordActivity, parseUserAgent } from "@/lib/activityLogService";
import { notifyOrderCompleted } from "@/lib/telegramService";
import { notifyOrderWhatsApp } from "@/lib/waGatewayService";
import { syncDcimOnOrderCompletion } from "@/lib/dcimService";
import { requireAuth } from "@/lib/security";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const { id: orderId } = await params;
    const body = await request.json();

    const {
      catatan_progress,
      action_type = "Progress Note",
      new_status,
    } = body;

    if (!catatan_progress || catatan_progress.trim().length === 0) {
      return NextResponse.json(
        { success: false, error: "Catatan progress tidak boleh kosong." },
        { status: 400 }
      );
    }

    const order = await prisma.popSiteOrder.findUnique({
      where: { id: orderId },
      include: {
        test_results: true,
      },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, error: "Order tiket tidak ditemukan." },
        { status: 404 }
      );
    }

    const authorId = auth.user.id;

    const statusSebelum = order.status;
    let statusSesudah = statusSebelum;
    let completedAt = order.completed_at;

    // Check completion barrier if new_status is Completed
    if (new_status && new_status !== order.status) {
      if (new_status === "Completed") {
        if (order.test_results.length === 0) {
          return NextResponse.json(
            {
              success: false,
              error:
                "Completion Barrier: Status order HANYA bisa diubah menjadi 'Completed' jika sudah memiliki minimal 1 (satu) record file hasil test yang valid.",
            },
            { status: 422 }
          );
        }
        completedAt = new Date();
      }

      statusSesudah = new_status;

      // Update order status
      await prisma.popSiteOrder.update({
        where: { id: orderId },
        data: {
          status: statusSesudah,
          completed_at: completedAt,
        },
      });
    }

    // Immutable Append-Only progress log entry
    const newLog = await prisma.orderProgressLog.create({
      data: {
        order_id: orderId,
        user_id: authorId,
        action_type: action_type,
        status_sebelum: statusSebelum,
        status_sesudah: statusSesudah,
        catatan_progress: catatan_progress.trim(),
      },
      include: {
        user: { select: { id: true, nama: true, role: true } },
      },
    });

    // Record application-wide activity log
    recordActivity({
      nama_lengkap: newLog.user?.nama || "NOC Engineer",
      ip_address: request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "103.155.196.63",
      tipe: "UPDATE_ORDER",
      aktifitas: `Menambahkan catatan progress pada tiket ${order.ticket_number} (${action_type})`,
      detail: catatan_progress.trim(),
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    // Trigger async sync to Google Spreadsheet (non-blocking)
    const eventType =
      action_type === "Config Pushed"
        ? "CONFIG_PUSHED"
        : new_status
        ? "STATUS_CHANGE"
        : "PROGRESS_UPDATE";

    buildPayloadForOrder(orderId, eventType, {
      updatedBy: newLog.user?.nama,
      progressNote: newLog.catatan_progress,
      statusSebelum,
      statusSesudah,
    }).then((payload) => {
      if (payload) dispatchSheetsSync(payload, orderId);
    });

    // Trigger non-blocking Ticket Completed Telegram notification (separate bot from ICMP Ping)
    if (statusSesudah === "Completed" && statusSebelum !== "Completed") {
      syncDcimOnOrderCompletion({
        orderId,
        tipeOrder: order.tipe_order,
        popSiteId: order.pop_site_id,
      }).catch((err) => {
        console.error("DCIM sync error upon progress completion:", err);
      });

      notifyOrderCompleted({
        order,
        popSiteId: order.pop_site_id,
        completedBy: newLog.user?.nama || "NOC Engineer",
        completionNote: newLog.catatan_progress,
        testCount: order.test_results.length,
        completedAt,
      }).catch((err) => {
        console.error("Ticket completed Telegram notification error:", err);
      });
    }

    // Trigger non-blocking WhatsApp Gateway notification when progress changes ticket status
    if (statusSesudah !== statusSebelum) {
      notifyOrderWhatsApp({
        eventType: statusSesudah === "Completed" ? "COMPLETED" : "STATUS_CHANGED",
        order: { ...order, status: statusSesudah, completed_at: completedAt },
        popSiteId: order.pop_site_id,
        statusLabel: statusSesudah,
        actorName: newLog.user?.nama || "NOC Engineer",
        note: newLog.catatan_progress,
        testCount: order.test_results.length,
        timestampDate: completedAt || new Date(),
      }).catch((err) => {
        console.error("Ticket progress WA notification error:", err);
      });
    }

    return NextResponse.json({
      success: true,
      message: "Log progress berhasil ditambahkan ke riwayat audit NOC.",
      data: newLog,
      order_status: statusSesudah,
    });
  } catch (err: any) {
    console.error("POST /api/orders/[id]/progress error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to add progress log" },
      { status: 500 }
    );
  }
}

