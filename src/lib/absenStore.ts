import { prisma } from "@/lib/prisma";
import { ABSEN_SETTING_KEY, type AbsenRecord } from "@/lib/absenUtils";

const MAX_STORED_ABSEN_RECORDS = 5000;

export async function getStoredAbsenRecords(): Promise<AbsenRecord[]> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: ABSEN_SETTING_KEY },
  });
  if (!row?.value) return [];
  try {
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? (parsed as AbsenRecord[]) : [];
  } catch {
    return [];
  }
}

export async function saveStoredAbsenRecords(
  records: AbsenRecord[]
): Promise<AbsenRecord[]> {
  const capped = records.slice(0, MAX_STORED_ABSEN_RECORDS);
  await prisma.systemSetting.upsert({
    where: { key: ABSEN_SETTING_KEY },
    update: { value: JSON.stringify(capped) },
    create: {
      key: ABSEN_SETTING_KEY,
      value: JSON.stringify(capped),
    },
  });
  return capped;
}
