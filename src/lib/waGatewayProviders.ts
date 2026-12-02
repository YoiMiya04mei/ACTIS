import {
  isWaGroupTarget,
  normalizeIndonesianPhoneDigits,
  toWhatsAppJid,
  type OnPremiseEngine,
  type WaGatewayProvider,
  type WaGroupInfo,
} from "@/lib/waGatewayTypes";
import {
  fetchBuiltinWaGroups,
  sendBuiltinWaMessage,
} from "@/lib/waGatewayBuiltin";

export interface WaDispatchCredentials {
  provider: WaGatewayProvider;
  onPremiseEngine: OnPremiseEngine;
  baseUrl: string;
  deviceId: string;
  apiKey: string;
  secretToken: string;
  templateName: string;
  templateLang: string;
}

export interface WaSendResult {
  success: boolean;
  provider: WaGatewayProvider;
  target: string;
  externalMessageId?: string;
  error?: string;
}

export interface WaFetchGroupsResult {
  success: boolean;
  groups: WaGroupInfo[];
  error?: string;
}

export function isValidHttpEndpointUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

async function httpJsonRequest(
  url: string,
  options: {
    method: "GET" | "POST";
    headers?: Record<string, string>;
    body?: unknown;
    timeoutMs?: number;
  }
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null; rawText: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 12_000);

  try {
    const res = await fetch(url, {
      method: options.method,
      headers: {
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    const rawText = await res.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = null;
    }

    return { ok: res.ok, status: res.status, data: parsed, rawText };
  } finally {
    clearTimeout(timeout);
  }
}

function extractHttpError(
  status: number,
  data: Record<string, unknown> | null,
  rawText: string
): string {
  const nestedError =
    data && typeof data.error === "object" && data.error !== null
      ? (data.error as Record<string, unknown>)
      : null;

  const candidate =
    nestedError?.message ||
    data?.message ||
    data?.reason ||
    data?.detail ||
    data?.error ||
    data?.status;

  if (typeof candidate === "string" && candidate.trim()) {
    return `${candidate.trim()} (HTTP ${status})`;
  }
  const snippet = rawText.trim().slice(0, 180);
  return snippet ? `HTTP ${status}: ${snippet}` : `HTTP Error ${status}`;
}

async function sendViaFonnte(
  creds: WaDispatchCredentials,
  target: string,
  message: string
): Promise<WaSendResult> {
  if (!creds.apiKey) {
    return {
      success: false,
      provider: "fonnte",
      target,
      error: "Token API Fonnte belum diisi.",
    };
  }

  const endpoint = isValidHttpEndpointUrl(creds.baseUrl)
    ? creds.baseUrl.trim()
    : "https://api.fonnte.com/send";

  const normalizedTarget = isWaGroupTarget(target)
    ? toWhatsAppJid(target)
    : normalizeIndonesianPhoneDigits(target) || target.trim();

  const res = await httpJsonRequest(endpoint, {
    method: "POST",
    headers: { Authorization: creds.apiKey },
    body: {
      target: normalizedTarget,
      message,
      countryCode: "62",
    },
  });

  if (!res.ok || res.data?.status === false) {
    return {
      success: false,
      provider: "fonnte",
      target,
      error: extractHttpError(res.status, res.data, res.rawText),
    };
  }

  const ids = Array.isArray(res.data?.id) ? res.data?.id : undefined;
  return {
    success: true,
    provider: "fonnte",
    target: normalizedTarget,
    externalMessageId: ids?.[0] ? String(ids[0]) : undefined,
  };
}

async function sendViaWatzap(
  creds: WaDispatchCredentials,
  target: string,
  message: string
): Promise<WaSendResult> {
  if (!creds.apiKey || !creds.secretToken) {
    return {
      success: false,
      provider: "watzap",
      target,
      error: "API Key dan Number Key WatZap wajib diisi.",
    };
  }

  const base = isValidHttpEndpointUrl(creds.baseUrl)
    ? creds.baseUrl.trim().replace(/\/+$/, "")
    : "https://api.watzap.id/v1";

  const isGroup = isWaGroupTarget(target);
  const endpoint = isGroup ? `${base}/send_message_group` : `${base}/send_message`;
  const payload = isGroup
    ? {
        api_key: creds.apiKey,
        number_key: creds.secretToken,
        group_id: toWhatsAppJid(target),
        message,
      }
    : {
        api_key: creds.apiKey,
        number_key: creds.secretToken,
        phone_no: normalizeIndonesianPhoneDigits(target) || target.trim(),
        message,
      };

  const res = await httpJsonRequest(endpoint, {
    method: "POST",
    body: payload,
  });

  const statusCode = String(res.data?.status ?? "");
  if (!res.ok || (statusCode && statusCode !== "200" && statusCode !== "true")) {
    return {
      success: false,
      provider: "watzap",
      target,
      error: extractHttpError(res.status, res.data, res.rawText),
    };
  }

  return {
    success: true,
    provider: "watzap",
    target,
    externalMessageId:
      typeof res.data?.worker_id === "string" ? res.data.worker_id : undefined,
  };
}

async function sendViaPushwa(
  creds: WaDispatchCredentials,
  target: string,
  message: string
): Promise<WaSendResult> {
  if (!creds.apiKey) {
    return {
      success: false,
      provider: "pushwa",
      target,
      error: "Token API PushWA belum diisi.",
    };
  }

  const endpoint = isValidHttpEndpointUrl(creds.baseUrl)
    ? creds.baseUrl.trim()
    : "https://dash.pushwa.com/api/kirimPesan";

  const cleanTarget = isWaGroupTarget(target)
    ? toWhatsAppJid(target)
    : normalizeIndonesianPhoneDigits(target) || target.trim();

  const res = await httpJsonRequest(endpoint, {
    method: "POST",
    body: {
      token: creds.apiKey,
      target: cleanTarget,
      type: "text",
      delay: "1",
      message,
    },
  });

  if (!res.ok || res.data?.status === false) {
    return {
      success: false,
      provider: "pushwa",
      target,
      error: extractHttpError(res.status, res.data, res.rawText),
    };
  }

  return {
    success: true,
    provider: "pushwa",
    target: cleanTarget,
  };
}

async function sendViaOnPremise(
  creds: WaDispatchCredentials,
  target: string,
  message: string
): Promise<WaSendResult> {
  if (!isValidHttpEndpointUrl(creds.baseUrl)) {
    return {
      success: false,
      provider: "on_premise",
      target,
      error:
        "Base URL server On-Premise tidak valid (contoh: http://192.168.10.20:3001).",
    };
  }

  const base = creds.baseUrl.trim().replace(/\/+$/, "");
  const headers: Record<string, string> = {};
  if (creds.apiKey) {
    headers["X-Api-Key"] = creds.apiKey;
    headers["Authorization"] = creds.apiKey.startsWith("Bearer ") || creds.apiKey.startsWith("Basic ")
      ? creds.apiKey
      : `Bearer ${creds.apiKey}`;
  }

  const jid = toWhatsAppJid(target);
  let endpoint = base;
  let body: Record<string, unknown>;

  if (creds.onPremiseEngine === "waha") {
    endpoint = base.endsWith("/sendText") ? base : `${base}/api/sendText`;
    body = {
      session: creds.deviceId || "default",
      chatId: jid,
      text: message,
    };
  } else if (creds.onPremiseEngine === "gowa") {
    endpoint = base.endsWith("/send/message") ? base : `${base}/send/message`;
    body = {
      phone: jid,
      message,
    };
  } else {
    body = {
      session: creds.deviceId || "default",
      target,
      to: jid,
      chatId: jid,
      isGroup: isWaGroupTarget(target),
      group_id: isWaGroupTarget(target) ? jid : undefined,
      phone: isWaGroupTarget(target) ? undefined : normalizeIndonesianPhoneDigits(target),
      message,
      text: message,
    };
  }

  const res = await httpJsonRequest(endpoint, {
    method: "POST",
    headers,
    body,
  });

  if (!res.ok) {
    return {
      success: false,
      provider: "on_premise",
      target,
      error: extractHttpError(res.status, res.data, res.rawText),
    };
  }

  return {
    success: true,
    provider: "on_premise",
    target: jid,
    externalMessageId:
      typeof res.data?.id === "string" ? res.data.id : undefined,
  };
}

async function sendViaMobichat(
  creds: WaDispatchCredentials,
  target: string,
  message: string
): Promise<WaSendResult> {
  if (!creds.apiKey) {
    return {
      success: false,
      provider: "mobichat",
      target,
      error: "API Key / Bearer Token Mobichat belum diisi.",
    };
  }

  const endpoint = isValidHttpEndpointUrl(creds.baseUrl)
    ? creds.baseUrl.trim()
    : "https://api.mobichat.id/api/v1/messages/send";

  const cleanTarget = isWaGroupTarget(target)
    ? toWhatsAppJid(target)
    : normalizeIndonesianPhoneDigits(target) || target.trim();

  const res = await httpJsonRequest(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${creds.apiKey}`,
      ...(creds.secretToken ? { "X-Secret-Key": creds.secretToken } : {}),
    },
    body: {
      device_id: creds.deviceId || undefined,
      target: cleanTarget,
      to: cleanTarget,
      message,
      text: message,
    },
  });

  if (!res.ok) {
    return {
      success: false,
      provider: "mobichat",
      target,
      error: extractHttpError(res.status, res.data, res.rawText),
    };
  }

  return {
    success: true,
    provider: "mobichat",
    target: cleanTarget,
  };
}

async function sendViaQontak(
  creds: WaDispatchCredentials,
  target: string,
  message: string
): Promise<WaSendResult> {
  if (!creds.apiKey || !creds.secretToken || !creds.templateName) {
    return {
      success: false,
      provider: "qontak",
      target,
      error:
        "Qontak membutuhkan Access Token, Channel Integration ID, dan Message Template ID.",
    };
  }

  if (isWaGroupTarget(target)) {
    return {
      success: false,
      provider: "qontak",
      target,
      error:
        "API Resmi Qontak hanya mendukung pengiriman ke nomor WhatsApp (bukan ID Grup @g.us). Untuk mengirim ke Grup WA, gunakan ACTIS Built-in, ON-PREMISE, FONNTE, WATZAP, atau PUSHWA.",
    };
  }

  const endpoint = isValidHttpEndpointUrl(creds.baseUrl)
    ? creds.baseUrl.trim()
    : "https://service-chat.qontak.com/api/open/v1/broadcasts/whatsapp/direct";

  const toNumber = normalizeIndonesianPhoneDigits(target);
  const res = await httpJsonRequest(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${creds.apiKey}`,
    },
    body: {
      to_number: toNumber,
      to_name: creds.deviceId || "NOC ACTIS",
      message_template_id: creds.templateName,
      channel_integration_id: creds.secretToken,
      language: { code: creds.templateLang || "id" },
      parameters: {
        body: [
          {
            key: "1",
            value: "message",
            value_text: message.slice(0, 1024),
          },
        ],
      },
    },
  });

  if (!res.ok) {
    return {
      success: false,
      provider: "qontak",
      target,
      error: extractHttpError(res.status, res.data, res.rawText),
    };
  }

  return {
    success: true,
    provider: "qontak",
    target: toNumber,
  };
}

async function sendViaMeta(
  creds: WaDispatchCredentials,
  target: string,
  message: string
): Promise<WaSendResult> {
  if (!creds.apiKey || !creds.deviceId) {
    return {
      success: false,
      provider: "meta",
      target,
      error:
        "Meta Cloud API membutuhkan Permanent Access Token dan Phone Number ID.",
    };
  }

  if (isWaGroupTarget(target)) {
    return {
      success: false,
      provider: "meta",
      target,
      error:
        "Meta WhatsApp Cloud API resmi hanya mengirim ke nomor WhatsApp perorangan (bukan ID Grup @g.us). Untuk mengirim ke Grup WA, pilih ACTIS Built-in, ON-PREMISE, FONNTE, WATZAP, atau PUSHWA.",
    };
  }

  const base = isValidHttpEndpointUrl(creds.baseUrl)
    ? creds.baseUrl.trim().replace(/\/+$/, "")
    : "https://graph.facebook.com/v21.0";

  const endpoint = base.endsWith("/messages")
    ? base
    : `${base}/${encodeURIComponent(creds.deviceId)}/messages`;

  const toDigits = normalizeIndonesianPhoneDigits(target);
  const payload = creds.templateName.trim()
    ? {
        messaging_product: "whatsapp",
        to: toDigits,
        type: "template",
        template: {
          name: creds.templateName.trim(),
          language: { code: creds.templateLang || "id" },
          components: [
            {
              type: "body",
              parameters: [{ type: "text", text: message.slice(0, 1024) }],
            },
          ],
        },
      }
    : {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: toDigits,
        type: "text",
        text: {
          preview_url: false,
          body: message,
        },
      };

  const res = await httpJsonRequest(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${creds.apiKey}`,
    },
    body: payload,
  });

  if (!res.ok) {
    return {
      success: false,
      provider: "meta",
      target,
      error: extractHttpError(res.status, res.data, res.rawText),
    };
  }

  const msgs = Array.isArray(res.data?.messages) ? res.data?.messages : undefined;
  const firstId =
    msgs?.[0] && typeof msgs[0] === "object"
      ? String((msgs[0] as Record<string, unknown>).id || "")
      : undefined;

  return {
    success: true,
    provider: "meta",
    target: toDigits,
    externalMessageId: firstId || undefined,
  };
}

/**
 * Dispatcher terpadu untuk seluruh gateway WhatsApp ACTIS (Built-in & Pihak Ke-3).
 */
export async function sendViaWaProvider(
  creds: WaDispatchCredentials,
  target: string,
  message: string
): Promise<WaSendResult> {
  try {
    switch (creds.provider) {
      case "actis_builtin": {
        const res = await sendBuiltinWaMessage(target, message);
        return {
          success: res.success,
          provider: "actis_builtin",
          target: res.jid || target,
          externalMessageId: res.messageId,
          error: res.error,
        };
      }
      case "fonnte":
        return await sendViaFonnte(creds, target, message);
      case "watzap":
        return await sendViaWatzap(creds, target, message);
      case "pushwa":
        return await sendViaPushwa(creds, target, message);
      case "on_premise":
        return await sendViaOnPremise(creds, target, message);
      case "mobichat":
        return await sendViaMobichat(creds, target, message);
      case "qontak":
        return await sendViaQontak(creds, target, message);
      case "meta":
        return await sendViaMeta(creds, target, message);
      default:
        return {
          success: false,
          provider: creds.provider,
          target,
          error: `Provider WA Gateway '${creds.provider}' tidak dikenali.`,
        };
    }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      success: false,
      provider: creds.provider,
      target,
      error: isAbort
        ? "Koneksi ke server WA Gateway timeout (12 detik)."
        : err instanceof Error
        ? err.message
        : "Terjadi kesalahan saat menghubungi WA Gateway.",
    };
  }
}

/**
 * Mengambil daftar Grup WhatsApp dari provider yang mendukung listing grup (ACTIS Built-in, Fonnte, WatZap, On-Premise WAHA/GoWA).
 */
export async function fetchGroupsViaWaProvider(
  creds: WaDispatchCredentials
): Promise<WaFetchGroupsResult> {
  try {
    if (creds.provider === "actis_builtin") {
      const groups = await fetchBuiltinWaGroups();
      return { success: true, groups };
    }

    if (creds.provider === "fonnte") {
      if (!creds.apiKey) {
        return {
          success: false,
          groups: [],
          error: "Masukkan Token API Fonnte terlebih dahulu.",
        };
      }
      // Sinkronkan cache grup di sisi Fonnte lalu ambil daftarnya
      await httpJsonRequest("https://api.fonnte.com/fetch-group", {
        method: "POST",
        headers: { Authorization: creds.apiKey },
      }).catch(() => {});

      const res = await httpJsonRequest("https://api.fonnte.com/get-whatsapp-group", {
        method: "POST",
        headers: { Authorization: creds.apiKey },
      });

      if (!res.ok || !Array.isArray(res.data?.data)) {
        return {
          success: false,
          groups: [],
          error: extractHttpError(res.status, res.data, res.rawText),
        };
      }

      const groups: WaGroupInfo[] = res.data.data
        .map((item) => {
          const row = item as Record<string, unknown>;
          const id = String(row.id || "").trim();
          const name = String(row.name || id).trim();
          return id ? { id, name, source: "fonnte" as const } : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      return { success: true, groups };
    }

    if (creds.provider === "watzap") {
      if (!creds.apiKey || !creds.secretToken) {
        return {
          success: false,
          groups: [],
          error: "Masukkan API Key dan Number Key WatZap terlebih dahulu.",
        };
      }

      const base = isValidHttpEndpointUrl(creds.baseUrl)
        ? creds.baseUrl.trim().replace(/\/+$/, "")
        : "https://api.watzap.id/v1";

      const res = await httpJsonRequest(`${base}/groups`, {
        method: "POST",
        body: {
          api_key: creds.apiKey,
          number_key: creds.secretToken,
        },
      });

      const listRaw = Array.isArray(res.data?.data) ? res.data.data : null;
      if (!res.ok || !listRaw) {
        return {
          success: false,
          groups: [],
          error: extractHttpError(res.status, res.data, res.rawText),
        };
      }

      const groups: WaGroupInfo[] = listRaw
        .map((item) => {
          const row = item as Record<string, unknown>;
          const id = String(row.id || row.group_id || "").trim();
          const name = String(row.name || row.subject || id).trim();
          return id ? { id, name, source: "watzap" as const } : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      return { success: true, groups };
    }

    if (creds.provider === "on_premise") {
      if (!isValidHttpEndpointUrl(creds.baseUrl)) {
        return {
          success: false,
          groups: [],
          error: "Masukkan Base URL server On-Premise terlebih dahulu.",
        };
      }

      const base = creds.baseUrl.trim().replace(/\/+$/, "");
      const headers: Record<string, string> = {};
      if (creds.apiKey) {
        headers["X-Api-Key"] = creds.apiKey;
        headers["Authorization"] = creds.apiKey.startsWith("Bearer ") || creds.apiKey.startsWith("Basic ")
          ? creds.apiKey
          : `Bearer ${creds.apiKey}`;
      }

      if (creds.onPremiseEngine === "waha") {
        const session = encodeURIComponent(creds.deviceId || "default");
        const res = await httpJsonRequest(`${base}/api/${session}/groups`, {
          method: "GET",
          headers,
        });
        if (!res.ok) {
          return {
            success: false,
            groups: [],
            error: extractHttpError(res.status, res.data, res.rawText),
          };
        }
        let parsedArr: unknown[] = [];
        try {
          const jsonVal = JSON.parse(res.rawText);
          if (Array.isArray(jsonVal)) parsedArr = jsonVal;
          else if (Array.isArray(jsonVal?.data)) parsedArr = jsonVal.data;
        } catch {
          parsedArr = [];
        }
        const groups: WaGroupInfo[] = parsedArr
          .map((item) => {
            const row = item as Record<string, unknown>;
            const id = String(row.id || row.jid || "").trim();
            const name = String(row.subject || row.name || id).trim();
            return id ? { id, name, source: "on_premise" as const } : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);
        return { success: true, groups };
      }

      if (creds.onPremiseEngine === "gowa") {
        const res = await httpJsonRequest(`${base}/user/my/groups`, {
          method: "GET",
          headers,
        });
        if (!res.ok) {
          return {
            success: false,
            groups: [],
            error: extractHttpError(res.status, res.data, res.rawText),
          };
        }
        const resultsObj =
          res.data?.results && typeof res.data.results === "object"
            ? (res.data.results as Record<string, unknown>)
            : null;
        const arr = Array.isArray(resultsObj?.data)
          ? resultsObj.data
          : Array.isArray(res.data?.data)
          ? res.data.data
          : [];
        const groups: WaGroupInfo[] = arr
          .map((item) => {
            const row = item as Record<string, unknown>;
            const id = String(row.JID || row.jid || row.id || "").trim();
            const name = String(row.Name || row.name || row.Subject || id).trim();
            return id ? { id, name, source: "on_premise" as const } : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);
        return { success: true, groups };
      }

      return {
        success: false,
        groups: [],
        error:
          "Engine Custom HTTP tidak memiliki endpoint standar ambil grup. Tambahkan ID Grup (@g.us) secara manual di bawah.",
      };
    }

    return {
      success: false,
      groups: [],
      error: `Provider '${creds.provider}' tidak menyediakan API daftar grup otomatis. Masukkan ID Grup atau nomor tujuan secara manual.`,
    };
  } catch (err) {
    return {
      success: false,
      groups: [],
      error:
        err instanceof Error
          ? err.message
          : "Gagal mengambil daftar grup WhatsApp.",
    };
  }
}
