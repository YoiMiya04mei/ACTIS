import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/backupCrypto";
import { normalizeGeminiModelId } from "@/lib/aiCommandClassifier";
import { isRestrictedNetworkTarget } from "@/lib/networkSafety";

export const AI_ASSISTANT_SETTING_KEY = "actis_ai_assistant_config_v1";

export type AiProviderType =
  | "gemini"
  | "openai"
  | "openai_compatible"
  | "anthropic";

export type AiExecutionPolicy =
  | "approval_for_config"
  | "read_only_only"
  | "allow_all_with_confirm_critical";

export interface StoredAiSettingsRaw {
  provider: AiProviderType;
  enabled: boolean;
  model: string;
  baseUrl?: string | null;
  apiKeyEnc?: string | null;
  executionPolicy: AiExecutionPolicy;
  customSystemNotes?: string | null;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export interface SafeAiSettings {
  provider: AiProviderType;
  enabled: boolean;
  model: string;
  baseUrl: string;
  hasStoredApiKey: boolean;
  hasEffectiveApiKey: boolean;
  usingEnvKey: boolean;
  apiKeyMasked: string;
  executionPolicy: AiExecutionPolicy;
  customSystemNotes: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface ResolvedServerAiConfig {
  provider: AiProviderType;
  enabled: boolean;
  model: string;
  modelSubstitutedFrom?: string;
  baseUrl: string;
  apiKey: string;
  executionPolicy: AiExecutionPolicy;
  customSystemNotes: string;
}

export const AI_PROVIDER_PRESETS: Record<
  AiProviderType,
  {
    label: string;
    defaultModel: string;
    defaultBaseUrl: string;
    requiresApiKey: boolean;
    modelSuggestions: Array<{ id: string; label: string }>;
  }
> = {
  gemini: {
    label: "Google Gemini (Official SDK)",
    defaultModel: "gemini-helium",
    defaultBaseUrl: "",
    requiresApiKey: true,
    modelSuggestions: [
      { id: "gemini-helium", label: "gemini-helium (Default Cepat & Hemat Token)" },
      { id: "gemini-4-neon", label: "gemini-4-neon (Frontier Cepat)" },
      { id: "gemini-4-carbon", label: "gemini-4-carbon (Reasoning Mendalam)" },
      { id: "gemini-3.5-flash-lite", label: "gemini-3.5-flash-lite (Ultra Ringan)" },
    ],
  },
  openai: {
    label: "OpenAI (ChatGPT API)",
    defaultModel: "gpt-4.1",
    defaultBaseUrl: "https://api.openai.com/v1",
    requiresApiKey: true,
    modelSuggestions: [
      { id: "gpt-4.1", label: "gpt-4.1 (Flagship Coding & Tools)" },
      { id: "gpt-4.1-mini", label: "gpt-4.1-mini (Cepat & Efisien)" },
      { id: "gpt-4o", label: "gpt-4o (Multimodal Serbaguna)" },
      { id: "o4-mini", label: "o4-mini (Reasoning)" },
    ],
  },
  openai_compatible: {
    label: "OpenAI-Compatible (Ollama / OpenRouter / Groq / DeepSeek)",
    defaultModel: "llama-3.3-70b-versatile",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    requiresApiKey: false,
    modelSuggestions: [
      { id: "llama-3.3-70b-versatile", label: "Groq: llama-3.3-70b-versatile" },
      { id: "deepseek-chat", label: "DeepSeek: deepseek-chat" },
      { id: "qwen2.5-coder:14b", label: "Ollama Lokal: qwen2.5-coder:14b" },
      { id: "openai/gpt-4o-mini", label: "OpenRouter: openai/gpt-4o-mini" },
    ],
  },
  anthropic: {
    label: "Anthropic Claude",
    defaultModel: "claude-sonnet-4-20250514",
    defaultBaseUrl: "https://api.anthropic.com",
    requiresApiKey: true,
    modelSuggestions: [
      { id: "claude-sonnet-4-20250514", label: "claude-sonnet-4-20250514" },
      { id: "claude-3-5-haiku-latest", label: "claude-3-5-haiku-latest" },
    ],
  },
};

function getEnvApiKeyForProvider(provider: AiProviderType): string {
  if (provider === "gemini") {
    return (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  }
  if (provider === "openai") {
    return (process.env.OPENAI_API_KEY || "").trim();
  }
  if (provider === "anthropic") {
    return (process.env.ANTHROPIC_API_KEY || "").trim();
  }
  return (process.env.AI_COMPATIBLE_API_KEY || "").trim();
}

export function maskApiKeyPreview(plainKey: string): string {
  const clean = plainKey.trim();
  if (!clean) return "";
  if (clean.length <= 8) return "••••••••";
  return `${clean.slice(0, 4)}••••••••${clean.slice(-4)}`;
}

export function validateAiBaseUrl(
  provider: AiProviderType,
  rawUrl: string | null | undefined
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = (rawUrl || "").trim().replace(/\/+$/, "");
  if (!trimmed) {
    return {
      ok: true,
      url: AI_PROVIDER_PRESETS[provider]?.defaultBaseUrl || "",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Format Base URL AI tidak valid." };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "Base URL AI harus menggunakan protokol HTTP atau HTTPS." };
  }

  const hostLower = parsed.hostname.toLowerCase();
  // Always block cloud metadata endpoints
  if (
    hostLower === "169.254.169.254" ||
    hostLower.startsWith("169.254.") ||
    hostLower.includes("metadata.google")
  ) {
    return { ok: false, error: "Alamat metadata cloud dilarang pada Base URL." };
  }

  if (provider !== "openai_compatible") {
    if (parsed.protocol !== "https:") {
      return { ok: false, error: "Provider cloud wajib menggunakan HTTPS." };
    }
    if (isRestrictedNetworkTarget(hostLower)) {
      return { ok: false, error: "Target jaringan lokal dilarang untuk provider cloud." };
    }
  }

  return { ok: true, url: parsed.toString().replace(/\/+$/, "") };
}

function defaultRawSettings(): StoredAiSettingsRaw {
  return {
    provider: "gemini",
    enabled: true,
    model: "gemini-helium",
    baseUrl: "",
    apiKeyEnc: null,
    executionPolicy: "approval_for_config",
    customSystemNotes: "",
    updatedAt: null,
    updatedBy: null,
  };
}

export async function getRawAiSettings(): Promise<StoredAiSettingsRaw> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: AI_ASSISTANT_SETTING_KEY },
  });
  if (!row?.value) {
    return defaultRawSettings();
  }

  try {
    const parsed = JSON.parse(row.value) as Partial<StoredAiSettingsRaw>;
    const provider: AiProviderType =
      parsed.provider === "openai" ||
      parsed.provider === "openai_compatible" ||
      parsed.provider === "anthropic"
        ? parsed.provider
        : "gemini";

    const policy: AiExecutionPolicy =
      parsed.executionPolicy === "read_only_only" ||
      parsed.executionPolicy === "allow_all_with_confirm_critical"
        ? parsed.executionPolicy
        : "approval_for_config";

    const preset = AI_PROVIDER_PRESETS[provider];
    const model =
      typeof parsed.model === "string" && parsed.model.trim()
        ? parsed.model.trim()
        : preset.defaultModel;

    return {
      provider,
      enabled: parsed.enabled !== false,
      model,
      baseUrl: typeof parsed.baseUrl === "string" ? parsed.baseUrl : preset.defaultBaseUrl,
      apiKeyEnc: typeof parsed.apiKeyEnc === "string" ? parsed.apiKeyEnc : null,
      executionPolicy: policy,
      customSystemNotes:
        typeof parsed.customSystemNotes === "string" ? parsed.customSystemNotes : "",
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : row.updated_at.toISOString(),
      updatedBy: typeof parsed.updatedBy === "string" ? parsed.updatedBy : null,
    };
  } catch {
    return defaultRawSettings();
  }
}

export async function getResolvedServerAiConfig(): Promise<ResolvedServerAiConfig> {
  const raw = await getRawAiSettings();
  const storedKey = decryptSecret(raw.apiKeyEnc) || "";
  const envKey = getEnvApiKeyForProvider(raw.provider);
  const apiKey = storedKey || envKey;

  let model = raw.model || AI_PROVIDER_PRESETS[raw.provider].defaultModel;
  let modelSubstitutedFrom: string | undefined;

  if (raw.provider === "gemini") {
    const norm = normalizeGeminiModelId(model);
    model = norm.model;
    modelSubstitutedFrom = norm.substitutedFrom;
  }

  return {
    provider: raw.provider,
    enabled: raw.enabled,
    model,
    modelSubstitutedFrom,
    baseUrl: (raw.baseUrl || AI_PROVIDER_PRESETS[raw.provider].defaultBaseUrl).replace(/\/+$/, ""),
    apiKey,
    executionPolicy: raw.executionPolicy,
    customSystemNotes: raw.customSystemNotes || "",
  };
}

export async function getSafeAiSettings(): Promise<SafeAiSettings> {
  const raw = await getRawAiSettings();
  const storedKey = decryptSecret(raw.apiKeyEnc) || "";
  const envKey = getEnvApiKeyForProvider(raw.provider);
  const effectiveKey = storedKey || envKey;

  return {
    provider: raw.provider,
    enabled: raw.enabled,
    model:
      raw.provider === "gemini"
        ? normalizeGeminiModelId(raw.model).model
        : raw.model,
    baseUrl: raw.baseUrl || AI_PROVIDER_PRESETS[raw.provider].defaultBaseUrl,
    hasStoredApiKey: Boolean(storedKey),
    hasEffectiveApiKey: Boolean(effectiveKey),
    usingEnvKey: !storedKey && Boolean(envKey),
    apiKeyMasked: storedKey
      ? maskApiKeyPreview(storedKey)
      : envKey
      ? `ENV (${maskApiKeyPreview(envKey)})`
      : "",
    executionPolicy: raw.executionPolicy,
    customSystemNotes: raw.customSystemNotes || "",
    updatedAt: raw.updatedAt || null,
    updatedBy: raw.updatedBy || null,
  };
}

export async function saveAiSettings(
  input: {
    provider: AiProviderType;
    enabled: boolean;
    model: string;
    baseUrl?: string;
    apiKey?: string;
    clearApiKey?: boolean;
    executionPolicy: AiExecutionPolicy;
    customSystemNotes?: string;
  },
  actorName: string
): Promise<SafeAiSettings> {
  const prev = await getRawAiSettings();
  const urlCheck = validateAiBaseUrl(input.provider, input.baseUrl);
  if (!urlCheck.ok) {
    throw new Error(urlCheck.error);
  }

  let nextApiKeyEnc = prev.apiKeyEnc || null;
  if (input.clearApiKey) {
    nextApiKeyEnc = null;
  } else if (typeof input.apiKey === "string" && input.apiKey.trim()) {
    nextApiKeyEnc = encryptSecret(input.apiKey.trim());
  }

  let finalModel = (input.model || "").trim() || AI_PROVIDER_PRESETS[input.provider].defaultModel;
  if (input.provider === "gemini") {
    finalModel = normalizeGeminiModelId(finalModel).model;
  }

  const nextRaw: StoredAiSettingsRaw = {
    provider: input.provider,
    enabled: Boolean(input.enabled),
    model: finalModel,
    baseUrl: urlCheck.url,
    apiKeyEnc: nextApiKeyEnc,
    executionPolicy: input.executionPolicy,
    customSystemNotes: String(input.customSystemNotes || "").slice(0, 4000),
    updatedAt: new Date().toISOString(),
    updatedBy: actorName || "Administrator",
  };

  await prisma.systemSetting.upsert({
    where: { key: AI_ASSISTANT_SETTING_KEY },
    update: { value: JSON.stringify(nextRaw) },
    create: { key: AI_ASSISTANT_SETTING_KEY, value: JSON.stringify(nextRaw) },
  });

  return getSafeAiSettings();
}

export async function updateAiExecutionPolicy(
  executionPolicy: AiExecutionPolicy,
  actorName: string
): Promise<SafeAiSettings> {
  const prev = await getRawAiSettings();
  const nextRaw: StoredAiSettingsRaw = {
    ...prev,
    executionPolicy,
    updatedAt: new Date().toISOString(),
    updatedBy: actorName || "Administrator",
  };

  await prisma.systemSetting.upsert({
    where: { key: AI_ASSISTANT_SETTING_KEY },
    update: { value: JSON.stringify(nextRaw) },
    create: { key: AI_ASSISTANT_SETTING_KEY, value: JSON.stringify(nextRaw) },
  });

  return getSafeAiSettings();
}
