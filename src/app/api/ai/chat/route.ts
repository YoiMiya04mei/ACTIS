import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getRequestClientIp, requireAuth } from "@/lib/security";
import { parseUserAgent } from "@/lib/activityLogService";
import { runActisAiChat, type AiChatHistoryMessage } from "@/lib/aiProviderService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  const limit = checkRateLimit(`ai-chat:${auth.user.id}`, 30, 60);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: `Terlalu banyak permintaan AI dalam 1 menit. Silakan coba lagi dalam ${limit.retryAfter || 10} detik.`,
      },
      { status: 429, headers: NO_CACHE }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Body request JSON tidak valid." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message) {
      return NextResponse.json(
        { success: false, error: "Pesan pertanyaan tidak boleh kosong." },
        { status: 400, headers: NO_CACHE }
      );
    }
    if (message.length > 16000) {
      return NextResponse.json(
        { success: false, error: "Pesan melebihi batas panjang maksimum 16.000 karakter." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const rawHistory = Array.isArray(body.history) ? body.history : [];
    const history: AiChatHistoryMessage[] = rawHistory
      .filter(
        (m: any) =>
          m &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.trim().length > 0
      )
      .slice(-16)
      .map((m: any) => ({
        role: m.role as "user" | "assistant",
        content: String(m.content).slice(0, 12000),
      }));

    const previousInteractionId =
      typeof body.previousInteractionId === "string" && body.previousInteractionId.trim()
        ? body.previousInteractionId.trim()
        : null;

    const clientIp = getRequestClientIp(request);
    const userAgent = parseUserAgent(request.headers.get("user-agent"));

    const result = await runActisAiChat({
      message,
      history,
      previousInteractionId,
      adminUser: auth.user,
      clientIp,
      userAgent,
    });

    return NextResponse.json(
      {
        success: true,
        data: result,
      },
      { headers: NO_CACHE }
    );
  } catch (err: unknown) {
    console.error("POST /api/ai/chat error:", err);
    const message =
      err instanceof Error ? err.message : "Terjadi kesalahan saat memproses AI Assistant.";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500, headers: NO_CACHE }
    );
  }
}
