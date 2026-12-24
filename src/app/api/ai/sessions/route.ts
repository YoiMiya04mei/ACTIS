import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/security";
import { listAiChatSessions } from "@/lib/aiHistoryStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const q = request.nextUrl.searchParams.get("q") || "";
    // Centralized across all Administrator accounts
    const sessions = await listAiChatSessions(undefined, q, 60);
    return NextResponse.json(
      { success: true, sessions },
      { headers: NO_CACHE }
    );
  } catch (err: unknown) {
    console.error("GET /api/ai/sessions error:", err);
    return NextResponse.json(
      { success: false, error: "Gagal memuat riwayat chat AI." },
      { status: 500, headers: NO_CACHE }
    );
  }
}
