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
} from "lucide-react";
import {
  DEFAULT_JADWAL_2027,
  SHIFT_META,
  SHIFT_ORDER,
  cycleShiftCode,
  getDayShortInfo,
  type JadwalSchedulePayload,
  type ShiftCode,
} from "@/lib/jadwalData";
import { useCurrentUser } from "@/context/UserContext";

type ViewMode = "all" | "single";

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

  const activeData = isEditing && draft ? draft : schedule;

  const todayInfo = useMemo(() => {
    const now = new Date();
    if (now.getFullYear() !== activeData.year) return null;
    return {
      month: now.getMonth() + 1,
      day: now.getDate(),
    };
  }, [activeData.year]);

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
  }, [loadSchedule]);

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
                              const tip = `${day} ${month.name} ${activeData.year} • ${grp.label}${
                                grp.member ? ` (${grp.member})` : ""
                              } • ${meta.code} = ${meta.label}${
                                meta.hours !== "-" ? ` (${meta.hours})` : ""
                              }`;
                              return (
                                <td
                                  key={day}
                                  style={{
                                    backgroundColor: meta.bgHex,
                                    color: meta.textHex,
                                  }}
                                  className={`p-0 border-r border-black/15 last:border-r-0 ${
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
    </div>
  );
}
