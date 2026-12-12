"use client";

import React from "react";
import { Network, Radio, Server } from "lucide-react";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  MetronexiaConfigSection,
  type BackhaulOptionCapacityStatus,
} from "@/components/MetronexiaConfigSection";
import { isTelkomOrMetronexiaInfra } from "@/lib/ticketUtils";
import type { GlobalBackhaulAlertBanner } from "@/hooks/useCircuitOptions";

interface CircuitSelectorFieldsProps {
  infrastruktur: string;
  onInfrastrukturChange: (val: string) => void;
  infrastructureOptions: string[];
  onAddInfrastructure?: (val: string) => void;
  onDeleteInfrastructure?: (val: string) => void;
  mediaKoneksi: string;
  onMediaKoneksiChange: (val: string) => void;
  mediaOptions: string[];
  onAddMedia?: (val: string) => void;
  onDeleteMedia?: (val: string) => void;
  server: string;
  onServerChange: (val: string) => void;
  serverOptions: string[];
  onAddServer?: (val: string) => void;
  onDeleteServer?: (val: string) => void;
  isAdmin: boolean;
}

/**
 * Searchable option selectors for Infrastruktur, Media Koneksi Transmisi, and Server / BRAS Aggregator
 * matching the Activation form UX inside Edit Data modals.
 */
export function CircuitSelectorFields({
  infrastruktur,
  onInfrastrukturChange,
  infrastructureOptions,
  onAddInfrastructure,
  onDeleteInfrastructure,
  mediaKoneksi,
  onMediaKoneksiChange,
  mediaOptions,
  onAddMedia,
  onDeleteMedia,
  server,
  onServerChange,
  serverOptions,
  onAddServer,
  onDeleteServer,
  isAdmin,
}: CircuitSelectorFieldsProps) {
  return (
    <>
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="block text-slate-700 dark:text-slate-300 font-bold">
            Infrastruktur
          </label>
          <span className="text-[10px] text-slate-400 font-medium">
            {infrastructureOptions.length} Pilihan
          </span>
        </div>
        <SearchableSelect
          value={infrastruktur}
          onChange={onInfrastrukturChange}
          options={infrastructureOptions}
          placeholder="Pilih atau cari infrastruktur..."
          icon={<Network className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />}
          allowCreate={isAdmin}
          onCreateOption={isAdmin ? onAddInfrastructure : undefined}
          createLabel="Tambah pilihan infrastruktur baru"
          allowDelete={isAdmin}
          onDeleteOption={isAdmin ? onDeleteInfrastructure : undefined}
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="block text-slate-700 dark:text-slate-300 font-bold">
            Media Koneksi Transmisi
          </label>
          <span className="text-[10px] text-slate-400 font-medium">
            {mediaOptions.length} Pilihan
          </span>
        </div>
        <SearchableSelect
          value={mediaKoneksi}
          onChange={onMediaKoneksiChange}
          options={mediaOptions}
          placeholder="Pilih atau cari media koneksi..."
          icon={<Radio className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />}
          allowCreate={isAdmin}
          onCreateOption={isAdmin ? onAddMedia : undefined}
          createLabel="Tambah pilihan media koneksi baru"
          allowDelete={isAdmin}
          onDeleteOption={isAdmin ? onDeleteMedia : undefined}
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="block text-slate-700 dark:text-slate-300 font-bold">
            Server / BRAS Aggregator
          </label>
          <span className="text-[10px] text-slate-400 font-medium">
            {serverOptions.length} Pilihan
          </span>
        </div>
        <SearchableSelect
          value={server}
          onChange={onServerChange}
          options={serverOptions}
          placeholder="Pilih atau cari server / BRAS..."
          icon={<Server className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />}
          allowCreate={isAdmin}
          onCreateOption={isAdmin ? onAddServer : undefined}
          createLabel="Tambah pilihan server baru"
          allowDelete={isAdmin}
          onDeleteOption={isAdmin ? onDeleteServer : undefined}
        />
      </div>
    </>
  );
}

interface ConditionalPartnerCircuitSectionProps {
  accent?: "emerald" | "purple";
  infrastruktur: string;
  mediaKoneksi: string;
  backhaul: string;
  onBackhaulChange: (val: string) => void;
  backhaulOptions: string[];
  backhaulCapacityMap?: Record<string, BackhaulOptionCapacityStatus>;
  globalBackhaulAlert?: GlobalBackhaulAlertBanner | null;
  canManageBackhaulMenu?: boolean;
  sid: string;
  onSidChange: (val: string) => void;
  ao: string;
  onAoChange: (val: string) => void;
  nomorOrder: string;
  onNomorOrderChange: (val: string) => void;
}

/**
 * Conditional Section 3 ("Parameter Sirkuit Partner / Provider") for Edit Data modals:
 * appears only when Infrastruktur is METRONEXIA/TELKOM or Media Koneksi contains Metro Telkom,
 * matching Activation behavior.
 */
export function ConditionalPartnerCircuitSection({
  accent = "emerald",
  infrastruktur,
  mediaKoneksi,
  backhaul,
  onBackhaulChange,
  backhaulOptions,
  backhaulCapacityMap,
  globalBackhaulAlert,
  canManageBackhaulMenu = false,
  sid,
  onSidChange,
  ao,
  onAoChange,
  nomorOrder,
  onNomorOrderChange,
}: ConditionalPartnerCircuitSectionProps) {
  const isMetronexia = isTelkomOrMetronexiaInfra(infrastruktur);
  const isTelkomMedia =
    !isMetronexia && mediaKoneksi.trim().toLowerCase().includes("telkom");

  if (!isMetronexia && !isTelkomMedia) {
    return null;
  }

  const infraUpper = infrastruktur.trim().toLowerCase();
  const infraLabel =
    infraUpper.includes("telkom") && !infraUpper.includes("metronexia")
      ? "TELKOM"
      : "METRONEXIA";

  return (
    <div className="space-y-3 animate-fadeIn">
      <div className="flex items-center space-x-2 pb-1.5 border-b border-slate-100 dark:border-slate-800">
        <Radio
          className={`w-4 h-4 ${
            accent === "purple"
              ? "text-purple-600 dark:text-purple-400"
              : "text-emerald-600 dark:text-emerald-400"
          }`}
        />
        <h4 className="font-black uppercase tracking-wider text-slate-800 dark:text-slate-200 text-[11px]">
          3. Parameter Sirkuit Partner / Provider ({isMetronexia ? infraLabel : "Metro Telkom"})
        </h4>
      </div>

      {isMetronexia ? (
        <MetronexiaConfigSection
          accent={accent === "purple" ? "purple" : "emerald"}
          infraLabel={infraLabel}
          compact
          requiredFields={false}
          backhaul={backhaul}
          onBackhaulChange={onBackhaulChange}
          backhaulOptions={backhaulOptions}
          backhaulCapacityMap={backhaulCapacityMap}
          globalCapacityAlert={globalBackhaulAlert}
          canManageBackhaulMenu={canManageBackhaulMenu}
          sid={sid}
          onSidChange={onSidChange}
          ao={ao}
          onAoChange={onAoChange}
          nomorOrder={nomorOrder}
          onNomorOrderChange={onNomorOrderChange}
        />
      ) : (
        <div className="bg-amber-50/70 dark:bg-amber-950/25 border border-amber-300/80 dark:border-amber-800/70 rounded-2xl p-4 space-y-3">
          <div className="flex items-center space-x-2 text-amber-900 dark:text-amber-200 font-bold text-xs">
            <Radio className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>Konfigurasi Khusus Media Metro Telkom</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase text-amber-900 dark:text-amber-200 mb-1">
                SID (Service ID)
              </label>
              <input
                type="text"
                value={sid}
                onChange={(e) => onSidChange(e.target.value)}
                placeholder="TELKOM-METRO-XXXX"
                className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-mono focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-amber-900 dark:text-amber-200 mb-1">
                AO (Account Order)
              </label>
              <input
                type="text"
                value={ao}
                onChange={(e) => onAoChange(e.target.value)}
                placeholder="AO-XXXX-XXXX"
                className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-mono focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-amber-900 dark:text-amber-200 mb-1">
                Nomor Order
              </label>
              <input
                type="text"
                value={nomorOrder}
                onChange={(e) => onNomorOrderChange(e.target.value)}
                placeholder="ORD-TLK-XXXX"
                className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-mono focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
