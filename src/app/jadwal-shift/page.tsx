"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import {
  DEFAULT_SHIFT_CONFIG,
  INDONESIAN_MONTHS,
  INDONESIAN_WEEKDAYS_FULL,
  PATTERN_MODE_LABELS,
  SHIFT_CODES,
  SHIFT_META,
  buildMonthScheduleMatrix,
  getDayShiftSummary,
  getShiftHoursLabel,
  getTodayJakartaIso,
  type ShiftCode,
  type ShiftGroup,
  type ShiftHoursConfig,
  type ShiftPatternMode,
  type ShiftScheduleConfig,
} from "@/lib/shiftSchedule";

interface ActiveCellPopover {
  date: string;
  day: number;
  groupId: string;
  groupLabel: string;
  pic: string;
  code: ShiftCode;
  baseCode: ShiftCode;
  isOverride: boolean;
  top: number;
  left: number;
}

const YEAR_OPTIONS = Array.from({ length: 10 }, (_, i) => 2024 + i);

function formatJakartaDateHeader(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${INDONESIAN_WEEKDAYS_FULL[wd]}, ${d} ${INDONESIAN_MONTHS[m - 1]} ${y}`;
}

export default function JadwalShiftPage() {
  const todayIso = useMemo(() => getTodayJakartaIso(), []);
  const [todayYear, todayMonth] = useMemo(() => {
    const [y, m] = todayIso.split("-").map(Number);
    return [y, m];
  }, [todayIso]);

  const [config, setConfig] = useState<ShiftScheduleConfig>(DEFAULT_SHIFT_CONFIG);
  const [canEdit, setCanEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingCell, setSavingCell] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [selectedYear, setSelectedYear] = useState<number>(todayYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(todayMonth);

  const [popover, setPopover] = useState<ActiveCellPopover | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const [exportOpen, setExportOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftGroups, setDraftGroups] = useState<ShiftGroup[]>([]);
  const [draftHours, setDraftHours] = useState<ShiftHoursConfig>(DEFAULT_SHIFT_CONFIG.shiftHours);
  const [draftPattern, setDraftPattern] = useState<ShiftPatternMode>("excel_auto");
  const [savingSettings, setSavingSettings] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const fetchSchedule = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await fetch("/api/schedules", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal memuat jadwal shift.");
      }
      setConfig(json.config);
      setCanEdit(Boolean(json.canEdit));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal memuat jadwal shift.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSchedule();
  }, [fetchSchedule]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPopover(null);
        setExportOpen(false);
        setSettingsOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current && !popoverRef.current.contains(target)) {
        setPopover(null);
      }
      if (exportRef.current && !exportRef.current.contains(target)) {
        setExportOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, []);

  const matrix = useMemo(
    () => buildMonthScheduleMatrix(config, selectedYear, selectedMonth, todayIso),
    [config, selectedYear, selectedMonth, todayIso]
  );

  const todaySummary = useMemo(
    () => getDayShiftSummary(config, todayIso),
    [config, todayIso]
  );

  const goPrevMonth = () => {
    setPopover(null);
    if (selectedMonth === 1) {
      setSelectedYear((y) => Math.max(2024, y - 1));
      setSelectedMonth(12);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    setPopover(null);
    if (selectedMonth === 12) {
      setSelectedYear((y) => Math.min(2033, y + 1));
      setSelectedMonth(1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setPopover(null);
    setSelectedYear(todayYear);
    setSelectedMonth(todayMonth);
  };

  const handleOpenCellPopover = (
    e: React.MouseEvent<HTMLButtonElement>,
    row: { group: ShiftGroup },
    cell: { isoDate: string; day: number; code: ShiftCode; baseCode: ShiftCode; isOverride: boolean }
  ) => {
    if (!canEdit) return;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const popWidth = 232;
    const popHeight = 148;
    const left = Math.min(
      Math.max(12, rect.left + rect.width / 2 - popWidth / 2),
      window.innerWidth - popWidth - 12
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const top =
      spaceBelow >= popHeight + 16 ? rect.bottom + 6 : Math.max(12, rect.top - popHeight - 6);

    setPopover({
      date: cell.isoDate,
      day: cell.day,
      groupId: row.group.id,
      groupLabel: row.group.label,
      pic: row.group.pic,
      code: cell.code,
      baseCode: cell.baseCode,
      isOverride: cell.isOverride,
      top,
      left,
    });
  };

  const handleSetCell = async (nextCode: ShiftCode | null) => {
    if (!popover) return;
    const cellKey = `${popover.date}:${popover.groupId}`;
    const target = popover;
    setPopover(null);
    setSavingCell(cellKey);
    try {
      const res = await fetch("/api/schedules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_cell",
          date: target.date,
          groupId: target.groupId,
          code: nextCode,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal menyimpan perubahan.");
      }
      setConfig(json.config);
      showToast(
        nextCode
          ? `${target.groupLabel} (${target.day} ${INDONESIAN_MONTHS[selectedMonth - 1]}) -> ${SHIFT_META[nextCode].label}`
          : `${target.groupLabel} dikembalikan ke pola otomatis`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menyimpan perubahan.");
    } finally {
      setSavingCell(null);
    }
  };

  const openSettings = () => {
    setPopover(null);
    setDraftGroups(config.groups.map((g) => ({ ...g })));
    setDraftHours({ ...config.shiftHours });
    setDraftPattern(config.patternMode);
    setSettingsOpen(true);
  };

  const handleSaveSettings = async () => {
    const cleanGroups = draftGroups
      .map((g) => ({
        id: g.id,
        label: g.label.trim(),
        pic: g.pic.trim() || "-",
      }))
      .filter((g) => g.id && g.label);

    if (cleanGroups.length === 0) {
      setErrorMsg("Minimal harus ada 1 grup shift.");
      return;
    }

    setSavingSettings(true);
    setErrorMsg(null);
    try {
      const res1 = await fetch("/api/schedules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_groups", groups: cleanGroups }),
      });
      const j1 = await res1.json();
      if (!res1.ok || !j1?.success) {
        throw new Error(j1?.error || "Gagal menyimpan daftar grup.");
      }

      const res2 = await fetch("/api/schedules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_shifts",
          shiftHours: draftHours,
          patternMode: draftPattern,
        }),
      });
      const j2 = await res2.json();
      if (!res2.ok || !j2?.success) {
        throw new Error(j2?.error || "Gagal menyimpan pengaturan shift.");
      }

      setConfig(j2.config);
      setSettingsOpen(false);
      showToast("Pengaturan jadwal berhasil disimpan.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menyimpan pengaturan.");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleResetMonthOverrides = async () => {
    if (
      !window.confirm(
        `Hapus semua perubahan manual pada ${matrix.monthName} ${matrix.year} dan kembalikan ke pola otomatis?`
      )
    ) {
      return;
    }
    setSavingSettings(true);
    try {
      const res = await fetch("/api/schedules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reset_month_overrides",
          year: selectedYear,
          month: selectedMonth,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal mereset jadwal bulan ini.");
      }
      setConfig(json.config);
      setSettingsOpen(false);
      showToast(`${json.removedCount || 0} override bulan ini direset.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal mereset jadwal bulan ini.");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddGroup = () => {
    if (draftGroups.length >= 12) return;
    const nextNum = draftGroups.length + 1;
    let id = `group_${nextNum}`;
    const existing = new Set(draftGroups.map((g) => g.id));
    let n = nextNum;
    while (existing.has(id)) {
      n++;
      id = `group_${n}`;
    }
    setDraftGroups((prev) => [...prev, { id, label: `GROUP ${n}`, pic: "" }]);
  };

  const isViewingCurrentMonth = selectedYear === todayYear && selectedMonth === todayMonth;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 shrink-0 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-sm shadow-blue-500/20">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                Jadwal Shift
              </h1>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                24 Jam • {matrix.effectivePatternLabel}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {formatJakartaDateHeader(todayIso)} (WIB)
            </p>
          </div>
        </div>

        {/* Minimal Action Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={goPrevMonth}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              title="Bulan sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center px-1 gap-1">
              <select
                value={selectedMonth}
                onChange={(e) => {
                  setPopover(null);
                  setSelectedMonth(Number(e.target.value));
                }}
                aria-label="Pilih bulan"
                className="bg-transparent text-sm font-semibold text-slate-900 dark:text-white focus:outline-none cursor-pointer py-1 pl-1"
              >
                {INDONESIAN_MONTHS.map((name, idx) => (
                  <option
                    key={name}
                    value={idx + 1}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    {name}
                  </option>
                ))}
              </select>
              <select
                value={selectedYear}
                onChange={(e) => {
                  setPopover(null);
                  setSelectedYear(Number(e.target.value));
                }}
                aria-label="Pilih tahun"
                className="bg-transparent text-sm font-semibold text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer py-1 pr-1"
              >
                {YEAR_OPTIONS.map((yr) => (
                  <option
                    key={yr}
                    value={yr}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={goNextMonth}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              title="Bulan berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {!isViewingCurrentMonth && (
            <button
              type="button"
              onClick={goToday}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              Hari Ini
            </button>
          )}

          {/* Export Excel */}
          <div className="relative" ref={exportRef}>
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
            {exportOpen && (
              <div className="absolute right-0 mt-1.5 w-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30">
                <a
                  href={`/api/schedules?export=xlsx&year=${selectedYear}&month=${selectedMonth}`}
                  onClick={() => setExportOpen(false)}
                  className="block px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Unduh {matrix.monthName} {selectedYear}
                </a>
                <a
                  href={`/api/schedules?export=xlsx&year=${selectedYear}`}
                  onClick={() => setExportOpen(false)}
                  className="block px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Unduh 1 Tahun ({selectedYear})
                </a>
              </div>
            )}
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={openSettings}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 transition"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Atur</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Feedback */}
      {errorMsg && (
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 text-xs font-medium text-rose-800 dark:text-rose-200">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="p-0.5 hover:opacity-75"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Ringkasan Hari Ini */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {todaySummary.map((entry) => {
          const meta = SHIFT_META[entry.code];
          return (
            <div
              key={entry.code}
              className={`rounded-2xl border px-3.5 py-3 flex items-center gap-3 ${meta.pillClass}`}
            >
              <span
                className={`w-9 h-9 shrink-0 rounded-xl border text-sm font-black flex items-center justify-center ${meta.badgeClass}`}
              >
                {entry.code}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wide opacity-80">
                    {entry.label}
                  </span>
                  {entry.hours && (
                    <span className="text-[10px] font-medium opacity-70 tabular-nums">
                      {entry.hours}
                    </span>
                  )}
                </div>
                <div className="text-sm font-bold truncate mt-0.5">
                  {entry.assignments.length > 0
                    ? entry.assignments.map((a) => a.group.pic).join(", ")
                    : "—"}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Monthly Matrix */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
            <span className="text-xs font-medium">Memuat jadwal shift...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40">
                  <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-900 text-left px-3.5 py-2.5 min-w-[138px] border-r border-slate-200 dark:border-slate-800 font-bold text-slate-600 dark:text-slate-300">
                    Grup / PIC
                  </th>
                  {matrix.days.map((d) => (
                    <th
                      key={d.isoDate}
                      title={`${d.weekdayFull}, ${d.day} ${matrix.monthName} ${matrix.year}`}
                      className={`px-0.5 py-2 text-center min-w-[34px] font-semibold select-none ${
                        d.isToday
                          ? "bg-blue-50/90 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
                          : d.isWeekend
                          ? "bg-rose-50/45 dark:bg-rose-950/15 text-rose-600 dark:text-rose-400"
                          : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      <div className="text-[9px] font-medium leading-none mb-1 opacity-80">
                        {d.weekdayShort}
                      </div>
                      <div
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] font-bold tabular-nums ${
                          d.isToday ? "bg-blue-600 text-white shadow-2xs" : ""
                        }`}
                      >
                        {d.day}
                      </div>
                    </th>
                  ))}
                  <th className="px-2 py-2 text-center min-w-[30px] border-l border-slate-200 dark:border-slate-800 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                    P
                  </th>
                  <th className="px-2 py-2 text-center min-w-[30px] text-[10px] font-bold text-orange-700 dark:text-orange-400">
                    S
                  </th>
                  <th className="px-2 py-2 text-center min-w-[30px] text-[10px] font-bold text-slate-600 dark:text-slate-300">
                    M
                  </th>
                  <th className="px-2 py-2 text-center min-w-[30px] text-[10px] font-bold text-rose-600 dark:text-rose-400">
                    L
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {matrix.rows.map((row) => (
                  <tr
                    key={row.group.id}
                    className="hover:bg-slate-50/50 dark:hover:bg-slate-800/25 transition-colors"
                  >
                    <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-3.5 py-2.5 border-r border-slate-200 dark:border-slate-800">
                      <div className="font-bold text-slate-900 dark:text-white leading-tight text-xs">
                        {row.group.label}
                      </div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight mt-0.5 truncate max-w-[116px]">
                        {row.group.pic}
                      </div>
                    </td>

                    {row.cells.map((cell) => {
                      const dayCol = matrix.days[cell.day - 1];
                      const meta = SHIFT_META[cell.code];
                      const cellKey = `${cell.isoDate}:${row.group.id}`;
                      const isSaving = savingCell === cellKey;
                      const hours = getShiftHoursLabel(cell.code, config.shiftHours);

                      return (
                        <td
                          key={cell.isoDate}
                          className={`px-0.5 py-2 text-center ${
                            dayCol.isToday
                              ? "bg-blue-50/70 dark:bg-blue-950/35"
                              : dayCol.isWeekend
                              ? "bg-rose-50/25 dark:bg-rose-950/10"
                              : ""
                          }`}
                        >
                          <button
                            type="button"
                            disabled={!canEdit || isSaving}
                            onClick={(e) => handleOpenCellPopover(e, row, cell)}
                            title={`${row.group.pic} • ${dayCol.weekdayFull}, ${cell.day} ${matrix.monthName}: ${meta.label}${hours ? ` (${hours})` : ""}${
                              cell.isOverride ? ` • Manual (otomatis: ${SHIFT_META[cell.baseCode].label})` : ""
                            }${canEdit ? " — Klik untuk ubah" : ""}`}
                            className={`relative inline-flex items-center justify-center w-7 h-7 rounded-lg border text-[11px] font-black transition ${
                              meta.badgeClass
                            } ${
                              canEdit
                                ? "cursor-pointer hover:scale-105 hover:ring-2 hover:ring-blue-500/40"
                                : "cursor-default"
                            } ${isSaving ? "opacity-50" : ""}`}
                          >
                            {isSaving ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              cell.code
                            )}
                            {cell.isOverride && !isSaving && (
                              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-blue-600 ring-1 ring-white dark:ring-slate-900" />
                            )}
                          </button>
                        </td>
                      );
                    })}

                    <td className="px-2 py-2 text-center border-l border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                      {row.totals.P}
                    </td>
                    <td className="px-2 py-2 text-center text-[11px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                      {row.totals.S}
                    </td>
                    <td className="px-2 py-2 text-center text-[11px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                      {row.totals.M}
                    </td>
                    <td className="px-2 py-2 text-center text-[11px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                      {row.totals.L}
                      {row.otherLeaveCount > 0 && (
                        <span
                          className="ml-0.5 text-[9px] font-bold text-sky-600 dark:text-sky-400"
                          title={`Cuti: ${row.totals.C}, Sakit: ${row.totals.SK}, Izin: ${row.totals.I}`}
                        >
                          +{row.otherLeaveCount}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Minimal Legend & Status Footer */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-x-3 gap-y-1.5 flex-wrap">
          {SHIFT_CODES.map((code) => {
            const meta = SHIFT_META[code];
            const hrs = getShiftHoursLabel(code, config.shiftHours);
            return (
              <div key={code} className="inline-flex items-center gap-1.5">
                <span
                  className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded border text-[10px] font-black ${meta.badgeClass}`}
                >
                  {code}
                </span>
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  {meta.label}
                  {hrs ? <span className="text-slate-400 dark:text-slate-500 ml-1 tabular-nums">{hrs}</span> : null}
                </span>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canEdit ? (
            <span>Klik sel untuk ubah manual • Titik biru = manual</span>
          ) : (
            <span>Mode lihat saja</span>
          )}
          {config.updatedBy && (
            <span className="text-slate-400 dark:text-slate-500 hidden md:inline">
              • Update: {config.updatedBy}
            </span>
          )}
        </div>
      </div>

      {/* Floating Cell Override Popover */}
      {popover && (
        <div
          ref={popoverRef}
          style={{ top: popover.top, left: popover.left }}
          className="fixed z-50 w-[232px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {popover.groupLabel} • {popover.pic}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {popover.day} {matrix.monthName} {matrix.year}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPopover(null)}
              className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {SHIFT_CODES.map((code) => {
              const meta = SHIFT_META[code];
              const isSelected = popover.code === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleSetCell(code)}
                  className={`flex flex-col items-center justify-center rounded-xl border py-1.5 px-1 transition ${
                    meta.badgeClass
                  } ${
                    isSelected ? "ring-2 ring-blue-600 scale-[1.03]" : "hover:opacity-90"
                  }`}
                >
                  <span className="text-xs font-black leading-none">{code}</span>
                  <span className="text-[9px] font-semibold mt-0.5 leading-none opacity-80">
                    {meta.shortLabel}
                  </span>
                </button>
              );
            })}

            {popover.isOverride && (
              <button
                type="button"
                onClick={() => handleSetCell(null)}
                title={`Kembalikan ke pola otomatis (${SHIFT_META[popover.baseCode].label})`}
                className="flex flex-col items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 py-1.5 px-1 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
              >
                <RotateCcw className="w-3 h-3" />
                <span className="text-[9px] font-semibold mt-0.5 leading-none">Auto</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Minimal Settings Modal */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Atur Grup, PIC & Jam Shift
              </h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Group & PIC list */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Daftar Grup & Nama PIC
                  </label>
                  <button
                    type="button"
                    onClick={handleAddGroup}
                    disabled={draftGroups.length >= 12}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-40"
                  >
                    <Plus className="w-3 h-3" />
                    Tambah Grup
                  </button>
                </div>
                <div className="space-y-1.5">
                  {draftGroups.map((g, idx) => (
                    <div key={g.id} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={g.label}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftGroups((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, label: val } : item))
                          );
                        }}
                        placeholder="GROUP 1"
                        className="w-32 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                      />
                      <input
                        type="text"
                        value={g.pic}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftGroups((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, pic: val } : item))
                          );
                        }}
                        placeholder="Nama PIC"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                      />
                      <button
                        type="button"
                        disabled={draftGroups.length <= 1}
                        onClick={() =>
                          setDraftGroups((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30"
                        title="Hapus grup"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Shift Hours */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Jam Kerja Shift
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["P", "S", "M"] as const).map((code) => (
                    <div key={code}>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        {SHIFT_META[code].label} ({code})
                      </div>
                      <input
                        type="text"
                        value={draftHours[code]}
                        onChange={(e) =>
                          setDraftHours((prev) => ({ ...prev, [code]: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Pattern Mode */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Pola Rotasi Otomatis
                </label>
                <select
                  value={draftPattern}
                  onChange={(e) => setDraftPattern(e.target.value as ShiftPatternMode)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                >
                  {(Object.keys(PATTERN_MODE_LABELS) as ShiftPatternMode[]).map((mode) => (
                    <option key={mode} value={mode}>
                      {PATTERN_MODE_LABELS[mode]}
                    </option>
                  ))}
                </select>
              </div>

              {/* Reset monthly overrides if any */}
              {matrix.overrideCount > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {matrix.overrideCount} perubahan manual di {matrix.monthName} {matrix.year}
                  </span>
                  <button
                    type="button"
                    onClick={handleResetMonthOverrides}
                    disabled={savingSettings}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline disabled:opacity-40"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Bulan Ini
                  </button>
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60 transition"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingSettings}
                onClick={handleSaveSettings}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition"
              >
                {savingSettings && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Toast */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold shadow-lg">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
