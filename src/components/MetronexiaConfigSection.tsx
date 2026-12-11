"use client";

import React from "react";
import { Network, Server } from "lucide-react";
import { SearchableSelect } from "@/components/SearchableSelect";

interface MetronexiaConfigSectionProps {
  accent?: "indigo" | "emerald";
  backhaul: string;
  onBackhaulChange: (val: string) => void;
  backhaulOptions: string[];
  isAdmin: boolean;
  onCreateBackhaul?: (val: string) => void;
  onDeleteBackhaul?: (val: string) => void;
  sid: string;
  onSidChange: (val: string) => void;
  ao: string;
  onAoChange: (val: string) => void;
  nomorOrder: string;
  onNomorOrderChange: (val: string) => void;
}

/**
 * Reusable conditional form block for METRONEXIA infrastructure fields (Backhaul, SID, AO, No. Order).
 */
export function MetronexiaConfigSection({
  accent = "indigo",
  backhaul,
  onBackhaulChange,
  backhaulOptions,
  isAdmin,
  onCreateBackhaul,
  onDeleteBackhaul,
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

  return (
    <div className={`${boxClass} border rounded-2xl p-6 space-y-4 animate-fadeIn`}>
      <div className={`flex items-center space-x-2 ${titleClass} font-bold`}>
        <Network className={iconClass} />
        <h3 className="text-sm">Konfigurasi Khusus Infrastruktur METRONEXIA</h3>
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
            placeholder="Pilih atau cari backhaul..."
            required
            icon={
              <Server
                className={`w-4 h-4 shrink-0 ${
                  isEmerald ? "text-emerald-600" : "text-indigo-600"
                }`}
              />
            }
            allowCreate={isAdmin}
            onCreateOption={isAdmin ? onCreateBackhaul : undefined}
            createLabel="Tambah pilihan backhaul baru"
            allowDelete={isAdmin}
            onDeleteOption={isAdmin ? onDeleteBackhaul : undefined}
          />
          {isAdmin ? (
            <p
              className={`text-[10px] font-semibold mt-1 ${
                isEmerald ? "text-emerald-700" : "text-indigo-600"
              }`}
            >
              Mode Administrator: Ketik untuk mencari, menambah (+), atau menghapus (ikon tempat sampah) backhaul.
            </p>
          ) : (
            <p className="text-[10px] text-slate-500 mt-1">
              Ketik untuk mencari backhaul. (Penambahan &amp; penghapusan khusus Administrator).
            </p>
          )}
        </div>

        <div>
          <label className={labelClass}>
            SID (khusus Metronexia) <span className="text-rose-500">*</span>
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
            AO (khusus Metronexia) <span className="text-rose-500">*</span>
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
            No. Order (Khusus Metronexia) <span className="text-rose-500">*</span>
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
        Data Backhaul, SID, AO, dan No. Order khusus Metronexia wajib diisi untuk koordinasi aktivasi link &amp; cross-connect antar NOC.
      </p>
    </div>
  );
}
