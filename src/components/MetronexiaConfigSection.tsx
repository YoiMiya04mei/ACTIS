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
  accent?: "indigo" | "emerald";
  infraLabel?: string;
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
  const boxClass = isEmerald
    ? "bg-emerald-50/70 border-emerald-300/80"
    : "bg-indigo-50/70 border-indigo-300/80";
  const titleClass = isEmerald ? "text-emerald-950" : "text-indigo-950";
  const iconClass = isEmerald ? "w-5 h-5 text-emerald-600" : "w-5 h-5 text-indigo-600";
  const labelClass = isEmerald
    ? "block text-xs font-bold uppercase text-emerald-950 mb-1"
    : "block text-xs font-bold uppercase text-indigo-950 mb-1";
  const inputClass = isEmerald
    ? "w-full px-3.5 py-2.5 rounded-xl border border-emerald-300 bg-white text-sm font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
    : "w-full px-3.5 py-2.5 rounded-xl border border-indigo-300 bg-white text-sm font-mono focus:ring-2 focus:ring-indigo-500 outline-none";
  const noteClass = isEmerald ? "text-[11px] text-emerald-700" : "text-[11px] text-indigo-700";
  const cleanLabel = infraLabel.trim() || "METRONEXIA";

  const selectedStat = backhaul ? backhaulCapacityMap?.[backhaul] : undefined;
  const isItemAlert =
    selectedStat &&
    (selectedStat.alertStatus === "warning" || selectedStat.alertStatus === "critical");

  return (
    <div className={`${boxClass} border rounded-2xl p-6 space-y-4 animate-fadeIn`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className={`flex items-center space-x-2 ${titleClass} font-bold`}>
          <Network className={iconClass} />
          <h3 className="text-sm">Konfigurasi Khusus Infrastruktur {cleanLabel}</h3>
        </div>

        {globalCapacityAlert && (
          <div
            className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${
              globalCapacityAlert.severity === "critical"
                ? "bg-rose-100 text-rose-800 border-rose-300"
                : "bg-amber-100 text-amber-800 border-amber-300"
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

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className={`text-xs font-bold uppercase ${titleClass}`}>
              Backhaul <span className="text-rose-500">*</span>
            </label>
            <span className="text-[11px] text-slate-500 font-medium">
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
            required
            icon={
              <Server
                className={`w-4 h-4 shrink-0 ${
                  isEmerald ? "text-emerald-600" : "text-indigo-600"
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
                  ? "text-rose-600"
                  : selectedStat.alertStatus === "warning"
                  ? "text-amber-700"
                  : "text-emerald-700"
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
          <p className="text-[10px] text-slate-500 mt-1 flex flex-wrap items-center gap-1">
            <span>Pilihan diambil dari sub-menu Backhaul Telkom.</span>
            {canManageBackhaulMenu && (
              <Link
                href="/backhaul-telkom"
                className={`inline-flex items-center gap-0.5 font-bold underline ${
                  isEmerald ? "text-emerald-700" : "text-indigo-600"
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
            SID (khusus {cleanLabel}) <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            required
            value={sid}
            onChange={(e) => onSidChange(e.target.value)}
            placeholder="Contoh: SID-MTX-9821"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass}>
            AO (khusus {cleanLabel}) <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            required
            value={ao}
            onChange={(e) => onAoChange(e.target.value)}
            placeholder="Contoh: AO-MTX-2026-01"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass}>
            No. Order (Khusus {cleanLabel}) <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            required
            value={nomorOrder}
            onChange={(e) => onNomorOrderChange(e.target.value)}
            placeholder="Contoh: ORD-MTX-7712"
            className={inputClass}
          />
        </div>
      </div>

      <p className={noteClass}>
        Data Backhaul, SID, AO, dan No. Order khusus {cleanLabel} wajib diisi untuk koordinasi aktivasi link &amp; cross-connect antar NOC. Penambahan/penghapusan pilihan Backhaul dikelola melalui menu <strong>Backhaul Telkom</strong>.
      </p>
    </div>
  );
}
