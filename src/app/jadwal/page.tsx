"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Save,
  X,
  RotateCcw,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ArrowLeftRight,
  History,
  Check,
  Ban,
  Undo2,
  Trash2,
} from "lucide-react";
import {
  DEFAULT_JADWAL_2027,
  SHIFT_META,
  SHIFT_ORDER,
  cycleShiftCode,
  getDayShortInfo,
  getShiftChar,
  type JadwalSchedulePayload,
  type JadwalSwapRecord,
  type JadwalSwapStatus,
  type JadwalSwapType,
  type ShiftCode,
} from "@/lib/jadwalData";
import { useCurrentUser } from "@/context/UserContext";

type ViewMode = "all" | "single";

const SWAP_STATUS_META: Record<
  JadwalSwapStatus,
  { label: string; className: string }
> = {
  PENDING: {
    label: "Menunggu",
    className:
      "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700",
  },
  APPROVED: {
    label: "Disetujui",
    className:
      "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700",
  },
  REJECTED: {
    label: "Ditolak",
    className:
      "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700",
  },
  REVERTED: {
    label: "Dikembalikan",
    className:
      "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600",
  },
};

function formatSwapTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function ShiftBadge({ code, withHours = false }: { code: ShiftCode; withHours?: boolean }) {
  const meta = SHIFT_META[code] || SHIFT_META.L;
  return (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-black shrink-0"
      style={{
        backgroundColor: meta.bgHex,
        color: meta.textHex,
        borderColor: meta.borderHex,
      }}
    >
      <span>{meta.code}</span>
      <span className="font-bold">{meta.label}</span>
      {withHours && meta.hours !== "-" && (
        <span className="font-mono font-semibold opacity-80">{meta.hours}</span>
      )}
    </span>
  );
}

export default function Jadwal24JamPage() {
  const { currentUser } = useCurrentUser();
  const isAdmin = currentUser?.role === "admin";

  const [schedule, setSchedule] = useState<JadwalSchedulePayload>(DEFAULT_JADWAL_2027);
  const [draft, setDraft] = useState<JadwalSchedulePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>("all");
  const [selectedMonth, setSelectedMonth] = useState<number>(() => {
    const now = new Date();
    return now.getFullYear() === DEFAULT_JADWAL_2027.year ? now.getMonth() + 1 : 1;
  });
  const [selectedGroupId, setSelectedGroupId] = useState<string>("all");

  // Swap Shift / Swap Off states
  const [swaps, setSwaps] = useState<JadwalSwapRecord[]>([]);
  const [swapModalOpen, setSwapModalOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [swapSubmitting, setSwapSubmitting] = useState(false);
  const [swapActionId, setSwapActionId] = useState<string | null>(null);
  const [swapError, setSwapError] = useState<string | null>(null);
  const [swapType, setSwapType] = useState<JadwalSwapType>("swap_shift");
  const [groupAId, setGroupAId] = useState<string>("g1");
  const [monthA, setMonthA] = useState<number>(1);
  const [dayA, setDayA] = useState<number>(1);
  const [groupBId, setGroupBId] = useState<string>("g2");
  const [monthB, setMonthB] = useState<number>(1);
  const [dayB, setDayB] = useState<number>(1);
  const [swapReason, setSwapReason] = useState<string>("");

  const activeData = isEditing && draft ? draft : schedule;

  const todayInfo = useMemo(() => {
    const now = new Date();
    if (now.getFullYear() !== activeData.year) return null;
    return {
      month: now.getMonth() + 1,
      day: now.getDate(),
    };
  }, [activeData.year]);

  const loadSwaps = useCallback(async () => {
    try {
      const res = await fetch("/api/jadwal/swaps", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.swaps)) {
          setSwaps(json.swaps);
        }
      }
    } catch {
      // ignore transient swap list error
    }
  }, []);

  const loadSchedule = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/jadwal", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && json.data) {
          setSchedule(json.data);
          setCanEdit(Boolean(json.canEdit));
        }
      }
    } catch {
      // keep default Excel 2027 dataset cleanly
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSchedule();
    loadSwaps();
  }, [loadSchedule, loadSwaps]);

  useEffect(() => {
    if (!swapModalOpen && !historyModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSwapModalOpen(false);
        setHistoryModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [swapModalOpen, historyModalOpen]);

  const openSwapModal = () => {
    const defaultMonth = viewMode === "single" ? selectedMonth : todayInfo?.month || 1;
    const defaultDay =
      todayInfo && todayInfo.month === defaultMonth ? todayInfo.day : 1;
    const firstGrp = schedule.groups[0]?.id || "g1";
    const secondGrp = schedule.groups[1]?.id || firstGrp;
    setSwapType("swap_shift");
    setGroupAId(selectedGroupId !== "all" ? selectedGroupId : firstGrp);
    setGroupBId(
      selectedGroupId !== "all" && selectedGroupId === secondGrp
        ? firstGrp
        : secondGrp
    );
    setMonthA(defaultMonth);
    setDayA(defaultDay);
    setMonthB(defaultMonth);
    setDayB(defaultDay);
    setSwapReason("");
    setSwapError(null);
    setSwapModalOpen(true);
  };

  const monthAObj = schedule.months.find((m) => m.month === monthA) || schedule.months[0];
  const monthBObj = schedule.months.find((m) => m.month === monthB) || schedule.months[0];
  const clampedDayA = Math.min(Math.max(dayA, 1), monthAObj.days);
  const clampedDayB = Math.min(Math.max(dayB, 1), monthBObj.days);
  const shiftAPreview = getShiftChar(schedule, monthAObj.month, groupAId, clampedDayA);
  const shiftBPreview = getShiftChar(schedule, monthBObj.month, groupBId, clampedDayB);
  const isSameCell =
    groupAId === groupBId &&
    monthAObj.month === monthBObj.month &&
    clampedDayA === clampedDayB;
  const isSameShift = !isSameCell && shiftAPreview === shiftBPreview;
  const isInvalidOffSwap =
    swapType === "swap_off" && shiftAPreview !== "L" && shiftBPreview !== "L";
  const swapValidationMsg = isSameCell
    ? "Pilih group atau tanggal yang berbeda untuk ditukar."
    : isSameShift
    ? `Shift kedua pihak sama-sama ${shiftAPreview} (${SHIFT_META[shiftAPreview].label}).`
    : isInvalidOffSwap
    ? "Untuk Tukar Libur, minimal salah satu pihak harus berstatus LIBUR (L)."
    : null;

  const handleSubmitSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (swapSubmitting || swapValidationMsg) return;
    setSwapSubmitting(true);
    setSwapError(null);
    try {
      const res = await fetch("/api/jadwal/swaps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          swapType,
          groupAId,
          monthA: monthAObj.month,
          dayA: clampedDayA,
          groupBId,
          monthB: monthBObj.month,
          dayB: clampedDayB,
          reason: swapReason.trim(),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal memproses pertukaran shift.");
      }
      if (Array.isArray(json.swaps)) setSwaps(json.swaps);
      if (json.schedule) setSchedule(json.schedule);
      setSwapModalOpen(false);
      setNotice({
        type: "success",
        text: json.message || "Pertukaran shift berhasil diproses.",
      });
      setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setSwapError(
        err instanceof Error ? err.message : "Gagal memproses pertukaran shift."
      );
    } finally {
      setSwapSubmitting(false);
    }
  };

  const handleSwapReview = async (
    id: string,
    action: "approve" | "reject" | "revert"
  ) => {
    if (swapActionId) return;
    setSwapActionId(id);
    setNotice(null);
    try {
      const res = await fetch("/api/jadwal/swaps", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal memperbarui status pertukaran.");
      }
      if (Array.isArray(json.swaps)) setSwaps(json.swaps);
      if (json.schedule) setSchedule(json.schedule);
      setNotice({
        type: "success",
        text: json.message || "Status pertukaran diperbarui.",
      });
      setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal memperbarui status.",
      });
    } finally {
      setSwapActionId(null);
    }
  };

  const handleSwapDelete = async (id: string) => {
    if (swapActionId) return;
    setSwapActionId(id);
    try {
      const res = await fetch(`/api/jadwal/swaps?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal menghapus pengajuan.");
      }
      if (Array.isArray(json.swaps)) setSwaps(json.swaps);
      setNotice({ type: "success", text: json.message || "Pengajuan dihapus." });
      setTimeout(() => setNotice(null), 3500);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menghapus pengajuan.",
      });
    } finally {
      setSwapActionId(null);
    }
  };

  const pendingSwapCount = useMemo(
    () => swaps.filter((s) => s.status === "PENDING").length,
    [swaps]
  );

  const sortedSwaps = useMemo(() => {
    return [...swaps].sort((a, b) => {
      if (a.status === "PENDING" && b.status !== "PENDING") return -1;
      if (b.status === "PENDING" && a.status !== "PENDING") return 1;
      return b.requestedAt.localeCompare(a.requestedAt);
    });
  }, [swaps]);

  const swappedCellTips = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of swaps) {
      if (s.status !== "APPROVED") continue;
      const monthAName =
        activeData.months.find((m) => m.month === s.monthA)?.name || `Bln ${s.monthA}`;
      const monthBName =
        activeData.months.find((m) => m.month === s.monthB)?.name || `Bln ${s.monthB}`;
      const label = s.swapType === "swap_off" ? "Tukar Libur" : "Tukar Shift";
      const note = `${label}: ${s.memberA} (${s.dayA} ${monthAName}) ↔ ${s.memberB} (${s.dayB} ${monthBName})`;
      map.set(`${s.monthA}-${s.groupAId}-${s.dayA}`, note);
      map.set(`${s.monthB}-${s.groupBId}-${s.dayB}`, note);
    }
    return map;
  }, [swaps, activeData.months]);

  const startEdit = () => {
    setDraft(structuredClone(schedule));
    setIsEditing(true);
    setNotice(null);
  };

  const cancelEdit = () => {
    setDraft(null);
    setIsEditing(false);
    setNotice(null);
  };

  const handleToggleCell = (monthNum: number, groupId: string, dayIdx0: number) => {
    if (!isEditing || !draft) return;
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        months: prev.months.map((m) => {
          if (m.month !== monthNum) return m;
          const curStr = m.shifts[groupId] || "";
          const chars = curStr.split("");
          chars[dayIdx0] = cycleShiftCode(chars[dayIdx0] || "L");
          return {
            ...m,
            shifts: {
              ...m.shifts,
              [groupId]: chars.join(""),
            },
          };
        }),
      };
    });
  };

  const handleMemberChange = (groupId: string, nextMember: string) => {
    if (!isEditing || !draft) return;
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === groupId ? { ...g, member: nextMember.toUpperCase() } : g
        ),
      };
    });
  };

  const handleSave = async () => {
    if (!draft || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/jadwal", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: draft }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal menyimpan perubahan jadwal.");
      }
      setSchedule(json.data);
      setDraft(null);
      setIsEditing(false);
      setNotice({ type: "success", text: json.message || "Jadwal berhasil disimpan." });
      setTimeout(() => setNotice(null), 3500);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menyimpan jadwal.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/jadwal", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_default" }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal reset jadwal.");
      }
      setSchedule(json.data);
      setDraft(null);
      setIsEditing(false);
      setNotice({
        type: "success",
        text: "Jadwal dikembalikan ke data asli Excel 2027.",
      });
      setTimeout(() => setNotice(null), 3500);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal reset jadwal.",
      });
    } finally {
      setSaving(false);
    }
  };

  const visibleMonths = useMemo(() => {
    if (viewMode === "single") {
      return activeData.months.filter((m) => m.month === selectedMonth);
    }
    return activeData.months;
  }, [activeData.months, viewMode, selectedMonth]);

  const visibleGroups = useMemo(() => {
    if (selectedGroupId === "all") return activeData.groups;
    return activeData.groups.filter((g) => g.id === selectedGroupId);
  }, [activeData.groups, selectedGroupId]);

  const todaySummary = useMemo(() => {
    if (!todayInfo) return null;
    const monthObj = activeData.months.find((m) => m.month === todayInfo.month);
    if (!monthObj) return null;
    return activeData.groups.map((grp) => {
      const code = (monthObj.shifts[grp.id]?.[todayInfo.day - 1] || "L") as ShiftCode;
      return { grp, meta: SHIFT_META[code] || SHIFT_META.L };
    });
  }, [activeData, todayInfo]);

  return (
    <div className="space-y-4">
      {/* Compact Minimalist Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl px-4 py-3.5 sm:px-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                  {activeData.title}
                </h1>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  24 Jam
                </span>
              </div>
              {activeData.updatedAt && (
                <p className="text-[10px] text-slate-400">
                  Diperbarui {activeData.updatedBy ? `oleh ${activeData.updatedBy}` : ""}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode Toggle */}
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 text-xs font-bold">
              <button
                type="button"
                onClick={() => setViewMode("single")}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  viewMode === "single"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800"
                }`}
              >
                1 Bulan
              </button>
              <button
                type="button"
                onClick={() => setViewMode("all")}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  viewMode === "all"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800"
                }`}
              >
                12 Bulan
              </button>
            </div>

            {/* Swap Shift / Off & History Buttons (Visible to ALL roles) */}
            {!isEditing && (
              <>
                <button
                  type="button"
                  onClick={openSwapModal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer transition"
                  title="Tukar jam shift (P/S/M) atau tukar hari libur (L)"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>Tukar Shift</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer transition"
                  title="Lihat riwayat & persetujuan pertukaran shift / libur"
                >
                  <History className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Riwayat Tukar</span>
                  {pendingSwapCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px] font-black leading-4 min-w-[18px] text-center">
                      {pendingSwapCount}
                    </span>
                  )}
                </button>
              </>
            )}

            {/* Subtle Admin Edit Controls */}
            {(isAdmin || canEdit) && !isEditing && (
              <button
                type="button"
                onClick={startEdit}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer transition"
                title="Edit shift atau nama anggota (khusus Admin)"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
            )}

            {isEditing && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleResetDefault}
                  disabled={saving}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-rose-50 text-slate-600 hover:text-rose-600 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  title="Kembalikan ke default Excel 2027"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Reset</span>
                </button>
                <button
                  type="button"
                  onClick={cancelEdit}
                  disabled={saving}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Batal</span>
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>Simpan</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Minimalist Legend + Group Chips Row */}
        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          {/* Shift Color Legend */}
          <div className="flex flex-wrap items-center gap-1.5">
            {SHIFT_ORDER.map((code) => {
              const meta = SHIFT_META[code];
              return (
                <div
                  key={code}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-semibold bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-700/80"
                >
                  <span
                    className="w-5 h-5 rounded flex items-center justify-center font-black text-[11px] border shrink-0"
                    style={{
                      backgroundColor: meta.bgHex,
                      color: meta.textHex,
                      borderColor: meta.borderHex,
                    }}
                  >
                    {meta.code}
                  </span>
                  <span className="text-slate-800 dark:text-slate-100 font-bold">
                    {meta.label}
                  </span>
                  {meta.hours !== "-" && (
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                      {meta.hours}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Group Filter Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedGroupId("all")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                selectedGroupId === "all"
                  ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white"
                  : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50"
              }`}
            >
              Semua Group
            </button>
            {activeData.groups.map((grp) => {
              const active = selectedGroupId === grp.id;
              return (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() => setSelectedGroupId(active ? "all" : grp.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    active
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"
                  }`}
                >
                  {grp.label}
                  {grp.member ? ` · ${grp.member}` : ""}
                </button>
              );
            })}
          </div>
        </div>

        {/* Inline Edit Hint or Notice */}
        {isEditing && (
          <div className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-[11px] font-medium text-indigo-800 dark:text-indigo-200">
            Mode Edit aktif: klik sel mana saja untuk mengganti shift secara berurutan (<strong>P → S → M → L</strong>), atau ubah nama anggota langsung di kolom kiri.
          </div>
        )}

        {notice && (
          <div
            className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-2 ${
              notice.type === "success"
                ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
                : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
            }`}
          >
            {notice.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
            )}
            <span>{notice.text}</span>
          </div>
        )}
      </div>

      {/* Today Shift Strip (Shown automatically when current year matches 2027) */}
      {todaySummary && todayInfo && (
        <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900/70 rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-2.5 text-xs shadow-2xs">
          <span className="font-black text-blue-700 dark:text-blue-300 shrink-0">
            Hari Ini ({todayInfo.day}{" "}
            {activeData.months[todayInfo.month - 1]?.name})
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {todaySummary.map(({ grp, meta }) => (
              <span
                key={grp.id}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-bold"
                style={{
                  backgroundColor: meta.bgHex,
                  color: meta.textHex,
                  borderColor: meta.borderHex,
                }}
              >
                <span>{grp.member || grp.label}</span>
                <span className="opacity-80">({meta.label})</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Single Month Navigator */}
      {viewMode === "single" && (
        <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl px-3 py-2 shadow-2xs">
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => (m <= 1 ? 12 : m - 1))}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="Bulan sebelumnya"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            className="bg-transparent text-sm font-black text-slate-900 dark:text-white outline-none cursor-pointer"
          >
            {activeData.months.map((m) => (
              <option
                key={m.month}
                value={m.month}
                className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              >
                {m.name} {activeData.year}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => (m >= 12 ? 1 : m + 1))}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="Bulan berikutnya"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Loading Indicator */}
      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
          <span>Memuat jadwal...</span>
        </div>
      ) : (
        /* Monthly Schedule Tables */
        <div className="space-y-3">
          {visibleMonths.map((month) => {
            const daysArr = Array.from({ length: month.days }, (_, i) => i + 1);
            return (
              <div
                key={month.month}
                className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl overflow-hidden shadow-2xs print:break-inside-avoid"
              >
                {/* Month Bar */}
                <div className="px-3.5 py-2 bg-slate-900 dark:bg-slate-950 text-white flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-black tracking-wider">
                    {month.name} {activeData.year}
                  </span>
                  <span className="text-[10px] text-slate-300 font-semibold">
                    {month.days} hari
                  </span>
                </div>

                {/* Scrollable Spreadsheet-Style Grid */}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-center min-w-[820px]">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800/90 border-b border-slate-300 dark:border-slate-700">
                        <th className="sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 text-left px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 border-r border-slate-300 dark:border-slate-700 w-[156px] min-w-[156px]">
                          Group · Nama
                        </th>
                        {daysArr.map((day) => {
                          const info = getDayShortInfo(activeData.year, month.month, day);
                          const isToday =
                            todayInfo?.month === month.month && todayInfo?.day === day;
                          return (
                            <th
                              key={day}
                              className={`py-1 px-0.5 border-r border-slate-200/80 dark:border-slate-700/80 last:border-r-0 min-w-[26px] ${
                                isToday
                                  ? "bg-blue-600 text-white"
                                  : info.isWeekend
                                  ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
                                  : "text-slate-700 dark:text-slate-200"
                              }`}
                            >
                              <div className="text-[10px] font-black leading-tight">
                                {day}
                              </div>
                              <div
                                className={`text-[8px] font-semibold leading-tight ${
                                  isToday
                                    ? "text-blue-100"
                                    : info.isWeekend
                                    ? "text-rose-500 dark:text-rose-400"
                                    : "text-slate-400"
                                }`}
                              >
                                {info.short}
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleGroups.map((grp) => {
                        const rowStr = month.shifts[grp.id] || "";
                        return (
                          <tr
                            key={grp.id}
                            className="border-b border-slate-200 dark:border-slate-700/80 last:border-b-0"
                          >
                            <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-300 dark:border-slate-700 px-3 py-1.5 text-left whitespace-nowrap">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-black text-slate-500 dark:text-slate-400">
                                  {grp.label}
                                </span>
                                {isEditing ? (
                                  <input
                                    type="text"
                                    value={grp.member}
                                    onChange={(e) =>
                                      handleMemberChange(grp.id, e.target.value)
                                    }
                                    maxLength={24}
                                    className="w-20 px-1.5 py-0.5 text-[10px] font-extrabold rounded border border-indigo-400 bg-white dark:bg-slate-950 text-slate-900 dark:text-white outline-none text-right"
                                  />
                                ) : (
                                  <span className="text-[11px] font-black text-slate-900 dark:text-white">
                                    {grp.member || "-"}
                                  </span>
                                )}
                              </div>
                            </td>
                            {daysArr.map((day) => {
                              const code = (rowStr[day - 1] || "L") as ShiftCode;
                              const meta = SHIFT_META[code] || SHIFT_META.L;
                              const isToday =
                                todayInfo?.month === month.month && todayInfo?.day === day;
                              const swapTip = swappedCellTips.get(
                                `${month.month}-${grp.id}-${day}`
                              );
                              const tip = `${day} ${month.name} ${activeData.year} • ${grp.label}${
                                grp.member ? ` (${grp.member})` : ""
                              } • ${meta.code} = ${meta.label}${
                                meta.hours !== "-" ? ` (${meta.hours})` : ""
                              }${swapTip ? `\n• ${swapTip}` : ""}`;
                              return (
                                <td
                                  key={day}
                                  style={{
                                    backgroundColor: meta.bgHex,
                                    color: meta.textHex,
                                  }}
                                  className={`relative p-0 border-r border-black/15 last:border-r-0 ${
                                    isToday ? "ring-2 ring-inset ring-blue-600" : ""
                                  }`}
                                >
                                  {isEditing ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleToggleCell(month.month, grp.id, day - 1)
                                      }
                                      title={`${tip} (Klik untuk ubah)`}
                                      className="w-full h-7 text-[11px] font-black hover:brightness-95 transition cursor-pointer flex items-center justify-center"
                                    >
                                      {meta.code}
                                    </button>
                                  ) : (
                                    <div
                                      title={tip}
                                      className="w-full h-7 text-[11px] font-black flex items-center justify-center select-none"
                                    >
                                      {meta.code}
                                    </div>
                                  )}
                                  {swapTip && (
                                    <span
                                      aria-label="Sudah ditukar"
                                      className={`pointer-events-none absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full ${
                                        code === "L"
                                          ? "bg-white ring-1 ring-black/25"
                                          : "bg-slate-900/75"
                                      }`}
                                    />
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Minimalist Swap Shift / Swap Off Modal */}
      {swapModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setSwapModalOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <ArrowLeftRight className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-slate-900 dark:text-white">
                    Pertukaran Shift / Libur
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isAdmin
                      ? "Sebagai Admin, pertukaran langsung diterapkan ke jadwal."
                      : "Pengajuan akan menunggu persetujuan Administrator."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSwapModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitSwap} className="p-5 space-y-4">
              {/* Type Toggle */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setSwapType("swap_shift")}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                    swapType === "swap_shift"
                      ? "bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                  }`}
                >
                  Tukar Shift / Jam (P·S·M)
                </button>
                <button
                  type="button"
                  onClick={() => setSwapType("swap_off")}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                    swapType === "swap_off"
                      ? "bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 shadow-2xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                  }`}
                >
                  Tukar Libur (L)
                </button>
              </div>

              {/* Pihak 1 & Pihak 2 Pickers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Pihak 1 */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      Pihak 1
                    </span>
                    <ShiftBadge code={shiftAPreview} withHours />
                  </div>
                  <select
                    value={groupAId}
                    onChange={(e) => setGroupAId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {schedule.groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label} {g.member ? `· ${g.member}` : ""}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={monthA}
                      onChange={(e) => {
                        const nextM = Number(e.target.value);
                        const maxD =
                          schedule.months.find((m) => m.month === nextM)?.days || 31;
                        setMonthA(nextM);
                        if (dayA > maxD) setDayA(maxD);
                      }}
                      className="col-span-2 px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {schedule.months.map((m) => (
                        <option key={m.month} value={m.month}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={clampedDayA}
                      onChange={(e) => setDayA(Number(e.target.value))}
                      className="px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {Array.from({ length: monthAObj.days }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Pihak 2 */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      Pihak 2
                    </span>
                    <ShiftBadge code={shiftBPreview} withHours />
                  </div>
                  <select
                    value={groupBId}
                    onChange={(e) => setGroupBId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {schedule.groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label} {g.member ? `· ${g.member}` : ""}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={monthB}
                      onChange={(e) => {
                        const nextM = Number(e.target.value);
                        const maxD =
                          schedule.months.find((m) => m.month === nextM)?.days || 31;
                        setMonthB(nextM);
                        if (dayB > maxD) setDayB(maxD);
                      }}
                      className="col-span-2 px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {schedule.months.map((m) => (
                        <option key={m.month} value={m.month}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={clampedDayB}
                      onChange={(e) => setDayB(Number(e.target.value))}
                      className="px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {Array.from({ length: monthBObj.days }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Live Preview Sebelum -> Sesudah */}
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/60 dark:bg-indigo-950/30 p-3 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                  <span>Pratinjau Sebelum → Sesudah</span>
                  <button
                    type="button"
                    onClick={() => {
                      setMonthB(monthAObj.month);
                      setDayB(Math.min(clampedDayA, monthAObj.days));
                    }}
                    className="normal-case font-semibold underline hover:text-indigo-900 dark:hover:text-indigo-100 cursor-pointer"
                  >
                    Samakan tanggal
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700">
                    <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                      {schedule.groups.find((g) => g.id === groupAId)?.member || groupAId} ·{" "}
                      {clampedDayA}/{monthAObj.month}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <ShiftBadge code={shiftAPreview} />
                      <span className="text-slate-400 font-bold">→</span>
                      <ShiftBadge code={shiftBPreview} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700">
                    <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                      {schedule.groups.find((g) => g.id === groupBId)?.member || groupBId} ·{" "}
                      {clampedDayB}/{monthBObj.month}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <ShiftBadge code={shiftBPreview} />
                      <span className="text-slate-400 font-bold">→</span>
                      <ShiftBadge code={shiftAPreview} />
                    </div>
                  </div>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  Tip: Bisa lintas group pada tanggal sama, lintas tanggal (mis. tukar hari libur), atau group yang sama di dua tanggal berbeda.
                </p>
              </div>

              {/* Reason */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Alasan / Catatan (opsional)
                </label>
                <input
                  type="text"
                  value={swapReason}
                  onChange={(e) => setSwapReason(e.target.value)}
                  maxLength={240}
                  placeholder="Mis. ada keperluan keluarga / ganti jaga malam"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {(swapValidationMsg || swapError) && (
                <div className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>{swapError || swapValidationMsg}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSwapModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={swapSubmitting || Boolean(swapValidationMsg)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {swapSubmitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                  )}
                  <span>{isAdmin ? "Terapkan Tukar" : "Ajukan Tukar"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Minimalist Swap History & Approval Modal */}
      {historyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setHistoryModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-slate-900 dark:text-white">
                    Riwayat & Persetujuan Tukar Shift
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {pendingSwapCount > 0
                      ? `${pendingSwapCount} pengajuan menunggu persetujuan`
                      : `${swaps.length} catatan pertukaran tersimpan`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setHistoryModalOpen(false);
                    openSwapModal();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  <span>Tukar Baru</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryModalOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-2.5 flex-1">
              {sortedSwaps.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1">
                  <p className="font-bold text-slate-700 dark:text-slate-200">
                    Belum ada riwayat pertukaran
                  </p>
                  <p>Klik tombol &ldquo;Tukar Shift&rdquo; untuk menukar jam shift atau hari libur.</p>
                </div>
              ) : (
                sortedSwaps.map((s) => {
                  const statusMeta = SWAP_STATUS_META[s.status] || SWAP_STATUS_META.PENDING;
                  const monthAName =
                    schedule.months.find((m) => m.month === s.monthA)?.name || `Bln ${s.monthA}`;
                  const monthBName =
                    schedule.months.find((m) => m.month === s.monthB)?.name || `Bln ${s.monthB}`;
                  const isBusy = swapActionId === s.id;
                  const canCancelOwn =
                    !isAdmin &&
                    s.status === "PENDING" &&
                    Boolean(currentUser?.id) &&
                    currentUser.id === s.requestedById;

                  return (
                    <div
                      key={s.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/40 p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-black ${statusMeta.className}`}
                          >
                            {statusMeta.label}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                            {s.swapType === "swap_off" ? "Tukar Libur" : "Tukar Shift"}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          {formatSwapTimestamp(s.requestedAt)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/70">
                          <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                            {s.memberA} · {s.dayA} {monthAName.slice(0, 3)}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <ShiftBadge code={s.shiftABefore} />
                            <span className="text-slate-400">→</span>
                            <ShiftBadge code={s.shiftAAfter} />
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/70">
                          <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                            {s.memberB} · {s.dayB} {monthBName.slice(0, 3)}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <ShiftBadge code={s.shiftBBefore} />
                            <span className="text-slate-400">→</span>
                            <ShiftBadge code={s.shiftBAfter} />
                          </div>
                        </div>
                      </div>

                      {s.reason && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          Catatan: <span className="font-medium">{s.reason}</span>
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-700/60">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          Diajukan oleh <strong className="text-slate-700 dark:text-slate-200">{s.requestedBy}</strong>
                          {s.reviewedBy ? ` · Ditinjau ${s.reviewedBy}` : ""}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {isAdmin && s.status === "PENDING" && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSwapReview(s.id, "approve")}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3 h-3" />
                                <span>Setujui</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSwapReview(s.id, "reject")}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                <Ban className="w-3 h-3" />
                                <span>Tolak</span>
                              </button>
                            </>
                          )}
                          {isAdmin && s.status === "APPROVED" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSwapReview(s.id, "revert")}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-amber-50 text-slate-700 dark:text-slate-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                              title="Tukar balik kedua sel ke posisi semula"
                            >
                              <Undo2 className="w-3 h-3" />
                              <span>Kembalikan</span>
                            </button>
                          )}
                          {(canCancelOwn || (isAdmin && (s.status === "PENDING" || s.status === "REJECTED"))) && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSwapDelete(s.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-800 hover:bg-rose-50 text-rose-600 dark:text-rose-400 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{isAdmin ? "Hapus" : "Batalkan"}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
