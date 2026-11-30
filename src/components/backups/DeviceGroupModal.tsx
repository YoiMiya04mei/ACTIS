"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  Layers,
  CheckSquare,
  Square,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  FolderPlus,
} from "lucide-react";
import {
  DEFAULT_DEVICE_GROUP_SUGGESTIONS,
  formatDeviceGroupLabel,
  normalizeDeviceGroupName,
  UNGROUPED_GROUP_KEY,
  UNGROUPED_GROUP_LABEL,
} from "@/lib/backupGroupUtils";
import { getVendorProfile } from "@/lib/backupVendorProfiles";

interface DeviceGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (message?: string) => void;
  devices: any[];
  existingGroups: string[];
  initialTab?: "assign" | "rename";
  initialGroupName?: string;
}

export function DeviceGroupModal({
  isOpen,
  onClose,
  onSaved,
  devices,
  existingGroups,
  initialTab = "assign",
  initialGroupName = "",
}: DeviceGroupModalProps) {
  const [tab, setTab] = useState<"assign" | "rename">(initialTab);
  const [targetGroup, setTargetGroup] = useState("");
  const [moveToUngrouped, setMoveToUngrouped] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});

  // Rename / Merge Group state
  const [sourceGroup, setSourceGroup] = useState("");
  const [newGroupName, setNewGroupName] = useState("");
  const [clearGroupOnRename, setClearGroupOnRename] = useState(false);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const mergedGroupSuggestions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of [...existingGroups, ...DEFAULT_DEVICE_GROUP_SUGGESTIONS]) {
      const norm = normalizeDeviceGroupName(item);
      if (norm && !map.has(norm.toLowerCase())) {
        map.set(norm.toLowerCase(), norm);
      }
    }
    return Array.from(map.values());
  }, [existingGroups]);

  const hasUngroupedDevices = useMemo(
    () => devices.some((d) => !normalizeDeviceGroupName(d.device_group)),
    [devices]
  );

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setFeedback(null);
    setSearchText("");

    const cleanInit =
      initialGroupName && initialGroupName !== "ALL" && initialGroupName !== UNGROUPED_GROUP_KEY
        ? initialGroupName
        : "";
    setTargetGroup(cleanInit);
    setMoveToUngrouped(initialGroupName === UNGROUPED_GROUP_KEY);

    if (initialGroupName === UNGROUPED_GROUP_KEY) {
      setSourceGroup(UNGROUPED_GROUP_KEY);
    } else if (cleanInit) {
      setSourceGroup(cleanInit);
    } else {
      setSourceGroup(existingGroups[0] || (hasUngroupedDevices ? UNGROUPED_GROUP_KEY : ""));
    }
    setNewGroupName("");
    setClearGroupOnRename(false);

    // Pre-check devices currently belonging to selected initialGroupName if specified
    if (initialGroupName && initialGroupName !== "ALL") {
      const preselected: Record<string, boolean> = {};
      for (const dev of devices) {
        const devGrp = normalizeDeviceGroupName(dev.device_group);
        if (initialGroupName === UNGROUPED_GROUP_KEY && !devGrp) {
          preselected[dev.id] = true;
        } else if (devGrp && devGrp.toLowerCase() === cleanInit.toLowerCase()) {
          preselected[dev.id] = true;
        }
      }
      setSelectedIds(preselected);
    } else {
      setSelectedIds({});
    }
  }, [isOpen, initialTab, initialGroupName, devices, existingGroups, hasUngroupedDevices]);

  const filteredDevices = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return devices;
    return devices.filter((d) => {
      const grp = (d.device_group || UNGROUPED_GROUP_LABEL).toLowerCase();
      return (
        d.name.toLowerCase().includes(q) ||
        d.host.toLowerCase().includes(q) ||
        d.vendor.toLowerCase().includes(q) ||
        grp.includes(q)
      );
    });
  }, [devices, searchText]);

  if (!isOpen) return null;

  const selectedList = Object.keys(selectedIds).filter((id) => selectedIds[id]);
  const allVisibleSelected =
    filteredDevices.length > 0 && filteredDevices.every((d) => selectedIds[d.id]);

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = { ...prev };
      for (const dev of filteredDevices) {
        next[dev.id] = !allVisibleSelected;
      }
      return next;
    });
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (selectedList.length === 0) {
      setFeedback({ type: "error", text: "Centang minimal 1 perangkat terlebih dahulu." });
      return;
    }

    const finalGroupName = moveToUngrouped ? null : normalizeDeviceGroupName(targetGroup);
    if (!moveToUngrouped && !finalGroupName) {
      setFeedback({
        type: "error",
        text: "Masukkan nama group tujuan atau pilih opsi 'Keluarkan ke Tanpa Group'.",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/backups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign_group",
          deviceIds: selectedList,
          groupName: finalGroupName,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal memperbarui pengelompokan perangkat.");
      }
      onSaved(json.message);
      onClose();
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message || "Gagal menyimpan group." });
    } finally {
      setSaving(false);
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!sourceGroup) {
      setFeedback({ type: "error", text: "Pilih group sumber yang ingin diubah." });
      return;
    }

    const finalNewGroup = clearGroupOnRename ? null : normalizeDeviceGroupName(newGroupName);
    if (!clearGroupOnRename && !finalNewGroup) {
      setFeedback({
        type: "error",
        text: "Masukkan nama group baru atau centang 'Keluarkan ke Tanpa Group'.",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/backups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "rename_group",
          oldGroup: sourceGroup,
          newGroup: finalNewGroup,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal mengubah nama group.");
      }
      onSaved(json.message);
      onClose();
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message || "Gagal mengubah nama group." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-white">
                Kelola Group Perangkat Backup
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Kelompokkan perangkat secara massal atau ubah nama group yang sudah ada.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-6 pt-4 flex items-center space-x-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <button
            type="button"
            onClick={() => {
              setTab("assign");
              setFeedback(null);
            }}
            className={`inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              tab === "assign"
                ? "bg-indigo-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>Masukkan Perangkat ke Group</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("rename");
              setFeedback(null);
            }}
            className={`inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              tab === "rename"
                ? "bg-indigo-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>Ubah Nama / Gabung Group</span>
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {feedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-medium flex items-center space-x-2 ${
                feedback.type === "success"
                  ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
                  : "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
              }`}
            >
              {feedback.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {tab === "assign" ? (
            <form id="bulk-assign-group-form" onSubmit={handleAssignSubmit} className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Nama Group Tujuan
                  </label>
                  <label className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={moveToUngrouped}
                      onChange={(e) => setMoveToUngrouped(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Keluarkan ke {UNGROUPED_GROUP_LABEL}</span>
                  </label>
                </div>

                {!moveToUngrouped && (
                  <>
                    <input
                      type="text"
                      list="modal-bulk-group-options"
                      value={targetGroup}
                      onChange={(e) => setTargetGroup(e.target.value)}
                      placeholder="Ketik nama group baru atau pilih saran (misal: Core / Backbone)"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                    <datalist id="modal-bulk-group-options">
                      {mergedGroupSuggestions.map((g) => (
                        <option key={g} value={g} />
                      ))}
                    </datalist>

                    <div className="flex flex-wrap gap-1.5">
                      {mergedGroupSuggestions.map((g) => {
                        const active = targetGroup.trim().toLowerCase() === g.toLowerCase();
                        return (
                          <button
                            key={g}
                            type="button"
                            onClick={() => setTargetGroup(g)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                              active
                                ? "bg-indigo-600 text-white border-indigo-600"
                                : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                            }`}
                          >
                            {g}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      placeholder="Cari perangkat, IP, vendor, atau group saat ini..."
                      className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={toggleSelectAllVisible}
                    className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {allVisibleSelected ? (
                      <CheckSquare className="w-3.5 h-3.5 text-indigo-600" />
                    ) : (
                      <Square className="w-3.5 h-3.5" />
                    )}
                    <span>{allVisibleSelected ? "Batal Pilih Semua" : "Pilih Semua Terlihat"}</span>
                  </button>
                </div>

                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                  {filteredDevices.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500">
                      Tidak ada perangkat yang cocok dengan pencarian.
                    </div>
                  ) : (
                    filteredDevices.map((dev) => {
                      const checked = Boolean(selectedIds[dev.id]);
                      const prof = getVendorProfile(dev.vendor);
                      return (
                        <label
                          key={dev.id}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition ${
                            checked
                              ? "bg-indigo-50/70 dark:bg-indigo-950/30"
                              : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                          }`}
                        >
                          <div className="flex items-center space-x-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedIds((prev) => ({ ...prev, [dev.id]: !prev[dev.id] }))
                              }
                              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {dev.name}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 truncate">
                                {prof.shortLabel} • {dev.host}:{dev.port}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                              dev.device_group
                                ? "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700"
                            }`}
                          >
                            {formatDeviceGroupLabel(dev.device_group)}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            </form>
          ) : (
            <form id="rename-group-form" onSubmit={handleRenameSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Pilih Group Asal
                </label>
                <select
                  value={sourceGroup}
                  onChange={(e) => setSourceGroup(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- Pilih Group Asal --</option>
                  {existingGroups.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                  {hasUngroupedDevices && (
                    <option value={UNGROUPED_GROUP_KEY}>{UNGROUPED_GROUP_LABEL}</option>
                  )}
                </select>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Nama Group Baru
                  </label>
                  <label className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clearGroupOnRename}
                      onChange={(e) => setClearGroupOnRename(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Pindahkan ke {UNGROUPED_GROUP_LABEL}</span>
                  </label>
                </div>

                {!clearGroupOnRename && (
                  <>
                    <input
                      type="text"
                      list="modal-rename-group-options"
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      placeholder="Masukkan nama group baru (atau ketik group lain untuk digabung)..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                    <datalist id="modal-rename-group-options">
                      {mergedGroupSuggestions.map((g) => (
                        <option key={g} value={g} />
                      ))}
                    </datalist>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Jika nama baru sudah dipakai group lain, seluruh perangkat akan otomatis digabung ke group tersebut.
                    </p>
                  </>
                )}
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {tab === "assign" ? (
              <span>
                Terpilih: <strong className="text-slate-800 dark:text-white">{selectedList.length}</strong> perangkat
              </span>
            ) : (
              <span>Perubahan berlaku langsung ke semua perangkat dalam group.</span>
            )}
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              form={tab === "assign" ? "bulk-assign-group-form" : "rename-group-form"}
              disabled={saving}
              className="inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-sm disabled:opacity-60"
            >
              {saving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {saving
                  ? "Menyimpan..."
                  : tab === "assign"
                    ? `Simpan Pengelompokan (${selectedList.length})`
                    : "Terapkan Perubahan Group"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
