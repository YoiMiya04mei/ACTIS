"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Loader2,
  MessageCircle,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Unplug,
  Users,
  X,
} from "lucide-react";
import {
  WA_GATEWAY_PROVIDERS,
  getWaProviderMeta,
  type OnPremiseEngine,
  type TicketWaGatewayPublicConfig,
  type TicketWaSendLog,
  type WaBuiltinConnectionState,
  type WaGatewayProvider,
  type WaGroupInfo,
  type WaTargetItem,
} from "@/lib/waGatewayTypes";

interface TicketWhatsAppConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

export default function TicketWhatsAppConfigModal({
  isOpen,
  onClose,
  onSaved,
}: TicketWhatsAppConfigModalProps) {
  const [activeTab, setActiveTab] = useState<"config" | "logs">("config");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [fetchingGroups, setFetchingGroups] = useState(false);
  const [isAdmin, setIsAdmin] = useState(true);

  const [showApiKey, setShowApiKey] = useState(false);
  const [showSecretToken, setShowSecretToken] = useState(false);
  const [showPairingInput, setShowPairingInput] = useState(false);
  const [pairingPhone, setPairingPhone] = useState("");

  // Form config state
  const [enabled, setEnabled] = useState(false);
  const [provider, setProvider] = useState<WaGatewayProvider>("actis_builtin");
  const [onPremiseEngine, setOnPremiseEngine] =
    useState<OnPremiseEngine>("waha");
  const [baseUrl, setBaseUrl] = useState("");
  const [deviceId, setDeviceId] = useState("default");
  const [apiKey, setApiKey] = useState("");
  const [hasApiKey, setHasApiKey] = useState(false);
  const [secretToken, setSecretToken] = useState("");
  const [hasSecretToken, setHasSecretToken] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [templateLang, setTemplateLang] = useState("id");

  // Selected Blast Targets & Saved Groups
  const [selectedTargets, setSelectedTargets] = useState<WaTargetItem[]>([]);
  const [savedGroups, setSavedGroups] = useState<WaGroupInfo[]>([]);
  const [groupSearch, setGroupSearch] = useState("");
  const [manualGroupId, setManualGroupId] = useState("");
  const [manualGroupName, setManualGroupName] = useState("");

  // Triggers & Content
  const [notifyOnCreated, setNotifyOnCreated] = useState(true);
  const [notifyOnStatusChange, setNotifyOnStatusChange] = useState(true);
  const [notifyOnCompleted, setNotifyOnCompleted] = useState(true);
  const [includeSpecs, setIncludeSpecs] = useState(true);
  const [includeNotes, setIncludeNotes] = useState(true);

  // Builtin runtime & logs
  const [builtinStatus, setBuiltinStatus] =
    useState<WaBuiltinConnectionState | null>(null);
  const [groupSyncError, setGroupSyncError] = useState<string | null>(null);
  const [logs, setLogs] = useState<TicketWaSendLog[]>([]);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const applyPublicConfig = useCallback((cfg: TicketWaGatewayPublicConfig) => {
    setEnabled(Boolean(cfg.enabled));
    setProvider(cfg.provider || "actis_builtin");
    setOnPremiseEngine(cfg.onPremiseEngine || "waha");
    setBaseUrl(cfg.baseUrl || "");
    setDeviceId(cfg.deviceId || "default");
    setApiKey(cfg.apiKeyMasked || "");
    setHasApiKey(Boolean(cfg.hasApiKey));
    setSecretToken(cfg.secretTokenMasked || "");
    setHasSecretToken(Boolean(cfg.hasSecretToken));
    setTemplateName(cfg.templateName || "");
    setTemplateLang(cfg.templateLang || "id");
    if (Array.isArray(cfg.selectedTargets) && cfg.selectedTargets.length > 0) {
      setSelectedTargets(cfg.selectedTargets);
    } else {
      const legacy: WaTargetItem[] = [];
      if (cfg.targetGroupId?.trim()) {
        legacy.push({
          id: cfg.targetGroupId.trim(),
          name: cfg.targetGroupName?.trim() || cfg.targetGroupId.trim(),
        });
      }
      if (Array.isArray(cfg.additionalTargets)) {
        for (const extra of cfg.additionalTargets) {
          if (extra.id?.trim() && !legacy.some((t) => t.id === extra.id.trim())) {
            legacy.push({
              id: extra.id.trim(),
              name: extra.name?.trim() || extra.id.trim(),
            });
          }
        }
      }
      setSelectedTargets(legacy);
    }
    setSavedGroups(Array.isArray(cfg.savedGroups) ? cfg.savedGroups : []);
    setNotifyOnCreated(cfg.notifyOnCreated !== false);
    setNotifyOnStatusChange(cfg.notifyOnStatusChange !== false);
    setNotifyOnCompleted(cfg.notifyOnCompleted !== false);
    setIncludeSpecs(cfg.includeSpecs !== false);
    setIncludeNotes(cfg.includeNotes !== false);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/orders/whatsapp", { cache: "no-store" });
      const json = await res.json();
      if (json?.success && json.data) {
        if (json.data.config) applyPublicConfig(json.data.config);
        setBuiltinStatus(json.data.builtinStatus || null);
        setGroupSyncError(
          json.data.syncError ||
            json.data.builtinStatus?.lastGroupSyncError ||
            null
        );
        setLogs(Array.isArray(json.data.logs) ? json.data.logs : []);
        setIsAdmin(json.data.isAdmin !== false);
      } else {
        setFeedback({
          type: "error",
          text: json?.error || "Gagal memuat konfigurasi WA Gateway.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Terjadi kesalahan jaringan saat memuat konfigurasi WA Gateway.",
      });
    } finally {
      setLoading(false);
    }
  }, [applyPublicConfig]);

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    setGroupSyncError(null);
    setActiveTab("config");
    setShowApiKey(false);
    setShowSecretToken(false);
    loadAll();
  }, [isOpen, loadAll]);

  // Auto-poll status QR / Pairing / Connecting saat WA Built-in ACTIS sedang menghubungkan
  useEffect(() => {
    if (!isOpen || provider !== "actis_builtin") return;
    const st = builtinStatus?.status;
    if (st !== "connecting" && st !== "qr_ready" && st !== "pairing_ready") {
      return;
    }

    const interval = setInterval(async () => {
      try {
        const res = await fetch("/api/orders/whatsapp", { cache: "no-store" });
        const json = await res.json();
        if (json?.success && json.data?.builtinStatus) {
          setBuiltinStatus(json.data.builtinStatus);
          setGroupSyncError(
            json.data.syncError ||
              json.data.builtinStatus.lastGroupSyncError ||
              null
          );
          if (Array.isArray(json.data.config?.savedGroups)) {
            setSavedGroups(json.data.config.savedGroups);
          }
          if (json.data.builtinStatus.status === "connected") {
            const count = Array.isArray(json.data.config?.savedGroups)
              ? json.data.config.savedGroups.length
              : 0;
            setFeedback({
              type: "success",
              text: json.data.syncError
                ? `WhatsApp ACTIS terhubung (${json.data.syncError})`
                : `WhatsApp ACTIS berhasil terhubung sebagai ${
                    json.data.builtinStatus.connectedName ||
                    json.data.builtinStatus.connectedPhone ||
                    "Perangkat Tertaut"
                  }! ${count} grup tersinkron.`,
            });
          }
        }
      } catch {
        // Ignore transient polling error
      }
    }, 2500);

    return () => clearInterval(interval);
  }, [isOpen, provider, builtinStatus?.status]);

  const providerMeta = useMemo(() => getWaProviderMeta(provider), [provider]);

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    if (!q) return savedGroups;
    return savedGroups.filter(
      (g) =>
        g.name.toLowerCase().includes(q) || g.id.toLowerCase().includes(q)
    );
  }, [savedGroups, groupSearch]);

  const handleProviderChange = (nextProvider: WaGatewayProvider) => {
    setProvider(nextProvider);
    const meta = getWaProviderMeta(nextProvider);
    setApiKey("");
    setHasApiKey(false);
    setSecretToken("");
    setHasSecretToken(false);
    setShowApiKey(false);
    setShowSecretToken(false);
    setBaseUrl(meta.defaultBaseUrl);
    if (nextProvider === "on_premise") {
      setDeviceId("default");
    } else if (nextProvider === "meta" || nextProvider === "mobichat") {
      setDeviceId("");
    }
  };

  const handleConnectBuiltin = async (resetSession = false) => {
    setFeedback(null);
    setConnecting(true);
    try {
      const res = await fetch("/api/orders/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "connect", resetSession }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.error || "Gagal memulai koneksi WA Gateway Built-in.",
        });
      } else if (json.data?.builtinStatus) {
        setBuiltinStatus(json.data.builtinStatus);
        if (json.data.builtinStatus.status === "connected") {
          setFeedback({
            type: "success",
            text: "WhatsApp ACTIS sudah terhubung!",
          });
        }
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Terjadi kesalahan saat menginisialisasi sesi WhatsApp.",
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleRequestPairingCode = async () => {
    if (!pairingPhone.trim()) {
      setFeedback({
        type: "error",
        text: "Masukkan nomor WhatsApp yang akan ditautkan (contoh: 6281234567890).",
      });
      return;
    }
    setFeedback(null);
    setPairingBusy(true);
    try {
      const res = await fetch("/api/orders/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "pairing_code",
          phoneNumber: pairingPhone.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.error || "Gagal meminta Pairing Code WhatsApp.",
        });
      } else {
        if (json.data?.builtinStatus) setBuiltinStatus(json.data.builtinStatus);
        setFeedback({
          type: "success",
          text:
            json.message ||
            "Kode pairing berhasil dibuat. Masukkan di WhatsApp -> Perangkat Tertaut.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Gagal meminta Pairing Code ke server.",
      });
    } finally {
      setPairingBusy(false);
    }
  };

  const handleDisconnectBuiltin = async (logout: boolean) => {
    setFeedback(null);
    setDisconnecting(true);
    try {
      const res = await fetch("/api/orders/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disconnect", logout }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.error || "Gagal memutuskan koneksi WhatsApp.",
        });
      } else {
        if (json.data?.builtinStatus) setBuiltinStatus(json.data.builtinStatus);
        setFeedback({ type: "success", text: json.message });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Terjadi kesalahan saat memutuskan koneksi WhatsApp.",
      });
    } finally {
      setDisconnecting(false);
    }
  };

  const handleFetchGroups = async () => {
    setFeedback(null);
    setGroupSyncError(null);
    setFetchingGroups(true);
    try {
      const res = await fetch("/api/orders/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "fetch_groups",
          provider,
          onPremiseEngine,
          baseUrl,
          deviceId,
          apiKey,
          secretToken,
        }),
      });
      const json = await res.json();
      if (json.data?.builtinStatus) {
        setBuiltinStatus(json.data.builtinStatus);
      }
      if (!res.ok || !json.success) {
        const errText = json.error || "Gagal mengambil daftar grup WhatsApp.";
        setGroupSyncError(errText);
        setFeedback({
          type: "error",
          text: errText,
        });
      } else {
        const merged: WaGroupInfo[] = Array.isArray(json.data?.savedGroups)
          ? json.data.savedGroups
          : json.data?.groups || [];
        setSavedGroups(merged);
        setGroupSyncError(null);
        setFeedback({
          type: "success",
          text:
            json.message ||
            `Berhasil memuat ${merged.length} grup WhatsApp. Klik grup yang ingin Anda pilih sebagai tujuan blast.`,
        });
      }
    } catch {
      const errText = "Gagal mengambil daftar grup WhatsApp dari provider.";
      setGroupSyncError(errText);
      setFeedback({
        type: "error",
        text: errText,
      });
    } finally {
      setFetchingGroups(false);
    }
  };

  const handleToggleTarget = (group: { id: string; name: string }) => {
    setSelectedTargets((prev) => {
      const exists = prev.some((t) => t.id === group.id);
      if (exists) return prev.filter((t) => t.id !== group.id);
      return [...prev, { id: group.id, name: group.name || group.id }];
    });
  };

  const handleSelectAllFilteredGroups = () => {
    setSelectedTargets((prev) => {
      const map = new Map(prev.map((t) => [t.id, t]));
      for (const grp of filteredGroups) {
        map.set(grp.id, { id: grp.id, name: grp.name || grp.id });
      }
      return Array.from(map.values());
    });
  };

  const handleAddManualTarget = async () => {
    const rawInput = manualGroupId.trim();
    if (!rawInput) return;

    // Jika pengguna menempelkan link undangan grup WhatsApp (chat.whatsapp.com/...), resolve otomatis ke ID @g.us
    if (/chat\.whatsapp\.com\//i.test(rawInput)) {
      setFeedback(null);
      setFetchingGroups(true);
      try {
        const res = await fetch("/api/orders/whatsapp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "resolve_group",
            inviteLink: rawInput,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success || !json.data?.group) {
          setFeedback({
            type: "error",
            text:
              json.error ||
              "Gagal membaca link undangan grup WhatsApp tersebut.",
          });
          return;
        }
        const resolved: WaGroupInfo = json.data.group;
        if (Array.isArray(json.data.savedGroups)) {
          setSavedGroups(json.data.savedGroups);
        }
        setSelectedTargets((prev) =>
          prev.some((t) => t.id === resolved.id)
            ? prev
            : [...prev, { id: resolved.id, name: resolved.name || resolved.id }]
        );
        setManualGroupId("");
        setManualGroupName("");
        setFeedback({
          type: "success",
          text: json.message || `Grup "${resolved.name}" berhasil ditambahkan dan dipilih.`,
        });
      } catch {
        setFeedback({
          type: "error",
          text: "Terjadi kesalahan saat membaca link undangan grup WhatsApp.",
        });
      } finally {
        setFetchingGroups(false);
      }
      return;
    }

    const name = manualGroupName.trim() || rawInput;
    const nextItem: WaGroupInfo = {
      id: rawInput,
      name,
      source: "manual",
      addedAt: new Date().toISOString(),
    };
    setSavedGroups((prev) => {
      const filtered = prev.filter((g) => g.id !== rawInput);
      return [nextItem, ...filtered];
    });
    setSelectedTargets((prev) =>
      prev.some((t) => t.id === rawInput) ? prev : [...prev, { id: rawInput, name }]
    );
    setManualGroupId("");
    setManualGroupName("");
  };

  const handleRemoveSavedGroup = (groupId: string) => {
    setSavedGroups((prev) => prev.filter((g) => g.id !== groupId));
    setSelectedTargets((prev) => prev.filter((t) => t.id !== groupId));
  };

  const handleTest = async () => {
    setFeedback(null);
    setTesting(true);
    try {
      const res = await fetch("/api/orders/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test",
          ...(isAdmin
            ? {
                provider,
                onPremiseEngine,
                baseUrl,
                deviceId,
                apiKey,
                secretToken,
                templateName,
                templateLang,
              }
            : {}),
          targets: selectedTargets,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.error || "Gagal mengirim pesan tes WA Gateway.",
        });
      } else {
        if (Array.isArray(json.data?.logs)) setLogs(json.data.logs);
        setFeedback({
          type: "success",
          text: json.message || "Pesan tes berhasil dikirim ke WhatsApp!",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Koneksi gagal saat mengirim pesan tes WhatsApp.",
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      const res = await fetch("/api/orders/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          enabled,
          provider,
          onPremiseEngine,
          baseUrl,
          deviceId,
          apiKey,
          secretToken,
          templateName,
          templateLang,
          selectedTargets,
          savedGroups,
          notifyOnCreated,
          notifyOnStatusChange,
          notifyOnCompleted,
          includeSpecs,
          includeNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.error || "Gagal menyimpan pengaturan WA Gateway.",
        });
      } else {
        if (json.data?.config) applyPublicConfig(json.data.config);
        if (json.data?.builtinStatus) setBuiltinStatus(json.data.builtinStatus);
        setFeedback({
          type: "success",
          text: json.message || "Pengaturan WA Gateway berhasil disimpan.",
        });
        onSaved?.();
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Koneksi gagal saat menyimpan pengaturan WA Gateway.",
      });
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/60 dark:bg-emerald-950/30 shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  WA Gateway Antrean Layanan ISP
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    enabled
                      ? "bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700"
                  }`}
                >
                  {enabled ? "AKTIF" : "NONAKTIF"}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ACTIS Built-in Engine (QR/Pairing) &amp; Gateway Pihak Ke-3 • Kirim ke Grup Pilihan
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition"
            aria-label="Tutup modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="flex items-center gap-2 px-6 pt-3 pb-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("config")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTab === "config"
                ? "bg-emerald-600 text-white shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
            }`}
          >
            Konfigurasi Gateway &amp; Grup
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("logs")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTab === "logs"
                ? "bg-emerald-600 text-white shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Riwayat Kirim ({logs.length})
          </button>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-500 dark:text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin text-emerald-600 mb-2" />
            <span className="text-sm">Memuat konfigurasi WA Gateway...</span>
          </div>
        ) : activeTab === "logs" ? (
          <div className="p-6 space-y-3 overflow-y-auto flex-1">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                20 Pengiriman Terakhir WA Gateway Antrean
              </p>
              <button
                type="button"
                onClick={loadAll}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh Log
              </button>
            </div>
            {logs.length === 0 ? (
              <div className="py-12 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
                Belum ada riwayat pengiriman pesan WA Gateway.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {logs.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 bg-white dark:bg-slate-900 flex flex-wrap items-start justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            item.success
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                          }`}
                        >
                          {item.success ? "TERKIRIM" : "GAGAL"}
                        </span>
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {item.eventType}
                        </span>
                        {item.ticketNumber && (
                          <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                            {item.ticketNumber}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400">
                          via {getWaProviderMeta(item.provider).shortLabel}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">
                        Tujuan: <span className="font-semibold">{item.targetName}</span>{" "}
                        <span className="font-mono text-[11px] text-slate-400">
                          ({item.targetId})
                        </span>
                      </p>
                      {item.error && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400">
                          {item.error}
                        </p>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(item.timestamp).toLocaleString("id-ID", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <form
            onSubmit={handleSave}
            className="p-6 space-y-5 overflow-y-auto flex-1"
          >
            {!isAdmin && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Mode Lihat: Perubahan provider, kredensial API, dan penautan perangkat WhatsApp hanya dapat dilakukan oleh <b>Administrator</b>.
                </span>
              </div>
            )}

            {/* Enable Toggle */}
            <div className="flex items-center justify-between p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Aktifkan Notifikasi Otomatis WA Gateway Antrean
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Kirim notifikasi tiket Antrean Layanan ISP ke Grup WhatsApp yang dipilih
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                disabled={!isAdmin}
                onClick={() => setEnabled((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50 ${
                  enabled ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-700"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                    enabled ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {/* 1. Provider Selection */}
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                1. Pilih Engine / Provider WhatsApp Gateway
              </label>
              <select
                value={provider}
                disabled={!isAdmin}
                onChange={(e) =>
                  handleProviderChange(e.target.value as WaGatewayProvider)
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 outline-none disabled:opacity-60"
              >
                {WA_GATEWAY_PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>

              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900 text-xs">
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed flex-1">
                  {providerMeta.description}
                </p>
                <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                  {providerMeta.badge}
                </span>
              </div>
            </div>

            {/* 2. Provider-specific Connection / Credentials */}
            {provider === "actis_builtin" ? (
              <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-950/40 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <QrCode className="w-4 h-4 text-emerald-600" />
                      Koneksi WA Gateway Internal ACTIS
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Tautkan nomor WhatsApp khusus bot/NOC ACTIS melalui Scan QR atau Pairing Code.
                    </p>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                      builtinStatus?.status === "connected"
                        ? "bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-700"
                        : builtinStatus?.status === "qr_ready" ||
                          builtinStatus?.status === "pairing_ready"
                        ? "bg-amber-100 text-amber-700 border-amber-300 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-700"
                        : builtinStatus?.status === "connecting"
                        ? "bg-sky-100 text-sky-700 border-sky-300 dark:bg-sky-950 dark:text-sky-300 dark:border-sky-700"
                        : "bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                    }`}
                  >
                    {builtinStatus?.status === "connected"
                      ? "TERHUBUNG"
                      : builtinStatus?.status === "qr_ready"
                      ? "MENUNGGU SCAN QR"
                      : builtinStatus?.status === "pairing_ready"
                      ? "MENUNGGU KODE PAIRING"
                      : builtinStatus?.status === "connecting"
                      ? "MENGHUBUNGKAN..."
                      : "BELUM TERHUBUNG"}
                  </span>
                </div>

                {builtinStatus?.status === "connected" ? (
                  <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-bold text-emerald-900 dark:text-emerald-200">
                        {builtinStatus.connectedName || "ACTIS WhatsApp Gateway"}
                      </p>
                      <p className="font-mono text-emerald-700 dark:text-emerald-300">
                        +{builtinStatus.connectedPhone || "-"}
                      </p>
                      {builtinStatus.lastConnectedAt && (
                        <p className="text-[11px] text-emerald-600/80 dark:text-emerald-400/80">
                          Terhubung sejak:{" "}
                          {new Date(builtinStatus.lastConnectedAt).toLocaleString(
                            "id-ID"
                          )}
                        </p>
                      )}
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleDisconnectBuiltin(false)}
                          disabled={disconnecting}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 text-xs font-semibold"
                        >
                          <Unplug className="w-3.5 h-3.5" />
                          Putuskan
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDisconnectBuiltin(true)}
                          disabled={disconnecting}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 hover:bg-rose-100 text-xs font-semibold"
                        >
                          Logout Sesi
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {builtinStatus?.lastError && (
                      <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
                        {builtinStatus.lastError}
                      </p>
                    )}

                    {builtinStatus?.status === "qr_ready" &&
                      builtinStatus.qrDataUrl && (
                        <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                          <img
                            src={builtinStatus.qrDataUrl}
                            alt="QR Code WhatsApp ACTIS"
                            className="w-48 h-48 rounded-xl bg-white p-2 border border-slate-200 shadow-xs shrink-0"
                          />
                          <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal list-inside">
                            <li>Buka aplikasi <b>WhatsApp</b> di ponsel Anda.</li>
                            <li>Masuk ke menu <b>Perangkat Tertaut (Linked Devices)</b>.</li>
                            <li>Ketuk <b>Tautkan Perangkat</b> lalu arahkan kamera ke QR Code ini.</li>
                            <li>Setelah status menjadi <b>TERHUBUNG</b>, klik tombol <b>Ambil Daftar Grup WA</b> di bawah.</li>
                          </ol>
                        </div>
                      )}

                    {builtinStatus?.status === "pairing_ready" &&
                      builtinStatus.pairingCode && (
                        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-center space-y-1.5">
                          <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                            Masukkan Kode Pairing di WhatsApp (Perangkat Tertaut -&gt; Tautkan dengan Nomor Telepon):
                          </p>
                          <p className="text-2xl font-black font-mono tracking-widest text-amber-950 dark:text-amber-100">
                            {builtinStatus.pairingCode}
                          </p>
                        </div>
                      )}

                    {isAdmin && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleConnectBuiltin(false)}
                          disabled={connecting}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs disabled:opacity-50"
                        >
                          {connecting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <QrCode className="w-3.5 h-3.5" />
                          )}
                          {builtinStatus?.hasStoredCreds
                            ? "Sambungkan Sesi Tersimpan"
                            : "Tampilkan QR Code"}
                        </button>

                        {builtinStatus?.hasStoredCreds && (
                          <button
                            type="button"
                            onClick={() => handleConnectBuiltin(true)}
                            disabled={connecting}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold"
                          >
                            Scan QR Baru
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setShowPairingInput((v) => !v)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-semibold"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          Tautkan via Nomor HP
                        </button>
                      </div>
                    )}

                    {showPairingInput && isAdmin && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={pairingPhone}
                          onChange={(e) => setPairingPhone(e.target.value)}
                          placeholder="Nomor WA bot (contoh: 6281234567890)"
                          className="flex-1 min-w-[210px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={handleRequestPairingCode}
                          disabled={pairingBusy}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
                        >
                          {pairingBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <KeyRound className="w-3.5 h-3.5" />
                          )}
                          Minta Pairing Code
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  2. Kredensial &amp; Endpoint {providerMeta.shortLabel}
                </h4>

                {provider === "on_premise" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Tipe Engine On-Premise
                      </label>
                      <select
                        value={onPremiseEngine}
                        disabled={!isAdmin}
                        onChange={(e) =>
                          setOnPremiseEngine(e.target.value as OnPremiseEngine)
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                      >
                        <option value="waha">WAHA (WhatsApp HTTP API)</option>
                        <option value="gowa">GoWA (go-whatsapp-web-multidevice)</option>
                        <option value="custom">Custom HTTP JSON Webhook</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Nama Session / Instance
                      </label>
                      <input
                        type="text"
                        value={deviceId}
                        disabled={!isAdmin}
                        onChange={(e) => setDeviceId(e.target.value)}
                        placeholder="default"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                    </div>
                  </div>
                )}

                {(provider === "on_premise" ||
                  provider === "mobichat" ||
                  provider === "qontak" ||
                  provider === "meta" ||
                  provider === "watzap" ||
                  provider === "fonnte" ||
                  provider === "pushwa") && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        {provider === "fonnte"
                          ? "Token API Fonnte"
                          : provider === "watzap"
                          ? "API Key WatZap"
                          : provider === "pushwa"
                          ? "Token API PushWA"
                          : provider === "meta"
                          ? "Permanent Access Token (Meta)"
                          : provider === "qontak"
                          ? "Access Token Qontak (Bearer)"
                          : "API Key / Bearer Token"}
                      </label>
                      <div className="relative">
                        <input
                          type={showApiKey ? "text" : "password"}
                          value={apiKey}
                          disabled={!isAdmin}
                          onChange={(e) => setApiKey(e.target.value)}
                          placeholder={hasApiKey ? "••••••••••••" : "Masukkan API Key / Token"}
                          className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowApiKey((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        >
                          {showApiKey ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {(provider === "watzap" ||
                      provider === "qontak" ||
                      provider === "mobichat") && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          {provider === "watzap"
                            ? "Number Key WatZap"
                            : provider === "qontak"
                            ? "Channel Integration ID"
                            : "Secret Key (Opsional)"}
                        </label>
                        <div className="relative">
                          <input
                            type={showSecretToken ? "text" : "password"}
                            value={secretToken}
                            disabled={!isAdmin}
                            onChange={(e) => setSecretToken(e.target.value)}
                            placeholder={
                              hasSecretToken ? "••••••••••••" : "Masukkan key"
                            }
                            className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => setShowSecretToken((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          >
                            {showSecretToken ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    {(provider === "meta" || provider === "mobichat") && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          {provider === "meta"
                            ? "Phone Number ID (Meta)"
                            : "Device ID Mobichat (Opsional)"}
                        </label>
                        <input
                          type="text"
                          value={deviceId}
                          disabled={!isAdmin}
                          onChange={(e) => setDeviceId(e.target.value)}
                          placeholder={
                            provider === "meta"
                              ? "Contoh: 109876543210987"
                              : "Device ID"
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                        />
                      </div>
                    )}
                  </div>
                )}

                {(provider === "meta" || provider === "qontak") && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        {provider === "qontak"
                          ? "Message Template ID (Wajib)"
                          : "Template Name (Opsional untuk API Resmi)"}
                      </label>
                      <input
                        type="text"
                        value={templateName}
                        disabled={!isAdmin}
                        onChange={(e) => setTemplateName(e.target.value)}
                        placeholder={
                          provider === "qontak"
                            ? "UUID template Qontak"
                            : "Kosongkan untuk free-form text 24h"
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Kode Bahasa Template
                      </label>
                      <input
                        type="text"
                        value={templateLang}
                        disabled={!isAdmin}
                        onChange={(e) => setTemplateLang(e.target.value)}
                        placeholder="id"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {provider === "on_premise"
                      ? "Base URL Server On-Premise"
                      : "Endpoint URL (Default otomatis terisi)"}
                  </label>
                  <input
                    type="url"
                    value={baseUrl}
                    disabled={!isAdmin}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder={providerMeta.defaultBaseUrl || "https://..."}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                  />
                </div>
              </div>
            )}

            {/* 3. Pilih Grup WhatsApp Tujuan (Multi-Select Blast) */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-emerald-600" />
                    3. Pilih Grup WhatsApp Tujuan ({selectedTargets.length} Dipilih)
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Klik satu atau lebih grup di bawah ini untuk menerima blast pesan tiket Antrean Layanan ISP.
                  </p>
                </div>

                {providerMeta.supportsGroupFetch && isAdmin && (
                  <button
                    type="button"
                    onClick={handleFetchGroups}
                    disabled={fetchingGroups}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs disabled:opacity-50"
                  >
                    {fetchingGroups ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Ambil Daftar Grup WA
                  </button>
                )}
              </div>

              {provider === "actis_builtin" && (
                <div className="space-y-1.5">
                  {builtinStatus?.status !== "connected" && (
                    <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-800 dark:text-amber-200 flex items-center gap-2">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {builtinStatus?.status === "connecting"
                          ? "WA Built-in ACTIS sedang menyambungkan sesi — grup baru otomatis disinkronkan begitu terhubung."
                          : "WA Built-in ACTIS belum terhubung. Sambungkan sesi di bagian 2 atau klik Ambil Daftar Grup WA untuk sinkronisasi langsung."}
                      </span>
                    </div>
                  )}

                  {groupSyncError && (
                    <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/70 text-[11px] text-rose-700 dark:text-rose-200 flex items-center gap-2">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Sinkronisasi Grup: {groupSyncError}</span>
                    </div>
                  )}

                  {!groupSyncError &&
                    builtinStatus?.status === "connected" &&
                    builtinStatus.lastGroupSyncAt && (
                      <div className="px-3 py-1.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-800/50 text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Sinkron otomatis aktif ({savedGroups.length} grup tersimpan)
                        </span>
                        <span className="text-[10px] font-mono opacity-80">
                          Terakhir:{" "}
                          {new Date(
                            builtinStatus.lastGroupSyncAt
                          ).toLocaleTimeString("id-ID")}
                        </span>
                      </div>
                    )}
                </div>
              )}

              {/* Ringkasan Grup Terpilih */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Target Blast Terpilih ({selectedTargets.length} grup/tujuan):
                  </span>
                  {selectedTargets.length > 0 && isAdmin && (
                    <button
                      type="button"
                      onClick={() => setSelectedTargets([])}
                      className="text-[11px] font-semibold text-rose-600 hover:underline"
                    >
                      Kosongkan Pilihan
                    </button>
                  )}
                </div>

                {selectedTargets.length === 0 ? (
                  <p className="text-[11px] text-slate-400 italic">
                    Belum ada grup dipilih. Klik grup pada daftar di bawah untuk mulai memilih.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedTargets.map((target) => (
                      <span
                        key={target.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700 text-[11px] font-semibold"
                      >
                        <span className="truncate max-w-[200px]">
                          {target.name || target.id}
                        </span>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleToggleTarget(target)}
                            className="text-emerald-700 dark:text-emerald-300 hover:text-rose-600"
                            title="Hapus dari daftar tujuan blast"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Search & Multi-Select Group List */}
              {savedGroups.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={groupSearch}
                      onChange={(e) => setGroupSearch(e.target.value)}
                      placeholder={`Cari dari ${savedGroups.length} grup tersimpan...`}
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                    />
                    {isAdmin && filteredGroups.length > 0 && (
                      <button
                        type="button"
                        onClick={handleSelectAllFilteredGroups}
                        className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-100 shrink-0"
                      >
                        Pilih Semua ({filteredGroups.length})
                      </button>
                    )}
                  </div>

                  <div className="max-h-52 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredGroups.map((grp) => {
                      const isChecked = selectedTargets.some(
                        (t) => t.id === grp.id
                      );
                      return (
                        <div
                          key={grp.id}
                          className={`px-3 py-2.5 flex items-center justify-between gap-2 text-xs transition ${
                            isChecked
                              ? "bg-emerald-50/85 dark:bg-emerald-950/45"
                              : "bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                          }`}
                        >
                          <button
                            type="button"
                            disabled={!isAdmin}
                            onClick={() => handleToggleTarget(grp)}
                            className="flex-1 text-left min-w-0 cursor-pointer flex items-center gap-2.5"
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              readOnly
                              tabIndex={-1}
                              className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 pointer-events-none shrink-0 accent-emerald-600"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                  {grp.name}
                                </span>
                                {typeof grp.participantsCount === "number" && (
                                  <span className="text-[10px] text-slate-400 shrink-0">
                                    ({grp.participantsCount} anggota)
                                  </span>
                                )}
                              </div>
                              <p className="font-mono text-[10px] text-slate-400 truncate">
                                {grp.id}
                              </p>
                            </div>
                          </button>

                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSavedGroup(grp.id)}
                              className="p-1 text-slate-400 hover:text-rose-500 shrink-0"
                              title="Hapus dari daftar grup tersimpan"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Add manual group / target */}
              {isAdmin && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={manualGroupId}
                    onChange={(e) => setManualGroupId(e.target.value)}
                    placeholder="ID Grup (...@g.us), No. WA, atau Link Undangan (chat.whatsapp.com/...)"
                    className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={manualGroupName}
                    onChange={(e) => setManualGroupName(e.target.value)}
                    placeholder="Nama Grup (opsional)"
                    className="w-44 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddManualTarget}
                    disabled={!manualGroupId.trim()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-700 text-white text-xs font-semibold hover:bg-slate-700 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah &amp; Pilih
                  </button>
                </div>
              )}
            </div>

            {/* 4. Event Pemicu & Konten */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  4. Event Pemicu Antrean
                </p>
                <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyOnCreated}
                    disabled={!isAdmin}
                    onChange={(e) => setNotifyOnCreated(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-600"
                  />
                  <span>
                    <b>Tiket Baru Masuk Antrean</b> (Aktivasi, Upgrade, Downgrade, Isolir, Terminate)
                  </span>
                </label>
                <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyOnStatusChange}
                    disabled={!isAdmin}
                    onChange={(e) => setNotifyOnStatusChange(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-600"
                  />
                  <span>
                    <b>Perubahan Status &amp; Pembatalan</b> (In Progress, Pending, Cancelled)
                  </span>
                </label>
                <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyOnCompleted}
                    disabled={!isAdmin}
                    onChange={(e) => setNotifyOnCompleted(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-600"
                  />
                  <span>
                    <b>Tiket Selesai (Completed)</b>
                  </span>
                </label>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  5. Format Detail Pesan
                </p>
                <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSpecs}
                    disabled={!isAdmin}
                    onChange={(e) => setIncludeSpecs(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-600"
                  />
                  <span>
                    Sertakan detail teknis (BW/Layanan, IP, VLAN, Server, Infra, Rack/OTB 3D)
                  </span>
                </label>
                <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeNotes}
                    disabled={!isAdmin}
                    onChange={(e) => setIncludeNotes(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-600"
                  />
                  <span>
                    Sertakan catatan progres NOC &amp; jumlah lampiran uji
                  </span>
                </label>
              </div>
            </div>

            {feedback && (
              <div
                className={`flex items-start gap-2.5 p-3.5 rounded-xl text-xs border ${
                  feedback.type === "success"
                    ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
                    : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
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

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={handleTest}
                disabled={testing || saving || selectedTargets.length === 0}
                className="inline-flex items-center px-3.5 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-bold transition disabled:opacity-50"
              >
                {testing ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5 mr-1.5" />
                )}
                Kirim Pesan Tes ({selectedTargets.length} Grup)
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition"
                >
                  Tutup
                </button>
                {isAdmin && (
                  <button
                    type="submit"
                    disabled={saving || testing}
                    className="inline-flex items-center px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-50"
                  >
                    {saving && (
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    )}
                    Simpan Pengaturan
                  </button>
                )}
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
