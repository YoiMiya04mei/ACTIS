"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  ExternalLink,
  Layers,
  Loader2,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Server,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useDialog } from "@/context/DialogContext";
import type { BackhaulTelkomItemSummary } from "@/lib/backhaulTelkomStore";

interface OverviewResponse {
  options: string[];
  items: BackhaulTelkomItemSummary[];
  canManage: boolean;
  summary: {
    totalConfigured: number;
    totalSitesLinked: number;
    totalActiveSitesLinked: number;
    totalOrdersLinked: number;
  };
}

export default function BackhaulTelkomPage() {
  const { confirm: confirmDialog } = useDialog();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [newBackhaulName, setNewBackhaulName] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [expandedSites, setExpandedSites] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const res = await fetch("/api/backhaul-telkom", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "Gagal memuat data Backhaul Telkom.");
      }
      setData(json.data);
      try {
        localStorage.setItem(
          "actis_backhaul_options",
          JSON.stringify(json.data.options || [])
        );
      } catch {
        // Ignore storage quota errors
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat memuat daftar Backhaul Telkom.",
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const applyServerOverview = (nextData: OverviewResponse, message?: string) => {
    setData(nextData);
    try {
      localStorage.setItem(
        "actis_backhaul_options",
        JSON.stringify(nextData.options || [])
      );
    } catch {
      // Ignore storage quota errors
    }
    if (message) {
      setFeedback({ type: "success", text: message });
    }
  };

  const handleAddBackhaul = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newBackhaulName.trim();
    if (!trimmed) {
      setFeedback({ type: "error", text: "Nama Backhaul Telkom wajib diisi." });
      return;
    }

    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/backhaul-telkom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "Gagal menambahkan Backhaul Telkom.");
      }
      setNewBackhaulName("");
      applyServerOverview(json.data, json.message);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal menambahkan Backhaul Telkom.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSeedDefaults = async () => {
    const ok = await confirmDialog(
      "Muat daftar lokasi default Server (JAKARTA P1, SUKABUMI, dll) ke dalam pilihan Backhaul Telkom? Pilihan yang sudah ada tetap dipertahankan."
    );
    if (!ok) return;

    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/backhaul-telkom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "seed_defaults" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "Gagal memuat pilihan default.");
      }
      applyServerOverview(json.data, json.message);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Gagal memuat pilihan default.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickPromote = async (name: string) => {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/backhaul-telkom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "Gagal mengaktifkan pilihan Backhaul.");
      }
      applyServerOverview(json.data, json.message);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal mengaktifkan pilihan Backhaul.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveRename = async (oldName: string) => {
    const nextName = editingValue.trim();
    if (!nextName) {
      setFeedback({ type: "error", text: "Nama baru Backhaul tidak boleh kosong." });
      return;
    }
    if (nextName === oldName) {
      setEditingItem(null);
      return;
    }

    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/backhaul-telkom", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oldName, newName: nextName, syncRecords: true }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "Gagal memperbarui nama Backhaul.");
      }
      setEditingItem(null);
      applyServerOverview(json.data, json.message);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Gagal memperbarui nama Backhaul.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteBackhaul = async (item: BackhaulTelkomItemSummary) => {
    const usageHint =
      item.siteCount > 0 || item.orderCount > 0
        ? `\n\nCatatan: Saat ini ada ${item.siteCount} site dan ${item.orderCount} tiket yang tercatat memakai "${item.name}". Data historis site/tiket tetap aman, hanya opsi dropdown yang dihapus.`
        : "";

    const ok = await confirmDialog(
      `Hapus "${item.name}" dari daftar pilihan Backhaul Telkom?${usageHint}`
    );
    if (!ok) return;

    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/backhaul-telkom", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: item.name }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "Gagal menghapus Backhaul Telkom.");
      }
      applyServerOverview(json.data, json.message);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Gagal menghapus Backhaul Telkom.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredItems = useMemo(() => {
    const list = data?.items || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.sites.some(
          (s) =>
            s.site_id.toLowerCase().includes(q) ||
            s.nama_display.toLowerCase().includes(q)
        )
    );
  }, [data?.items, searchQuery]);

  const canManage = data?.canManage !== false;

  return (
    <div className="space-y-6 pb-12 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="space-y-1">
          <div className="inline-flex items-center space-x-2 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold tracking-wider uppercase">
            <Network className="w-3.5 h-3.5" />
            <span>Backhaul Telkom &amp; Metronexia</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Manajemen Backhaul Telkom
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Seluruh pilihan kolom <strong>Backhaul</strong> saat memilih infrastruktur{" "}
            <strong>METRONEXIA / Telkom</strong> diambil langsung dari daftar di menu ini.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing || submitting}
            className="inline-flex items-center space-x-2 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-bold transition shadow-2xs disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>

          {canManage && (
            <button
              type="button"
              onClick={handleSeedDefaults}
              disabled={submitting}
              className="inline-flex items-center space-x-2 px-3.5 py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-xs font-bold transition shadow-2xs disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Muat Pilihan Default</span>
            </button>
          )}

          <Link
            href="/orders/new"
            className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Registrasi Tiket Baru</span>
          </Link>
        </div>
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className={`p-4 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            feedback.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
          }`}
        >
          <div className="flex items-center space-x-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Pilihan Backhaul Aktif
            </p>
            <p className="text-3xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
              {data?.summary.totalConfigured ?? 0}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Tampil langsung di dropdown Form Order
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
            <Server className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Site Terkait Backhaul
            </p>
            <p className="text-3xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
              {data?.summary.totalSitesLinked ?? 0}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              {data?.summary.totalActiveSitesLinked ?? 0} berstatus Active di Inventory
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <Building2 className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Total Tiket Menggunakan
            </p>
            <p className="text-3xl font-black text-slate-800 dark:text-slate-100 mt-1">
              {data?.summary.totalOrdersLinked ?? 0}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              POP Site, LocalLoop, &amp; Enterprise Dedicated
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300">
            <Layers className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Add Form + Search Toolbar */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {canManage ? (
            <form
              onSubmit={handleAddBackhaul}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1"
            >
              <div className="relative flex-1 max-w-xl">
                <Server className="w-4 h-4 text-indigo-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={newBackhaulName}
                  onChange={(e) => setNewBackhaulName(e.target.value)}
                  placeholder="Tambah nama Backhaul Telkom baru (contoh: BACKHAUL JKT-P1 / METRONEXIA SUKABUMI)..."
                  disabled={submitting}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-semibold focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || !newBackhaulName.trim()}
                className="inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition shadow-xs disabled:opacity-50 cursor-pointer shrink-0"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                <span>Tambah Backhaul</span>
              </button>
            </form>
          ) : (
            <p className="text-xs text-slate-500">
              Mode Baca: Hubungi Administrator untuk menambah atau menghapus daftar Backhaul Telkom.
            </p>
          )}

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari backhaul atau kode site..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>
        </div>
      </div>

      {/* Data Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-12 flex flex-col items-center justify-center text-slate-400 space-y-2">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
            <span className="text-xs font-medium">Memuat daftar Backhaul Telkom...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
              <Network className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {searchQuery
                  ? `Tidak ada Backhaul yang cocok dengan "${searchQuery}"`
                  : "Belum ada pilihan Backhaul Telkom tersimpan"}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tambahkan nama Backhaul baru di atas atau klik Muat Pilihan Default agar langsung muncul di form registrasi.
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3.5 px-4 w-12">No</th>
                  <th className="py-3.5 px-4">Nama Backhaul Telkom</th>
                  <th className="py-3.5 px-4">Status Pilihan</th>
                  <th className="py-3.5 px-4">Site Terkait</th>
                  <th className="py-3.5 px-4">Tiket Order</th>
                  {canManage && <th className="py-3.5 px-4 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredItems.map((item, idx) => {
                  const isEditing = editingItem === item.name;
                  const isExpanded = Boolean(expandedSites[item.name]);

                  return (
                    <React.Fragment key={item.name}>
                      <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                        <td className="py-3.5 px-4 font-mono text-slate-400 font-semibold">
                          {idx + 1}
                        </td>
                        <td className="py-3.5 px-4">
                          {isEditing ? (
                            <div className="flex items-center gap-2 max-w-md">
                              <input
                                type="text"
                                value={editingValue}
                                onChange={(e) => setEditingValue(e.target.value)}
                                className="flex-1 px-3 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveRename(item.name)}
                                disabled={submitting}
                                className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                title="Simpan perubahan"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingItem(null)}
                                className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                                title="Batal"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center space-x-2.5">
                              <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                              <span className="font-bold text-slate-900 dark:text-slate-100 tracking-wide">
                                {item.name}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {item.isConfigured ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              Aktif di Pilihan Form
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              Riwayat Data (Non-Dropdown)
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {item.siteCount > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSites((prev) => ({
                                  ...prev,
                                  [item.name]: !prev[item.name],
                                }))
                              }
                              className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-bold hover:bg-indigo-100 cursor-pointer"
                            >
                              <span>
                                {item.activeSiteCount} Aktif / {item.siteCount} Total
                              </span>
                            </button>
                          ) : (
                            <span className="text-slate-400">0 Site</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                            {item.orderCount}
                          </span>
                          {item.pendingOrderCount > 0 && (
                            <span className="ml-1.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                              ({item.pendingOrderCount} proses)
                            </span>
                          )}
                        </td>
                        {canManage && (
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center space-x-1.5">
                              {item.isConfigured ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingItem(item.name);
                                      setEditingValue(item.name);
                                    }}
                                    disabled={submitting}
                                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                                    title="Edit nama Backhaul"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteBackhaul(item)}
                                    disabled={submitting}
                                    className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-800/70 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition cursor-pointer"
                                    title="Hapus pilihan Backhaul"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleQuickPromote(item.name)}
                                  disabled={submitting}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition cursor-pointer"
                                >
                                  + Aktifkan di Pilihan
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>

                      {isExpanded && item.sites.length > 0 && (
                        <tr className="bg-indigo-50/30 dark:bg-indigo-950/20">
                          <td colSpan={canManage ? 6 : 5} className="px-6 py-3">
                            <div className="flex flex-wrap gap-2">
                              {item.sites.map((s) => (
                                <Link
                                  key={s.id}
                                  href={
                                    s.kategori_layanan === "Enterprise"
                                      ? `/enterprise/${s.id}`
                                      : `/pop-sites/${s.id}`
                                  }
                                  className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition"
                                >
                                  <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                                    {s.site_id}
                                  </span>
                                  <span>• {s.nama_display}</span>
                                  <span
                                    className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                                      s.status_layanan === "Active"
                                        ? "bg-emerald-100 text-emerald-700"
                                        : "bg-slate-100 text-slate-600"
                                    }`}
                                  >
                                    {s.status_layanan}
                                  </span>
                                  <ExternalLink className="w-3 h-3 text-slate-400" />
                                </Link>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
