export type ShiftCode = "P" | "S" | "M" | "L";

export interface ShiftMeta {
  code: ShiftCode;
  label: string;
  hours: string;
  bgHex: string;
  textHex: string;
  borderHex: string;
}

export interface JadwalGroup {
  id: string;
  label: string;
  member: string;
}

export interface JadwalMonthData {
  month: number; // 1..12
  name: string;
  days: number;
  /** Map groupId -> string of length `days` using ShiftCode characters P/S/M/L */
  shifts: Record<string, string>;
}

export interface JadwalSchedulePayload {
  year: number;
  title: string;
  groups: JadwalGroup[];
  months: JadwalMonthData[];
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export const JADWAL_SETTING_KEY = "actis_jadwal_24jam_v1";
export const JADWAL_SWAPS_SETTING_KEY = "actis_jadwal_swaps_v1";

export type JadwalSwapType = "swap_shift" | "swap_off";
export type JadwalSwapStatus = "PENDING" | "APPROVED" | "REJECTED" | "REVERTED";

export interface JadwalSwapRecord {
  id: string;
  swapType: JadwalSwapType;
  status: JadwalSwapStatus;
  groupAId: string;
  groupALabel: string;
  memberA: string;
  monthA: number;
  dayA: number;
  shiftABefore: ShiftCode;
  shiftAAfter: ShiftCode;
  groupBId: string;
  groupBLabel: string;
  memberB: string;
  monthB: number;
  dayB: number;
  shiftBBefore: ShiftCode;
  shiftBAfter: ShiftCode;
  reason: string;
  requestedBy: string;
  requestedById: string;
  requestedAt: string;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
}

export function isValidJadwalDate(
  schedule: JadwalSchedulePayload,
  monthNum: number,
  day: number
): boolean {
  const m = schedule.months.find((x) => x.month === monthNum);
  if (!m) return false;
  return Number.isInteger(day) && day >= 1 && day <= m.days;
}

export function getShiftChar(
  schedule: JadwalSchedulePayload,
  monthNum: number,
  groupId: string,
  day: number
): ShiftCode {
  const m = schedule.months.find((x) => x.month === monthNum);
  const raw = m?.shifts?.[groupId]?.[day - 1] || "L";
  return isValidShiftCode(raw) ? raw : "L";
}

/**
 * Pure atomic helper that swaps two schedule cells (can be same day across groups,
 * across different days for swapping days off, or even same group swapping two days).
 */
export function applyShiftSwap(
  schedule: JadwalSchedulePayload,
  params: {
    groupAId: string;
    monthA: number;
    dayA: number;
    groupBId: string;
    monthB: number;
    dayB: number;
  }
): {
  nextSchedule: JadwalSchedulePayload;
  beforeA: ShiftCode;
  beforeB: ShiftCode;
  afterA: ShiftCode;
  afterB: ShiftCode;
} {
  if (!schedule.groups.some((g) => g.id === params.groupAId)) {
    throw new Error("Group Pihak 1 tidak ditemukan.");
  }
  if (!schedule.groups.some((g) => g.id === params.groupBId)) {
    throw new Error("Group Pihak 2 tidak ditemukan.");
  }
  if (!isValidJadwalDate(schedule, params.monthA, params.dayA)) {
    throw new Error("Tanggal Pihak 1 tidak valid.");
  }
  if (!isValidJadwalDate(schedule, params.monthB, params.dayB)) {
    throw new Error("Tanggal Pihak 2 tidak valid.");
  }
  if (
    params.groupAId === params.groupBId &&
    params.monthA === params.monthB &&
    params.dayA === params.dayB
  ) {
    throw new Error("Tidak bisa menukar group dan tanggal yang persis sama.");
  }

  const beforeA = getShiftChar(schedule, params.monthA, params.groupAId, params.dayA);
  const beforeB = getShiftChar(schedule, params.monthB, params.groupBId, params.dayB);
  const afterA = beforeB;
  const afterB = beforeA;

  const nextSchedule = structuredClone(schedule);
  const mA = nextSchedule.months.find((x) => x.month === params.monthA)!;
  const charsA = (mA.shifts[params.groupAId] || "").padEnd(mA.days, "L").split("");
  charsA[params.dayA - 1] = afterA;
  mA.shifts[params.groupAId] = charsA.join("");

  const mB = nextSchedule.months.find((x) => x.month === params.monthB)!;
  const charsB = (mB.shifts[params.groupBId] || "").padEnd(mB.days, "L").split("");
  charsB[params.dayB - 1] = afterB;
  mB.shifts[params.groupBId] = charsB.join("");

  return { nextSchedule, beforeA, beforeB, afterA, afterB };
}

/** Exact Excel color palette & hours from JADWAL 24JAM 2027 */
export const SHIFT_META: Record<ShiftCode, ShiftMeta> = {
  P: {
    code: "P",
    label: "PAGI",
    hours: "06:00-14:00",
    bgHex: "#FFD966",
    textHex: "#1E293B",
    borderHex: "#E0B63A",
  },
  S: {
    code: "S",
    label: "SORE",
    hours: "14:00-22:00",
    bgHex: "#F4B084",
    textHex: "#1E293B",
    borderHex: "#DC8A55",
  },
  M: {
    code: "M",
    label: "MALAM",
    hours: "22:00-06:00",
    bgHex: "#C9C9C9",
    textHex: "#1E293B",
    borderHex: "#9E9E9E",
  },
  L: {
    code: "L",
    label: "LIBUR",
    hours: "-",
    bgHex: "#FF0000",
    textHex: "#FFFFFF",
    borderHex: "#CC0000",
  },
};

export const SHIFT_ORDER: readonly ShiftCode[] = ["P", "S", "M", "L"];

export function cycleShiftCode(current: string): ShiftCode {
  const idx = SHIFT_ORDER.indexOf(current as ShiftCode);
  return SHIFT_ORDER[(idx + 1) % SHIFT_ORDER.length];
}

export const DEFAULT_JADWAL_2027: JadwalSchedulePayload = {
  year: 2027,
  title: "JADWAL 2027",
  groups: [
    { id: "g1", label: "GROUP 1", member: "DANDI" },
    { id: "g2", label: "GROUP 2", member: "FITRA" },
    { id: "g3", label: "GROUP 3", member: "NANDAN" },
    { id: "g4", label: "GROUP 4", member: "INTAN" },
  ],
  months: [
    {
      month: 1,
      name: "JANUARI",
      days: 31,
      shifts: {
        g1: "SMMLLPPSSMMLLPPSSMMLLPPSSMMLLPP",
        g2: "PSSMMLLPPSSMMLLPPSSMMLLPPSSMMLL",
        g3: "LPPSSMMLLPPSSMMLLPPSSMMLLPPSSMM",
        g4: "SLLPPSSMMLLPPSSMMLLPPSSMMLLPPSS",
      },
    },
    {
      month: 2,
      name: "FEBRUARI",
      days: 28,
      shifts: {
        g1: "SSMMLLPPSSMMLLPPSSMMLLPPSSMM",
        g2: "PPSSMMLLPPSSMMLLPPSSMMLLPPSS",
        g3: "LLPPSSMMLLPPSSMMLLPPSSMMLLPP",
        g4: "MMLLPPSSMMLLPPSSMMLLPPSSMMLL",
      },
    },
    {
      month: 3,
      name: "MARET",
      days: 31,
      shifts: {
        g1: "LLPPSSMMLLPPSSMMLLPPSSMMLLPPSSM",
        g2: "MMLLPPSSMMLLPPSSMMLLPPSSMMLLPPS",
        g3: "SSMMLLPPSSMMLLPPSSMMLLPPSSMMLLP",
        g4: "PPSSMMLLPPSSMMLLPPSSMMLLPPSSMML",
      },
    },
    {
      month: 4,
      name: "APRIL",
      days: 30,
      shifts: {
        g1: "MLLPPSSMMLLPPSSMMLLPPSSMMLLPPS",
        g2: "SMMLLPPSSMMLLPPSSMMLLPPSSMMLLP",
        g3: "PSSMMLLPPSSMMLLPPSSMMLLPPSSMML",
        g4: "LPPSSMMLLPPSSMMLLPPSSMMLLPPSSM",
      },
    },
    {
      month: 5,
      name: "MEI",
      days: 31,
      shifts: {
        g1: "SMMLLPPSSMMLLPPSSMMLLPPSSMMLLPP",
        g2: "PSSMMLLPPSSMMLLPPSSMMLLPPSSMMLL",
        g3: "LPPSSMMLLPPSSMMLLPPSSMMLLPPSSMM",
        g4: "MLLPPSSMMLLPPSSMMLLPPSSMMLLPPSS",
      },
    },
    {
      month: 6,
      name: "JUNI",
      days: 30,
      shifts: {
        g1: "SSMMLLPPSSMMLLPPSSMMLLPPSSMMLL",
        g2: "PPSSMMLLPPSSMMLLPPSSMMLLPPSSMM",
        g3: "LLPPSSMMLLPPSSMMLLPPSSMMLLPPSS",
        g4: "MMLLPPSSMMLLPPSSMMLLPPSSMMLLPP",
      },
    },
    {
      month: 7,
      name: "JULI",
      days: 31,
      shifts: {
        g1: "PPSSMMLLPPSSMMLLPPSSMMLLPPSSMML",
        g2: "LLPPSSMMLLPPSSMMLLPPSSMMLLPPSSM",
        g3: "MMLLPPSSMMLLPPSSMMLLPPSSMMLLPPS",
        g4: "SSMMLLPPSSMMLLPPSSMMLLPPSSMMLLP",
      },
    },
    {
      month: 8,
      name: "AGUSTUS",
      days: 31,
      shifts: {
        g1: "LPPSSMMLLPPSSMMLLPPSSMMLLPPSSMM",
        g2: "MLLPPSSMMLLPPSSMMLLPPSSMMLLPPSS",
        g3: "SMMLLPPSSMMLLPPSSMMLLPPSSMMLLPP",
        g4: "PSSMMLLPPSMMSLLPPSSMMLLPPSSMMLL",
      },
    },
    {
      month: 9,
      name: "SEPTEMBER",
      days: 30,
      shifts: {
        g1: "LLPPSSMMLLPPSSMMLLPPSSMMLLPPSS",
        g2: "MMLLPPSSMMLLPPSSMMLLPPSSMMLLPP",
        g3: "SSMMLLPPSSMMLLPPSSMMLLPPSSMMLL",
        g4: "PPSSMMLLPPSSMMLLPPSSMMLLPPSSMM",
      },
    },
    {
      month: 10,
      name: "OKTOBER",
      days: 31,
      shifts: {
        g1: "MMLLPPSSMMLLPPSSMMLLPPSSMMLLPPS",
        g2: "SSMMLLPPSSMMLLPPSSMMLLPPSSMMLLP",
        g3: "PPSSMMLLPPSSMMLLPPSSMMLLPPSSMML",
        g4: "LLPPSSMMLLPPSSMMLLPPSSMMLLPPSSM",
      },
    },
    {
      month: 11,
      name: "NOVEMBER",
      days: 30,
      shifts: {
        g1: "SMMLLPPSSMMLLPPSSMMLLPPSSMMLLP",
        g2: "PSSMMLLPPSSMMLLPPSSMMLLPPSSMML",
        g3: "LPPSSMMLLPPSSMMLLPPSSMMLLPPSSM",
        g4: "MLLPPSSMMLLPPSSMMLLPPSSMMLLPPS",
      },
    },
    {
      month: 12,
      name: "DESEMBER",
      days: 31,
      shifts: {
        g1: "PSSMMLLPPSSMMLLPPSSMMLLPPSSMMLL",
        g2: "LPPSSMMLLPPSSMMLLPPSSMMLLPPSSMM",
        g3: "MLLPPSSMMLLPPSSMMLLPPSSMMLLPPSS",
        g4: "SMMLLPPSSMMLLPPSSMMLLPPSSMMLLPP",
      },
    },
  ],
  updatedAt: null,
  updatedBy: null,
};

const DAY_SHORT_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

export function getDayShortInfo(year: number, month1Based: number, day: number): {
  short: string;
  isWeekend: boolean;
} {
  const dt = new Date(year, month1Based - 1, day);
  const dow = dt.getDay();
  return {
    short: DAY_SHORT_ID[dow] || "",
    isWeekend: dow === 0 || dow === 6,
  };
}

export function isValidShiftCode(char: string): char is ShiftCode {
  return char === "P" || char === "S" || char === "M" || char === "L";
}

export function sanitizeJadwalPayload(raw: unknown): JadwalSchedulePayload {
  if (!raw || typeof raw !== "object") {
    return structuredClone(DEFAULT_JADWAL_2027);
  }
  const obj = raw as Partial<JadwalSchedulePayload>;
  const year =
    typeof obj.year === "number" && obj.year >= 2024 && obj.year <= 2100
      ? Math.round(obj.year)
      : DEFAULT_JADWAL_2027.year;
  const title =
    typeof obj.title === "string" && obj.title.trim()
      ? obj.title.trim().slice(0, 60)
      : `JADWAL ${year}`;

  const groups: JadwalGroup[] =
    Array.isArray(obj.groups) && obj.groups.length > 0
      ? obj.groups
          .slice(0, 12)
          .map((g, idx) => ({
            id:
              typeof g?.id === "string" && /^[a-zA-Z0-9_-]{1,20}$/.test(g.id)
                ? g.id
                : `g${idx + 1}`,
            label:
              typeof g?.label === "string" && g.label.trim()
                ? g.label.trim().slice(0, 30)
                : `GROUP ${idx + 1}`,
            member:
              typeof g?.member === "string" ? g.member.trim().slice(0, 40) : "",
          }))
      : structuredClone(DEFAULT_JADWAL_2027.groups);

  const months: JadwalMonthData[] = DEFAULT_JADWAL_2027.months.map((defM) => {
    const incoming = Array.isArray(obj.months)
      ? obj.months.find((m) => m?.month === defM.month)
      : undefined;
    const shifts: Record<string, string> = {};
    for (const grp of groups) {
      const rawStr = String(
        incoming?.shifts?.[grp.id] ?? defM.shifts[grp.id] ?? ""
      )
        .toUpperCase()
        .replace(/[^PSML]/g, "");
      const padded =
        rawStr.length >= defM.days
          ? rawStr.slice(0, defM.days)
          : rawStr.padEnd(defM.days, "L");
      shifts[grp.id] = padded;
    }
    return {
      month: defM.month,
      name: defM.name,
      days: defM.days,
      shifts,
    };
  });

  return {
    year,
    title,
    groups,
    months,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : null,
    updatedBy: typeof obj.updatedBy === "string" ? obj.updatedBy : null,
  };
}
