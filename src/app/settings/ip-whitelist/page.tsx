"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ShieldAlert,
  ShieldCheck,
  Plus,
  Trash2,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Lock,
  ArrowLeft,
  Network,
  ListPlus,
  Search,
  History,
  Info,
  Power,
  Globe,
} from "lucide-react";
import { useCurrentUser } from "@/context/UserContext";
import { resolveDefaultLandingHref } from "@/lib/accessLevels";
import {
  DEFAULT_LOGIN_IP_WHITELIST_CONFIG,
  evaluateIpAgainstWhitelist,
  normalizeClientIp,
  parseBulkWhitelistInput,
  validateAndNormalizeWhitelistRule,
  type IpWhitelistEntry,
  type LoginIpWhitelistConfig,
} from "@/lib/ipWhitelistUtils";
import { formatCreationTimestamp } from "@/utils/dateFormatter";
import type { AppActivityLogItem } from "@/types/activityLog";

const RULE_KIND_LABELS: Record<string, string> = {
  ipv4: "IPv4 Tunggal",
  ipv4_cidr: "CIDR IPv4",
  ipv4_range: "Rentang IPv4",
  ipv6: "IPv6 Tunggal",
  ipv6_cidr: "CIDR IPv6",
};

export default function IpWhitelistSettingsPage() {
  const { currentUser, allowedMenus } = useCurrentUser();
  const isAdmin = currentUser?.role === "admin";
  const fallbackHref = resolveDefaultLandingHref(allowedMenus);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [savedConfig, setSavedConfig] = useState<LoginIpWhitelistConfig>(
    DEFAULT_LOGIN_IP_WHITELIST_CONFIG
  );
  const [enabled, setEnabled] = useState(false);
  const [bypassAdmin, setBypassAdmin] = useState(false);
  const [applyToRequestBarang, setApplyToRequestBarang] = useState(false);
  const [entries, setEntries] = useState<IpWhitelistEntry[]>([]);

  const [currentClientIp, setCurrentClientIp] = useState<string | null>(null);
  const [detectedSource, setDetectedSource] = useState<string>("none");
  const [emergencyBypassActive, setEmergencyBypassActive] = useState(false);
  const [blockedAttempts, setBlockedAttempts] = useState<AppActivityLogItem[]>([]);

  // Add entry form state
  const [newIpInput, setNewIpInput] = useState("");
  const [newLabelInput, setNewLabelInput] = useState("");
  const [entryFilterQuery, setEntryFilterQuery] = useState("");

  // Bulk import drawer
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [bulkText, setBulkText] = useState("");

  // IP Test simulator
  const [simulatorIp, setSimulatorIp] = useState("");

  // Confirm self lockout modal/checkbox if admin's detected IP is missing
  const [confirmSelfLockout, setConfirmSelfLockout] = useState(false);

  const [notice, setNotice] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);

  const applyConfigState = useCallback((cfg: LoginIpWhitelistConfig) => {
    setSavedConfig(cfg);
    setEnabled(Boolean(cfg.enabled));
    setBypassAdmin(Boolean(cfg.bypassAdmin));
    setApplyToRequestBarang(Boolean(cfg.applyToRequestBarang));
    setEntries(Array.isArray(cfg.entries) ? cfg.entries : []);
  }, []);

  const fetchSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/settings/ip-whitelist", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        if (res.status !== 403 && res.status !== 401) {
          throw new Error(json.error || "Gagal memuat konfigurasi Whitelist IP.");
        }
        return;
      }
      applyConfigState(json.config);
      setCurrentClientIp(json.currentClientIp || null);
      setDetectedSource(json.detectedSource || "none");
      setEmergencyBypassActive(Boolean(json.emergencyBypassActive));
      setBlockedAttempts(json.blockedAttempts || []);
      if (json.currentClientIp) {
        setSimulatorIp((prev) => prev || json.currentClientIp);
      }
    } catch (err: any) {
      setNotice({
        type: "error",
        message: err?.message || "Gagal memuat pengaturan Whitelist IP.",
      });
    } finally {
      setLoading(false);
    }
  }, [applyConfigState]);

  useEffect(() => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    fetchSettings();
  }, [isAdmin, fetchSettings]);

  const draftCurrentIpEval = useMemo(
    () =>
      evaluateIpAgainstWhitelist(currentClientIp, {
        enabled: true,
        entries,
      }),
    [currentClientIp, entries]
  );

  const simulatorEval = useMemo(() => {
    if (!simulatorIp.trim()) return null;
    return evaluateIpAgainstWhitelist(simulatorIp, { enabled: true, entries });
  }, [simulatorIp, entries]);

  const newIpValidation = useMemo(() => {
    if (!newIpInput.trim()) return null;
    return validateAndNormalizeWhitelistRule(newIpInput);
  }, [newIpInput]);

  const hasUnsavedChanges = useMemo(() => {
    return (
      enabled !== savedConfig.enabled ||
      bypassAdmin !== savedConfig.bypassAdmin ||
      applyToRequestBarang !== savedConfig.applyToRequestBarang ||
      JSON.stringify(entries) !== JSON.stringify(savedConfig.entries)
    );
  }, [enabled, bypassAdmin, applyToRequestBarang, entries, savedConfig]);

  const activeEntriesCount = useMemo(
    () => entries.filter((e) => e.enabled).length,
    [entries]
  );

  const visibleEntries = useMemo(() => {
    const q = entryFilterQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.cidrOrIp.toLowerCase().includes(q) ||
        e.label.toLowerCase().includes(q)
    );
  }, [entries, entryFilterQuery]);

  const handleAddSingleEntry = (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);

    const check = validateAndNormalizeWhitelistRule(newIpInput);
    if (!check.valid) {
      setNotice({ type: "error", message: check.error });
      return;
    }

    const exists = entries.some(
      (item) => item.cidrOrIp.toLowerCase() === check.normalized.toLowerCase()
    );
    if (exists) {
      setNotice({
        type: "info",
        message: `Alamat ${check.normalized} sudah ada dalam daftar whitelist.`,
      });
      return;
    }

    const item: IpWhitelistEntry = {
      id: `ip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      cidrOrIp: check.normalized,
      label: newLabelInput.trim().slice(0, 80) || "IP Diizinkan",
      enabled: true,
      createdAt: new Date().toISOString(),
      createdBy: currentUser?.nama || "Administrator",
    };

    setEntries((prev) => [item, ...prev]);
    setNewIpInput("");
    setNewLabelInput("");
    setNotice({
      type: "info",
      message: `${item.cidrOrIp} ditambahkan ke draft. Klik "Simpan Konfigurasi" untuk menerapkan.`,
    });
  };

  const handleQuickAddIp = (ipStr: string, defaultLabel: string) => {
    setNotice(null);
    const check = validateAndNormalizeWhitelistRule(ipStr);
    if (!check.valid) {
      setNotice({ type: "error", message: check.error });
      return;
    }

    const existing = entries.find(
      (item) => item.cidrOrIp.toLowerCase() === check.normalized.toLowerCase()
    );
    if (existing) {
      if (!existing.enabled) {
        setEntries((prev) =>
          prev.map((item) =>
            item.id === existing.id ? { ...item, enabled: true } : item
          )
        );
        setNotice({
          type: "info",
          message: `Aturan ${check.normalized} diaktifkan kembali. Jangan lupa klik "Simpan Konfigurasi".`,
        });
      } else {
        setNotice({
          type: "info",
          message: `IP ${check.normalized} sudah terdaftar dan aktif di whitelist.`,
        });
      }
      return;
    }

    setEntries((prev) => [
      {
        id: `ip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        cidrOrIp: check.normalized,
        label: defaultLabel,
        enabled: true,
        createdAt: new Date().toISOString(),
        createdBy: currentUser?.nama || "Administrator",
      },
      ...prev,
    ]);
    setNotice({
      type: "info",
      message: `IP ${check.normalized} (${defaultLabel}) ditambahkan. Klik "Simpan Konfigurasi" agar aktif.`,
    });
  };

  const handleBulkImportApply = () => {
    setNotice(null);
    const parsed = parseBulkWhitelistInput(bulkText);
    if (parsed.validEntries.length === 0) {
      setNotice({
        type: "error",
        message:
          parsed.invalidTokens[0]?.error ||
          "Tidak ditemukan IP/CIDR yang valid pada teks import.",
      });
      return;
    }

    const existingSet = new Set(entries.map((e) => e.cidrOrIp.toLowerCase()));
    const appended: IpWhitelistEntry[] = [];
    for (const v of parsed.validEntries) {
      if (existingSet.has(v.cidrOrIp.toLowerCase())) continue;
      existingSet.add(v.cidrOrIp.toLowerCase());
      appended.push({
        id: `ip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        cidrOrIp: v.cidrOrIp,
        label: v.label,
        enabled: true,
        createdAt: new Date().toISOString(),
        createdBy: currentUser?.nama || "Administrator",
      });
    }

    setEntries((prev) => [...appended, ...prev]);
    setBulkText("");
    setShowBulkImport(false);
    const skippedInvalid =
      parsed.invalidTokens.length > 0
        ? ` (${parsed.invalidTokens.length} baris tidak valid dilewati)`
        : "";
    setNotice({
      type: "info",
      message: `${appended.length} aturan IP baru berhasil ditambahkan${skippedInvalid}. Klik "Simpan Konfigurasi" untuk menyimpan.`,
    });
  };

  const handleSaveConfig = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/settings/ip-whitelist", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          bypassAdmin,
          applyToRequestBarang,
          entries,
          confirmSelfLockout,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal menyimpan Whitelist IP.");
      }

      applyConfigState(json.config);
      setConfirmSelfLockout(false);
      setNotice({ type: "success", message: json.message });
    } catch (err: any) {
      setNotice({ type: "error", message: err?.message || "Gagal menyimpan Whitelist IP." });
    } finally {
      setSaving(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto my-12 p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Akses Khusus Administrator
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Pengaturan <strong>Whitelist IP Login</strong> hanya dapat dikelola oleh Administrator.
        </p>
        {fallbackHref && (
          <Link
            href={fallbackHref}
            className="inline-flex items-center px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
            Kembali ke Menu Utama
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shadow-sm shrink-0 text-white ${
              enabled ? "bg-rose-600" : "bg-slate-600"
            }`}
          >
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                Whitelist IP Login
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                  enabled
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                    : "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                }`}
              >
                {enabled
                  ? `Filter Aktif (${activeEntriesCount} Aturan IP)`
                  : "Filter Nonaktif (Semua IP Boleh Login)"}
              </span>
              {hasUnsavedChanges && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800">
                  Belum Disimpan
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              Batasi agar proses login ACTIS hanya dapat dilakukan dari alamat IP publik, IP lokal kantor, subnet CIDR, atau rentang IP yang terdaftar.
            </p>
            {savedConfig.updatedAt && (
              <p className="text-[11px] text-slate-400 mt-1">
                Terakhir disimpan oleh{" "}
                <strong className="text-slate-600 dark:text-slate-300">
                  {savedConfig.updatedBy || "Administrator"}
                </strong>{" "}
                pada {formatCreationTimestamp(savedConfig.updatedAt)}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={fetchSettings}
            disabled={loading}
            className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Muat Ulang</span>
          </button>

          <Link
            href="/logs"
            className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <History className="w-3.5 h-3.5 text-amber-500" />
            <span>Log Aplikasi</span>
          </Link>

          <button
            type="button"
            onClick={handleSaveConfig}
            disabled={saving || loading}
            className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            {saving ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>{saving ? "Menyimpan..." : "Simpan Konfigurasi"}</span>
          </button>
        </div>
      </div>

      {/* Emergency Bypass Alert from Env */}
      {emergencyBypassActive && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 p-4 text-xs text-amber-900 dark:text-amber-200 flex items-start space-x-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>Mode Darurat Aktif (`DISABLE_IP_WHITELIST=true`):</strong> Filter Whitelist IP sedang dilewati sementara di level environment server. Hapus atau ubah menjadi <code>false</code> saat pemeliharaan selesai.
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {notice && (
        <div
          className={`rounded-2xl border p-4 text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
            notice.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
              : notice.type === "error"
                ? "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
                : "bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200"
          }`}
        >
          <div className="flex items-center space-x-2">
            {notice.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : notice.type === "error" ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <Info className="w-4 h-4 shrink-0" />
            )}
            <span>{notice.message}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="text-xs underline">
            Tutup
          </button>
        </div>
      )}

      {/* Current Client IP Detection Banner */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Globe className="w-4 h-4 text-blue-600" />
            <span className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Deteksi Alamat IP Anda Saat Ini
            </span>
            {currentClientIp ? (
              <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-xs font-black text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700">
                {currentClientIp}
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-xs font-bold text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                Tidak Terdeteksi (Header Proxy Kosong)
              </span>
            )}
            <span className="text-[11px] text-slate-400 font-mono">
              (sumber: {detectedSource})
            </span>
          </div>

          {currentClientIp ? (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {draftCurrentIpEval.allowed ? (
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  ✓ IP Anda saat ini termasuk dalam daftar aturan aktif ({draftCurrentIpEval.matchedRule?.cidrOrIp}).
                </span>
              ) : (
                <span className="text-amber-700 dark:text-amber-400 font-semibold">
                  ⚠ IP Anda saat ini belum masuk whitelist aktif. Tambahkan IP ini sebelum mengaktifkan filter agar akun Anda tidak terkunci.
                </span>
              )}
            </p>
          ) : (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              Server tidak menerima header <code>X-Forwarded-For</code>, <code>X-Real-IP</code>, atau <code>CF-Connecting-IP</code>. Jika aplikasi berada di balik Nginx / Cloudflare / Caddy, pastikan proxy meneruskan IP klien asli.
            </p>
          )}
        </div>

        {currentClientIp && !draftCurrentIpEval.allowed && (
          <button
            type="button"
            onClick={() => handleQuickAddIp(currentClientIp, "IP Admin Saat Ini")}
            className="shrink-0 inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Tambahkan IP Saya ({currentClientIp})</span>
          </button>
        )}
      </div>

      {/* Policy Switches & IP Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              Kebijakan Filter Login
            </h2>
          </div>

          <div className="space-y-3">
            <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Aktifkan Filter Whitelist IP saat Login
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Jika aktif, hanya percobaan login dan auto-login Remember Me dari alamat IP/CIDR aktif di bawah yang diizinkan masuk ke ACTIS.
                </p>
              </div>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
              />
            </label>

            <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Kecualikan Akun Administrator (Admin Bypass)
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Jika dicentang, akun <strong>Administrator</strong> tetap dapat login dari IP mana pun (setelah verifikasi email &amp; password), sementara role lain tetap difilter Whitelist IP.
                </p>
              </div>
              <input
                type="checkbox"
                checked={bypassAdmin}
                onChange={(e) => setBypassAdmin(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>

            <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Terapkan Juga pada Login Portal /request-barang
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Biarkan nonaktif jika teknisi lapangan mengakses portal Request Barang dari jaringan seluler/luar kantor.
                </p>
              </div>
              <input
                type="checkbox"
                checked={applyToRequestBarang}
                onChange={(e) => setApplyToRequestBarang(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>

            {enabled && !bypassAdmin && !draftCurrentIpEval.allowed && (
              <label className="flex items-start space-x-2.5 p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmSelfLockout}
                  onChange={(e) => setConfirmSelfLockout(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400 text-amber-600"
                />
                <span>
                  Saya mengerti IP saya saat ini tidak masuk daftar dan tetap ingin memaksa menyimpan konfigurasi ini.
                </span>
              </label>
            )}
          </div>
        </div>

        {/* IP Test Simulator */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <div className="flex items-center space-x-2">
            <Network className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              Simulator Uji Akses IP
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Uji alamat IP tertentu untuk memastikan apakah akan diizinkan atau ditolak oleh daftar aturan saat ini.
          </p>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Masukkan IP Uji
            </label>
            <input
              type="text"
              value={simulatorIp}
              onChange={(e) => setSimulatorIp(e.target.value)}
              placeholder="Contoh: 103.155.196.63 atau 2001:db8::1"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {simulatorEval && (
            <div
              className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                simulatorEval.allowed
                  ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
                  : "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
              }`}
            >
              <div className="font-black">
                Hasil Simulasi:{" "}
                {simulatorEval.allowed ? "✓ DIIZINKAN LOGIN" : "✕ DITOLAK LOGIN"}
              </div>
              <div className="text-[11px]">{simulatorEval.reason}</div>
            </div>
          )}

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
            <div className="font-bold text-slate-700 dark:text-slate-200">
              Format yang Didukung:
            </div>
            <ul className="list-disc pl-4 space-y-0.5 font-mono">
              <li>IP Tunggal: 103.155.196.63</li>
              <li>Subnet CIDR: 103.155.196.0/24</li>
              <li>Rentang IP: 103.155.196.10-103.155.196.50</li>
              <li>IPv6 / CIDR: 2001:db8::/32 atau ::1</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Add & List Whitelisted IPs */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              Daftar IP / CIDR yang Diizinkan Login ({entries.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tambahkan beberapa IP kantor, IP VPN NOC, atau blok subnet agar hanya jaringan tepercaya yang bisa masuk.
            </p>
          </div>
          <div className="flex items-center space-x-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={entryFilterQuery}
                onChange={(e) => setEntryFilterQuery(e.target.value)}
                placeholder="Cari IP / keterangan..."
                className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowBulkImport((v) => !v)}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ListPlus className="w-3.5 h-3.5 text-indigo-600" />
              <span>Import Banyak IP</span>
            </button>
          </div>
        </div>

        {/* Single Add Form */}
        <form
          onSubmit={handleAddSingleEntry}
          className="px-6 py-4 bg-slate-50/70 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 items-start"
        >
          <div className="md:col-span-5">
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Alamat IP / CIDR / Rentang IP *
            </label>
            <input
              type="text"
              value={newIpInput}
              onChange={(e) => setNewIpInput(e.target.value)}
              placeholder="Misal: 103.155.196.63 atau 103.155.196.0/24"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
            />
            {newIpValidation && (
              <p
                className={`text-[11px] mt-1 ${
                  newIpValidation.valid ? "text-emerald-600" : "text-rose-600"
                }`}
              >
                {newIpValidation.valid
                  ? `Format valid: ${RULE_KIND_LABELS[newIpValidation.kind]} (${newIpValidation.normalized})`
                  : newIpValidation.error}
              </p>
            )}
          </div>

          <div className="md:col-span-5">
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Keterangan / Nama Lokasi
            </label>
            <input
              type="text"
              value={newLabelInput}
              onChange={(e) => setNewLabelInput(e.target.value)}
              placeholder="Contoh: Kantor Sukabumi / VPN WireGuard NOC"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="md:col-span-2 md:pt-5">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center space-x-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah IP</span>
            </button>
          </div>
        </form>

        {/* Optional Bulk Import Box */}
        {showBulkImport && (
          <div className="px-6 py-4 bg-indigo-50/50 dark:bg-indigo-950/20 border-b border-indigo-100 dark:border-indigo-900/50 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Tempel Beberapa IP / CIDR Sekaligus (pisahkan baris baru atau koma, opsional{" "}
                <code>| Label</code>)
              </span>
              <button
                type="button"
                onClick={() => setShowBulkImport(false)}
                className="text-xs text-slate-500 hover:underline"
              >
                Tutup
              </button>
            </div>
            <textarea
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={"103.155.196.63 | Kantor Utama\n103.97.140.0/24 | Subnet NOC\n10.10.10.1-10.10.10.20 | VPN L2TP"}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white outline-none"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleBulkImportApply}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
              >
                Masukkan ke Daftar
              </button>
            </div>
          </div>
        )}

        {/* Table of Whitelisted IPs */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/40">
                <th className="py-3 px-6">Status</th>
                <th className="py-3 px-4">IP / CIDR / Rentang</th>
                <th className="py-3 px-4">Tipe</th>
                <th className="py-3 px-4">Keterangan / Label</th>
                <th className="py-3 px-4">Ditambahkan</th>
                <th className="py-3 px-6 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {visibleEntries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    {entries.length === 0
                      ? "Belum ada alamat IP yang ditambahkan ke whitelist."
                      : "Tidak ada aturan IP yang cocok dengan pencarian."}
                  </td>
                </tr>
              ) : (
                visibleEntries.map((item) => {
                  const ruleMeta = validateAndNormalizeWhitelistRule(item.cidrOrIp);
                  const kindLabel = ruleMeta.valid ? RULE_KIND_LABELS[ruleMeta.kind] : "IP";
                  const matchesYou =
                    Boolean(currentClientIp) &&
                    normalizeClientIp(currentClientIp) !== null &&
                    evaluateIpAgainstWhitelist(currentClientIp, {
                      enabled: true,
                      entries: [item],
                    }).allowed;

                  return (
                    <tr
                      key={item.id}
                      className={`transition ${
                        item.enabled
                          ? "hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                          : "opacity-60 bg-slate-50/40 dark:bg-slate-900/50"
                      }`}
                    >
                      <td className="py-3 px-6">
                        <button
                          type="button"
                          onClick={() =>
                            setEntries((prev) =>
                              prev.map((row) =>
                                row.id === item.id ? { ...row, enabled: !row.enabled } : row
                              )
                            )
                          }
                          className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                            item.enabled
                              ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700"
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          <span>{item.enabled ? "Aktif" : "Nonaktif"}</span>
                        </button>
                      </td>

                      <td className="py-3 px-4 font-mono font-bold text-slate-900 dark:text-white">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>{item.cidrOrIp}</span>
                          {matchesYou && (
                            <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-sans font-bold">
                              IP Anda
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold text-[11px]">
                          {kindLabel}
                        </span>
                      </td>

                      <td className="py-3 px-4">
                        <input
                          type="text"
                          value={item.label}
                          onChange={(e) =>
                            setEntries((prev) =>
                              prev.map((row) =>
                                row.id === item.id ? { ...row, label: e.target.value } : row
                              )
                            )
                          }
                          className="w-full max-w-xs px-2.5 py-1 rounded-lg border border-transparent hover:border-slate-200 focus:border-blue-500 dark:hover:border-slate-700 bg-transparent text-xs text-slate-800 dark:text-slate-200 outline-none"
                        />
                      </td>

                      <td className="py-3 px-4 text-slate-500 text-[11px]">
                        <div>{item.createdAt ? formatCreationTimestamp(item.createdAt) : "-"}</div>
                        {item.createdBy && <div>oleh {item.createdBy}</div>}
                      </td>

                      <td className="py-3 px-6 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setEntries((prev) => prev.filter((row) => row.id !== item.id))
                          }
                          title="Hapus aturan IP ini"
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Blocked Attempts Audit Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              Riwayat Penolakan Login Whitelist IP Terbaru ({blockedAttempts.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Percobaan login dari IP di luar daftar akan tercatat otomatis di sini dan dapat diizinkan dengan satu klik.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/40">
                <th className="py-3 px-6">Waktu</th>
                <th className="py-3 px-4">Alamat IP</th>
                <th className="py-3 px-4">Akun / Email</th>
                <th className="py-3 px-4">Keterangan</th>
                <th className="py-3 px-6 text-right">Aksi Cepat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {blockedAttempts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Belum ada percobaan login yang ditolak oleh Whitelist IP.
                  </td>
                </tr>
              ) : (
                blockedAttempts.map((log) => {
                  const canAdd = Boolean(normalizeClientIp(log.ip_address));
                  return (
                    <tr
                      key={log.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-3 px-6 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {formatCreationTimestamp(log.created_at)}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-rose-600 dark:text-rose-400">
                        {log.ip_address}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-200">
                        {log.email || log.nama_lengkap || "-"}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {log.aktifitas}
                      </td>
                      <td className="py-3 px-6 text-right">
                        {canAdd && (
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickAddIp(
                                log.ip_address,
                                `Diizinkan dari Log (${log.email || log.nama_lengkap || "User"})`
                              )
                            }
                            className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold hover:bg-blue-100"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Izinkan IP</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
