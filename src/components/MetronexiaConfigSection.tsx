"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, ExternalLink, Network, Server } from "lucide-react";
import { SearchableSelect } from "@/components/SearchableSelect";
import { formatBandwidthMbps } from "@/lib/ticketUtils";

export interface BackhaulOptionCapacityStatus {
  name: string;
  usedMbps: number;
  capacityMbps: number;
  utilizationPct: number | null;
  warningThresholdPct: number;
  alertStatus: "unconfigured" | "normal" | "warning" | "critical";
}

interface MetronexiaConfigSectionProps {
  accent?: "indigo" | "emerald" | "purple";
  infraLabel?: string;
  compact?: boolean;
  requiredFields?: boolean;
  backhaul: string;
  onBackhaulChange: (val: string) => void;
  backhaulOptions: string[];
  backhaulCapacityMap?: Record<string, BackhaulOptionCapacityStatus>;
  globalCapacityAlert?: {
    severity: "warning" | "critical";
    usedMbps: number;
    capacityMbps: number;
    utilizationPct: number;
    thresholdPct: number;
  } | null;
  canManageBackhaulMenu?: boolean;
  sid: string;
  onSidChange: (val: string) => void;
  ao: string;
  onAoChange: (val: string) => void;
  nomorOrder: string;
  onNomorOrderChange: (val: string) => void;
}

/**
 * Reusable conditional form block for METRONEXIA / TELKOM infrastructure fields (Backhaul, SID, AO, No. Order).
 * Pilihan Backhaul sepenuhnya diambil dari sub-menu Backhaul Telkom (/backhaul-telkom) beserta peringatan kapasitas.
 */
export function MetronexiaConfigSection({
  accent = "indigo",
  infraLabel = "METRONEXIA",
  compact = false,
  requiredFields = true,
  backhaul,
  onBackhaulChange,
  backhaulOptions,
  backhaulCapacityMap,
  globalCapacityAlert,
  canManageBackhaulMenu = false,
  sid,
  onSidChange,
  ao,
  onAoChange,
  nomorOrder,
  onNomorOrderChange,
}: MetronexiaConfigSectionProps) {
  const isEmerald = accent === "emerald";
  const isPurple = accent === "purple";
  const boxClass = isEmerald
    ? "bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-300/80 dark:border-emerald-800/70"
    : isPurple
    ? "bg-purple-50/70 dark:bg-purple-950/25 border-purple-300/80 dark:border-purple-800/70"
    : "bg-indigo-50/70 dark:bg-indigo-950/25 border-indigo-300/80 dark:border-indigo-800/70";
  const titleClass = isEmerald
    ? "text-emerald-950 dark:text-emerald-200"
    : isPurple
    ? "text-purple-950 dark:text-purple-200"
    : "text-indigo-950 dark:text-indigo-200";
  const iconClass = isEmerald
    ? "w-5 h-5 text-emerald-600 dark:text-emerald-400"
    : isPurple
    ? "w-5 h-5 text-purple-600 dark:text-purple-400"
    : "w-5 h-5 text-indigo-600 dark:text-indigo-400";
  const labelClass = isEmerald
    ? "block text-xs font-bold uppercase text-emerald-950 dark:text-emerald-200 mb-1"
    : isPurple
    ? "block text-xs font-bold uppercase text-purple-950 dark:text-purple-200 mb-1"
    : "block text-xs font-bold uppercase text-indigo-950 dark:text-indigo-200 mb-1";
  const inputClass = isEmerald
    ? "w-full px-3.5 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
    : isPurple
    ? "w-full px-3.5 py-2.5 rounded-xl border border-purple-300 dark:border-purple-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-mono focus:ring-2 focus:ring-purple-500 outline-none"
    : "w-full px-3.5 py-2.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-mono focus:ring-2 focus:ring-indigo-500 outline-none";
  const noteClass = isEmerald
    ? "text-[11px] text-emerald-700 dark:text-emerald-300"
    : isPurple
    ? "text-[11px] text-purple-700 dark:text-purple-300"
    : "text-[11px] text-indigo-700 dark:text-indigo-300";
  const cleanLabel = infraLabel.trim() || "METRONEXIA";

  const selectedStat = backhaul ? backhaulCapacityMap?.[backhaul] : undefined;
  const isItemAlert =
    selectedStat &&
    (selectedStat.alertStatus === "warning" || selectedStat.alertStatus === "critical");

  return (
    <div
      className={`${boxClass} border rounded-2xl ${
        compact ? "p-4 space-y-3.5" : "p-6 space-y-4"
      } animate-fadeIn`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className={`flex items-center space-x-2 ${titleClass} font-bold`}>
          <Network className={iconClass} />
          <h3 className="text-sm">Konfigurasi Khusus Infrastruktur {cleanLabel}</h3>
        </div>

        {globalCapacityAlert && (
          <div
            className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${
              globalCapacityAlert.severity === "critical"
                ? "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800"
                : "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Warning Total Backhaul: {globalCapacityAlert.utilizationPct}% (Min.{" "}
              {globalCapacityAlert.thresholdPct}%)
            </span>
          </div>
        )}
      </div>

      <div
        className={
          compact
            ? "grid grid-cols-1 sm:grid-cols-2 gap-3.5"
            : "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4"
        }
      >
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className={`text-xs font-bold uppercase ${titleClass}`}>
              Backhaul {requiredFields && <span className="text-rose-500">*</span>}
            </label>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
              {backhaulOptions.length} Pilihan
            </span>
          </div>
          <SearchableSelect
            value={backhaul}
            onChange={onBackhaulChange}
            options={backhaulOptions}
            placeholder={
              backhaulOptions.length === 0
                ? "Belum ada pilihan Backhaul Telkom..."
                : "Pilih atau cari backhaul..."
            }
            required={requiredFields}
            icon={
              <Server
                className={`w-4 h-4 shrink-0 ${
                  isEmerald
                    ? "text-emerald-600 dark:text-emerald-400"
                    : isPurple
                    ? "text-purple-600 dark:text-purple-400"
                    : "text-indigo-600 dark:text-indigo-400"
                }`}
              />
            }
            allowCreate={false}
            allowDelete={false}
          />
          {selectedStat && selectedStat.capacityMbps > 0 && (
            <p
              className={`text-[10px] font-bold mt-1 flex items-center gap-1 ${
                selectedStat.alertStatus === "critical"
                  ? "text-rose-600 dark:text-rose-400"
                  : selectedStat.alertStatus === "warning"
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-emerald-700 dark:text-emerald-400"
              }`}
            >
              {isItemAlert && <AlertTriangle className="w-3 h-3 shrink-0" />}
              <span>
                Utilisasi {selectedStat.name}: {selectedStat.utilizationPct}% (
                {formatBandwidthMbps(selectedStat.usedMbps)} /{" "}
                {formatBandwidthMbps(selectedStat.capacityMbps)})
              </span>
            </p>
          )}
          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-1">
            <span>Pilihan diambil dari sub-menu Backhaul Telkom.</span>
            {canManageBackhaulMenu && (
              <Link
                href="/backhaul-telkom"
                className={`inline-flex items-center gap-0.5 font-bold underline ${
                  isEmerald
                    ? "text-emerald-700 dark:text-emerald-300"
                    : isPurple
                    ? "text-purple-700 dark:text-purple-300"
                    : "text-indigo-600 dark:text-indigo-300"
                }`}
              >
                <span>Kelola Pilihan</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </Link>
            )}
          </p>
        </div>

        <div>
          <label className={labelClass}>
            SID (khusus {cleanLabel}) {requiredFields && <span className="text-rose-500">*</span>}
          </label>
          <input
            type="text"
            required={requiredFields}
            value={sid}
            onChange={(e) => onSidChange(e.target.value)}
            placeholder="Contoh: SID-MTX-9821"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass}>
            AO (khusus {cleanLabel}) {requiredFields && <span className="text-rose-500">*</span>}
          </label>
          <input
            type="text"
            required={requiredFields}
            value={ao}
            onChange={(e) => onAoChange(e.target.value)}
            placeholder="Contoh: AO-MTX-2026-01"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass}>
            No. Order (Khusus {cleanLabel}){" "}
            {requiredFields && <span className="text-rose-500">*</span>}
          </label>
          <input
            type="text"
            required={requiredFields}
            value={nomorOrder}
            onChange={(e) => onNomorOrderChange(e.target.value)}
            placeholder="Contoh: ORD-MTX-7712"
            className={inputClass}
          />
        </div>
      </div>

      <p className={noteClass}>
        Data Backhaul, SID, AO, dan No. Order khusus {cleanLabel}{" "}
        {requiredFields ? "wajib diisi" : "disiapkan"} untuk koordinasi aktivasi link &amp; cross-connect antar NOC. Penambahan/penghapusan pilihan Backhaul dikelola melalui menu <strong>Backhaul Telkom</strong>.
      </p>
    </div>
  );
}
