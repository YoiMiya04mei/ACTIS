import crypto from "crypto";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_LOGIN_IP_WHITELIST_CONFIG,
  LOGIN_IP_WHITELIST_SETTING_KEY,
  evaluateIpAgainstWhitelist,
  normalizeClientIp,
  validateAndNormalizeWhitelistRule,
  type IpWhitelistEntry,
  type LoginIpWhitelistConfig,
} from "@/lib/ipWhitelistUtils";

export type IpHeaderSource =
  | "cf-connecting-ip"
  | "true-client-ip"
  | "x-real-ip"
  | "x-forwarded-for"
  | "forwarded"
  | "localhost"
  | "none";

export function isEmergencyIpWhitelistBypassed(): boolean {
  return process.env.DISABLE_IP_WHITELIST?.trim().toLowerCase() === "true";
}

function parseRfcForwardedHeader(raw: string | null): string | null {
  if (!raw) return null;
  const parts = raw.split(",")[0]?.split(";") || [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.toLowerCase().startsWith("for=")) {
      return normalizeClientIp(trimmed);
    }
  }
  return null;
}

/**
 * Extracts real client IP for security checks (no hardcoded fake public IP fallback!).
 */
export function extractClientIpForWhitelist(request: NextRequest | Request): {
  ip: string | null;
  source: IpHeaderSource;
} {
  const cfIp = normalizeClientIp(request.headers.get("cf-connecting-ip"));
  if (cfIp) return { ip: cfIp, source: "cf-connecting-ip" };

  const trueClientIp = normalizeClientIp(request.headers.get("true-client-ip"));
  if (trueClientIp) return { ip: trueClientIp, source: "true-client-ip" };

  const realIp = normalizeClientIp(request.headers.get("x-real-ip"));
  if (realIp) return { ip: realIp, source: "x-real-ip" };

  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    for (const candidate of forwardedFor.split(",")) {
      const norm = normalizeClientIp(candidate);
      if (norm) return { ip: norm, source: "x-forwarded-for" };
    }
  }

  const rfcForwarded = parseRfcForwardedHeader(request.headers.get("forwarded"));
  if (rfcForwarded) return { ip: rfcForwarded, source: "forwarded" };

  // Local dev fallback only when accessed directly via loopback host
  const hostHeader = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .trim()
    .toLowerCase();
  if (
    hostHeader.startsWith("localhost:") ||
    hostHeader === "localhost" ||
    hostHeader.startsWith("127.0.0.1") ||
    hostHeader.startsWith("[::1]")
  ) {
    return { ip: "127.0.0.1", source: "localhost" };
  }

  return { ip: null, source: "none" };
}

function normalizeStoredEntries(rawEntries: unknown): IpWhitelistEntry[] {
  if (!Array.isArray(rawEntries)) return [];
  const result: IpWhitelistEntry[] = [];
  const seen = new Set<string>();

  for (const raw of rawEntries) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const rawIp =
      typeof item.cidrOrIp === "string"
        ? item.cidrOrIp
        : typeof item.ip === "string"
          ? item.ip
          : "";
    const validated = validateAndNormalizeWhitelistRule(rawIp);
    if (!validated.valid) continue;

    const dedupKey = validated.normalized.toLowerCase();
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    result.push({
      id:
        typeof item.id === "string" && item.id.trim()
          ? item.id.trim()
          : crypto.randomUUID(),
      cidrOrIp: validated.normalized,
      label:
        typeof item.label === "string" && item.label.trim()
          ? item.label.trim().slice(0, 80)
          : "IP Diizinkan",
      enabled: item.enabled !== false,
      createdAt:
        typeof item.createdAt === "string" && item.createdAt.trim()
          ? item.createdAt
          : new Date().toISOString(),
      createdBy: typeof item.createdBy === "string" ? item.createdBy : null,
    });
  }

  return result;
}

export async function getLoginIpWhitelistConfig(): Promise<LoginIpWhitelistConfig> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: LOGIN_IP_WHITELIST_SETTING_KEY },
  });

  if (!row || !row.value) {
    return { ...DEFAULT_LOGIN_IP_WHITELIST_CONFIG };
  }

  try {
    const parsed = JSON.parse(row.value) as Partial<LoginIpWhitelistConfig>;
    return {
      enabled: parsed.enabled === true,
      bypassAdmin: parsed.bypassAdmin === true,
      applyToRequestBarang: parsed.applyToRequestBarang === true,
      entries: normalizeStoredEntries(parsed.entries),
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : row.updated_at.toISOString(),
      updatedBy: typeof parsed.updatedBy === "string" ? parsed.updatedBy : null,
    };
  } catch {
    return { ...DEFAULT_LOGIN_IP_WHITELIST_CONFIG };
  }
}

export interface SaveLoginIpWhitelistInput {
  enabled?: boolean;
  bypassAdmin?: boolean;
  applyToRequestBarang?: boolean;
  entries?: Array<{
    id?: string;
    cidrOrIp: string;
    label?: string;
    enabled?: boolean;
    createdAt?: string;
    createdBy?: string | null;
  }>;
  confirmSelfLockout?: boolean;
}

export async function saveLoginIpWhitelistConfig(
  input: SaveLoginIpWhitelistInput,
  actorName?: string | null,
  currentClientIp?: string | null
): Promise<LoginIpWhitelistConfig> {
  const prev = await getLoginIpWhitelistConfig();

  const nextEnabled =
    input.enabled !== undefined ? Boolean(input.enabled) : prev.enabled;
  const nextBypassAdmin =
    input.bypassAdmin !== undefined ? Boolean(input.bypassAdmin) : prev.bypassAdmin;
  const nextApplyRb =
    input.applyToRequestBarang !== undefined
      ? Boolean(input.applyToRequestBarang)
      : prev.applyToRequestBarang;

  let nextEntries = prev.entries;
  if (Array.isArray(input.entries)) {
    const validatedList: IpWhitelistEntry[] = [];
    const seen = new Set<string>();
    const nowIso = new Date().toISOString();

    for (const raw of input.entries) {
      const check = validateAndNormalizeWhitelistRule(raw?.cidrOrIp);
      if (!check.valid) {
        throw new Error(check.error);
      }
      const dedupKey = check.normalized.toLowerCase();
      if (seen.has(dedupKey)) {
        throw new Error(`Terdapat duplikasi alamat IP/CIDR: ${check.normalized}`);
      }
      seen.add(dedupKey);

      validatedList.push({
        id: raw?.id?.trim() || crypto.randomUUID(),
        cidrOrIp: check.normalized,
        label: (raw?.label || "").trim().slice(0, 80) || "IP Diizinkan",
        enabled: raw?.enabled !== false,
        createdAt: raw?.createdAt || nowIso,
        createdBy: raw?.createdBy ?? actorName ?? null,
      });
    }
    nextEntries = validatedList;
  }

  // Self-lockout safety check when enabling Whitelist IP
  if (nextEnabled) {
    const activeEntries = nextEntries.filter((e) => e.enabled);
    if (activeEntries.length === 0) {
      throw new Error(
        "Minimal satu alamat IP/CIDR aktif harus ditambahkan sebelum mengaktifkan filter Whitelist IP."
      );
    }

    if (!nextBypassAdmin && !input.confirmSelfLockout) {
      const evalSelf = evaluateIpAgainstWhitelist(currentClientIp, {
        enabled: true,
        entries: nextEntries,
      });
      if (!evalSelf.allowed) {
        throw new Error(
          currentClientIp
            ? `IP Anda saat ini (${currentClientIp}) belum termasuk dalam daftar IP aktif yang diizinkan! Tambahkan IP Anda terlebih dahulu agar tidak terkunci.`
            : "Server belum mendeteksi alamat IP Anda dari header reverse proxy (X-Forwarded-For / X-Real-IP). Pastikan proxy meneruskan IP klien atau aktifkan pengecualian Admin sebelum menyalakan filter."
        );
      }
    }
  }

  const nextConfig: LoginIpWhitelistConfig = {
    enabled: nextEnabled,
    bypassAdmin: nextBypassAdmin,
    applyToRequestBarang: nextApplyRb,
    entries: nextEntries,
    updatedAt: new Date().toISOString(),
    updatedBy: actorName || "Administrator",
  };

  await prisma.systemSetting.upsert({
    where: { key: LOGIN_IP_WHITELIST_SETTING_KEY },
    update: { value: JSON.stringify(nextConfig) },
    create: {
      key: LOGIN_IP_WHITELIST_SETTING_KEY,
      value: JSON.stringify(nextConfig),
    },
  });

  return nextConfig;
}
