import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getRequestClientIp, requireAuth } from "@/lib/security";
import { parseUserAgent } from "@/lib/activityLogService";
import { runActisAiChat, type AiChatHistoryMessage } from "@/lib/aiProviderService";
import {
  MAX_AI_IMAGES_PER_MESSAGE,
  validateAiImageAttachment,
  type ValidatedAiImage,
} from "@/lib/aiImageUtils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

function formatSseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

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

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { success: false, error: "Body request JSON tidak valid." },
      { status: 400, headers: NO_CACHE }
    );
  }

  const rawImages = Array.isArray(body.images) ? body.images : [];
  if (rawImages.length > MAX_AI_IMAGES_PER_MESSAGE) {
    return NextResponse.json(
      {
        success: false,
        error: `Maksimum ${MAX_AI_IMAGES_PER_MESSAGE} gambar per pesan.`,
      },
      { status: 400, headers: NO_CACHE }
    );
  }

  const validatedImages: ValidatedAiImage[] = [];
  for (let i = 0; i < rawImages.length; i++) {
    const check = validateAiImageAttachment(rawImages[i], i + 1);
    if (!check.ok) {
      return NextResponse.json(
        { success: false, error: check.error },
        { status: 400, headers: NO_CACHE }
      );
    }
    validatedImages.push(check.image);
  }

  const rawMessage = typeof body.message === "string" ? body.message.trim() : "";
  const message =
    rawMessage ||
    (validatedImages.length > 0
      ? "Tolong analisis foto/screenshot ini secara detail dan bantu tindakan yang diperlukan."
      : "");

  if (!message) {
    return NextResponse.json(
      { success: false, error: "Pesan atau lampiran foto tidak boleh kosong." },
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
  const wantsStream = body.stream === true;

  if (wantsStream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        const safeEnqueue = (chunk: string) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            closed = true;
          }
        };

        // Keep reverse proxies (Nginx/Cloudflare) from throwing 504 HTML timeout
        const heartbeat = setInterval(() => {
          safeEnqueue(formatSseEvent("heartbeat", { ts: Date.now() }));
        }, 7000);

        safeEnqueue(
          formatSseEvent("status", { message: "Memproses permintaan AI..." })
        );

        try {
          const result = await runActisAiChat({
            message,
            history,
            images: validatedImages,
            previousInteractionId,
            adminUser: auth.user,
            clientIp,
            userAgent,
            onProgress: (evt) => {
              if (evt.type === "status" && evt.message) {
                safeEnqueue(formatSseEvent("status", { message: evt.message }));
              } else if (evt.type === "trace" && evt.trace) {
                safeEnqueue(formatSseEvent("trace", { trace: evt.trace }));
              }
            },
          });

          safeEnqueue(formatSseEvent("done", { success: true, data: result }));
        } catch (err: unknown) {
          console.error("POST /api/ai/chat (stream) error:", err);
          const errMsg =
            err instanceof Error
              ? err.message
              : "Terjadi kesalahan saat memproses AI Assistant.";
          safeEnqueue(formatSseEvent("error", { success: false, error: errMsg }));
        } finally {
          clearInterval(heartbeat);
          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {
              // ignore already closed stream
            }
          }
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  }

  try {
    const result = await runActisAiChat({
      message,
      history,
      images: validatedImages,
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
    const errMsg =
      err instanceof Error ? err.message : "Terjadi kesalahan saat memproses AI Assistant.";
    return NextResponse.json(
      { success: false, error: errMsg },
      { status: 500, headers: NO_CACHE }
    );
  }
}
