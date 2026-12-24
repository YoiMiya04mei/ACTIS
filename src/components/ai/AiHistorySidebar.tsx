"use client";

import React, { useMemo, useState } from "react";
import {
  Plus,
  Search,
  MessageSquare,
  Trash2,
  Pencil,
  Check,
  X,
  Loader2,
  PanelLeftClose,
} from "lucide-react";
import type { SerializedAiChatSessionSummary } from "@/lib/aiHistoryStore";

interface AiHistorySidebarProps {
  sessions: SerializedAiChatSessionSummary[];
  activeSessionId: string | null;
  loading: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onNewChat: () => void;
  onSelectSession: (sessionId: string) => void;
  onRenameSession: (sessionId: string, nextTitle: string) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onCloseSidebar?: () => void;
}

function getDateBucketLabel(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "Sebelumnya";
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86_400_000;
  const start7Days = startToday - 6 * 86_400_000;
  const t = date.getTime();
  if (t >= startToday) return "Hari Ini";
  if (t >= startYesterday) return "Kemarin";
  if (t >= start7Days) return "7 Hari Terakhir";
  return "Sebelumnya";
}

function formatShortTime(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
}

export const AiHistorySidebar: React.FC<AiHistorySidebarProps> = ({
  sessions,
  activeSessionId,
  loading,
  searchQuery,
  onSearchChange,
  onNewChat,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
  onCloseSidebar,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const order = ["Hari Ini", "Kemarin", "7 Hari Terakhir", "Sebelumnya"];
    const map = new Map<string, SerializedAiChatSessionSummary[]>();
    for (const label of order) map.set(label, []);
    for (const s of sessions) {
      const bucket = getDateBucketLabel(s.updatedAt);
      map.get(bucket)?.push(s);
    }
    return order
      .map((label) => ({ label, items: map.get(label) || [] }))
      .filter((g) => g.items.length > 0);
  }, [sessions]);

  const submitRename = async (sessionId: string) => {
    const trimmed = editDraft.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    setBusyId(sessionId);
    try {
      await onRenameSession(sessionId, trimmed);
      setEditingId(null);
    } finally {
      setBusyId(null);
    }
  };

  const submitDelete = async (sessionId: string) => {
    setBusyId(sessionId);
    try {
      await onDeleteSession(sessionId);
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
      {/* Sidebar Top Controls */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-1.5 truncate">
              <MessageSquare className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>Riwayat ({sessions.length})</span>
            </span>
            <span
              className="px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0"
              title="Riwayat chat terpusat & tersinkron untuk semua akun Administrator"
            >
              Terpusat
            </span>
          </div>
          {onCloseSidebar && (
            <button
              type="button"
              onClick={onCloseSidebar}
              className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              title="Tutup panel riwayat"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onNewChat}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer transition"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Chat Baru</span>
        </button>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Cari riwayat chat..."
            className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Session List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-3">
        {loading ? (
          <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
            <span>Memuat riwayat...</span>
          </div>
        ) : grouped.length === 0 ? (
          <div className="py-10 px-3 text-center space-y-1.5">
            <MessageSquare className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-700" />
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {searchQuery
                ? "Tidak ada chat yang cocok."
                : "Belum ada riwayat chat."}
            </p>
            <p className="text-[10px] text-slate-400">
              Mulai obrolan baru — setiap percakapan tersimpan otomatis di database.
            </p>
          </div>
        ) : (
          grouped.map((group) => (
            <div key={group.label} className="space-y-1">
              <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {group.label}
              </div>
              {group.items.map((item) => {
                const active = item.id === activeSessionId;
                const isEditing = editingId === item.id;
                const isConfirmDelete = confirmDeleteId === item.id;
                const isBusy = busyId === item.id;

                return (
                  <div
                    key={item.id}
                    className={`group rounded-xl border transition ${
                      active
                        ? "bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700"
                        : "bg-transparent border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:border-slate-200 dark:hover:border-slate-700"
                    }`}
                  >
                    {isEditing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          submitRename(item.id);
                        }}
                        className="p-2 flex items-center gap-1"
                      >
                        <input
                          type="text"
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          autoFocus
                          maxLength={100}
                          className="flex-1 min-w-0 px-2 py-1 rounded-md border border-indigo-400 bg-white dark:bg-slate-950 text-[11px] text-slate-900 dark:text-slate-100 outline-none"
                        />
                        <button
                          type="submit"
                          disabled={isBusy}
                          className="p-1 rounded-md bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                          title="Simpan judul"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="p-1 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                          title="Batal"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </form>
                    ) : isConfirmDelete ? (
                      <div className="p-2 space-y-1.5 text-[10px]">
                        <p className="font-bold text-rose-700 dark:text-rose-300">
                          Hapus chat ini permanen?
                        </p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => submitDelete(item.id)}
                            className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
                          >
                            {isBusy ? "Menghapus..." : "Ya, Hapus"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-1 p-2">
                        <button
                          type="button"
                          onClick={() => onSelectSession(item.id)}
                          className="flex-1 min-w-0 text-left cursor-pointer space-y-0.5"
                        >
                          <div
                            className={`text-[11px] font-bold truncate ${
                              active
                                ? "text-indigo-800 dark:text-indigo-200"
                                : "text-slate-800 dark:text-slate-100"
                            }`}
                          >
                            {item.title}
                          </div>
                          {item.lastMessagePreview && (
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {item.lastMessagePreview}
                            </div>
                          )}
                          <div className="text-[9px] text-slate-400 flex flex-wrap items-center gap-1 pt-0.5">
                            <span>{formatShortTime(item.updatedAt)}</span>
                            <span>&bull;</span>
                            <span>{item.messageCount} pesan</span>
                            {item.userName && (
                              <>
                                <span>&bull;</span>
                                <span className="truncate max-w-[110px]" title={`Dibuat oleh ${item.userName}`}>
                                  {item.userName}
                                </span>
                              </>
                            )}
                          </div>
                        </button>
                        <div
                          className={`flex items-center gap-0.5 shrink-0 transition ${
                            active
                              ? "opacity-100"
                              : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              setEditingId(item.id);
                              setEditDraft(item.title);
                            }}
                            className="p-1 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-indigo-600 cursor-pointer"
                            title="Ganti judul"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setConfirmDeleteId(item.id);
                            }}
                            className="p-1 rounded-md hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-500 hover:text-rose-600 cursor-pointer"
                            title="Hapus chat"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
