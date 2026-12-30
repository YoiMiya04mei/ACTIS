import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getRequestClientIp, requireAuth } from "@/lib/security";
import { parseUserAgent } from "@/lib/activityLogService";
import { runActisAiChat, type AiChatHistoryMessage } from "@/lib/aiProviderService";
import {
  MAX_AI_IMAGES_PER_MESSAGE,
  stripDataUrlPrefix,
  validateAiImageAttachment,
  type ValidatedAiImage,
} from "@/lib/aiImageUtils";
import {
  MAX_AI_FILES_PER_MESSAGE,
  MAX_AI_FILE_BYTES,
  MAX_AI_TOTAL_UPLOAD_BYTES,
  MAX_AI_VISION_IMAGES,
} from "@/lib/aiFileTypes";
import {
  formatAttachmentsForPrompt,
  parseAiUploadedFile,
  type ParsedAiAttachment,
} from "@/lib/aiFileParser";
import {
  appendAiChatMessage,
  ensureAiChatSession,
  getAiSessionHistoryForModel,
  sanitizeAttachmentsForStorage,
  stripServerOnlyAttachmentFields,
} from "@/lib/aiHistoryStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

function formatSseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function normalizeHistory(rawHistory: unknown): AiChatHistoryMessage[] {
  if (!Array.isArray(rawHistory)) return [];
  return rawHistory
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
      content: String(m.content).slice(0, 18000),
    }));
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

  const contentType = (request.headers.get("content-type") || "").toLowerCase();
  const isMultipart = contentType.includes("multipart/form-data");

  let rawMessage = "";
  let history: AiChatHistoryMessage[] = [];
  let previousInteractionId: string | null = null;
  let requestedSessionId: string | null = null;
  let wantsStream = false;

  const parsedAttachments: ParsedAiAttachment[] = [];
  const validatedImages: ValidatedAiImage[] = [];

  if (isMultipart) {
    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json(
        { success: false, error: "Payload multipart/form-data tidak valid." },
        { status: 400, headers: NO_CACHE }
      );
    }

    rawMessage = String(formData.get("message") || "").trim();
    previousInteractionId = String(formData.get("previousInteractionId") || "").trim() || null;
    requestedSessionId = String(formData.get("sessionId") || "").trim() || null;
    wantsStream = String(formData.get("stream") || "") === "true";

    const rawHistoryStr = String(formData.get("history") || "").trim();
    if (rawHistoryStr) {
      try {
        history = normalizeHistory(JSON.parse(rawHistoryStr));
      } catch {
        history = [];
      }
    }

    const uploadedItems = formData.getAll("files");
    if (uploadedItems.length > MAX_AI_FILES_PER_MESSAGE) {
      return NextResponse.json(
        {
          success: false,
          error: `Maksimum ${MAX_AI_FILES_PER_MESSAGE} file per pesan.`,
        },
        { status: 400, headers: NO_CACHE }
      );
    }

    let totalUploadBytes = 0;
    for (let i = 0; i < uploadedItems.length; i++) {
      const item = uploadedItems[i];
      if (!item || typeof item === "string" || typeof (item as Blob).arrayBuffer !== "function") {
        continue;
      }
      const blob = item as File;
      const size = Number(blob.size || 0);
      if (size > MAX_AI_FILE_BYTES) {
        return NextResponse.json(
          {
            success: false,
            error: `Ukuran '${blob.name || `file-${i + 1}`}' melebihi batas maksimum 20 MB.`,
          },
          { status: 400, headers: NO_CACHE }
        );
      }
      totalUploadBytes += size;
      if (totalUploadBytes > MAX_AI_TOTAL_UPLOAD_BYTES) {
        return NextResponse.json(
          {
            success: false,
            error: "Total ukuran seluruh lampiran melebihi batas maksimum 40 MB per pesan.",
          },
          { status: 400, headers: NO_CACHE }
        );
      }

      const buffer = Buffer.from(await blob.arrayBuffer());
      if (buffer.length === 0) {
        return NextResponse.json(
          {
            success: false,
            error: `File '${blob.name || `file-${i + 1}`}' kosong (0 byte).`,
          },
          { status: 400, headers: NO_CACHE }
        );
      }

      try {
        const parsed = await parseAiUploadedFile({
          name: blob.name || `file-${i + 1}`,
          mimeType: blob.type || "application/octet-stream",
          buffer,
          index: i + 1,
        });
        parsedAttachments.push(parsed);
        if (parsed.visionImage && validatedImages.length < MAX_AI_VISION_IMAGES) {
          validatedImages.push(parsed.visionImage);
        }
        if (parsed.nestedImages && parsed.nestedImages.length > 0) {
          for (const ni of parsed.nestedImages) {
            if (validatedImages.length < MAX_AI_VISION_IMAGES) {
              validatedImages.push(ni);
            }
          }
        }
      } catch (err: unknown) {
        return NextResponse.json(
          {
            success: false,
            error:
              err instanceof Error
                ? err.message
                : `Gagal membaca file '${blob.name || `file-${i + 1}`}'.`,
          },
          { status: 400, headers: NO_CACHE }
        );
      }
    }
  } else {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Body request JSON tidak valid." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const rawImages = Array.isArray(body.images) ? body.images : [];
    const rawFiles = Array.isArray(body.files) ? body.files : [];

    if (rawImages.length > MAX_AI_IMAGES_PER_MESSAGE) {
      return NextResponse.json(
        {
          success: false,
          error: `Maksimum ${MAX_AI_IMAGES_PER_MESSAGE} gambar per pesan.`,
        },
        { status: 400, headers: NO_CACHE }
      );
    }
    if (rawImages.length + rawFiles.length > MAX_AI_FILES_PER_MESSAGE) {
      return NextResponse.json(
        {
          success: false,
          error: `Maksimum ${MAX_AI_FILES_PER_MESSAGE} total lampiran (gambar + file) per pesan.`,
        },
        { status: 400, headers: NO_CACHE }
      );
    }

    for (let i = 0; i < rawImages.length; i++) {
      const check = validateAiImageAttachment(rawImages[i], i + 1);
      if (!check.ok) {
        return NextResponse.json(
          { success: false, error: check.error },
          { status: 400, headers: NO_CACHE }
        );
      }
      validatedImages.push(check.image);
      parsedAttachments.push({
        id: `img-${Date.now()}-${i + 1}`,
        name: check.image.name,
        mimeType: check.image.mimeType,
        sizeBytes: check.image.sizeBytes,
        category: "image",
        fileExt: check.image.mimeType === "image/jpeg" ? "jpg" : check.image.mimeType.split("/")[1],
        sha256Short: "",
        summary: `Gambar (${Math.max(1, Math.round(check.image.sizeBytes / 1024))} KB)`,
        extractedText: "",
        visionImage: check.image,
      });
    }

    for (let i = 0; i < rawFiles.length; i++) {
      const rf = rawFiles[i];
      if (!rf || typeof rf !== "object" || typeof rf.dataBase64 !== "string") {
        continue;
      }
      const { mimeFromPrefix, base64 } = stripDataUrlPrefix(rf.dataBase64);
      let buf: Buffer;
      try {
        buf = Buffer.from(base64, "base64");
      } catch {
        return NextResponse.json(
          { success: false, error: `Encoding base64 file #${i + 1} tidak valid.` },
          { status: 400, headers: NO_CACHE }
        );
      }
      if (buf.length > MAX_AI_FILE_BYTES) {
        return NextResponse.json(
          { success: false, error: `Ukuran file '${rf.name || i + 1}' melebihi batas 20 MB.` },
          { status: 400, headers: NO_CACHE }
        );
      }
      const parsed = await parseAiUploadedFile({
        name: String(rf.name || `file-${i + 1}`),
        mimeType: String(rf.mimeType || mimeFromPrefix || "application/octet-stream"),
        buffer: buf,
        index: rawImages.length + i + 1,
      });
      parsedAttachments.push(parsed);
      if (parsed.visionImage && validatedImages.length < MAX_AI_VISION_IMAGES) {
        validatedImages.push(parsed.visionImage);
      }
      if (parsed.nestedImages) {
        for (const ni of parsed.nestedImages) {
          if (validatedImages.length < MAX_AI_VISION_IMAGES) {
            validatedImages.push(ni);
          }
        }
      }
    }

    rawMessage = typeof body.message === "string" ? body.message.trim() : "";
    history = normalizeHistory(body.history);
    previousInteractionId =
      typeof body.previousInteractionId === "string" && body.previousInteractionId.trim()
        ? body.previousInteractionId.trim()
        : null;
    requestedSessionId =
      typeof body.sessionId === "string" && body.sessionId.trim()
        ? body.sessionId.trim()
        : null;
    wantsStream = body.stream === true;
  }

  const docCount = parsedAttachments.filter((a) => !a.visionImage).length;
  const displayMessage =
    rawMessage ||
    (docCount > 0 && validatedImages.length > 0
      ? "Tolong baca dan analisis seluruh file serta foto lampiran ini secara detail."
      : docCount > 0
        ? "Tolong baca dan analisis isi lampiran file ini secara detail."
        : validatedImages.length > 0
          ? "Tolong analisis foto/screenshot ini secara detail dan bantu tindakan yang diperlukan."
          : "");

  if (!displayMessage) {
    return NextResponse.json(
      { success: false, error: "Pesan atau lampiran file tidak boleh kosong." },
      { status: 400, headers: NO_CACHE }
    );
  }
  if (displayMessage.length > 16000) {
    return NextResponse.json(
      { success: false, error: "Pesan melebihi batas panjang maksimum 16.000 karakter." },
      { status: 400, headers: NO_CACHE }
    );
  }

  const attachmentPromptBlock = formatAttachmentsForPrompt(parsedAttachments);
  const modelPromptMessage = attachmentPromptBlock
    ? `${displayMessage}\n\n${attachmentPromptBlock}`
    : displayMessage;

  const clientIp = getRequestClientIp(request);
  const userAgent = parseUserAgent(request.headers.get("user-agent"));
  const sessionCookie = request.cookies.get("actis_session")?.value || null;

  const storedAttachments = sanitizeAttachmentsForStorage(parsedAttachments);
  const clientSafeAttachments = stripServerOnlyAttachmentFields(storedAttachments);

  // Ensure persistent chat session and fetch authoritative history before saving new user message
  let sessionId = "";
  let sessionTitle = "";
  let userMessageId = "";
  let effectiveHistory: AiChatHistoryMessage[] = history;
  let effectiveInteractionId: string | null = previousInteractionId;

  try {
    const fileNames = parsedAttachments.map((a) => a.name);
    const session = await ensureAiChatSession({
      sessionId: requestedSessionId,
      userId: auth.user.id,
      userName: auth.user.nama,
      firstMessage: rawMessage,
      imageCount: validatedImages.length,
      fileNames,
    });
    sessionId = session.id;
    sessionTitle = session.title;

    if (!session.created) {
      const dbCtx = await getAiSessionHistoryForModel(session.id, auth.user.id, 16);
      if (dbCtx.history.length > 0) {
        effectiveHistory = dbCtx.history;
      }
      if (!effectiveInteractionId && dbCtx.geminiInteractionId) {
        effectiveInteractionId = dbCtx.geminiInteractionId;
      }
    }

    const savedUserMsg = await appendAiChatMessage({
      sessionId: session.id,
      role: "user",
      content: displayMessage,
      images: storedAttachments,
    });
    userMessageId = savedUserMsg.id;
  } catch (dbErr) {
    console.error("Failed to persist AI chat session/user message:", dbErr);
    return NextResponse.json(
      {
        success: false,
        error: "Gagal menyimpan sesi riwayat chat AI ke database.",
      },
      { status: 500, headers: NO_CACHE }
    );
  }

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
          formatSseEvent("session", {
            sessionId,
            sessionTitle,
            userMessageId,
            attachments: clientSafeAttachments,
          })
        );
        safeEnqueue(
          formatSseEvent("status", {
            message:
              docCount > 0
                ? `Menganalisis ${docCount} lampiran file bersama AI...`
                : "Memproses permintaan AI...",
          })
        );

        try {
          const result = await runActisAiChat({
            sessionId,
            sessionCookie,
            message: modelPromptMessage,
            history: effectiveHistory,
            images: validatedImages,
            previousInteractionId: effectiveInteractionId,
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

          const savedAiMsg = await appendAiChatMessage({
            sessionId,
            role: "assistant",
            content: result.reply,
            provider: result.provider,
            model: result.model,
            traces: result.traces,
            pendingApprovals: result.pendingApprovals,
            generatedFiles: result.generatedFiles,
            tokensUsed: result.tokensUsed ?? null,
            geminiInteractionId:
              result.interactionId !== undefined ? result.interactionId : null,
          }).catch((e) => {
            console.error("Failed to save assistant message:", e);
            return { id: "", createdAt: new Date().toISOString() };
          });

          safeEnqueue(
            formatSseEvent("done", {
              success: true,
              data: {
                ...result,
                sessionId,
                sessionTitle,
                userMessageId,
                assistantMessageId: savedAiMsg.id,
              },
            })
          );
        } catch (err: unknown) {
          console.error("POST /api/ai/chat (stream) error:", err);
          const errMsg =
            err instanceof Error
              ? err.message
              : "Terjadi kesalahan saat memproses AI Assistant.";

          const savedErr = await appendAiChatMessage({
            sessionId,
            role: "assistant",
            content: `**Gagal memproses permintaan:** ${errMsg}`,
            isError: true,
          }).catch(() => ({ id: "", createdAt: new Date().toISOString() }));

          safeEnqueue(
            formatSseEvent("error", {
              success: false,
              error: errMsg,
              sessionId,
              sessionTitle,
              userMessageId,
              assistantMessageId: savedErr.id,
            })
          );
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
      sessionId,
      sessionCookie,
      message: modelPromptMessage,
      history: effectiveHistory,
      images: validatedImages,
      previousInteractionId: effectiveInteractionId,
      adminUser: auth.user,
      clientIp,
      userAgent,
    });

    const savedAiMsg = await appendAiChatMessage({
      sessionId,
      role: "assistant",
      content: result.reply,
      provider: result.provider,
      model: result.model,
      traces: result.traces,
      pendingApprovals: result.pendingApprovals,
      generatedFiles: result.generatedFiles,
      tokensUsed: result.tokensUsed ?? null,
      geminiInteractionId:
        result.interactionId !== undefined ? result.interactionId : null,
    }).catch((e) => {
      console.error("Failed to save assistant message:", e);
      return { id: "", createdAt: new Date().toISOString() };
    });

    return NextResponse.json(
      {
        success: true,
        data: {
          ...result,
          sessionId,
          sessionTitle,
          userMessageId,
          assistantMessageId: savedAiMsg.id,
          attachments: clientSafeAttachments,
        },
      },
      { headers: NO_CACHE }
    );
  } catch (err: unknown) {
    console.error("POST /api/ai/chat error:", err);
    const errMsg =
      err instanceof Error ? err.message : "Terjadi kesalahan saat memproses AI Assistant.";

    await appendAiChatMessage({
      sessionId,
      role: "assistant",
      content: `**Gagal memproses permintaan:** ${errMsg}`,
      isError: true,
    }).catch(() => {});

    return NextResponse.json(
      { success: false, error: errMsg, sessionId, sessionTitle },
      { status: 500, headers: NO_CACHE }
    );
  }
}
