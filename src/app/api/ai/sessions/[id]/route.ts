import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/security";
import {
  deleteAiChatSession,
  getAiChatSessionDetail,
  renameAiChatSession,
  updateAiMessageApprovalState,
} from "@/lib/aiHistoryStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const detail = await getAiChatSessionDetail(id, auth.user.id);
    if (!detail) {
      return NextResponse.json(
        { success: false, error: "Riwayat chat tidak ditemukan." },
        { status: 404, headers: NO_CACHE }
      );
    }
    return NextResponse.json({ success: true, ...detail }, { headers: NO_CACHE });
  } catch (err: unknown) {
    console.error("GET /api/ai/sessions/[id] error:", err);
    return NextResponse.json(
      { success: false, error: "Gagal membuka riwayat chat." },
      { status: 500, headers: NO_CACHE }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Payload JSON tidak valid." },
        { status: 400, headers: NO_CACHE }
      );
    }

    if (
      typeof body.messageId === "string" &&
      typeof body.actionId === "string" &&
      body.approvalState &&
      typeof body.approvalState === "object"
    ) {
      const ok = await updateAiMessageApprovalState({
        sessionId: id,
        userId: auth.user.id,
        messageId: body.messageId,
        actionId: body.actionId,
        approvalState: body.approvalState as Record<string, unknown>,
      });
      if (!ok) {
        return NextResponse.json(
          { success: false, error: "Pesan tidak ditemukan." },
          { status: 404, headers: NO_CACHE }
        );
      }
      return NextResponse.json({ success: true }, { headers: NO_CACHE });
    }

    const updated = await renameAiChatSession(
      id,
      auth.user.id,
      typeof body.title === "string" ? body.title : ""
    );
    if (!updated) {
      return NextResponse.json(
        { success: false, error: "Riwayat chat tidak ditemukan." },
        { status: 404, headers: NO_CACHE }
      );
    }
    return NextResponse.json(
      { success: true, session: updated },
      { headers: NO_CACHE }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memperbarui riwayat chat.";
    return NextResponse.json(
      { success: false, error: message },
      { status: 400, headers: NO_CACHE }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const deleted = await deleteAiChatSession(id, auth.user.id);
    if (!deleted) {
      return NextResponse.json(
        { success: false, error: "Riwayat chat tidak ditemukan." },
        { status: 404, headers: NO_CACHE }
      );
    }
    return NextResponse.json({ success: true }, { headers: NO_CACHE });
  } catch (err: unknown) {
    console.error("DELETE /api/ai/sessions/[id] error:", err);
    return NextResponse.json(
      { success: false, error: "Gagal menghapus riwayat chat." },
      { status: 500, headers: NO_CACHE }
    );
  }
}
