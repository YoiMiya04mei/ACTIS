import { prisma } from "@/lib/prisma";
import {
  DEFAULT_JADWAL_2027,
  JADWAL_SETTING_KEY,
  JADWAL_SWAPS_SETTING_KEY,
  sanitizeJadwalPayload,
  type JadwalSchedulePayload,
  type JadwalSwapRecord,
} from "@/lib/jadwalData";

export async function getStoredJadwal(): Promise<JadwalSchedulePayload> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: JADWAL_SETTING_KEY },
  });
  if (!row?.value) return structuredClone(DEFAULT_JADWAL_2027);
  try {
    const parsed = JSON.parse(row.value);
    return sanitizeJadwalPayload({
      ...parsed,
      updatedAt: parsed?.updatedAt || row.updated_at.toISOString(),
    });
  } catch {
    return structuredClone(DEFAULT_JADWAL_2027);
  }
}

export async function saveStoredJadwal(
  payload: JadwalSchedulePayload
): Promise<JadwalSchedulePayload> {
  await prisma.systemSetting.upsert({
    where: { key: JADWAL_SETTING_KEY },
    update: { value: JSON.stringify(payload) },
    create: {
      key: JADWAL_SETTING_KEY,
      value: JSON.stringify(payload),
    },
  });
  return payload;
}

export async function getStoredJadwalSwaps(): Promise<JadwalSwapRecord[]> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: JADWAL_SWAPS_SETTING_KEY },
  });
  if (!row?.value) return [];
  try {
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? (parsed as JadwalSwapRecord[]) : [];
  } catch {
    return [];
  }
}

export async function saveStoredJadwalSwaps(
  swaps: JadwalSwapRecord[]
): Promise<JadwalSwapRecord[]> {
  const capped = swaps.slice(0, 200);
  await prisma.systemSetting.upsert({
    where: { key: JADWAL_SWAPS_SETTING_KEY },
    update: { value: JSON.stringify(capped) },
    create: {
      key: JADWAL_SWAPS_SETTING_KEY,
      value: JSON.stringify(capped),
    },
  });
  return capped;
}
