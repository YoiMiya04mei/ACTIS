export const UNGROUPED_GROUP_KEY = "__UNGROUPED__";
export const UNGROUPED_GROUP_LABEL = "Tanpa Group";

export const DEFAULT_DEVICE_GROUP_SUGGESTIONS = [
  "Core / Backbone",
  "POP Distribusi",
  "Enterprise",
  "OLT / Access",
] as const;

export interface DeviceGroupSummaryItem {
  key: string;
  label: string;
  count: number;
  isUngrouped: boolean;
}

export interface GroupedNetworkDevices<T> {
  key: string;
  label: string;
  isUngrouped: boolean;
  devices: T[];
}

/**
 * Normalizes a device group name: trims whitespace, collapses consecutive spaces,
 * strips reserved sentinel values, and limits length to 60 characters.
 */
export function normalizeDeviceGroupName(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (!cleaned) return null;

  const lower = cleaned.toLowerCase();
  if (
    lower === UNGROUPED_GROUP_KEY.toLowerCase() ||
    lower === UNGROUPED_GROUP_LABEL.toLowerCase() ||
    lower === "all"
  ) {
    return null;
  }

  const sliced = cleaned.slice(0, 60).trim();
  return sliced || null;
}

export function isUngroupedFilter(group?: string | null): boolean {
  return group === UNGROUPED_GROUP_KEY;
}

export function formatDeviceGroupLabel(group?: string | null): string {
  if (!group || group === UNGROUPED_GROUP_KEY) {
    return UNGROUPED_GROUP_LABEL;
  }
  return normalizeDeviceGroupName(group) ?? UNGROUPED_GROUP_LABEL;
}

export function deviceMatchesGroupFilter(
  device: { device_group?: string | null },
  groupFilter?: string | null
): boolean {
  if (!groupFilter || groupFilter === "ALL") return true;
  const normalizedDeviceGroup = normalizeDeviceGroupName(device.device_group);

  if (groupFilter === UNGROUPED_GROUP_KEY) {
    return normalizedDeviceGroup === null;
  }

  const normalizedFilter = normalizeDeviceGroupName(groupFilter);
  if (!normalizedFilter || !normalizedDeviceGroup) return false;
  return normalizedDeviceGroup.toLowerCase() === normalizedFilter.toLowerCase();
}

export function filterDevicesByGroup<T extends { device_group?: string | null }>(
  devices: T[],
  groupFilter?: string | null
): T[] {
  if (!groupFilter || groupFilter === "ALL") return devices;
  return devices.filter((d) => deviceMatchesGroupFilter(d, groupFilter));
}

/**
 * Builds an ordered list of unique named groups (case-preserving first-seen casing)
 * plus optional trailing entry for ungrouped devices.
 */
export function summarizeDeviceGroups<T extends { device_group?: string | null }>(
  devices: T[]
): {
  groups: DeviceGroupSummaryItem[];
  namedGroups: string[];
  ungroupedCount: number;
} {
  const bucketMap = new Map<string, { label: string; count: number }>();
  let ungroupedCount = 0;

  for (const device of devices) {
    const normalized = normalizeDeviceGroupName(device.device_group);
    if (!normalized) {
      ungroupedCount += 1;
      continue;
    }

    const bucketKey = normalized.toLowerCase();
    const existing = bucketMap.get(bucketKey);
    if (existing) {
      existing.count += 1;
    } else {
      bucketMap.set(bucketKey, { label: normalized, count: 1 });
    }
  }

  const namedItems: DeviceGroupSummaryItem[] = Array.from(bucketMap.values())
    .sort((a, b) => a.label.localeCompare(b.label, "id", { sensitivity: "base" }))
    .map((entry) => ({
      key: entry.label,
      label: entry.label,
      count: entry.count,
      isUngrouped: false,
    }));

  const namedGroups = namedItems.map((item) => item.label);
  const groups: DeviceGroupSummaryItem[] = [...namedItems];

  if (ungroupedCount > 0) {
    groups.push({
      key: UNGROUPED_GROUP_KEY,
      label: UNGROUPED_GROUP_LABEL,
      count: ungroupedCount,
      isUngrouped: true,
    });
  }

  return { groups, namedGroups, ungroupedCount };
}

export function extractUniqueDeviceGroups<T extends { device_group?: string | null }>(
  devices: T[]
): string[] {
  return summarizeDeviceGroups(devices).namedGroups;
}

/**
 * Groups devices into named group sections sorted alphabetically,
 * followed by a "Tanpa Group" section at the end if any device has no group.
 */
export function groupNetworkDevices<T extends { device_group?: string | null }>(
  devices: T[]
): GroupedNetworkDevices<T>[] {
  const bucketMap = new Map<string, { label: string; devices: T[] }>();
  const ungroupedDevices: T[] = [];

  for (const device of devices) {
    const normalized = normalizeDeviceGroupName(device.device_group);
    if (!normalized) {
      ungroupedDevices.push(device);
      continue;
    }

    const bucketKey = normalized.toLowerCase();
    const existing = bucketMap.get(bucketKey);
    if (existing) {
      existing.devices.push(device);
    } else {
      bucketMap.set(bucketKey, { label: normalized, devices: [device] });
    }
  }

  const result: GroupedNetworkDevices<T>[] = Array.from(bucketMap.values())
    .sort((a, b) => a.label.localeCompare(b.label, "id", { sensitivity: "base" }))
    .map((entry) => ({
      key: entry.label,
      label: entry.label,
      isUngrouped: false,
      devices: entry.devices,
    }));

  if (ungroupedDevices.length > 0) {
    result.push({
      key: UNGROUPED_GROUP_KEY,
      label: UNGROUPED_GROUP_LABEL,
      isUngrouped: true,
      devices: ungroupedDevices,
    });
  }

  return result;
}
