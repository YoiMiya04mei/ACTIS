export type CommandRiskLevel = "read_only" | "configuration" | "critical";

export interface CommandClassificationResult {
  riskLevel: CommandRiskLevel;
  requiresApproval: boolean;
  commands: string[];
  reasons: string[];
}

export const DEPRECATED_GEMINI_MODEL_ALIASES: Record<string, string> = {
  "gemini-2.5-flash": "gemini-helium",
  "gemini-2.5-pro": "gemini-4-neon",
  "gemini-2.5-flash-lite": "gemini-3.5-flash-lite",
  "gemini-2.0-flash": "gemini-helium",
  "gemini-2.0-flash-lite": "gemini-3.5-flash-lite",
  "gemini-1.5-pro": "gemini-4-neon",
  "gemini-1.5-flash": "gemini-helium",
  "gemini-4-argon": "gemini-helium",
};

export const RECOMMENDED_GEMINI_MODELS = [
  { id: "gemini-helium", label: "Gemini Helium (Default Cepat & Efisien)" },
  { id: "gemini-4-neon", label: "Gemini 4 Neon (Frontier Cepat)" },
  { id: "gemini-4-carbon", label: "Gemini 4 Carbon (Reasoning Mendalam)" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Ultra Ringan)" },
] as const;

export function normalizeGeminiModelId(rawModel: string | null | undefined): {
  model: string;
  substitutedFrom?: string;
} {
  const clean = (rawModel || "").trim();
  if (!clean) {
    return { model: "gemini-helium" };
  }
  const lower = clean.toLowerCase();
  if (DEPRECATED_GEMINI_MODEL_ALIASES[lower]) {
    return {
      model: DEPRECATED_GEMINI_MODEL_ALIASES[lower],
      substitutedFrom: clean,
    };
  }
  if (/^gemini-(1\.5|2\.0|2\.5)/i.test(lower)) {
    return {
      model: "gemini-helium",
      substitutedFrom: clean,
    };
  }
  return { model: clean };
}

export function normalizeCliCommands(input: string | string[]): string[] {
  const rawList = Array.isArray(input) ? input : String(input || "").split(/\r?\n/);
  const cleaned: string[] = [];
  for (const raw of rawList) {
    const line = String(raw || "")
      .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "")
      .trim();
    if (!line || line.startsWith("#")) continue;
    cleaned.push(line);
  }
  return cleaned;
}

const CRITICAL_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(reboot|reload|power-?off|shutdown|halt)\b/i, reason: "Memuat perintah reboot/shutdown perangkat" },
  { pattern: /\/system\s+(reboot|shutdown|reset-configuration)\b/i, reason: "Memuat perintah reset/reboot RouterOS" },
  { pattern: /\breset\s+(saved-configuration|configuration|factory)\b/i, reason: "Memuat perintah reset konfigurasi" },
  { pattern: /\bwrite\s+erase\b|\berase\s+startup-config\b|\bformat\s+/i, reason: "Memuat perintah penghapusan memori/startup-config" },
  { pattern: /\brequest\s+system\s+(zeroize|halt|reboot|power-off)\b/i, reason: "Memuat perintah kritis sistem Junos" },
  { pattern: /\brm\s+-rf\b|\bmkfs\b/i, reason: "Memuat perintah destruktif sistem file" },
];

const MIKROTIK_READ_ONLY_SUFFIXES = [
  /\bprint\b/i,
  /\bmonitor\b/i,
  /\bmonitor-traffic\b/i,
  /^\/export(\s+terse|\s+show-sensitive|\s+compact|\s+verbose)?$/i,
  /^\/tool\s+(ping|traceroute|torch|netwatch|dns-lookup|bandwidth-test|sniffer\s+quick)\b/i,
  /^\/ping\b/i,
  /^:put\b/i,
  /^\/system\s+clock\s+print\b/i,
];

const SHELL_READ_ONLY_PREFIXES = [
  /^display\s+/i,
  /^show\s+/i,
  /^ping(\s+|$)/i,
  /^tracert(\s+|$)/i,
  /^traceroute(\s+|$)/i,
  /^mtr(\s+|$)/i,
  /^screen-length\s+0(\s+temporary)?$/i,
  /^screen-length\s+disable$/i,
  /^terminal\s+(length|pager)\s+0$/i,
  /^set\s+cli\s+screen-length\s+0$/i,
  /^set\s+terminal\s+length\s+0$/i,
  /^scroll\s+\d+$/i,
  /^enable$/i,
  /^quit$/i,
  /^exit$/i,
  /^more\s+system:running-config$/i,
  /^(uptime|whoami|hostname|uname(\s+-[a-z]+)*|df(\s+-[a-z]+)*|free(\s+-[a-z]+)*|ip\s+(addr|address|route|link|neigh)(\s+show)?|ss\s+-[a-z]+|netstat\s+-[a-z]+|cat\s+\/etc\/network\/interfaces|ls(\s+-[a-z]+)*(\s+[\w.\/-]+)?)$/i,
];

function isSingleLineReadOnly(line: string, vendor: string): boolean {
  const clean = line.trim();
  const normalizedVendor = (vendor || "custom").toLowerCase();

  // Block chained mutating shell operators in generic commands
  if (/[;&|`$]/.test(clean) && !clean.startsWith("/")) {
    return false;
  }

  if (normalizedVendor === "mikrotik" || clean.startsWith("/")) {
    // Reject MikroTik scripts mixing write verbs alongside print
    if (/^(.*?)(add|set|remove|enable|disable|reset)\b/i.test(clean) && !/\bmonitor\b/i.test(clean)) {
      return false;
    }
    return MIKROTIK_READ_ONLY_SUFFIXES.some((rx) => rx.test(clean));
  }

  return SHELL_READ_ONLY_PREFIXES.some((rx) => rx.test(clean));
}

/**
 * Classifies one or more CLI commands into read_only / configuration / critical risk tiers.
 */
export function classifyNetworkCommands(
  input: string | string[],
  vendor = "custom"
): CommandClassificationResult {
  const commands = normalizeCliCommands(input);
  if (commands.length === 0) {
    return {
      riskLevel: "configuration",
      requiresApproval: true,
      commands: [],
      reasons: ["Tidak ada perintah CLI valid yang diberikan"],
    };
  }

  const criticalReasons: string[] = [];
  const configReasons: string[] = [];

  for (const cmd of commands) {
    for (const rule of CRITICAL_PATTERNS) {
      if (rule.pattern.test(cmd)) {
        criticalReasons.push(`${rule.reason}: "${cmd}"`);
      }
    }
    if (!isSingleLineReadOnly(cmd, vendor)) {
      configReasons.push(`Perintah dapat mengubah konfigurasi / state perangkat: "${cmd}"`);
    }
  }

  if (criticalReasons.length > 0) {
    return {
      riskLevel: "critical",
      requiresApproval: true,
      commands,
      reasons: criticalReasons,
    };
  }

  if (configReasons.length > 0) {
    return {
      riskLevel: "configuration",
      requiresApproval: true,
      commands,
      reasons: configReasons,
    };
  }

  return {
    riskLevel: "read_only",
    requiresApproval: false,
    commands,
    reasons: ["Semua perintah terverifikasi sebagai perintah diagnostik / read-only."],
  };
}
