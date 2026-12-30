import { prisma } from "@/lib/prisma";
import {
  DEFAULT_SHIFT_CONFIG,
  sanitizeShiftConfig,
  type ShiftScheduleConfig,
} from "@/lib/shiftSchedule";

export const SHIFT_SCHEDULE_SETTING_KEY = "actis_shift_schedules_v1";

export async function getStoredShiftConfig(): Promise<ShiftScheduleConfig> {
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: SHIFT_SCHEDULE_SETTING_KEY },
    });
    if (!row?.value) {
      return {
        ...DEFAULT_SHIFT_CONFIG,
        groups: DEFAULT_SHIFT_CONFIG.groups.map((g) => ({ ...g })),
        shiftHours: { ...DEFAULT_SHIFT_CONFIG.shiftHours },
        overrides: {},
      };
    }
    const parsed = JSON.parse(row.value) as unknown;
    return sanitizeShiftConfig(parsed);
  } catch (err) {
    console.error("getStoredShiftConfig error:", err);
    return {
      ...DEFAULT_SHIFT_CONFIG,
      groups: DEFAULT_SHIFT_CONFIG.groups.map((g) => ({ ...g })),
      shiftHours: { ...DEFAULT_SHIFT_CONFIG.shiftHours },
      overrides: {},
    };
  }
}

export async function saveShiftConfig(
  next: ShiftScheduleConfig,
  actorName: string
): Promise<ShiftScheduleConfig> {
  const sanitized = sanitizeShiftConfig({
    ...next,
    updatedAt: new Date().toISOString(),
    updatedBy: actorName || "System",
  });

  await prisma.systemSetting.upsert({
    where: { key: SHIFT_SCHEDULE_SETTING_KEY },
    update: { value: JSON.stringify(sanitized) },
    create: {
      key: SHIFT_SCHEDULE_SETTING_KEY,
      value: JSON.stringify(sanitized),
    },
  });

  return sanitized;
}

export function canEditShiftSchedule(role: string | null | undefined): boolean {
  return role === "admin" || role === "noc_engineer";
}
