import { GoogleGenAI } from "@google/genai";
import { buildActisAiSystemInstruction } from "@/lib/aiKnowledgeBase";
import {
  getResolvedServerAiConfig,
  validateAiBaseUrl,
  type AiProviderType,
} from "@/lib/aiSettingsStore";
import {
  ACTIS_AI_TOOL_DECLARATIONS,
  executeActisAiTool,
  type AiPendingCommandAction,
  type AiToolExecutionContext,
  type AiToolTrace,
} from "@/lib/aiTools";
import type { ValidatedAiImage } from "@/lib/aiImageUtils";
import type { AiGeneratedFileMeta } from "@/lib/aiFileGenerator";

export interface AiChatHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiChatResult {
  reply: string;
  provider: AiProviderType;
  model: string;
  modelSubstitutedFrom?: string;
  interactionId?: string | null;
  traces: AiToolTrace[];
  pendingApprovals: AiPendingCommandAction[];
  generatedFiles: AiGeneratedFileMeta[];
  tokensUsed?: number | null;
}

const MAX_TOOL_ROUNDS = 6;

function buildConversationTranscriptPrompt(
  messages: AiChatHistoryMessage[],
  latestUserMessage: string
): string {
  const recent = messages.slice(-10);
  if (recent.length === 0) return latestUserMessage;
  const formattedHistory = recent
    .map((m) => `${m.role === "user" ? "User (Administrator)" : "Assistant"}:\n${m.content}`)
    .join("\n\n---\n\n");
  return `Konteks percakapan sebelumnya:\n${formattedHistory}\n\n---\n\nPertanyaan terbaru Administrator:\n${latestUserMessage}`;
}

function extractGeminiOutputText(interaction: any): string {
  if (typeof interaction?.output_text === "string" && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  const textParts: string[] = [];
  for (const step of steps) {
    if (step?.type === "model_output" && Array.isArray(step.content)) {
      for (const block of step.content) {
        if (block?.type === "text" && typeof block.text === "string") {
          textParts.push(block.text);
        }
      }
    }
  }
  return textParts.join("\n").trim();
}

async function runGeminiInteractionTurn(params: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  history: AiChatHistoryMessage[];
  userMessage: string;
  images: ValidatedAiImage[];
  previousInteractionId?: string | null;
  ctx: AiToolExecutionContext;
}): Promise<{ reply: string; interactionId: string | null; tokensUsed: number | null }> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey });

  const geminiTools = ACTIS_AI_TOOL_DECLARATIONS.map((t) => ({
    type: "function" as const,
    name: t.name,
    description: t.description,
    parameters: t.parameters,
  }));

  const buildGeminiInput = (text: string) => {
    if (params.images.length === 0) return text;
    return [
      { type: "text" as const, text },
      ...params.images.map((img) => ({
        type: "image" as const,
        data: img.base64,
        mime_type: img.mimeType,
      })),
    ];
  };

  let interaction: any;
  let totalTokens: number | null = null;

  params.ctx.onProgress?.({
    type: "status",
    message:
      params.images.length > 0
        ? `Mengirim pesan & ${params.images.length} gambar ke ${params.model}...`
        : `Menghubungi ${params.model}...`,
  });

  const startWithFullContext = async () =>
    ai.interactions.create({
      model: params.model,
      system_instruction: params.systemInstruction,
      tools: geminiTools,
      store: true,
      input: buildGeminiInput(
        buildConversationTranscriptPrompt(params.history, params.userMessage)
      ),
    });

  if (params.previousInteractionId) {
    try {
      interaction = await ai.interactions.create({
        model: params.model,
        system_instruction: params.systemInstruction,
        tools: geminiTools,
        store: true,
        previous_interaction_id: params.previousInteractionId,
        input: buildGeminiInput(params.userMessage),
      });
    } catch {
      // Previous interaction expired or switched model/key — replay compact transcript cleanly
      interaction = await startWithFullContext();
    }
  } else {
    interaction = await startWithFullContext();
  }

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    if (typeof interaction?.usage?.total_tokens === "number") {
      totalTokens = interaction.usage.total_tokens;
    }
    const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
    const functionCalls = steps.filter((s: any) => s?.type === "function_call");
    if (functionCalls.length === 0) {
      break;
    }

    const functionResults: Array<{
      type: "function_result";
      call_id: string;
      name: string;
      result: string;
      is_error?: boolean;
    }> = [];

    for (const fc of functionCalls) {
      const args =
        fc.arguments && typeof fc.arguments === "object" ? fc.arguments : {};
      const exec = await executeActisAiTool(fc.name, args, params.ctx);
      functionResults.push({
        type: "function_result",
        call_id: fc.id,
        name: fc.name,
        is_error: !exec.ok,
        result: JSON.stringify(exec.data),
      });
    }

    params.ctx.onProgress?.({
      type: "status",
      message: `Menganalisis hasil tool bersama ${params.model}...`,
    });

    interaction = await ai.interactions.create({
      model: params.model,
      system_instruction: params.systemInstruction,
      tools: geminiTools,
      store: true,
      previous_interaction_id: interaction.id,
      input: functionResults,
    });
  }

  if (typeof interaction?.usage?.total_tokens === "number") {
    totalTokens = interaction.usage.total_tokens;
  }

  const reply =
    extractGeminiOutputText(interaction) ||
    "Permintaan selesai diproses, namun model tidak mengembalikan teks tambahan.";

  return {
    reply,
    interactionId: typeof interaction?.id === "string" ? interaction.id : null,
    tokensUsed: totalTokens,
  };
}

async function runOpenAiCompatibleTurn(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  history: AiChatHistoryMessage[];
  userMessage: string;
  images: ValidatedAiImage[];
  ctx: AiToolExecutionContext;
}): Promise<{ reply: string; tokensUsed: number | null }> {
  const endpoint = `${params.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const openAiTools = ACTIS_AI_TOOL_DECLARATIONS.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));

  const userContent: any =
    params.images.length > 0
      ? [
          { type: "text", text: params.userMessage },
          ...params.images.map((img) => ({
            type: "image_url",
            image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
          })),
        ]
      : params.userMessage;

  const messages: any[] = [
    { role: "system", content: params.systemInstruction },
    ...params.history.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: "user", content: userContent },
  ];

  params.ctx.onProgress?.({
    type: "status",
    message: `Menghubungi ${params.model}...`,
  });

  let totalTokens: number | null = null;
  let lastAssistantText = "";

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (params.apiKey) {
      headers.Authorization = `Bearer ${params.apiKey}`;
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        model: params.model,
        messages,
        tools: openAiTools,
        tool_choice: "auto",
      }),
    });

    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const errDetail =
        json?.error?.message || json?.message || `HTTP ${res.status} dari endpoint AI`;
      throw new Error(errDetail);
    }

    if (typeof json?.usage?.total_tokens === "number") {
      totalTokens = json.usage.total_tokens;
    }

    const msg = json?.choices?.[0]?.message;
    if (!msg) {
      throw new Error("Respons API AI tidak mengandung choices[0].message.");
    }

    lastAssistantText = typeof msg.content === "string" ? msg.content.trim() : "";
    const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];

    messages.push(msg);

    if (toolCalls.length === 0) {
      break;
    }

    for (const tc of toolCalls) {
      const fnName = tc?.function?.name || "";
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs =
          typeof tc?.function?.arguments === "string"
            ? JSON.parse(tc.function.arguments)
            : tc?.function?.arguments || {};
      } catch {
        parsedArgs = {};
      }

      const exec = await executeActisAiTool(fnName, parsedArgs, params.ctx);
      messages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: JSON.stringify(exec.data),
      });
    }
  }

  return {
    reply:
      lastAssistantText ||
      "Permintaan selesai diproses, namun model tidak mengembalikan teks tambahan.",
    tokensUsed: totalTokens,
  };
}

async function runAnthropicTurn(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  history: AiChatHistoryMessage[];
  userMessage: string;
  images: ValidatedAiImage[];
  ctx: AiToolExecutionContext;
}): Promise<{ reply: string; tokensUsed: number | null }> {
  const endpoint = `${params.baseUrl.replace(/\/+$/, "")}/v1/messages`;
  const anthropicTools = ACTIS_AI_TOOL_DECLARATIONS.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters,
  }));

  const userContent: any =
    params.images.length > 0
      ? [
          ...params.images.map((img) => ({
            type: "image",
            source: { type: "base64", media_type: img.mimeType, data: img.base64 },
          })),
          { type: "text", text: params.userMessage },
        ]
      : params.userMessage;

  const messages: any[] = [
    ...params.history.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: "user", content: userContent },
  ];

  params.ctx.onProgress?.({
    type: "status",
    message: `Menghubungi ${params.model}...`,
  });

  let totalTokens: number | null = null;
  let lastText = "";

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": params.apiKey,
        "anthropic-version": "2023-06-01",
      },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        model: params.model,
        max_tokens: 4096,
        system: params.systemInstruction,
        tools: anthropicTools,
        messages,
      }),
    });

    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(json?.error?.message || `HTTP ${res.status} dari Anthropic API`);
    }

    if (json?.usage && typeof json.usage.input_tokens === "number") {
      totalTokens = (json.usage.input_tokens || 0) + (json.usage.output_tokens || 0);
    }

    const blocks = Array.isArray(json?.content) ? json.content : [];
    const textBlocks = blocks
      .filter((b: any) => b?.type === "text" && typeof b.text === "string")
      .map((b: any) => b.text);
    lastText = textBlocks.join("\n").trim();

    const toolUseBlocks = blocks.filter((b: any) => b?.type === "tool_use");
    messages.push({ role: "assistant", content: blocks });

    if (toolUseBlocks.length === 0) {
      break;
    }

    const toolResults: any[] = [];
    for (const tu of toolUseBlocks) {
      const exec = await executeActisAiTool(
        tu.name,
        tu.input && typeof tu.input === "object" ? tu.input : {},
        params.ctx
      );
      toolResults.push({
        type: "tool_result",
        tool_use_id: tu.id,
        is_error: !exec.ok,
        content: JSON.stringify(exec.data),
      });
    }
    messages.push({ role: "user", content: toolResults });
  }

  return {
    reply:
      lastText ||
      "Permintaan selesai diproses, namun model tidak mengembalikan teks tambahan.",
    tokensUsed: totalTokens,
  };
}

export async function runActisAiChat(params: {
  sessionId?: string | null;
  sessionCookie?: string | null;
  message: string;
  history: AiChatHistoryMessage[];
  images?: ValidatedAiImage[];
  previousInteractionId?: string | null;
  adminUser: {
    id: string;
    nama: string;
    email: string;
    role: string;
  };
  clientIp: string;
  userAgent: string;
  onProgress?: (event: {
    type: "status" | "trace";
    message?: string;
    trace?: AiToolTrace;
  }) => void;
}): Promise<AiChatResult> {
  const config = await getResolvedServerAiConfig();

  if (!config.enabled) {
    throw new Error(
      "Fitur ACTIS AI Assistant sedang dinonaktifkan di Pengaturan AI Administrator."
    );
  }

  const requiresKey = config.provider !== "openai_compatible";
  if (requiresKey && !config.apiKey) {
    throw new Error(
      `API Key untuk provider '${config.provider}' belum diisi. Buka panel Pengaturan AI di halaman ini untuk memasukkan API Key terlebih dahulu.`
    );
  }

  const systemInstruction = buildActisAiSystemInstruction({
    adminName: params.adminUser.nama,
    executionPolicy: config.executionPolicy,
    customSystemNotes: config.customSystemNotes,
  });

  const images = Array.isArray(params.images) ? params.images : [];
  const ctx: AiToolExecutionContext = {
    sessionId: params.sessionId || null,
    sessionCookie: params.sessionCookie || null,
    adminUser: params.adminUser,
    clientIp: params.clientIp,
    userAgent: params.userAgent,
    executionPolicy: config.executionPolicy,
    traces: [],
    pendingApprovals: [],
    generatedFiles: [],
    onProgress: params.onProgress,
  };

  if (config.provider === "gemini") {
    const out = await runGeminiInteractionTurn({
      apiKey: config.apiKey,
      model: config.model,
      systemInstruction,
      history: params.history,
      userMessage: params.message,
      images,
      previousInteractionId: params.previousInteractionId,
      ctx,
    });
    return {
      reply: out.reply,
      provider: config.provider,
      model: config.model,
      modelSubstitutedFrom: config.modelSubstitutedFrom,
      interactionId: out.interactionId,
      traces: ctx.traces,
      pendingApprovals: ctx.pendingApprovals,
      generatedFiles: ctx.generatedFiles,
      tokensUsed: out.tokensUsed,
    };
  }

  if (config.provider === "anthropic") {
    const out = await runAnthropicTurn({
      baseUrl: config.baseUrl || "https://api.anthropic.com",
      apiKey: config.apiKey,
      model: config.model,
      systemInstruction,
      history: params.history,
      userMessage: params.message,
      images,
      ctx,
    });
    return {
      reply: out.reply,
      provider: config.provider,
      model: config.model,
      traces: ctx.traces,
      pendingApprovals: ctx.pendingApprovals,
      generatedFiles: ctx.generatedFiles,
      tokensUsed: out.tokensUsed,
    };
  }

  const out = await runOpenAiCompatibleTurn({
    baseUrl: config.baseUrl || "https://api.openai.com/v1",
    apiKey: config.apiKey,
    model: config.model,
    systemInstruction,
    history: params.history,
    userMessage: params.message,
    images,
    ctx,
  });

  return {
    reply: out.reply,
    provider: config.provider,
    model: config.model,
    traces: ctx.traces,
    pendingApprovals: ctx.pendingApprovals,
    generatedFiles: ctx.generatedFiles,
    tokensUsed: out.tokensUsed,
  };
}

export async function testAiProviderConnection(override?: {
  provider: AiProviderType;
  model: string;
  baseUrl?: string;
  apiKey?: string;
}): Promise<{ ok: boolean; provider: AiProviderType; model: string; reply: string; durationMs: number }> {
  const startedAt = Date.now();
  const current = await getResolvedServerAiConfig();
  const provider = override?.provider || current.provider;
  const model =
    provider === "gemini"
      ? (await import("@/lib/aiCommandClassifier")).normalizeGeminiModelId(override?.model || current.model).model
      : (override?.model || current.model);
  const apiKey = (override?.apiKey?.trim() || current.apiKey).trim();
  const rawBaseUrl = override?.baseUrl?.trim() || current.baseUrl;
  const urlCheck = validateAiBaseUrl(provider, rawBaseUrl);
  if (!urlCheck.ok) {
    throw new Error(urlCheck.error);
  }
  const baseUrl = urlCheck.url;

  if (provider !== "openai_compatible" && !apiKey) {
    throw new Error(`API Key untuk '${provider}' belum tersedia.`);
  }

  if (provider === "gemini") {
    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model,
      store: false,
      input: "Balas singkat: OK, koneksi ACTIS AI Gemini aktif.",
    });
    const reply = extractGeminiOutputText(interaction) || "OK";
    return {
      ok: true,
      provider,
      model,
      reply,
      durationMs: Date.now() - startedAt,
    };
  }

  if (provider === "anthropic") {
    const res = await fetch(`${baseUrl || "https://api.anthropic.com"}/v1/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        model,
        max_tokens: 64,
        messages: [{ role: "user", content: "Balas singkat: OK" }],
      }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(json?.error?.message || `HTTP ${res.status}`);
    }
    const text =
      (Array.isArray(json?.content)
        ? json.content.find((b: any) => b?.type === "text")?.text
        : "") || "OK";
    return {
      ok: true,
      provider,
      model,
      reply: text,
      durationMs: Date.now() - startedAt,
    };
  }

  const endpoint = `${baseUrl || "https://api.openai.com/v1"}/chat/completions`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model,
      max_tokens: 64,
      messages: [{ role: "user", content: "Balas singkat: OK" }],
    }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.error?.message || json?.message || `HTTP ${res.status}`);
  }
  const reply = json?.choices?.[0]?.message?.content || "OK";
  return {
    ok: true,
    provider,
    model,
    reply,
    durationMs: Date.now() - startedAt,
  };
}
