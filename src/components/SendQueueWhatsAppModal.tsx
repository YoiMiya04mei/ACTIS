"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Plus,
  Send,
  Settings2,
  Users,
  X,
} from "lucide-react";
import {
  getWaProviderMeta,
  type TicketWaGatewayPublicConfig,
  type WaGroupInfo,
  type WaTargetItem,
} from "@/lib/waGatewayTypes";

export interface QueueOrderWaSummary {
  id: string;
  ticket_number: string;
  tipe_order?: string;
  nama_perusahaan?: string | null;
  nama_pic: string;
  status: string;
}

interface SendQueueWhatsAppModalProps {
  isOpen: boolean;
  orders: QueueOrderWaSummary[];
  onClose: () => void;
  onOpenConfig: () => void;
  onSent?: (message: string) => void;
}

export default function SendQueueWhatsAppModal({
  isOpen,
  orders,
  onClose,
  onOpenConfig,
  onSent,
}: SendQueueWhatsAppModalProps) {
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [config, setConfig] = useState<TicketWaGatewayPublicConfig | null>(null);
  const [selectedTargets, setSelectedTargets] = useState<WaTargetItem[]>([]);
  const [extraGroups, setExtraGroups] = useState<WaGroupInfo[]>([]);
  const [groupSearch, setGroupSearch] = useState("");
  const [manualTarget, setManualTarget] = useState("");
  const [customNote, setCustomNote] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setFeedback(null);
    setCustomNote("");
    setGroupSearch("");
    setManualTarget("");
    setExtraGroups([]);
    setLoading(true);

    fetch("/api/orders/whatsapp", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        const cfg: TicketWaGatewayPublicConfig | null =
          json?.data?.config || null;
        setConfig(cfg);
        if (cfg) {
          if (Array.isArray(cfg.selectedTargets) && cfg.selectedTargets.length > 0) {
            setSelectedTargets(cfg.selectedTargets);
          } else if (cfg.targetGroupId) {
            setSelectedTargets([
              {
                id: cfg.targetGroupId,
                name: cfg.targetGroupName || cfg.targetGroupId,
              },
            ]);
          } else {
            setSelectedTargets([]);
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFeedback({
            type: "error",
            text: "Gagal memuat daftar grup WhatsApp.",
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const allGroups: WaGroupInfo[] = useMemo(() => {
    const map = new Map<string, WaGroupInfo>();
    for (const grp of config?.savedGroups || []) {
      map.set(grp.id, grp);
    }
    for (const grp of extraGroups) {
      map.set(grp.id, grp);
    }
    for (const sel of selectedTargets) {
      if (!map.has(sel.id)) {
        map.set(sel.id, {
          id: sel.id,
          name: sel.name || sel.id,
          source: "manual",
        });
      }
    }
    return Array.from(map.values());
  }, [config?.savedGroups, extraGroups, selectedTargets]);

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    if (!q) return allGroups;
    return allGroups.filter(
      (g) => g.name.toLowerCase().includes(q) || g.id.toLowerCase().includes(q)
    );
  }, [allGroups, groupSearch]);

  if (!isOpen || orders.length === 0) return null;

  const providerMeta = config ? getWaProviderMeta(config.provider) : null;

  const handleToggleTarget = (group: { id: string; name: string }) => {
    setSelectedTargets((prev) => {
      const exists = prev.some((t) => t.id === group.id);
      if (exists) return prev.filter((t) => t.id !== group.id);
      return [...prev, { id: group.id, name: group.name || group.id }];
    });
  };

  const handleAddManualTarget = () => {
    const clean = manualTarget.trim();
    if (!clean) return;
    setExtraGroups((prev) =>
      prev.some((g) => g.id === clean)
        ? prev
        : [{ id: clean, name: clean, source: "manual" }, ...prev]
    );
    setSelectedTargets((prev) =>
      prev.some((t) => t.id === clean)
        ? prev
        : [...prev, { id: clean, name: clean }]
    );
    setManualTarget("");
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedTargets.length === 0) {
      setFeedback({
        type: "error",
        text: "Pilih minimal 1 Grup WhatsApp atau nomor tujuan blast.",
      });
      return;
    }

    setFeedback(null);
    setSending(true);
    try {
      const res = await fetch("/api/orders/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_ticket",
          orderIds: orders.map((o) => o.id),
          targets: selectedTargets,
          customNote: customNote.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.error || "Gagal mengirim tiket ke Grup WhatsApp.",
        });
      } else {
        const msg =
          json.message ||
          `${orders.length} tiket berhasil di-blast ke ${selectedTargets.length} Grup WhatsApp.`;
        setFeedback({ type: "success", text: msg });
        onSent?.(msg);
        setTimeout(() => {
          onClose();
        }, 900);
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Terjadi kesalahan jaringan saat mengirim pesan WhatsApp.",
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/70 dark:bg-emerald-950/30 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Blast Info Tiket ke Grup WhatsApp
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {providerMeta
                  ? `Gateway: ${providerMeta.shortLabel} • Pilih 1 atau lebih grup`
                  : "Memuat gateway..."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSend} className="p-5 space-y-4 overflow-y-auto flex-1">
          {loading ? (
            <div className="py-10 flex flex-col items-center text-slate-500 text-xs">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600 mb-2" />
              Memuat daftar grup WhatsApp...
            </div>
          ) : (
            <>
              {/* Daftar tiket terpilih */}
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Tiket Antrean yang Akan Dikirim ({orders.length}):
                </p>
                <div className="max-h-28 overflow-y-auto space-y-1.5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5">
                  {orders.map((order) => (
                    <div
                      key={order.id}
                      className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-lg px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                          {order.ticket_number}
                        </span>
                        <span className="text-slate-400 mx-1.5">•</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {order.nama_perusahaan || order.nama_pic}
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                        {order.tipe_order || "Aktivasi Baru"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pilih 1 atau lebih Grup Tujuan Blast */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-emerald-600" />
                    Pilih Grup Tujuan Blast ({selectedTargets.length} Dipilih)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenConfig();
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 hover:underline"
                  >
                    <Settings2 className="w-3 h-3" />
                    Atur Gateway / Ambil Grup
                  </button>
                </div>

                {allGroups.length > 0 && (
                  <>
                    <input
                      type="text"
                      value={groupSearch}
                      onChange={(e) => setGroupSearch(e.target.value)}
                      placeholder="Cari nama atau ID grup..."
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <div className="max-h-40 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredGroups.map((grp) => {
                        const isChecked = selectedTargets.some(
                          (t) => t.id === grp.id
                        );
                        return (
                          <button
                            key={grp.id}
                            type="button"
                            onClick={() => handleToggleTarget(grp)}
                            className={`w-full px-3 py-2 flex items-center gap-2.5 text-left text-xs transition cursor-pointer ${
                              isChecked
                                ? "bg-emerald-50/85 dark:bg-emerald-950/45"
                                : "bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              readOnly
                              tabIndex={-1}
                              className="w-4 h-4 rounded border-slate-300 text-emerald-600 pointer-events-none shrink-0 accent-emerald-600"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                {grp.name}
                              </p>
                              <p className="font-mono text-[10px] text-slate-400 truncate">
                                {grp.id}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={manualTarget}
                    onChange={(e) => setManualTarget(e.target.value)}
                    placeholder="Tambah manual ID Grup (...@g.us) / No. WA"
                    className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleAddManualTarget}
                    disabled={!manualTarget.trim()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-700 text-white text-xs font-semibold hover:bg-slate-700 disabled:opacity-50 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah
                  </button>
                </div>
              </div>

              {/* Catatan opsional */}
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Catatan Tambahan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="Misal: Mohon tim lapangan/NOC prioritas cek instalasi sore ini."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>

              {feedback && (
                <div
                  className={`flex items-start gap-2 p-3 rounded-xl text-xs border ${
                    feedback.type === "success"
                      ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 text-emerald-800 dark:text-emerald-200"
                      : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 text-rose-800 dark:text-rose-200"
                  }`}
                >
                  {feedback.type === "success" ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={sending || selectedTargets.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
                >
                  {sending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Blast ke {selectedTargets.length} Grup WA
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
