"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_BACKHAUL_OPTIONS,
  DEFAULT_INFRASTRUCTURE_OPTIONS,
  DEFAULT_MEDIA_OPTIONS,
  DEFAULT_SERVER_OPTIONS,
} from "@/lib/ticketUtils";
import type { BackhaulOptionCapacityStatus } from "@/components/MetronexiaConfigSection";

type SettingOptionKey = "server_options" | "infrastructure_options" | "media_options";

const STORAGE_KEYS: Record<SettingOptionKey, string> = {
  server_options: "actis_server_options",
  infrastructure_options: "actis_infrastructure_options",
  media_options: "actis_media_options",
};

const DEFAULTS: Record<SettingOptionKey, string[]> = {
  server_options: DEFAULT_SERVER_OPTIONS,
  infrastructure_options: DEFAULT_INFRASTRUCTURE_OPTIONS,
  media_options: DEFAULT_MEDIA_OPTIONS,
};

function mergeUniqueStrings(...lists: Array<readonly string[] | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    if (!list) continue;
    for (const item of list) {
      const clean = typeof item === "string" ? item.trim() : "";
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function readLocalOptionList(key: SettingOptionKey): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS[key]);
    if (!raw) return DEFAULTS[key];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return mergeUniqueStrings(DEFAULTS[key], parsed);
    }
  } catch {
    // Ignore malformed localStorage entries
  }
  return [...DEFAULTS[key]];
}

export interface GlobalBackhaulAlertBanner {
  severity: "warning" | "critical";
  usedMbps: number;
  capacityMbps: number;
  utilizationPct: number;
  thresholdPct: number;
}

/**
 * Shared hook to load Server/BRAS, Infrastruktur, Media Koneksi, and Backhaul Telkom options
 * consistently across Activation (/orders/new) and Edit Data Administrasi modals.
 */
export function useCircuitOptions(isAdmin: boolean) {
  const [serverOptions, setServerOptions] = useState<string[]>(DEFAULT_SERVER_OPTIONS);
  const [infrastructureOptions, setInfrastructureOptions] = useState<string[]>(
    DEFAULT_INFRASTRUCTURE_OPTIONS
  );
  const [mediaOptions, setMediaOptions] = useState<string[]>(DEFAULT_MEDIA_OPTIONS);
  const [backhaulOptions, setBackhaulOptions] = useState<string[]>(DEFAULT_BACKHAUL_OPTIONS);
  const [backhaulCapacityMap, setBackhaulCapacityMap] = useState<
    Record<string, BackhaulOptionCapacityStatus>
  >({});
  const [globalBackhaulAlert, setGlobalBackhaulAlert] =
    useState<GlobalBackhaulAlertBanner | null>(null);

  useEffect(() => {
    setServerOptions(readLocalOptionList("server_options"));
    setInfrastructureOptions(readLocalOptionList("infrastructure_options"));
    setMediaOptions(readLocalOptionList("media_options"));

    let active = true;

    const loadRemote = async () => {
      try {
        const [settingsRes, backhaulRes] = await Promise.all([
          fetch("/api/settings", { cache: "no-store" }),
          fetch("/api/backhaul-telkom", { cache: "no-store" }),
        ]);

        if (!active) return;

        if (settingsRes.ok) {
          const settingsJson = await settingsRes.json().catch(() => null);
          const remote = settingsJson?.success ? settingsJson.data : null;
          if (remote) {
            const applyRemoteList = (
              key: SettingOptionKey,
              setter: React.Dispatch<React.SetStateAction<string[]>>
            ) => {
              if (!remote[key]) return;
              try {
                const parsed = JSON.parse(remote[key]);
                if (Array.isArray(parsed)) {
                  setter((prev) => mergeUniqueStrings(prev, parsed));
                }
              } catch {
                // Ignore invalid remote JSON
              }
            };
            applyRemoteList("server_options", setServerOptions);
            applyRemoteList("infrastructure_options", setInfrastructureOptions);
            applyRemoteList("media_options", setMediaOptions);
          }
        }

        if (backhaulRes.ok) {
          const bhJson = await backhaulRes.json().catch(() => null);
          if (bhJson?.success && Array.isArray(bhJson.data?.options)) {
            const remoteBackhauls = (bhJson.data.options as unknown[])
              .map((x) => (typeof x === "string" ? x.trim() : ""))
              .filter(Boolean);
            setBackhaulOptions(remoteBackhauls);

            if (Array.isArray(bhJson.data.items)) {
              const capMap: Record<string, BackhaulOptionCapacityStatus> = {};
              for (const item of bhJson.data.items) {
                if (!item?.name) continue;
                capMap[item.name] = {
                  name: item.name,
                  usedMbps: Number(item.bandwidth?.totalUsedMbps || 0),
                  capacityMbps: Number(item.capacityMbps || 0),
                  utilizationPct:
                    typeof item.utilizationPct === "number" ? item.utilizationPct : null,
                  warningThresholdPct: Number(item.warningThresholdPct || 80),
                  alertStatus: item.alertStatus || "unconfigured",
                };
              }
              setBackhaulCapacityMap(capMap);
            }

            if (
              Array.isArray(bhJson.data.alerts) &&
              bhJson.data.alerts.some((a: { scope?: string }) => a?.scope === "global")
            ) {
              const g = bhJson.data.alerts.find(
                (a: { scope?: string }) => a?.scope === "global"
              );
              setGlobalBackhaulAlert({
                severity: g.severity === "critical" ? "critical" : "warning",
                usedMbps: Number(g.usedMbps || 0),
                capacityMbps: Number(g.capacityMbps || 0),
                utilizationPct: Number(g.utilizationPct || 0),
                thresholdPct: Number(g.thresholdPct || 80),
              });
            } else {
              setGlobalBackhaulAlert(null);
            }
          }
        }
      } catch (err) {
        console.error("Failed loading circuit options:", err);
      }
    };

    void loadRemote();
    return () => {
      active = false;
    };
  }, []);

  const persistSettingList = useCallback(
    async (key: SettingOptionKey, updated: string[]) => {
      try {
        localStorage.setItem(STORAGE_KEYS[key], JSON.stringify(updated));
        await fetch("/api/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key,
            value: JSON.stringify(updated),
          }),
        });
      } catch (err) {
        console.error(`Failed to persist ${key}:`, err);
      }
    },
    []
  );

  const makeMutators = (
    key: SettingOptionKey,
    currentList: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => ({
    add: (rawValue: string) => {
      if (!isAdmin) return;
      const trimmed = rawValue.trim();
      if (!trimmed) return;
      const updated = mergeUniqueStrings(currentList, [trimmed]);
      setter(updated);
      void persistSettingList(key, updated);
    },
    remove: (optionToDelete: string) => {
      if (!isAdmin) return;
      const updated = currentList.filter((item) => item !== optionToDelete);
      setter(updated);
      void persistSettingList(key, updated);
    },
  });

  const serverMutators = makeMutators("server_options", serverOptions, setServerOptions);
  const infraMutators = makeMutators(
    "infrastructure_options",
    infrastructureOptions,
    setInfrastructureOptions
  );
  const mediaMutators = makeMutators("media_options", mediaOptions, setMediaOptions);

  return {
    serverOptions,
    infrastructureOptions,
    mediaOptions,
    backhaulOptions,
    backhaulCapacityMap,
    globalBackhaulAlert,
    addServerOption: serverMutators.add,
    deleteServerOption: serverMutators.remove,
    addInfrastructureOption: infraMutators.add,
    deleteInfrastructureOption: infraMutators.remove,
    addMediaOption: mediaMutators.add,
    deleteMediaOption: mediaMutators.remove,
  };
}
