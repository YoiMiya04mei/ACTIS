export const LOGIN_IP_WHITELIST_SETTING_KEY = "actis_login_ip_whitelist_v1";

export type IpRuleKind = "ipv4" | "ipv4_cidr" | "ipv4_range" | "ipv6" | "ipv6_cidr";

export interface IpWhitelistEntry {
  id: string;
  cidrOrIp: string;
  label: string;
  enabled: boolean;
  createdAt: string;
  createdBy?: string | null;
}

export interface LoginIpWhitelistConfig {
  enabled: boolean;
  bypassAdmin: boolean;
  applyToRequestBarang: boolean;
  entries: IpWhitelistEntry[];
  updatedAt: string | null;
  updatedBy: string | null;
}

export const DEFAULT_LOGIN_IP_WHITELIST_CONFIG: LoginIpWhitelistConfig = {
  enabled: false,
  bypassAdmin: false,
  applyToRequestBarang: false,
  entries: [],
  updatedAt: null,
  updatedBy: null,
};

/**
 * Parses a strict dotted-quad IPv4 string into an unsigned 32-bit integer.
 */
export function parseIpv4ToInt(raw: string): number | null {
  const parts = raw.trim().split(".");
  if (parts.length !== 4) return null;
  let result = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith("0")) return null;
    const num = Number(part);
    if (num < 0 || num > 255) return null;
    result = ((result << 8) | num) >>> 0;
  }
  return result >>> 0;
}

export function formatIpv4FromInt(value: number): string {
  return [
    (value >>> 24) & 255,
    (value >>> 16) & 255,
    (value >>> 8) & 255,
    value & 255,
  ].join(".");
}

/**
 * Parses an IPv6 string (including `::` compression and trailing dotted-quad IPv4) into 128-bit BigInt.
 */
export function parseIpv6ToBigInt(raw: string): bigint | null {
  let clean = raw.trim().toLowerCase();
  if (!clean) return null;

  const zoneIdx = clean.indexOf("%");
  if (zoneIdx !== -1) {
    clean = clean.slice(0, zoneIdx);
  }
  if (!clean || clean.includes(":::")) return null;

  // Handle embedded IPv4 suffix (e.g. ::ffff:103.155.196.63)
  const lastColon = clean.lastIndexOf(":");
  if (clean.includes(".") && lastColon !== -1) {
    const ipv4Part = clean.slice(lastColon + 1);
    const ipv4Int = parseIpv4ToInt(ipv4Part);
    if (ipv4Int === null) return null;
    const hi = ((ipv4Int >>> 16) & 0xffff).toString(16);
    const lo = (ipv4Int & 0xffff).toString(16);
    clean = `${clean.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const dblParts = clean.split("::");
  if (dblParts.length > 2) return null;

  const parseGroups = (segStr: string): number[] | null => {
    if (!segStr) return [];
    const segs = segStr.split(":");
    const out: number[] = [];
    for (const s of segs) {
      if (!/^[0-9a-f]{1,4}$/.test(s)) return null;
      out.push(parseInt(s, 16));
    }
    return out;
  };

  let fullGroups: number[];
  if (dblParts.length === 2) {
    const left = parseGroups(dblParts[0]);
    const right = parseGroups(dblParts[1]);
    if (!left || !right) return null;
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    fullGroups = [...left, ...new Array(missing).fill(0), ...right];
  } else {
    const groups = parseGroups(dblParts[0]);
    if (!groups || groups.length !== 8) return null;
    fullGroups = groups;
  }

  let acc = BigInt(0);
  for (const grp of fullGroups) {
    acc = (acc << BigInt(16)) | BigInt(grp);
  }
  return acc;
}

/**
 * Normalizes a raw client IP header token into a canonical IPv4 or IPv6 string.
 * Unwraps `[ipv6]:port`, `ipv4:port`, and `::ffff:ipv4` mapped addresses.
 */
export function normalizeClientIp(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  let clean = raw.trim().replace(/^["']|["']$/g, "");
  if (!clean) return null;

  // Handle RFC 7239 `for=...` prefix just in case caller forgot
  if (clean.toLowerCase().startsWith("for=")) {
    clean = clean.slice(4).trim().replace(/^["']|["']$/g, "");
  }

  // Handle bracketed IPv6 e.g. [::1]:3000 or [2001:db8::1]
  if (clean.startsWith("[")) {
    const endBracket = clean.indexOf("]");
    if (endBracket === -1) return null;
    clean = clean.slice(1, endBracket);
  } else if (clean.includes(".") && clean.includes(":")) {
    // Check IPv4:port vs IPv4-mapped IPv6
    const mappedCheck = parseIpv6ToBigInt(clean);
    if (mappedCheck === null) {
      const colonIdx = clean.lastIndexOf(":");
      const hostCandidate = clean.slice(0, colonIdx);
      const portCandidate = clean.slice(colonIdx + 1);
      if (/^\d{1,5}$/.test(portCandidate) && parseIpv4ToInt(hostCandidate) !== null) {
        clean = hostCandidate;
      }
    }
  }

  const v4 = parseIpv4ToInt(clean);
  if (v4 !== null) {
    return formatIpv4FromInt(v4);
  }

  const v6 = parseIpv6ToBigInt(clean);
  if (v6 !== null) {
    // Unmap ::ffff:0:0/96 IPv4-mapped addresses -> canonical IPv4
    const mappedPrefix = BigInt("0xffff00000000");
    if (v6 >= mappedPrefix && v6 <= BigInt("0xffffffffffff")) {
      const v4Low = Number(v6 & BigInt(0xffffffff));
      return formatIpv4FromInt(v4Low);
    }
    return clean.toLowerCase();
  }

  return null;
}

export function validateAndNormalizeWhitelistRule(
  rawRule?: string | null
):
  | { valid: true; normalized: string; kind: IpRuleKind }
  | { valid: false; error: string } {
  const trimmed = (rawRule || "").trim();
  if (!trimmed) {
    return { valid: false, error: "Alamat IP atau CIDR wajib diisi." };
  }

  // Case 1: CIDR notation
  if (trimmed.includes("/")) {
    const parts = trimmed.split("/");
    if (parts.length !== 2 || !/^\d{1,3}$/.test(parts[1].trim())) {
      return { valid: false, error: `Format CIDR tidak valid: "${trimmed}"` };
    }
    const baseRaw = parts[0].trim();
    const prefix = Number(parts[1].trim());

    const v4 = parseIpv4ToInt(baseRaw);
    if (v4 !== null) {
      if (prefix < 0 || prefix > 32) {
        return { valid: false, error: `Prefix IPv4 harus antara /0 sampai /32 (${trimmed})` };
      }
      const normalizedIp = formatIpv4FromInt(v4);
      return { valid: true, normalized: `${normalizedIp}/${prefix}`, kind: "ipv4_cidr" };
    }

    const v6 = parseIpv6ToBigInt(baseRaw);
    if (v6 !== null) {
      if (prefix < 0 || prefix > 128) {
        return { valid: false, error: `Prefix IPv6 harus antara /0 sampai /128 (${trimmed})` };
      }
      return { valid: true, normalized: `${baseRaw.toLowerCase()}/${prefix}`, kind: "ipv6_cidr" };
    }

    return { valid: false, error: `Alamat jaringan CIDR tidak dikenali: "${trimmed}"` };
  }

  // Case 2: IPv4 range (e.g. 103.155.196.10-103.155.196.50)
  if (trimmed.includes("-")) {
    const bounds = trimmed.split("-");
    if (bounds.length !== 2) {
      return { valid: false, error: `Format rentang IP tidak valid: "${trimmed}"` };
    }
    const startInt = parseIpv4ToInt(bounds[0].trim());
    const endInt = parseIpv4ToInt(bounds[1].trim());
    if (startInt === null || endInt === null) {
      return {
        valid: false,
        error: `Rentang IP harus berupa dua alamat IPv4 valid (${trimmed})`,
      };
    }
    if (startInt > endInt) {
      return {
        valid: false,
        error: `IP awal harus lebih kecil atau sama dengan IP akhir (${trimmed})`,
      };
    }
    return {
      valid: true,
      normalized: `${formatIpv4FromInt(startInt)}-${formatIpv4FromInt(endInt)}`,
      kind: "ipv4_range",
    };
  }

  // Case 3: Single IPv4 or IPv6
  const v4 = parseIpv4ToInt(trimmed);
  if (v4 !== null) {
    return { valid: true, normalized: formatIpv4FromInt(v4), kind: "ipv4" };
  }

  const v6 = parseIpv6ToBigInt(trimmed);
  if (v6 !== null) {
    const normalized = normalizeClientIp(trimmed);
    if (!normalized) {
      return { valid: false, error: `Format IPv6 tidak valid: "${trimmed}"` };
    }
    return {
      valid: true,
      normalized,
      kind: parseIpv4ToInt(normalized) !== null ? "ipv4" : "ipv6",
    };
  }

  return {
    valid: false,
    error: `Format IP/CIDR tidak valid: "${trimmed}". Contoh valid: 103.155.196.63, 103.155.196.0/24, atau 10.10.1.1-10.10.1.50.`,
  };
}

export function doesIpMatchRule(rawClientIp: string, ruleValue: string): boolean {
  const clientNormalized = normalizeClientIp(rawClientIp);
  if (!clientNormalized) return false;

  const validated = validateAndNormalizeWhitelistRule(ruleValue);
  if (!validated.valid) return false;

  const clientV4 = parseIpv4ToInt(clientNormalized);
  const clientV6 = clientV4 === null ? parseIpv6ToBigInt(clientNormalized) : null;

  if (validated.kind === "ipv4") {
    return clientNormalized === validated.normalized;
  }

  if (validated.kind === "ipv4_cidr") {
    if (clientV4 === null) return false;
    const [baseStr, prefixStr] = validated.normalized.split("/");
    const baseInt = parseIpv4ToInt(baseStr);
    const prefix = Number(prefixStr);
    if (baseInt === null) return false;
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return ((clientV4 & mask) >>> 0) === ((baseInt & mask) >>> 0);
  }

  if (validated.kind === "ipv4_range") {
    if (clientV4 === null) return false;
    const [startStr, endStr] = validated.normalized.split("-");
    const startInt = parseIpv4ToInt(startStr);
    const endInt = parseIpv4ToInt(endStr);
    if (startInt === null || endInt === null) return false;
    return clientV4 >= startInt && clientV4 <= endInt;
  }

  if (validated.kind === "ipv6") {
    if (clientV6 === null) return false;
    const ruleV6 = parseIpv6ToBigInt(validated.normalized);
    return ruleV6 !== null && clientV6 === ruleV6;
  }

  if (validated.kind === "ipv6_cidr") {
    if (clientV6 === null) return false;
    const [baseStr, prefixStr] = validated.normalized.split("/");
    const baseV6 = parseIpv6ToBigInt(baseStr);
    const prefix = Number(prefixStr);
    if (baseV6 === null) return false;
    if (prefix === 0) return true;
    const shift = BigInt(128 - prefix);
    return (clientV6 >> shift) === (baseV6 >> shift);
  }

  return false;
}

export function evaluateIpAgainstWhitelist(
  rawClientIp: string | null | undefined,
  config: Pick<LoginIpWhitelistConfig, "enabled" | "entries">
): {
  allowed: boolean;
  normalizedIp: string | null;
  matchedRule: IpWhitelistEntry | null;
  reason: string;
} {
  const normalizedIp = normalizeClientIp(rawClientIp);

  if (!config.enabled) {
    return {
      allowed: true,
      normalizedIp,
      matchedRule: null,
      reason: "Filter Whitelist IP sedang nonaktif.",
    };
  }

  if (!normalizedIp) {
    return {
      allowed: false,
      normalizedIp: null,
      matchedRule: null,
      reason:
        "Alamat IP pengakses tidak dapat diidentifikasi oleh server (header proxy tidak tersedia).",
    };
  }

  const activeEntries = (config.entries || []).filter((e) => e.enabled);
  if (activeEntries.length === 0) {
    return {
      allowed: false,
      normalizedIp,
      matchedRule: null,
      reason: "Whitelist IP aktif tetapi belum ada IP aktif yang diizinkan.",
    };
  }

  for (const entry of activeEntries) {
    if (doesIpMatchRule(normalizedIp, entry.cidrOrIp)) {
      return {
        allowed: true,
        normalizedIp,
        matchedRule: entry,
        reason: `Cocok dengan aturan '${entry.label || entry.cidrOrIp}' (${entry.cidrOrIp}).`,
      };
    }
  }

  return {
    allowed: false,
    normalizedIp,
    matchedRule: null,
    reason: `IP Anda (${normalizedIp}) belum terdaftar pada daftar Whitelist IP ACTIS.`,
  };
}

export function parseBulkWhitelistInput(rawText: string): {
  validEntries: Array<{ cidrOrIp: string; label: string; kind: IpRuleKind }>;
  invalidTokens: Array<{ token: string; error: string }>;
} {
  const lines = String(rawText || "").split(/\r?\n/);
  const validEntries: Array<{ cidrOrIp: string; label: string; kind: IpRuleKind }> = [];
  const invalidTokens: Array<{ token: string; error: string }> = [];
  const seen = new Set<string>();

  for (const rawLine of lines) {
    const noComment = rawLine.split("#")[0]?.trim() || "";
    if (!noComment) continue;

    // Support either `"ip/cidr | label"` per line or comma/semicolon-separated IPs
    if (noComment.includes("|") && !noComment.includes(",")) {
      const [ipPart, labelPart] = noComment.split("|", 2);
      const check = validateAndNormalizeWhitelistRule(ipPart);
      if (check.valid) {
        const key = check.normalized.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          validEntries.push({
            cidrOrIp: check.normalized,
            label: (labelPart || "").trim().slice(0, 80) || "IP Diizinkan",
            kind: check.kind,
          });
        }
      } else {
        invalidTokens.push({ token: ipPart.trim(), error: check.error });
      }
      continue;
    }

    const tokens = noComment.split(/[,;\s]+/).filter(Boolean);
    for (const token of tokens) {
      const check = validateAndNormalizeWhitelistRule(token);
      if (check.valid) {
        const key = check.normalized.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          validEntries.push({
            cidrOrIp: check.normalized,
            label: "IP Diizinkan",
            kind: check.kind,
          });
        }
      } else {
        invalidTokens.push({ token, error: check.error });
      }
    }
  }

  return { validEntries, invalidTokens };
}
