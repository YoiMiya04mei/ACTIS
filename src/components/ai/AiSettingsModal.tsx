"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  X,
  KeyRound,
  Save,
  Zap,
  ShieldAlert,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  Trash2,
  Sparkles,
} from "lucide-react";
import type {
  AiExecutionPolicy,
  AiProviderType,
  SafeAiSettings,
} from "@/lib/aiSettingsStore";

interface PresetEntry {
  label: string;
  defaultModel: string;
  defaultBaseUrl: string;
  requiresApiKey: boolean;
  modelSuggestions: Array<{ id: string; label: string }>;
}

interface AiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: SafeAiSettings | null;
  presets: Record<AiProviderType, PresetEntry> | null;
  loadError?: string | null;
  onSaved: (next: SafeAiSettings) => void;
}

async function parseJsonSafe(res: Response): Promise<any> {
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    return res.json();
  }
  const text = await res.text().catch(() => "");
  if (text.trim().startsWith("<")) {
    const title = text.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim();
    throw new Error(
      `Server mengembalikan halaman error HTML (HTTP ${res.status}${
        title ? `: ${title}` : ""
      }). Cek log container ACTIS atau pastikan build terbaru sudah terpasang.`
    );
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(text.slice(0, 220) || `HTTP ${res.status} respons tidak valid.`);
  }
}

export const AiSettingsModal: React.FC<AiSettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  presets,
  loadError,
  onSaved,
}) => {
  const [provider, setProvider] = useState<AiProviderType>("gemini");
  const [enabled, setEnabled] = useState(true);
  const [model, setModel] = useState("gemini-helium");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [clearApiKey, setClearApiKey] = useState(false);
  const [executionPolicy, setExecutionPolicy] =
    useState<AiExecutionPolicy>("approval_for_config");
  const [customSystemNotes, setCustomSystemNotes] = useState("");

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const prevOpenRef = useRef(false);
  const initializedFromSettingsRef = useRef(false);

  useEffect(() => {
    const justOpened = isOpen && !prevOpenRef.current;
    prevOpenRef.current = isOpen;
    if (!isOpen) {
      initializedFromSettingsRef.current = false;
      return;
    }
    if (!settings) return;
    // Sync form fields only on modal open (or initial load while still empty), so background polling never wipes in-progress edits
    if (justOpened || !initializedFromSettingsRef.current) {
      initializedFromSettingsRef.current = true;
      setProvider(settings.provider);
      setEnabled(settings.enabled);
      setModel(settings.model);
      setBaseUrl(settings.baseUrl || "");
      setApiKeyInput("");
      setShowApiKey(false);
      setClearApiKey(false);
      setExecutionPolicy(settings.executionPolicy);
      setCustomSystemNotes(settings.customSystemNotes || "");
      setStatusNotice(null);
    }
  }, [isOpen, settings]);

  if (!isOpen) return null;

  const activePreset = presets?.[provider];

  const handleProviderChange = (nextProvider: AiProviderType) => {
    setProvider(nextProvider);
    const p = presets?.[nextProvider];
    if (p) {
      setModel(p.defaultModel);
      setBaseUrl(p.defaultBaseUrl);
    }
    setStatusNotice(null);
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setStatusNotice(null);
    try {
      const res = await fetch("/api/ai/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test_connection",
          provider,
          model,
          baseUrl,
          apiKey: apiKeyInput.trim() || undefined,
        }),
      });
      const json = await parseJsonSafe(res);
      if (!res.ok || !json.success) {
        throw new Error(json?.error || "Tes koneksi gagal.");
      }
      setStatusNotice({
        type: "success",
        text: `${json.message} Respons model: "${json.data?.reply || "OK"}"`,
      });
    } catch (err: unknown) {
      setStatusNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal mengetes koneksi AI.",
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusNotice(null);
    try {
      const res = await fetch("/api/ai/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          enabled,
          model,
          baseUrl,
          apiKey: apiKeyInput.trim() || undefined,
          clearApiKey,
          executionPolicy,
          customSystemNotes,
        }),
      });
      const json = await parseJsonSafe(res);
      if (!res.ok || !json.success) {
        throw new Error(json?.error || "Gagal menyimpan pengaturan.");
      }
      onSaved(json.settings);
      setApiKeyInput("");
      setClearApiKey(false);
      setStatusNotice({
        type: "success",
        text: "Pengaturan ACTIS AI berhasil disimpan dan terenkripsi.",
      });
    } catch (err: unknown) {
      setStatusNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menyimpan pengaturan AI.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-violet-700 via-indigo-700 to-blue-700 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold">
                Pengaturan ACTIS AI Assistant
              </h3>
              <p className="text-[11px] text-indigo-100">
                Konfigurasi provider LLM, model, API key terenkripsi & kebijakan eksekusi SSH
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-indigo-100 hover:text-white hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className="p-5 space-y-4 overflow-y-auto text-xs flex-1">
          {loadError && !statusNotice && (
            <div className="p-3 rounded-xl border bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{loadError}</span>
            </div>
          )}

          {statusNotice && (
            <div
              className={`p-3 rounded-xl border flex items-start gap-2 ${
                statusNotice.type === "success"
                  ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
                  : "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
              }`}
            >
              {statusNotice.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              )}
              <span>{statusNotice.text}</span>
            </div>
          )}

          {/* Enable Toggle */}
          <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 cursor-pointer">
            <div>
              <p className="font-bold text-slate-900 dark:text-slate-100">
                Aktifkan Fitur ACTIS AI (Khusus Administrator)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Nonaktifkan sementara jika ingin memutus seluruh panggilan API AI.
              </p>
            </div>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 accent-indigo-600 cursor-pointer"
            />
          </label>

          {/* Provider Selection */}
          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700 dark:text-slate-300">
              Provider AI
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  "gemini",
                  "openai",
                  "openai_compatible",
                  "anthropic",
                ] as AiProviderType[]
              ).map((pKey) => {
                const label = presets?.[pKey]?.label || pKey;
                const active = provider === pKey;
                return (
                  <button
                    key={pKey}
                    type="button"
                    onClick={() => handleProviderChange(pKey)}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      active
                        ? "bg-indigo-50 dark:bg-indigo-950/60 border-indigo-500 text-indigo-900 dark:text-indigo-200 font-bold ring-2 ring-indigo-500/20"
                        : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/80"
                    }`}
                  >
                    <div className="truncate">{label}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Model ID + Suggestions */}
          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700 dark:text-slate-300">
              Nama Model
            </label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={activePreset?.defaultModel || "gemini-helium"}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono text-xs focus:ring-2 focus:ring-indigo-500 outline-none"
              required
            />
            {activePreset?.modelSuggestions && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {activePreset.modelSuggestions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setModel(s.id)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer transition ${
                      model === s.id
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700"
                    }`}
                    title={s.label}
                  >
                    {s.id}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Base URL (for OpenAI-compatible / optional proxy) */}
          {(provider === "openai_compatible" ||
            provider === "openai" ||
            provider === "anthropic") && (
            <div className="space-y-1.5">
              <label className="block font-bold text-slate-700 dark:text-slate-300">
                Base URL Endpoint
              </label>
              <input
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={activePreset?.defaultBaseUrl || "https://api.openai.com/v1"}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono text-xs focus:ring-2 focus:ring-indigo-500 outline-none"
              />
              {provider === "openai_compatible" && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {[
                    { name: "Groq", url: "https://api.groq.com/openai/v1", mdl: "llama-3.3-70b-versatile" },
                    { name: "DeepSeek", url: "https://api.deepseek.com/v1", mdl: "deepseek-chat" },
                    { name: "OpenRouter", url: "https://openrouter.ai/api/v1", mdl: "openai/gpt-4o-mini" },
                    { name: "Ollama Lokal", url: "http://127.0.0.1:11434/v1", mdl: "qwen2.5-coder:14b" },
                  ].map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => {
                        setBaseUrl(item.url);
                        setModel(item.mdl);
                      }}
                      className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 cursor-pointer"
                    >
                      Preset: {item.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* API Key Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
                <span>API Key (Terenkripsi AES-256-GCM)</span>
              </label>
              {settings?.hasStoredApiKey && !clearApiKey && (
                <button
                  type="button"
                  onClick={() => {
                    setClearApiKey(true);
                    setApiKeyInput("");
                  }}
                  className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Hapus Key Tersimpan
                </button>
              )}
            </div>

            <div className="relative">
              <input
                type={showApiKey ? "text" : "password"}
                value={apiKeyInput}
                onChange={(e) => {
                  setApiKeyInput(e.target.value);
                  if (clearApiKey) setClearApiKey(false);
                }}
                placeholder={
                  clearApiKey
                    ? "Key tersimpan akan dihapus saat Disimpan..."
                    : settings?.hasEffectiveApiKey
                    ? `Tersimpan: ${settings.apiKeyMasked} (kosongkan jika tidak mengubah)`
                    : provider === "openai_compatible"
                    ? "Opsional untuk Ollama lokal / isi key untuk Groq/OpenRouter"
                    : "Masukkan API Key baru..."
                }
                className="w-full pl-3 pr-9 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono text-xs focus:ring-2 focus:ring-indigo-500 outline-none"
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowApiKey((v) => !v)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Execution Safety Policy */}
          <div className="space-y-1.5">
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
              <span>Kebijakan Keamanan Eksekusi Perangkat Network</span>
            </label>
            <select
              value={executionPolicy}
              onChange={(e) => setExecutionPolicy(e.target.value as AiExecutionPolicy)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs font-semibold focus:ring-2 focus:ring-indigo-500 outline-none cursor-pointer"
            >
              <option value="approval_for_config">
                Aman (Rekomendasi) — Diagnostik langsung jalan; Ubah Konfigurasi &amp; Kritis butuh klik Konfirmasi Admin
              </option>
              <option value="read_only_only">
                Ketat (Read-Only) — Hanya eksekusi show / display / print / ping via SSH
              </option>
              <option value="allow_all_with_confirm_critical">
                Ubah Config Langsung — Diagnostik &amp; ubah config lewat chat AI otomatis jalan (Reboot/Reset tetap konfirmasi)
              </option>
            </select>
          </div>

          {/* Custom Notes */}
          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700 dark:text-slate-300">
              Catatan Topologi / Instruksi Tambahan AI (Opsional)
            </label>
            <textarea
              rows={3}
              value={customSystemNotes}
              onChange={(e) => setCustomSystemNotes(e.target.value)}
              placeholder="Contoh: Core BGP utama bernama CCR-CORE-JKT, hindari ubah VLAN 100 uplink, selalu gunakan AS 13xxxx saat membuat contoh BGP."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>

          {/* Shared Centralized Sync Info */}
          <div className="px-3 py-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-[11px] text-emerald-800 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Terpusat:</strong> Provider, API Key, model, dan kebijakan eksekusi dipakai bersama di semua akun Administrator &amp; browser.
            </span>
            {settings?.updatedBy && (
              <span className="text-[10px] opacity-80">
                Terakhir diubah oleh <strong>{settings.updatedBy}</strong>
              </span>
            )}
          </div>

          {/* Footer Buttons */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing || saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold border border-slate-300 dark:border-slate-700 cursor-pointer disabled:opacity-50"
            >
              {testing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
              ) : (
                <Zap className="w-3.5 h-3.5 text-amber-500" />
              )}
              <span>Tes Koneksi AI</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={saving || testing}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs cursor-pointer disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Simpan Pengaturan</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
