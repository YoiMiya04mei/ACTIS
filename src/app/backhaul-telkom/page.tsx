"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  AlertOctagon,
  AlertTriangle,
  BellRing,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  Gauge,
  Layers,
  Loader2,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Server,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useDialog } from "@/context/DialogContext";
import { SearchableSelect } from "@/components/SearchableSelect";
import { BackhaulSiteSummaryModal } from "@/components/BackhaulSiteSummaryModal";
import { NOTIF_SYNC_EVENT } from "@/components/notifications/NotificationShared";
import {
  DEDICATED_SERVICE_OPTIONS,
  formatBandwidthMbps,
  type BackhaulServiceCategory,
} from "@/lib/ticketUtils";
import type {
  BackhaulBandwidthBreakdown,
  BackhaulCapacityAlert,
  BackhaulGlobalCapacityConfig,
  BackhaulServiceAllocationItem,
  BackhaulSiteSummaryBase,
  BackhaulTelkomItemSummary,
} from "@/lib/backhaulTelkomStore";

interface OverviewResponse {
  options: string[];
  globalConfig: BackhaulGlobalCapacityConfig;
  effectiveTotalCapacityMbps: number;
  totalCapacitySource: "explicit_global" | "sum_per_backhaul" | "unset";
  totalUtilizationPct: number | null;
  totalRemainingMbps: number | null;
  totalAlertStatus: "unconfigured" | "normal" | "warning" | "critical";
  totalBandwidth: BackhaulBandwidthBreakdown;
  unassignedTelkomBandwidth: BackhaulBandwidthBreakdown;
  items: BackhaulTelkomItemSummary[];
  alerts: BackhaulCapacityAlert[];
  serviceAllocations: BackhaulServiceAllocationItem[];
  canManage: boolean;
  summary: {
    totalConfigured: number;
    totalSitesLinked: number;
    totalActiveSitesLinked: number;
    totalOrdersLinked: number;
    totalAlertsCount: number;
  };
}

function toDisplayUnit(mbps: number): { value: string; unit: "Gbps" | "Mbps" } {
  if (!Number.isFinite(mbps) || mbps <= 0) return { value: "", unit: "Gbps" };
  if (mbps >= 1000 && mbps % 100 === 0) {
    return { value: String(mbps / 1000), unit: "Gbps" };
  }
  return { value: String(mbps), unit: "Mbps" };
}

function fromInputToMbps(rawValue: string, unit: "Gbps" | "Mbps"): number {
  const num = parseFloat(String(rawValue || "").replace(",", "."));
  if (!Number.isFinite(num) || num <= 0) return 0;
  return unit === "Gbps" ? Math.round(num * 1000 * 100) / 100 : Math.round(num * 100) / 100;
}

export default function BackhaulTelkomPage() {
  const { confirm: confirmDialog } = useDialog();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [activeTab, setActiveTab] = useState<"backhauls" | "services">("backhauls");

  // Add new backhaul state
  const [newBackhaulName, setNewBackhaulName] = useState("");
  const [newBackhaulCapValue, setNewBackhaulCapValue] = useState("");
  const [newBackhaulCapUnit, setNewBackhaulCapUnit] = useState<"Gbps" | "Mbps">("Gbps");
  const [searchQuery, setSearchQuery] = useState("");

  // Rename / expand backhaul row
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [expandedSites, setExpandedSites] = useState<Record<string, boolean>>({});

  // Global capacity config editor
  const [showGlobalEditor, setShowGlobalEditor] = useState(false);
  const [globalCapValue, setGlobalCapValue] = useState("");
  const [globalCapUnit, setGlobalCapUnit] = useState<"Gbps" | "Mbps">("Gbps");
  const [globalWarnPct, setGlobalWarnPct] = useState("80");
  const [globalCritPct, setGlobalCritPct] = useState("95");
  const [globalNotes, setGlobalNotes] = useState("");

  // Per-backhaul capacity editor
  const [editingCapItem, setEditingCapItem] = useState<string | null>(null);
  const [itemCapValue, setItemCapValue] = useState("");
  const [itemCapUnit, setItemCapUnit] = useState<"Gbps" | "Mbps">("Gbps");
  const [itemWarnPct, setItemWarnPct] = useState("");
  const [itemNotes, setItemNotes] = useState("");

  // Service Bandwidth Management tab state
  const [serviceCatFilter, setServiceCatFilter] = useState<
    "all" | BackhaulServiceCategory
  >("all");
  const [serviceScopeFilter, setServiceScopeFilter] = useState<
    "telkom_or_assigned" | "assigned_only" | "all"
  >("telkom_or_assigned");
  const [serviceBackhaulFilter, setServiceBackhaulFilter] = useState<string>("all");
  const [serviceSearch, setServiceSearch] = useState("");
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [editServiceBackhaul, setEditServiceBackhaul] = useState("");
  const [editServiceBandwidth, setEditServiceBandwidth] = useState("");
  const [editServiceCustomBw, setEditServiceCustomBw] = useState(false);
  const [editServiceNote, setEditServiceNote] = useState("");
  const [selectedSiteModal, setSelectedSiteModal] =
    useState<BackhaulSiteSummaryBase | null>(null);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const syncGlobalFormFromData = useCallback((overview: OverviewResponse) => {
    const unitInfo = toDisplayUnit(overview.globalConfig.totalCapacityMbps);
    setGlobalCapValue(unitInfo.value);
    setGlobalCapUnit(unitInfo.unit);
    setGlobalWarnPct(String(overview.globalConfig.warningThresholdPct || 80));
    setGlobalCritPct(String(overview.globalConfig.criticalThresholdPct || 95));
    setGlobalNotes(overview.globalConfig.notes || "");
  }, []);

  const syncLocalStorageAndBell = useCallback((nextData: OverviewResponse) => {
    try {
      localStorage.setItem(
        "actis_backhaul_options",
        JSON.stringify(nextData.options || [])
      );
    } catch {
      // Ignore storage quota errors
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(NOTIF_SYNC_EVENT));
    }
  }, []);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const res = await fetch("/api/backhaul-telkom", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok || !json.success || !json.data) {
          throw new Error(json.error || "Gagal memuat data Backhaul Telkom.");
        }
        setData(json.data);
        syncGlobalFormFromData(json.data);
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
    },
    [syncGlobalFormFromData]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  const applyServerOverview = (nextData: OverviewResponse, message?: string) => {
    setData(nextData);
    syncGlobalFormFromData(nextData);
    syncLocalStorageAndBell(nextData);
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

    const capMbps = fromInputToMbps(newBackhaulCapValue, newBackhaulCapUnit);
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/backhaul-telkom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmed,
          capacityMbps: capMbps > 0 ? capMbps : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "Gagal menambahkan Backhaul Telkom.");
      }
      setNewBackhaulName("");
      setNewBackhaulCapValue("");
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

  const handleSaveGlobalConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const capMbps = globalCapValue.trim()
      ? fromInputToMbps(globalCapValue, globalCapUnit)
      : 0;

    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/backhaul-telkom", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_global_config",
          totalCapacityMbps: capMbps,
          warningThresholdPct: Number(globalWarnPct || 80),
          criticalThresholdPct: Number(globalCritPct || 95),
          notes: globalNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "Gagal menyimpan kapasitas total Backhaul.");
      }
      setShowGlobalEditor(false);
      applyServerOverview(json.data, json.message);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal menyimpan kapasitas total Backhaul.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openItemCapacityEditor = (item: BackhaulTelkomItemSummary) => {
    const unitInfo = toDisplayUnit(item.capacityMbps);
    setEditingCapItem(item.name);
    setItemCapValue(unitInfo.value);
    setItemCapUnit(unitInfo.unit);
    setItemWarnPct(
      item.warningThresholdPct !== data?.globalConfig.warningThresholdPct
        ? String(item.warningThresholdPct)
        : ""
    );
    setItemNotes(item.notes || "");
  };

  const handleSaveItemCapacity = async (name: string) => {
    const capMbps = itemCapValue.trim()
      ? fromInputToMbps(itemCapValue, itemCapUnit)
      : 0;

    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/backhaul-telkom", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_backhaul_config",
          name,
          capacityMbps: capMbps,
          warningThresholdPct: itemWarnPct.trim() ? Number(itemWarnPct) : undefined,
          notes: itemNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "Gagal menyimpan kapasitas Backhaul.");
      }
      setEditingCapItem(null);
      applyServerOverview(json.data, json.message);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Gagal menyimpan kapasitas Backhaul.",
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
        body: JSON.stringify({
          action: "rename",
          oldName,
          newName: nextName,
          syncRecords: true,
        }),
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

  const startEditService = (svc: BackhaulServiceAllocationItem) => {
    setEditingServiceId(svc.id);
    setEditServiceBackhaul(svc.backhaul || "");
    const bw = svc.bandwidthLabel !== "-" ? svc.bandwidthLabel : "100Mbps";
    setEditServiceBandwidth(bw);
    setEditServiceCustomBw(!DEDICATED_SERVICE_OPTIONS.includes(bw));
    setEditServiceNote("");
  };

  const handleSaveServiceBandwidth = async (svc: BackhaulServiceAllocationItem) => {
    if (!editServiceBandwidth.trim()) {
      setFeedback({ type: "error", text: "Nilai bandwidth layanan wajib diisi." });
      return;
    }

    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/backhaul-telkom", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_service_bandwidth",
          siteId: svc.id,
          backhaul: editServiceBackhaul,
          bandwidth: editServiceBandwidth.trim(),
          catatan:
            editServiceNote.trim() ||
            `Penyesuaian kapasitas ${svc.serviceLabel} via menu Backhaul Telkom`,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "Gagal memperbarui bandwidth layanan.");
      }
      setEditingServiceId(null);
      applyServerOverview(json.data, json.message);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal memperbarui bandwidth layanan.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const sumPerBackhaulMbps = useMemo(() => {
    return (data?.items || []).reduce((acc, item) => acc + (item.capacityMbps || 0), 0);
  }, [data?.items]);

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

  const filteredServices = useMemo(() => {
    const list = data?.serviceAllocations || [];
    return list.filter((svc) => {
      if (serviceCatFilter !== "all" && svc.serviceCategory !== serviceCatFilter) {
        return false;
      }
      if (serviceScopeFilter === "telkom_or_assigned") {
        if (!svc.isTelkomOrMetronexia && !svc.backhaul) return false;
      } else if (serviceScopeFilter === "assigned_only") {
        if (!svc.backhaul) return false;
      }
      if (serviceBackhaulFilter === "__unassigned__") {
        if (svc.backhaul) return false;
      } else if (serviceBackhaulFilter !== "all") {
        if (svc.backhaul !== serviceBackhaulFilter) return false;
      }
      const q = serviceSearch.trim().toLowerCase();
      if (q) {
        return (
          svc.site_id.toLowerCase().includes(q) ||
          svc.nama_display.toLowerCase().includes(q) ||
          svc.nama_pic.toLowerCase().includes(q) ||
          (svc.backhaul || "").toLowerCase().includes(q) ||
          (svc.sid || "").toLowerCase().includes(q) ||
          svc.bandwidthLabel.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [
    data?.serviceAllocations,
    serviceCatFilter,
    serviceScopeFilter,
    serviceBackhaulFilter,
    serviceSearch,
  ]);

  const canManage = data?.canManage !== false;
  const totalUsedMbps = data?.totalBandwidth.totalUsedMbps ?? 0;
  const effectiveCapMbps = data?.effectiveTotalCapacityMbps ?? 0;
  const totalPct = data?.totalUtilizationPct;
  const warnPct = data?.globalConfig.warningThresholdPct ?? 80;
  const critPct = data?.globalConfig.criticalThresholdPct ?? 95;

  const popBarPct =
    effectiveCapMbps > 0
      ? Math.min(100, ((data?.totalBandwidth.popSiteMbps ?? 0) / effectiveCapMbps) * 100)
      : 0;
  const llBarPct =
    effectiveCapMbps > 0
      ? Math.min(
        100 - popBarPct,
        ((data?.totalBandwidth.localLoopMbps ?? 0) / effectiveCapMbps) * 100
      )
      : 0;
  const entBarPct =
    effectiveCapMbps > 0
      ? Math.min(
        100 - popBarPct - llBarPct,
        ((data?.totalBandwidth.enterpriseDedicatedMbps ?? 0) / effectiveCapMbps) * 100
      )
      : 0;

  return (
    <div className="space-y-6 pb-12 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="space-y-1">
          <div className="inline-flex items-center space-x-2 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold tracking-wider uppercase">
            <Network className="w-3.5 h-3.5" />
            <span>Backhaul Telkom &amp; Manajemen Kapasitas</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Manajemen Backhaul Telkom
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Kelola daftar Backhaul Telkom, kapasitas total, utilisasi bandwidth{" "}
            <strong>POP Site</strong>, <strong>LocalLoop</strong>, &amp;{" "}
            <strong>Enterprise Dedicated</strong> beserta notifikasi warning otomatis.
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

      {/* Warning Utilization Alerts Banner */}
      {data && data.alerts.length > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl border border-amber-300 dark:border-amber-800 bg-gradient-to-r from-amber-50 via-rose-50/60 to-amber-50 dark:from-amber-950/50 dark:via-rose-950/30 dark:to-amber-950/40 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2.5 text-amber-900 dark:text-amber-200">
              <BellRing className="w-5 h-5 text-rose-600 dark:text-rose-400 animate-pulse shrink-0" />
              <div>
                <h2 className="text-sm font-extrabold uppercase tracking-wide">
                  Peringatan Utilisasi Kapasitas Backhaul ({data.alerts.length} Peringatan)
                </h2>
                <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
                  Utilisasi bandwidth telah mencapai atau melewati batas minimum threshold warning dan otomatis muncul pada Lonceng Notifikasi ACTIS.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {data.alerts.map((alert) => {
              const isCrit = alert.severity === "critical";
              return (
                <div
                  key={alert.id}
                  className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-xs ${isCrit
                      ? "bg-rose-100/80 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-100"
                      : "bg-white/90 dark:bg-slate-900/80 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100"
                    }`}
                >
                  <div className="flex items-center space-x-2.5 min-w-0">
                    {isCrit ? (
                      <AlertOctagon className="w-4 h-4 text-rose-600 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-bold truncate">{alert.title}</p>
                      <p className="text-[11px] font-mono opacity-85 truncate">
                        {formatBandwidthMbps(alert.usedMbps)} / {formatBandwidthMbps(alert.capacityMbps)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-black ${isCrit
                          ? "bg-rose-600 text-white"
                          : "bg-amber-500 text-white"
                        }`}
                    >
                      {alert.utilizationPct}%
                    </span>
                    <p className="text-[10px] opacity-75 mt-0.5">
                      Min. Warn {alert.thresholdPct}%
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Feedback */}
      {feedback && (
        <div
          className={`p-4 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${feedback.type === "success"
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

      {/* Total Backhaul Capacity & Utilization Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Global Capacity Meter Card */}
        <div className="xl:col-span-2 bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <Gauge className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Kapasitas Backhaul Total &amp; Utilisasi Bandwidth
                </h2>
                {data?.totalAlertStatus === "critical" && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 border border-rose-300">
                    KRITIS / OVERLOAD
                  </span>
                )}
                {data?.totalAlertStatus === "warning" && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300">
                    WARNING &ge; {warnPct}%
                  </span>
                )}
                {data?.totalAlertStatus === "normal" && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-700 border border-emerald-300">
                    AMAN
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Total pemakaian aktif dari POP Site, LocalLoop, &amp; Enterprise Dedicated terhadap kapasitas total Backhaul Telkom.
              </p>
            </div>

            {canManage && (
              <button
                type="button"
                onClick={() => setShowGlobalEditor((v) => !v)}
                className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-xs font-bold transition cursor-pointer"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>
                  {showGlobalEditor ? "Tutup Pengaturan Total" : "Atur Kapasitas Total & Warning"}
                </span>
              </button>
            )}
          </div>

          {/* Inline Global Capacity Editor */}
          {showGlobalEditor && canManage && (
            <form
              onSubmit={handleSaveGlobalConfig}
              className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-indigo-950 dark:text-indigo-200 mb-1">
                    Kapasitas Total Backhaul
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={globalCapValue}
                      onChange={(e) => setGlobalCapValue(e.target.value)}
                      placeholder="Contoh: 10"
                      className="w-full px-3 py-2 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <select
                      value={globalCapUnit}
                      onChange={(e) =>
                        setGlobalCapUnit(e.target.value as "Gbps" | "Mbps")
                      }
                      className="px-2.5 py-2 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs font-bold"
                    >
                      <option value="Gbps">Gbps</option>
                      <option value="Mbps">Mbps</option>
                    </select>
                  </div>
                  {sumPerBackhaulMbps > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const info = toDisplayUnit(sumPerBackhaulMbps);
                        setGlobalCapValue(info.value);
                        setGlobalCapUnit(info.unit);
                      }}
                      className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 hover:underline mt-1 cursor-pointer"
                    >
                      Gunakan total per-link ({formatBandwidthMbps(sumPerBackhaulMbps)})
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-indigo-950 dark:text-indigo-200 mb-1">
                    Min. Threshold Warning (%)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={globalWarnPct}
                    onChange={(e) => setGlobalWarnPct(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Warning aktif saat utilisasi &ge; {globalWarnPct || 80}%
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-indigo-950 dark:text-indigo-200 mb-1">
                    Threshold Kritis (%)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={globalCritPct}
                    onChange={(e) => setGlobalCritPct(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Kritis aktif saat utilisasi &ge; {globalCritPct || 95}%
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-indigo-950 dark:text-indigo-200 mb-1">
                    Catatan Kapasitas
                  </label>
                  <input
                    type="text"
                    value={globalNotes}
                    onChange={(e) => setGlobalNotes(e.target.value)}
                    placeholder="Contoh: Total uplink Telkom 10G"
                    className="w-full px-3 py-2 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowGlobalEditor(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center space-x-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan Kapasitas Total</span>
                </button>
              </div>
            </form>
          )}

          {/* Utilization Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
              <p className="text-[10px] font-bold uppercase text-slate-400">Total Terpakai</p>
              <p className="text-sm font-black text-slate-900 dark:text-white mt-0.5 font-mono">
                {formatBandwidthMbps(totalUsedMbps)}
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {data?.totalBandwidth.activeSiteCount ?? 0} site aktif
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
              <p className="text-[10px] font-bold uppercase text-slate-400">
                Kapasitas Total
              </p>
              <p className="text-sm font-black text-indigo-700 dark:text-indigo-300 mt-0.5 font-mono">
                {effectiveCapMbps > 0 ? formatBandwidthMbps(effectiveCapMbps) : "Belum Diatur"}
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {data?.totalCapacitySource === "sum_per_backhaul"
                  ? "Akumulasi per-Backhaul"
                  : data?.totalCapacitySource === "explicit_global"
                    ? "Kapasitas Total Global"
                    : "Klik Atur Kapasitas Total"}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
              <p className="text-[10px] font-bold uppercase text-slate-400">Sisa Kapasitas</p>
              <p
                className={`text-sm font-black mt-0.5 font-mono ${data?.totalRemainingMbps !== null &&
                    data?.totalRemainingMbps !== undefined &&
                    data.totalRemainingMbps < 0
                    ? "text-rose-600"
                    : "text-emerald-700 dark:text-emerald-400"
                  }`}
              >
                {data?.totalRemainingMbps !== null && data?.totalRemainingMbps !== undefined
                  ? data.totalRemainingMbps < 0
                    ? `-${formatBandwidthMbps(Math.abs(data.totalRemainingMbps))}`
                    : formatBandwidthMbps(data.totalRemainingMbps)
                  : "-"}
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {(data?.totalBandwidth.pendingOrderMbps ?? 0) > 0
                  ? `+${formatBandwidthMbps(data!.totalBandwidth.pendingOrderMbps)} di antrean`
                  : "Tidak ada beban antrean"}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
              <p className="text-[10px] font-bold uppercase text-slate-400">
                Utilisasi Total
              </p>
              <p
                className={`text-lg font-black mt-0.5 font-mono ${data?.totalAlertStatus === "critical"
                    ? "text-rose-600"
                    : data?.totalAlertStatus === "warning"
                      ? "text-amber-600"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
              >
                {totalPct !== null && totalPct !== undefined ? `${totalPct}%` : "-"}
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                Min. warning {warnPct}% • Kritis {critPct}%
              </p>
            </div>
          </div>

          {/* Stacked Progress Bar */}
          <div className="space-y-2">
            <div className="relative h-4 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden border border-slate-200 dark:border-slate-700 flex">
              {effectiveCapMbps > 0 && (
                <>
                  <div
                    style={{ width: `${popBarPct}%` }}
                    className="h-full bg-blue-500 transition-all"
                    title={`POP Site: ${formatBandwidthMbps(data?.totalBandwidth.popSiteMbps ?? 0)}`}
                  />
                  <div
                    style={{ width: `${llBarPct}%` }}
                    className="h-full bg-emerald-500 transition-all"
                    title={`LocalLoop: ${formatBandwidthMbps(data?.totalBandwidth.localLoopMbps ?? 0)}`}
                  />
                  <div
                    style={{ width: `${entBarPct}%` }}
                    className="h-full bg-purple-500 transition-all"
                    title={`Enterprise Dedicated: ${formatBandwidthMbps(data?.totalBandwidth.enterpriseDedicatedMbps ?? 0)}`}
                  />
                  {/* Threshold Marker */}
                  <div
                    style={{ left: `${Math.min(99.5, warnPct)}%` }}
                    className="absolute top-0 bottom-0 w-0.5 bg-amber-600 z-10"
                    title={`Minimum Threshold Warning: ${warnPct}%`}
                  />
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-500" />
                  POP Site
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                  LocalLoop
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-purple-500" />
                  Enterprise Dedicated
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-0.5 h-3 bg-amber-600 inline-block" />
                  Min. Warning ({warnPct}%)
                </span>
              </div>

              {(data?.unassignedTelkomBandwidth.totalUsedMbps ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("services");
                    setServiceBackhaulFilter("__unassigned__");
                  }}
                  className="text-[11px] font-bold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                >
                  {formatBandwidthMbps(data!.unassignedTelkomBandwidth.totalUsedMbps)} belum pilih Backhaul &rarr;
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 3 Service Bandwidth Cards */}
        <div className="space-y-3">
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                1. Bandwidth POP Site
              </p>
              <p className="text-lg font-black text-slate-900 dark:text-white mt-0.5 font-mono">
                {formatBandwidthMbps(data?.totalBandwidth.popSiteMbps ?? 0)}
              </p>
              <p className="text-[11px] text-slate-500">
                {data?.totalBandwidth.popSiteCount ?? 0} POP Site aktif memakai Backhaul
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveTab("services");
                setServiceCatFilter("pop_site");
              }}
              className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 hover:bg-blue-100 cursor-pointer"
              title="Kelola bandwidth POP Site"
            >
              <Building2 className="w-5 h-5" />
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                2. Bandwidth LocalLoop
              </p>
              <p className="text-lg font-black text-slate-900 dark:text-white mt-0.5 font-mono">
                {formatBandwidthMbps(data?.totalBandwidth.localLoopMbps ?? 0)}
              </p>
              <p className="text-[11px] text-slate-500">
                {data?.totalBandwidth.localLoopCount ?? 0} layanan LocalLoop aktif
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveTab("services");
                setServiceCatFilter("localloop");
              }}
              className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 cursor-pointer"
              title="Kelola bandwidth LocalLoop"
            >
              <Activity className="w-5 h-5" />
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-purple-600 dark:text-purple-400">
                3. Bandwidth Enterprise Dedicated
              </p>
              <p className="text-lg font-black text-slate-900 dark:text-white mt-0.5 font-mono">
                {formatBandwidthMbps(data?.totalBandwidth.enterpriseDedicatedMbps ?? 0)}
              </p>
              <p className="text-[11px] text-slate-500">
                {data?.totalBandwidth.enterpriseDedicatedCount ?? 0} layanan Enterprise Dedicated aktif
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveTab("services");
                setServiceCatFilter("enterprise_dedicated");
              }}
              className="p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 hover:bg-purple-100 cursor-pointer"
              title="Kelola bandwidth Enterprise Dedicated"
            >
              <Layers className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Workspace Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab("backhauls")}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold transition flex items-center space-x-2 cursor-pointer ${activeTab === "backhauls"
              ? "bg-indigo-600 text-white shadow-xs"
              : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50"
            }`}
        >
          <Server className="w-4 h-4" />
          <span>Daftar &amp; Kapasitas Backhaul ({data?.items.length ?? 0})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("services")}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold transition flex items-center space-x-2 cursor-pointer ${activeTab === "services"
              ? "bg-indigo-600 text-white shadow-xs"
              : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50"
            }`}
        >
          <Sliders className="w-4 h-4" />
          <span>
            Manajemen Bandwidth Layanan ({data?.serviceAllocations.length ?? 0})
          </span>
        </button>
      </div>

      {activeTab === "backhauls" ? (
        <>
          {/* Add Form + Search */}
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              {canManage ? (
                <form
                  onSubmit={handleAddBackhaul}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1"
                >
                  <div className="relative flex-1 max-w-md">
                    <Server className="w-4 h-4 text-indigo-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={newBackhaulName}
                      onChange={(e) => setNewBackhaulName(e.target.value)}
                      placeholder="Nama Backhaul Telkom baru (contoh: BACKHAUL JKT-P1)..."
                      disabled={submitting}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-semibold focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={newBackhaulCapValue}
                      onChange={(e) => setNewBackhaulCapValue(e.target.value)}
                      placeholder="Kapasitas (opsional)"
                      disabled={submitting}
                      className="w-36 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-mono outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <select
                      value={newBackhaulCapUnit}
                      onChange={(e) =>
                        setNewBackhaulCapUnit(e.target.value as "Gbps" | "Mbps")
                      }
                      className="px-2.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                    >
                      <option value="Gbps">Gbps</option>
                      <option value="Mbps">Mbps</option>
                    </select>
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

          {/* Per-Backhaul Table */}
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
                      <th className="py-3.5 px-4">Bandwidth Terpakai</th>
                      <th className="py-3.5 px-4">Kapasitas &amp; Utilisasi</th>
                      <th className="py-3.5 px-4">Site &amp; Tiket</th>
                      {canManage && <th className="py-3.5 px-4 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {filteredItems.map((item, idx) => {
                      const isEditing = editingItem === item.name;
                      const isEditingCap = editingCapItem === item.name;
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
                                <div className="space-y-1">
                                  <div className="flex items-center space-x-2">
                                    <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                                    <span className="font-bold text-slate-900 dark:text-slate-100 tracking-wide">
                                      {item.name}
                                    </span>
                                    {!item.isConfigured && (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                        Non-Dropdown
                                      </span>
                                    )}
                                  </div>
                                  {item.notes && (
                                    <p className="text-[11px] text-slate-500 pl-4">
                                      {item.notes}
                                    </p>
                                  )}
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="space-y-1">
                                <p className="font-mono font-black text-slate-900 dark:text-white">
                                  {formatBandwidthMbps(item.bandwidth.totalUsedMbps)}
                                </p>
                                <div className="flex flex-wrap gap-1 text-[10px]">
                                  <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold">
                                    POP: {item.bandwidth.popSiteMbps}M
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold">
                                    LL: {item.bandwidth.localLoopMbps}M
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-semibold">
                                    Ent: {item.bandwidth.enterpriseDedicatedMbps}M
                                  </span>
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5 px-4 min-w-[230px]">
                              {isEditingCap ? (
                                <div className="space-y-2 p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800">
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      step="any"
                                      min="0"
                                      value={itemCapValue}
                                      onChange={(e) => setItemCapValue(e.target.value)}
                                      placeholder="Kapasitas"
                                      className="w-24 px-2.5 py-1 rounded-lg border border-indigo-300 bg-white dark:bg-slate-900 text-xs font-mono font-bold"
                                    />
                                    <select
                                      value={itemCapUnit}
                                      onChange={(e) =>
                                        setItemCapUnit(e.target.value as "Gbps" | "Mbps")
                                      }
                                      className="px-2 py-1 rounded-lg border border-indigo-300 bg-white dark:bg-slate-900 text-xs font-bold"
                                    >
                                      <option value="Gbps">Gbps</option>
                                      <option value="Mbps">Mbps</option>
                                    </select>
                                    <input
                                      type="number"
                                      min="1"
                                      max="100"
                                      value={itemWarnPct}
                                      onChange={(e) => setItemWarnPct(e.target.value)}
                                      placeholder={`Warn ${warnPct}%`}
                                      className="w-20 px-2 py-1 rounded-lg border border-indigo-300 bg-white dark:bg-slate-900 text-xs font-mono"
                                      title="Threshold Warning (%)"
                                    />
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={itemNotes}
                                      onChange={(e) => setItemNotes(e.target.value)}
                                      placeholder="Catatan lokasi/link..."
                                      className="flex-1 px-2.5 py-1 rounded-lg border border-indigo-300 bg-white dark:bg-slate-900 text-[11px]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleSaveItemCapacity(item.name)}
                                      disabled={submitting}
                                      className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                                    >
                                      Simpan
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingCapItem(null)}
                                      className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-[11px] font-bold cursor-pointer"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                </div>
                              ) : item.capacityMbps > 0 ? (
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between gap-2 text-[11px]">
                                    <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                                      Max: {formatBandwidthMbps(item.capacityMbps)}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-black ${item.alertStatus === "critical"
                                          ? "bg-rose-100 text-rose-700 border border-rose-300"
                                          : item.alertStatus === "warning"
                                            ? "bg-amber-100 text-amber-800 border border-amber-300"
                                            : "bg-emerald-100 text-emerald-700 border border-emerald-300"
                                        }`}
                                    >
                                      {item.utilizationPct}% (Warn &ge;{item.warningThresholdPct}%)
                                    </span>
                                  </div>
                                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                    <div
                                      style={{
                                        width: `${Math.min(100, item.utilizationPct || 0)}%`,
                                      }}
                                      className={`h-full transition-all ${item.alertStatus === "critical"
                                          ? "bg-rose-600"
                                          : item.alertStatus === "warning"
                                            ? "bg-amber-500"
                                            : "bg-emerald-500"
                                        }`}
                                    />
                                  </div>
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-400 italic">
                                  Kapasitas link belum diatur
                                </span>
                              )}
                            </td>

                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="flex flex-col gap-1">
                                {item.siteCount > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedSites((prev) => ({
                                        ...prev,
                                        [item.name]: !prev[item.name],
                                      }))
                                    }
                                    className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-bold hover:bg-indigo-100 cursor-pointer w-fit"
                                  >
                                    <span>
                                      {item.activeSiteCount} Aktif / {item.siteCount} Site
                                    </span>
                                  </button>
                                ) : (
                                  <span className="text-slate-400">0 Site</span>
                                )}
                                <span className="text-[10px] text-slate-500">
                                  {item.orderCount} tiket ({item.pendingOrderCount} antrean)
                                </span>
                              </div>
                            </td>

                            {canManage && (
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center space-x-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openItemCapacityEditor(item)}
                                    disabled={submitting}
                                    className="px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-[11px] font-bold transition cursor-pointer"
                                    title="Atur kapasitas & threshold Backhaul ini"
                                  >
                                    Kapasitas
                                  </button>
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
                                      + Aktifkan Pilihan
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
                                    <button
                                      key={s.id}
                                      type="button"
                                      onClick={() => setSelectedSiteModal(s)}
                                      title="Lihat ringkasan data penting site"
                                      className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/40 transition cursor-pointer"
                                    >
                                      <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                                        {s.site_id}
                                      </span>
                                      <span>• {s.nama_display}</span>
                                      <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">
                                        {s.bandwidthLabel}
                                      </span>
                                      <span
                                        className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${s.status_layanan === "Active"
                                            ? "bg-emerald-100 text-emerald-700"
                                            : "bg-slate-100 text-slate-600"
                                          }`}
                                      >
                                        {s.status_layanan}
                                      </span>
                                      <Eye className="w-3 h-3 text-indigo-400" />
                                    </button>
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
        </>
      ) : (
        /* TAB 2: Service Bandwidth Management (POP Site, LocalLoop, Enterprise Dedicated) */
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: "all", label: "Semua Layanan" },
                  { key: "pop_site", label: "POP Site" },
                  { key: "localloop", label: "LocalLoop" },
                  { key: "enterprise_dedicated", label: "Enterprise Dedicated" },
                ].map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() =>
                      setServiceCatFilter(cat.key as "all" | BackhaulServiceCategory)
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${serviceCatFilter === cat.key
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                      }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={serviceScopeFilter}
                  onChange={(e) =>
                    setServiceScopeFilter(
                      e.target.value as "telkom_or_assigned" | "assigned_only" | "all"
                    )
                  }
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                >
                  <option value="telkom_or_assigned">
                    Filter: Metronexia/Telkom &amp; Ber-Backhaul
                  </option>
                  <option value="assigned_only">Hanya yang Sudah Pilih Backhaul</option>
                  <option value="all">Seluruh Site POP/LocalLoop/Ent. Dedicated</option>
                </select>

                <select
                  value={serviceBackhaulFilter}
                  onChange={(e) => setServiceBackhaulFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                >
                  <option value="all">Semua Backhaul</option>
                  <option value="__unassigned__">Belum Dipilih Backhaul</option>
                  {(data?.options || []).map((bh) => (
                    <option key={bh} value={bh}>
                      Backhaul: {bh}
                    </option>
                  ))}
                </select>

                <div className="relative w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={serviceSearch}
                    onChange={(e) => setServiceSearch(e.target.value)}
                    placeholder="Cari site / SID / bandwidth..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            {filteredServices.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Tidak ada layanan POP Site, LocalLoop, atau Enterprise Dedicated yang cocok dengan filter saat ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-3.5 px-4">Site &amp; Pelanggan</th>
                      <th className="py-3.5 px-4">Jenis Layanan</th>
                      <th className="py-3.5 px-4">Infrastruktur &amp; SID</th>
                      <th className="py-3.5 px-4">Backhaul Telkom</th>
                      <th className="py-3.5 px-4">Bandwidth Layanan</th>
                      <th className="py-3.5 px-4">Status</th>
                      {canManage && <th className="py-3.5 px-4 text-right">Kelola</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {filteredServices.map((svc) => {
                      const isEditing = editingServiceId === svc.id;

                      return (
                        <tr
                          key={svc.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition"
                        >
                          <td className="py-3.5 px-4">
                            <button
                              type="button"
                              onClick={() => setSelectedSiteModal(svc)}
                              title="Lihat ringkasan data penting site"
                              className="font-mono font-bold text-indigo-700 dark:text-indigo-300 hover:underline inline-flex items-center gap-1 cursor-pointer text-left"
                            >
                              <span>{svc.site_id}</span>
                              <Eye className="w-3 h-3 opacity-70" />
                            </button>
                            <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                              {svc.nama_display}
                            </p>
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${svc.serviceCategory === "localloop"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : svc.serviceCategory === "enterprise_dedicated"
                                    ? "bg-purple-50 text-purple-700 border-purple-200"
                                    : "bg-blue-50 text-blue-700 border-blue-200"
                                }`}
                            >
                              {svc.serviceLabel}
                            </span>
                          </td>

                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-slate-700 dark:text-slate-200">
                              {svc.infrastruktur || svc.media_koneksi || "-"}
                            </p>
                            {svc.sid && (
                              <p className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400">
                                SID: {svc.sid}
                              </p>
                            )}
                          </td>

                          <td className="py-3.5 px-4 min-w-[200px]">
                            {isEditing ? (
                              <select
                                value={editServiceBackhaul}
                                onChange={(e) => setEditServiceBackhaul(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-800 text-xs font-bold"
                              >
                                <option value="">-- Tidak Ditentukan --</option>
                                {(data?.options || []).map((bh) => (
                                  <option key={bh} value={bh}>
                                    {bh}
                                  </option>
                                ))}
                              </select>
                            ) : svc.backhaul ? (
                              <span className="font-bold text-indigo-700 dark:text-indigo-300">
                                {svc.backhaul}
                              </span>
                            ) : (
                              <span className="text-amber-600 dark:text-amber-400 italic text-[11px]">
                                Belum dipilih
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-4 min-w-[210px]">
                            {isEditing ? (
                              <div className="space-y-1.5">
                                {editServiceCustomBw ? (
                                  <input
                                    type="text"
                                    value={editServiceBandwidth}
                                    onChange={(e) => setEditServiceBandwidth(e.target.value)}
                                    placeholder="Contoh: 250Mbps / 2G"
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white dark:bg-slate-800 text-xs font-mono font-bold"
                                  />
                                ) : (
                                  <SearchableSelect
                                    value={editServiceBandwidth}
                                    onChange={setEditServiceBandwidth}
                                    options={DEDICATED_SERVICE_OPTIONS}
                                    placeholder="Pilih bandwidth..."
                                  />
                                )}
                                <div className="flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditServiceCustomBw((v) => !v)}
                                    className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                                  >
                                    {editServiceCustomBw ? "Pilih Preset" : "Input Custom"}
                                  </button>
                                  <input
                                    type="text"
                                    value={editServiceNote}
                                    onChange={(e) => setEditServiceNote(e.target.value)}
                                    placeholder="Catatan (opsional)"
                                    className="flex-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[10px]"
                                  />
                                </div>
                              </div>
                            ) : (
                              <div>
                                <p className="font-mono font-extrabold text-slate-900 dark:text-white">
                                  {svc.bandwidthLabel}
                                </p>
                                {svc.bandwidthMbps > 0 && (
                                  <p className="text-[10px] text-slate-400 font-mono">
                                    {svc.bandwidthMbps} Mbps
                                  </p>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${svc.status_layanan === "Active"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : svc.status_layanan === "Isolir"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-200 text-slate-700"
                                }`}
                            >
                              {svc.status_layanan}
                            </span>
                          </td>

                          {canManage && (
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              {isEditing ? (
                                <div className="inline-flex items-center space-x-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleSaveServiceBandwidth(svc)}
                                    disabled={submitting}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                  >
                                    Simpan
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingServiceId(null)}
                                    className="px-2 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-[11px] font-bold cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => startEditService(svc)}
                                  disabled={submitting}
                                  className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-[11px] font-bold cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Atur Bandwidth / Backhaul</span>
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <BackhaulSiteSummaryModal
        site={selectedSiteModal}
        onClose={() => setSelectedSiteModal(null)}
      />
    </div>
  );
}
