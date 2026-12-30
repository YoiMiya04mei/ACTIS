import { prisma } from "@/lib/prisma";
import type { ValidatedAiImage } from "@/lib/aiImageUtils";
import type { AiPendingCommandAction, AiToolTrace } from "@/lib/aiTools";
import type { AiChatHistoryMessage } from "@/lib/aiProviderService";
import type { AiGeneratedFileMeta } from "@/lib/aiFileGenerator";
import type { AiAttachmentCategory } from "@/lib/aiFileTypes";
import {
  MAX_STORED_FILE_EXCERPT_CHARS,
  type ParsedAiAttachment,
} from "@/lib/aiFileParser";

export const MAX_STORED_IMAGE_BYTES = 1_500_000; // 1.5 MB per thumbnail stored in PostgreSQL

export interface StoredAiImageItem {
  id: string;
  kind?: "image" | "file";
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl?: string;
  omitted?: boolean;
  // Metadata for non-image uploaded files (stored cleanly inside images_json without Prisma migration)
  category?: AiAttachmentCategory;
  fileExt?: string;
  summary?: string;
  entryCount?: number;
  pageCount?: number;
  truncated?: boolean;
  /** Server-only excerpt retained in DB for multi-turn follow-up context; stripped before sending to browser */
  extractedText?: string;
}

export interface SerializedAiChatSessionSummary {
  id: string;
  userId?: string | null;
  userName?: string | null;
  title: string;
  provider: string | null;
  model: string | null;
  messageCount: number;
  lastMessagePreview: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SerializedAiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  images?: StoredAiImageItem[];
  createdAt: string;
  provider?: string;
  model?: string;
  traces?: AiToolTrace[];
  pendingApprovals?: AiPendingCommandAction[];
  approvalStates?: Record<string, Record<string, unknown>>;
  generatedFiles?: AiGeneratedFileMeta[];
  tokensUsed?: number | null;
  isError?: boolean;
}

export function buildChatSessionTitle(
  message: string,
  imageCount = 0,
  fileNames?: string[]
): string {
  const cleaned = String(message || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#*_>`]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    if (fileNames && fileNames.length > 0) {
      return `Analisis File: ${fileNames[0]}`.slice(0, 72);
    }
    return imageCount > 0
      ? `Analisis Foto (${imageCount} gambar)`
      : "Obrolan Baru";
  }

  return cleaned.length > 72 ? `${cleaned.slice(0, 72).trimEnd()}...` : cleaned;
}

export function buildMessagePreview(content: string): string {
  const cleaned = String(content || "")
    .replace(/```[\s\S]*?```/g, " [kode] ")
    .replace(/[#*_>`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned.length > 110 ? `${cleaned.slice(0, 110).trimEnd()}...` : cleaned;
}

export function sanitizeImagesForStorage(
  images: ValidatedAiImage[] | undefined
): StoredAiImageItem[] {
  if (!Array.isArray(images) || images.length === 0) return [];
  return images.map((img, idx) => {
    const id = `stored-img-${Date.now()}-${idx}`;
    if (img.sizeBytes <= MAX_STORED_IMAGE_BYTES) {
      return {
        id,
        kind: "image",
        name: img.name,
        mimeType: img.mimeType,
        sizeBytes: img.sizeBytes,
        dataUrl: `data:${img.mimeType};base64,${img.base64}`,
      };
    }
    return {
      id,
      kind: "image",
      name: img.name,
      mimeType: img.mimeType,
      sizeBytes: img.sizeBytes,
      omitted: true,
    };
  });
}

export function sanitizeAttachmentsForStorage(
  attachments: ParsedAiAttachment[] | undefined
): StoredAiImageItem[] {
  if (!Array.isArray(attachments) || attachments.length === 0) return [];
  const items: StoredAiImageItem[] = [];
  let totalExcerptChars = 0;
  const maxTotalChars = MAX_STORED_FILE_EXCERPT_CHARS * 2; // 64 KB total per message

  for (let idx = 0; idx < attachments.length; idx++) {
    const att = attachments[idx];
    if (att.visionImage) {
      const img = att.visionImage;
      if (img.sizeBytes <= MAX_STORED_IMAGE_BYTES) {
        items.push({
          id: att.id || `stored-img-${Date.now()}-${idx}`,
          kind: "image",
          name: att.name,
          mimeType: img.mimeType,
          sizeBytes: img.sizeBytes,
          category: "image",
          fileExt: att.fileExt,
          summary: att.summary,
          dataUrl: `data:${img.mimeType};base64,${img.base64}`,
        });
      } else {
        items.push({
          id: att.id || `stored-img-${Date.now()}-${idx}`,
          kind: "image",
          name: att.name,
          mimeType: img.mimeType,
          sizeBytes: img.sizeBytes,
          category: "image",
          fileExt: att.fileExt,
          summary: att.summary,
          omitted: true,
        });
      }
      continue;
    }

    const remain = Math.max(0, maxTotalChars - totalExcerptChars);
    const keepLen = Math.min(MAX_STORED_FILE_EXCERPT_CHARS, remain);
    const excerpt =
      keepLen > 0 && att.extractedText
        ? att.extractedText.slice(0, keepLen)
        : undefined;
    if (excerpt) totalExcerptChars += excerpt.length;

    items.push({
      id: att.id || `stored-file-${Date.now()}-${idx}`,
      kind: "file",
      name: att.name,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      category: att.category,
      fileExt: att.fileExt,
      summary: att.summary,
      entryCount: att.entryCount,
      pageCount: att.pageCount,
      truncated: att.truncated || (Boolean(att.extractedText) && att.extractedText.length > keepLen),
      omitted: true,
      extractedText: excerpt,
    });
  }

  return items;
}

export function stripServerOnlyAttachmentFields(
  items: StoredAiImageItem[]
): StoredAiImageItem[] {
  return items.map(({ extractedText: _drop, ...rest }) => rest);
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function listAiChatSessions(
  _userIdOrUndefined?: string,
  search?: string,
  limit = 60
): Promise<SerializedAiChatSessionSummary[]> {
  const q = String(search || "").trim();
  const rows = await prisma.aiChatSession.findMany({
    where: q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { last_message_preview: { contains: q, mode: "insensitive" } },
            { user_name: { contains: q, mode: "insensitive" } },
          ],
        }
      : undefined,
    orderBy: { updated_at: "desc" },
    take: Math.min(100, Math.max(1, limit)),
  });

  return rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    title: row.title,
    provider: row.provider,
    model: row.model,
    messageCount: row.message_count,
    lastMessagePreview: row.last_message_preview,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  }));
}

export async function getAiChatSessionDetail(
  sessionId: string,
  _userIdOrUndefined?: string
): Promise<{
  session: SerializedAiChatSessionSummary & { geminiInteractionId: string | null };
  messages: SerializedAiChatMessage[];
} | null> {
  const row = await prisma.aiChatSession.findUnique({
    where: { id: sessionId },
    include: {
      messages: {
        orderBy: { created_at: "asc" },
        take: 250,
      },
    },
  });

  if (!row) return null;

  return {
    session: {
      id: row.id,
      userId: row.user_id,
      userName: row.user_name,
      title: row.title,
      provider: row.provider,
      model: row.model,
      geminiInteractionId: row.gemini_interaction_id,
      messageCount: row.message_count,
      lastMessagePreview: row.last_message_preview,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    },
    messages: row.messages.map((m) => {
      const images = safeJsonParse<StoredAiImageItem[]>(m.images_json, []);
      const traces = safeJsonParse<AiToolTrace[]>(m.traces_json, []);
      const pendingApprovals = safeJsonParse<AiPendingCommandAction[]>(
        m.pending_approvals_json,
        []
      );
      const approvalStates = safeJsonParse<Record<string, Record<string, unknown>>>(
        m.approval_states_json,
        {}
      );
      const generatedFiles = safeJsonParse<AiGeneratedFileMeta[]>(
        m.generated_files_json,
        []
      );
      return {
        id: m.id,
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
        images:
          images.length > 0 ? stripServerOnlyAttachmentFields(images) : undefined,
        createdAt: m.created_at.toISOString(),
        provider: m.provider || undefined,
        model: m.model || undefined,
        traces: traces.length > 0 ? traces : undefined,
        pendingApprovals: pendingApprovals.length > 0 ? pendingApprovals : undefined,
        approvalStates:
          Object.keys(approvalStates).length > 0 ? approvalStates : undefined,
        generatedFiles: generatedFiles.length > 0 ? generatedFiles : undefined,
        tokensUsed: m.tokens_used,
        isError: m.is_error,
      };
    }),
  };
}

export async function getAiSessionHistoryForModel(
  sessionId: string,
  _userIdOrUndefined?: string,
  maxMessages = 16
): Promise<{
  geminiInteractionId: string | null;
  history: AiChatHistoryMessage[];
}> {
  const session = await prisma.aiChatSession.findUnique({
    where: { id: sessionId },
    select: {
      gemini_interaction_id: true,
      messages: {
        where: { is_error: false },
        orderBy: { created_at: "desc" },
        take: maxMessages,
        select: {
          role: true,
          content: true,
          images_json: true,
        },
      },
    },
  });

  if (!session) {
    return { geminiInteractionId: null, history: [] };
  }

  const ordered = [...session.messages].reverse();
  return {
    geminiInteractionId: session.gemini_interaction_id,
    history: ordered.map((m) => {
      const items = safeJsonParse<StoredAiImageItem[]>(m.images_json, []);
      const imgs = items.filter((it) => it.kind !== "file");
      const files = items.filter((it) => it.kind === "file");

      let content = m.content;
      if (imgs.length > 0) {
        content += `\n[Lampiran: ${imgs.length} foto]`;
      }
      if (files.length > 0) {
        const fileSummaryBlocks = files.map((f) => {
          const header = `[Lampiran File: ${f.name}${f.summary ? ` — ${f.summary}` : ""}]`;
          if (f.extractedText) {
            return `${header}\n${f.extractedText.slice(0, 6000)}`;
          }
          return header;
        });
        content += `\n\n${fileSummaryBlocks.join("\n\n")}`;
      }
      return {
        role: m.role === "assistant" ? "assistant" : "user",
        content: content.slice(0, 18000),
      };
    }),
  };
}

export async function ensureAiChatSession(params: {
  sessionId?: string | null;
  userId: string;
  userName: string;
  firstMessage: string;
  imageCount?: number;
  fileNames?: string[];
}): Promise<{ id: string; title: string; created: boolean }> {
  if (params.sessionId) {
    const existing = await prisma.aiChatSession.findUnique({
      where: { id: params.sessionId },
      select: { id: true, title: true },
    });
    if (existing) {
      return { id: existing.id, title: existing.title, created: false };
    }
  }

  const title = buildChatSessionTitle(
    params.firstMessage,
    params.imageCount,
    params.fileNames
  );
  const created = await prisma.aiChatSession.create({
    data: {
      user_id: params.userId,
      user_name: params.userName,
      title,
      message_count: 0,
      last_message_preview: buildMessagePreview(params.firstMessage),
    },
    select: { id: true, title: true },
  });

  return { id: created.id, title: created.title, created: true };
}

export async function appendAiChatMessage(params: {
  sessionId: string;
  role: "user" | "assistant";
  content: string;
  images?: StoredAiImageItem[];
  provider?: string | null;
  model?: string | null;
  traces?: AiToolTrace[];
  pendingApprovals?: AiPendingCommandAction[];
  generatedFiles?: AiGeneratedFileMeta[];
  tokensUsed?: number | null;
  isError?: boolean;
  geminiInteractionId?: string | null;
}): Promise<{ id: string; createdAt: string }> {
  const preview = buildMessagePreview(params.content);

  const msg = await prisma.$transaction(async (tx) => {
    const created = await tx.aiChatMessage.create({
      data: {
        session_id: params.sessionId,
        role: params.role,
        content: params.content,
        images_json:
          params.images && params.images.length > 0
            ? JSON.stringify(params.images)
            : null,
        provider: params.provider || null,
        model: params.model || null,
        traces_json:
          params.traces && params.traces.length > 0
            ? JSON.stringify(params.traces)
            : null,
        pending_approvals_json:
          params.pendingApprovals && params.pendingApprovals.length > 0
            ? JSON.stringify(params.pendingApprovals)
            : null,
        generated_files_json:
          params.generatedFiles && params.generatedFiles.length > 0
            ? JSON.stringify(params.generatedFiles)
            : null,
        tokens_used:
          typeof params.tokensUsed === "number" ? params.tokensUsed : null,
        is_error: Boolean(params.isError),
      },
      select: { id: true, created_at: true },
    });

    await tx.aiChatSession.update({
      where: { id: params.sessionId },
      data: {
        message_count: { increment: 1 },
        last_message_preview: preview || undefined,
        ...(params.provider ? { provider: params.provider } : {}),
        ...(params.model ? { model: params.model } : {}),
        ...(params.geminiInteractionId !== undefined
          ? { gemini_interaction_id: params.geminiInteractionId }
          : {}),
        updated_at: new Date(),
      },
    });

    return created;
  });

  return { id: msg.id, createdAt: msg.created_at.toISOString() };
}

export async function renameAiChatSession(
  sessionId: string,
  _userIdOrUndefined: string | undefined,
  title: string
): Promise<SerializedAiChatSessionSummary | null> {
  const cleanTitle = String(title || "").replace(/\s+/g, " ").trim().slice(0, 100);
  if (!cleanTitle) {
    throw new Error("Judul riwayat chat tidak boleh kosong.");
  }

  const existing = await prisma.aiChatSession.findUnique({
    where: { id: sessionId },
    select: { id: true },
  });
  if (!existing) return null;

  const updated = await prisma.aiChatSession.update({
    where: { id: sessionId },
    data: { title: cleanTitle, updated_at: new Date() },
  });

  return {
    id: updated.id,
    userId: updated.user_id,
    userName: updated.user_name,
    title: updated.title,
    provider: updated.provider,
    model: updated.model,
    messageCount: updated.message_count,
    lastMessagePreview: updated.last_message_preview,
    createdAt: updated.created_at.toISOString(),
    updatedAt: updated.updated_at.toISOString(),
  };
}

export async function deleteAiChatSession(
  sessionId: string,
  _userIdOrUndefined?: string
): Promise<boolean> {
  const result = await prisma.aiChatSession.deleteMany({
    where: { id: sessionId },
  });
  return result.count > 0;
}

export async function updateAiMessageApprovalState(params: {
  sessionId: string;
  userId?: string;
  messageId: string;
  actionId: string;
  approvalState: Record<string, unknown>;
}): Promise<boolean> {
  const msg = await prisma.aiChatMessage.findFirst({
    where: {
      id: params.messageId,
      session_id: params.sessionId,
    },
    select: { id: true, approval_states_json: true },
  });
  if (!msg) return false;

  const current = safeJsonParse<Record<string, Record<string, unknown>>>(
    msg.approval_states_json,
    {}
  );
  current[params.actionId] = params.approvalState;

  await prisma.$transaction([
    prisma.aiChatMessage.update({
      where: { id: msg.id },
      data: { approval_states_json: JSON.stringify(current) },
    }),
    prisma.aiChatSession.update({
      where: { id: params.sessionId },
      data: { updated_at: new Date() },
    }),
  ]);
  return true;
}
