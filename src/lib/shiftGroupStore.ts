import { prisma } from "@/lib/prisma";
import { REQUEST_BARANG_ROLE } from "@/lib/requestBarangAuth";
import type { JadwalSchedulePayload } from "@/lib/jadwalData";
import { getStoredJadwal } from "@/lib/jadwalSwapStore";

export const USER_SHIFT_GROUPS_SETTING_KEY = "actis_user_shift_groups_v1";
export const NON_SHIFT_GROUP_ID = "non_shift";

export async function getStoredUserShiftGroups(): Promise<Record<string, string>> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: USER_SHIFT_GROUPS_SETTING_KEY },
  });
  if (!row?.value) return {};
  try {
    const parsed = JSON.parse(row.value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof k === "string" && typeof v === "string" && v.trim()) {
        out[k] = v.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function saveStoredUserShiftGroups(
  map: Record<string, string>
): Promise<Record<string, string>> {
  await prisma.systemSetting.upsert({
    where: { key: USER_SHIFT_GROUPS_SETTING_KEY },
    update: { value: JSON.stringify(map) },
    create: {
      key: USER_SHIFT_GROUPS_SETTING_KEY,
      value: JSON.stringify(map),
    },
  });
  return map;
}

export async function setUserShiftGroup(
  userId: string,
  shiftGroupId: string
): Promise<Record<string, string>> {
  const current = await getStoredUserShiftGroups();
  const cleanGroup = String(shiftGroupId || "").trim() || NON_SHIFT_GROUP_ID;
  current[userId] = cleanGroup;
  return saveStoredUserShiftGroups(current);
}

export async function removeUserShiftGroup(userId: string): Promise<void> {
  const current = await getStoredUserShiftGroups();
  if (!(userId in current)) return;
  delete current[userId];
  await saveStoredUserShiftGroups(current);
}

export function isValidShiftGroupChoice(
  groupId: string,
  schedule: JadwalSchedulePayload
): boolean {
  const clean = String(groupId || "").trim();
  if (clean === NON_SHIFT_GROUP_ID) return true;
  return schedule.groups.some((g) => g.id === clean);
}

/**
 * Resolves the Jadwal 24 Jam schedule with each group's `member` automatically derived
 * from the account owner(s) assigned in Pengaturan User Akses (`actis_user_shift_groups_v1`).
 * Falls back to the stored/default member label if no user account is assigned to that group yet.
 */
export async function getResolvedJadwalWithOwners(
  baseSchedule?: JadwalSchedulePayload
): Promise<{
  schedule: JadwalSchedulePayload;
  userShiftGroups: Record<string, string>;
  usersByGroup: Record<string, Array<{ id: string; nama: string }>>;
}> {
  const [scheduleRaw, userShiftGroups, activeUsers] = await Promise.all([
    baseSchedule ? Promise.resolve(baseSchedule) : getStoredJadwal(),
    getStoredUserShiftGroups(),
    prisma.user.findMany({
      where: {
        AND: [
          { email: { not: "system.archived@actis.internal" } },
          { role: { not: REQUEST_BARANG_ROLE } },
        ],
      },
      orderBy: { nama: "asc" },
      select: { id: true, nama: true },
    }),
  ]);

  const usersByGroup: Record<string, Array<{ id: string; nama: string }>> = {};
  for (const grp of scheduleRaw.groups) {
    usersByGroup[grp.id] = [];
  }

  for (const u of activeUsers) {
    const assigned = userShiftGroups[u.id];
    if (assigned && assigned !== NON_SHIFT_GROUP_ID && usersByGroup[assigned]) {
      usersByGroup[assigned].push({ id: u.id, nama: u.nama });
    }
  }

  const resolvedSchedule: JadwalSchedulePayload = {
    ...scheduleRaw,
    groups: scheduleRaw.groups.map((grp) => {
      const assignedUsers = usersByGroup[grp.id] || [];
      if (assignedUsers.length > 0) {
        return {
          ...grp,
          member: assignedUsers.map((u) => u.nama.trim().toUpperCase()).join(" / "),
        };
      }
      return grp;
    }),
  };

  return {
    schedule: resolvedSchedule,
    userShiftGroups,
    usersByGroup,
  };
}
