export type ShiftCode = "P" | "S" | "M" | "L" | "C" | "SK" | "I";

export type ShiftPatternMode = "excel_auto" | "balanced_2222" | "asymmetric_2026";

export interface ShiftGroup {
  id: string;
  label: string;
  pic: string;
}

export interface ShiftHoursConfig {
  P: string;
  S: string;
  M: string;
}

export interface ShiftScheduleConfig {
  groups: ShiftGroup[];
  shiftHours: ShiftHoursConfig;
  patternMode: ShiftPatternMode;
  /** Manual cell overrides keyed by ISO date (YYYY-MM-DD) -> { [groupId]: ShiftCode }. */
  overrides: Record<string, Record<string, ShiftCode>>;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export interface ShiftMetaItem {
  code: ShiftCode;
  label: string;
  shortLabel: string;
  defaultHours?: string;
  badgeClass: string;
  pillClass: string;
  excelFillArgb: string;
  excelFontArgb: string;
  isWorkShift: boolean;
}

export const SHIFT_CODES: readonly ShiftCode[] = ["P", "S", "M", "L", "C", "SK", "I"];

export const SHIFT_META: Record<ShiftCode, ShiftMetaItem> = {
  P: {
    code: "P",
    label: "Pagi",
    shortLabel: "Pagi",
    defaultHours: "06:00-14:00",
    badgeClass:
      "bg-amber-200/85 text-amber-950 border-amber-300/80 dark:bg-amber-500/25 dark:text-amber-200 dark:border-amber-500/40",
    pillClass:
      "bg-amber-50 border-amber-200/90 text-amber-900 dark:bg-amber-950/35 dark:border-amber-800/70 dark:text-amber-200",
    excelFillArgb: "FFFFD966",
    excelFontArgb: "FF4A3200",
    isWorkShift: true,
  },
  S: {
    code: "S",
    label: "Sore",
    shortLabel: "Sore",
    defaultHours: "14:00-22:00",
    badgeClass:
      "bg-orange-200/85 text-orange-950 border-orange-300/80 dark:bg-orange-500/25 dark:text-orange-200 dark:border-orange-500/40",
    pillClass:
      "bg-orange-50 border-orange-200/90 text-orange-900 dark:bg-orange-950/35 dark:border-orange-800/70 dark:text-orange-200",
    excelFillArgb: "FFF4B084",
    excelFontArgb: "FF5C2400",
    isWorkShift: true,
  },
  M: {
    code: "M",
    label: "Malam",
    shortLabel: "Malam",
    defaultHours: "22:00-06:00",
    badgeClass:
      "bg-slate-200/95 text-slate-900 border-slate-300/90 dark:bg-slate-600/40 dark:text-slate-100 dark:border-slate-500/50",
    pillClass:
      "bg-slate-100 border-slate-200/90 text-slate-800 dark:bg-slate-800/70 dark:border-slate-700 dark:text-slate-200",
    excelFillArgb: "FFC9C9C9",
    excelFontArgb: "FF1E293B",
    isWorkShift: true,
  },
  L: {
    code: "L",
    label: "Libur",
    shortLabel: "Libur",
    badgeClass:
      "bg-rose-200/85 text-rose-900 border-rose-300/80 dark:bg-rose-500/25 dark:text-rose-200 dark:border-rose-500/40",
    pillClass:
      "bg-rose-50 border-rose-200/90 text-rose-900 dark:bg-rose-950/35 dark:border-rose-800/70 dark:text-rose-200",
    excelFillArgb: "FFFFC7CE",
    excelFontArgb: "FF9C0006",
    isWorkShift: false,
  },
  C: {
    code: "C",
    label: "Cuti",
    shortLabel: "Cuti",
    badgeClass:
      "bg-sky-200/90 text-sky-950 border-sky-300/80 dark:bg-sky-500/25 dark:text-sky-200 dark:border-sky-500/40",
    pillClass:
      "bg-sky-50 border-sky-200/90 text-sky-900 dark:bg-sky-950/35 dark:border-sky-800/70 dark:text-sky-200",
    excelFillArgb: "FFDDEBF7",
    excelFontArgb: "FF0B4F7A",
    isWorkShift: false,
  },
  SK: {
    code: "SK",
    label: "Sakit",
    shortLabel: "Sakit",
    badgeClass:
      "bg-violet-200/90 text-violet-950 border-violet-300/80 dark:bg-violet-500/25 dark:text-violet-200 dark:border-violet-500/40",
    pillClass:
      "bg-violet-50 border-violet-200/90 text-violet-900 dark:bg-violet-950/35 dark:border-violet-800/70 dark:text-violet-200",
    excelFillArgb: "FFE4DFEC",
    excelFontArgb: "FF4C1D95",
    isWorkShift: false,
  },
  I: {
    code: "I",
    label: "Izin",
    shortLabel: "Izin",
    badgeClass:
      "bg-teal-200/90 text-teal-950 border-teal-300/80 dark:bg-teal-500/25 dark:text-teal-200 dark:border-teal-500/40",
    pillClass:
      "bg-teal-50 border-teal-200/90 text-teal-900 dark:bg-teal-950/35 dark:border-teal-800/70 dark:text-teal-200",
    excelFillArgb: "FFD9F2EC",
    excelFontArgb: "FF0F5132",
    isWorkShift: false,
  },
};

export const PATTERN_MODE_LABELS: Record<ShiftPatternMode, string> = {
  excel_auto: "Otomatis Excel (2026: Asimetris • 2027+: 2-2-2-2)",
  balanced_2222: "Seimbang 2-2-2-2 (P-P-S-S-M-M-L-L)",
  asymmetric_2026: "Pola 2026 (G1: 2P/4M/2L • G4: 2P/4S/2L)",
};

export const DEFAULT_SHIFT_GROUPS: ShiftGroup[] = [
  { id: "group_1", label: "GROUP 1", pic: "DANDI" },
  { id: "group_2", label: "GROUP 2", pic: "FITRA" },
  { id: "group_3", label: "GROUP 3", pic: "NANDAN" },
  { id: "group_4", label: "GROUP 4", pic: "INTAN" },
];

export const DEFAULT_SHIFT_HOURS: ShiftHoursConfig = {
  P: "06:00-14:00",
  S: "14:00-22:00",
  M: "22:00-06:00",
};

export const DEFAULT_SHIFT_CONFIG: ShiftScheduleConfig = {
  groups: DEFAULT_SHIFT_GROUPS,
  shiftHours: DEFAULT_SHIFT_HOURS,
  patternMode: "excel_auto",
  overrides: {},
  updatedAt: null,
  updatedBy: null,
};

export const INDONESIAN_MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

export const INDONESIAN_WEEKDAYS_SHORT = ["Mg", "Sn", "Sl", "Rb", "Km", "Jm", "Sb"] as const;

export const INDONESIAN_WEEKDAYS_FULL = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
] as const;

// Exact 8-day rotation cycle verified directly from sheet "JADWAL 24JAM 2026" (anchored 2026-01-01)
const CYCLE_2026_ANCHOR_UTC = Date.UTC(2026, 0, 1);
const CYCLE_2026_BY_INDEX: readonly (readonly ShiftCode[])[] = [
  ["L", "L", "P", "P", "M", "M", "M", "M"], // GROUP 1 (DANDI)
  ["M", "M", "L", "L", "P", "P", "S", "S"], // GROUP 2 (FITRA)
  ["S", "S", "M", "M", "L", "L", "P", "P"], // GROUP 3 (NANDAN)
  ["P", "P", "S", "S", "S", "S", "L", "L"], // GROUP 4 (INTAN)
];

// Exact 8-day balanced 2-2-2-2 rotation cycle verified directly from sheet "JADWAL 24JAM 2027" (anchored 2027-02-01)
const CYCLE_2027_ANCHOR_UTC = Date.UTC(2027, 1, 1);
const CYCLE_2027_BY_INDEX: readonly (readonly ShiftCode[])[] = [
  ["S", "S", "M", "M", "L", "L", "P", "P"], // GROUP 1 (DANDI)
  ["P", "P", "S", "S", "M", "M", "L", "L"], // GROUP 2 (FITRA)
  ["L", "L", "P", "P", "S", "S", "M", "M"], // GROUP 3 (NANDAN)
  ["M", "M", "L", "L", "P", "P", "S", "S"], // GROUP 4 (INTAN)
];

// Excel transition date verified from "JADWAL 24JAM 2026" row 115-118 col 31 (2026-12-31)
const TRANSITION_TO_2027_UTC = Date.UTC(2026, 11, 31);

const MS_PER_DAY = 86_400_000;

function positiveMod(n: number, mod: number): number {
  return ((n % mod) + mod) % mod;
}

export function isValidShiftCode(value: unknown): value is ShiftCode {
  return typeof value === "string" && (SHIFT_CODES as readonly string[]).includes(value);
}

export function isValidPatternMode(value: unknown): value is ShiftPatternMode {
  return value === "excel_auto" || value === "balanced_2222" || value === "asymmetric_2026";
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function getTodayJakartaIso(): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC+7 offset
  }
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  return formatIsoDate(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate());
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getShiftHoursLabel(code: ShiftCode, hours: ShiftHoursConfig): string {
  if (code === "P") return hours.P || DEFAULT_SHIFT_HOURS.P;
  if (code === "S") return hours.S || DEFAULT_SHIFT_HOURS.S;
  if (code === "M") return hours.M || DEFAULT_SHIFT_HOURS.M;
  return "";
}

/**
 * Computes the deterministic base rotation ShiftCode for a given group index (0-based)
 * and ISO date (YYYY-MM-DD). Extra groups beyond index 3 shift cleanly from the 2-2-2-2 cycle.
 */
export function getBaseShiftForDate(
  groupIndex: number,
  isoDate: string,
  patternMode: ShiftPatternMode = "excel_auto"
): ShiftCode {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dateUtc = Date.UTC(y, m - 1, d);
  const safeIdx = positiveMod(groupIndex, 4);

  const use2026 =
    patternMode === "asymmetric_2026" ||
    (patternMode === "excel_auto" && dateUtc < TRANSITION_TO_2027_UTC);

  if (use2026) {
    const diffDays = Math.round((dateUtc - CYCLE_2026_ANCHOR_UTC) / MS_PER_DAY);
    const step = positiveMod(diffDays, 8);
    return CYCLE_2026_BY_INDEX[safeIdx][step];
  }

  const diffDays = Math.round((dateUtc - CYCLE_2027_ANCHOR_UTC) / MS_PER_DAY);
  const step = positiveMod(diffDays, 8);
  return CYCLE_2027_BY_INDEX[safeIdx][step];
}

export interface ShiftDayColumn {
  day: number;
  isoDate: string;
  weekdayIndex: number; // 0 = Minggu ... 6 = Sabtu
  weekdayShort: string;
  weekdayFull: string;
  isWeekend: boolean;
  isToday: boolean;
}

export interface ShiftMatrixCell {
  isoDate: string;
  day: number;
  code: ShiftCode;
  baseCode: ShiftCode;
  isOverride: boolean;
}

export interface ShiftMatrixRow {
  group: ShiftGroup;
  cells: ShiftMatrixCell[];
  totals: Record<ShiftCode, number>;
  otherLeaveCount: number; // C + SK + I
}

export interface MonthScheduleMatrix {
  year: number;
  month: number;
  monthName: string;
  days: ShiftDayColumn[];
  rows: ShiftMatrixRow[];
  overrideCount: number;
  effectivePatternLabel: string;
}

export function buildMonthScheduleMatrix(
  config: ShiftScheduleConfig,
  year: number,
  month: number,
  todayIso: string = getTodayJakartaIso()
): MonthScheduleMatrix {
  const totalDays = getDaysInMonth(year, month);
  const days: ShiftDayColumn[] = [];

  for (let day = 1; day <= totalDays; day++) {
    const isoDate = formatIsoDate(year, month, day);
    const weekdayIndex = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    days.push({
      day,
      isoDate,
      weekdayIndex,
      weekdayShort: INDONESIAN_WEEKDAYS_SHORT[weekdayIndex],
      weekdayFull: INDONESIAN_WEEKDAYS_FULL[weekdayIndex],
      isWeekend: weekdayIndex === 0 || weekdayIndex === 6,
      isToday: isoDate === todayIso,
    });
  }

  let overrideCount = 0;

  const rows: ShiftMatrixRow[] = config.groups.map((group, idx) => {
    const totals: Record<ShiftCode, number> = {
      P: 0,
      S: 0,
      M: 0,
      L: 0,
      C: 0,
      SK: 0,
      I: 0,
    };

    const cells: ShiftMatrixCell[] = days.map((d) => {
      const baseCode = getBaseShiftForDate(idx, d.isoDate, config.patternMode);
      const override = config.overrides?.[d.isoDate]?.[group.id];
      const isOverride = isValidShiftCode(override);
      const code: ShiftCode = isOverride ? override : baseCode;
      if (isOverride) overrideCount++;
      totals[code]++;
      return {
        isoDate: d.isoDate,
        day: d.day,
        code,
        baseCode,
        isOverride,
      };
    });

    return {
      group,
      cells,
      totals,
      otherLeaveCount: totals.C + totals.SK + totals.I,
    };
  });

  const effectivePatternLabel =
    config.patternMode === "balanced_2222"
      ? "Pola 2-2-2-2"
      : config.patternMode === "asymmetric_2026"
      ? "Pola 2026"
      : Date.UTC(year, month - 1, 1) < TRANSITION_TO_2027_UTC
      ? "Pola 2026"
      : "Pola 2-2-2-2";

  return {
    year,
    month,
    monthName: INDONESIAN_MONTHS[month - 1] || `Bulan ${month}`,
    days,
    rows,
    overrideCount,
    effectivePatternLabel,
  };
}

export interface TodayShiftEntry {
  code: ShiftCode;
  label: string;
  hours: string;
  assignments: { group: ShiftGroup; code: ShiftCode; isOverride: boolean }[];
}

export function getDayShiftSummary(
  config: ShiftScheduleConfig,
  isoDate: string = getTodayJakartaIso()
): TodayShiftEntry[] {
  const bucket: Record<ShiftCode, { group: ShiftGroup; code: ShiftCode; isOverride: boolean }[]> = {
    P: [],
    S: [],
    M: [],
    L: [],
    C: [],
    SK: [],
    I: [],
  };

  config.groups.forEach((group, idx) => {
    const baseCode = getBaseShiftForDate(idx, isoDate, config.patternMode);
    const override = config.overrides?.[isoDate]?.[group.id];
    const isOverride = isValidShiftCode(override);
    const code = isOverride ? override : baseCode;
    bucket[code].push({ group, code, isOverride });
  });

  const primary: ShiftCode[] = ["P", "S", "M", "L"];
  const entries: TodayShiftEntry[] = primary.map((code) => ({
    code,
    label: SHIFT_META[code].label,
    hours: getShiftHoursLabel(code, config.shiftHours),
    assignments: bucket[code],
  }));

  // Append Cuti/Sakit/Izin only if someone actually has it on that date
  const extras: ShiftCode[] = ["C", "SK", "I"];
  for (const code of extras) {
    if (bucket[code].length > 0) {
      entries.push({
        code,
        label: SHIFT_META[code].label,
        hours: "",
        assignments: bucket[code],
      });
    }
  }

  return entries;
}

export function sanitizeShiftConfig(raw: unknown): ShiftScheduleConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};

  let groups: ShiftGroup[] = DEFAULT_SHIFT_GROUPS.map((g) => ({ ...g }));
  if (Array.isArray(obj.groups) && obj.groups.length > 0) {
    const seen = new Set<string>();
    const parsed: ShiftGroup[] = [];
    for (const item of obj.groups) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const rawId =
        typeof rec.id === "string"
          ? rec.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32)
          : "";
      const label = typeof rec.label === "string" ? rec.label.trim().slice(0, 24) : "";
      const pic = typeof rec.pic === "string" ? rec.pic.trim().slice(0, 40) : "";
      if (!rawId || !label || seen.has(rawId)) continue;
      seen.add(rawId);
      parsed.push({ id: rawId, label, pic: pic || "-" });
      if (parsed.length >= 12) break;
    }
    if (parsed.length > 0) groups = parsed;
  }

  const rawHours =
    obj.shiftHours && typeof obj.shiftHours === "object"
      ? (obj.shiftHours as Record<string, unknown>)
      : {};
  const shiftHours: ShiftHoursConfig = {
    P:
      typeof rawHours.P === "string" && rawHours.P.trim()
        ? rawHours.P.trim().slice(0, 24)
        : DEFAULT_SHIFT_HOURS.P,
    S:
      typeof rawHours.S === "string" && rawHours.S.trim()
        ? rawHours.S.trim().slice(0, 24)
        : DEFAULT_SHIFT_HOURS.S,
    M:
      typeof rawHours.M === "string" && rawHours.M.trim()
        ? rawHours.M.trim().slice(0, 24)
        : DEFAULT_SHIFT_HOURS.M,
  };

  const patternMode: ShiftPatternMode = isValidPatternMode(obj.patternMode)
    ? obj.patternMode
    : "excel_auto";

  const validGroupIds = new Set(groups.map((g) => g.id));
  const overrides: Record<string, Record<string, ShiftCode>> = {};
  if (obj.overrides && typeof obj.overrides === "object") {
    for (const [dateKey, perGroup] of Object.entries(obj.overrides as Record<string, unknown>)) {
      if (!isValidIsoDate(dateKey) || !perGroup || typeof perGroup !== "object") continue;
      const cleanPerGroup: Record<string, ShiftCode> = {};
      for (const [gid, code] of Object.entries(perGroup as Record<string, unknown>)) {
        if (validGroupIds.has(gid) && isValidShiftCode(code)) {
          cleanPerGroup[gid] = code;
        }
      }
      if (Object.keys(cleanPerGroup).length > 0) {
        overrides[dateKey] = cleanPerGroup;
      }
    }
  }

  return {
    groups,
    shiftHours,
    patternMode,
    overrides,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : null,
    updatedBy: typeof obj.updatedBy === "string" ? obj.updatedBy : null,
  };
}
