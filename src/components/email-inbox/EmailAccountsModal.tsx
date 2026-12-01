"use client";

import React, { useEffect, useState } from "react";
import {
  X,
  Plus,
  Mail,
  Server,
  Shield,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  PlugZap,
  UserCheck,
  Inbox,
} from "lucide-react";
import {
  ACCOUNT_COLOR_STYLES,
  IMAP_PROVIDER_PRESETS,
  inferSmtpHostFromImap,
  type EmailAccountColorTag,
  type EmailInboxAccountPublic,
  type EmailInboxEncryptionMode,
  type EmailInboxProviderPreset,
} from "@/lib/emailInboxTypes";
import { formatCreationTimestamp } from "@/utils/dateFormatter";

interface ActisUserSuggestion {
  id: string;
  nama: string;
  email: string;
  role: string;
}

interface EmailAccountsModalProps {
  isOpen: boolean;
  onClose: () => void;
  accounts: EmailInboxAccountPublic[];
  actisUsers: ActisUserSuggestion[];
  initialEditAccount?: EmailInboxAccountPublic | null;
  initialViewMode?: "list" | "form";
  onChanged: (message?: string) => void;
}

const COLOR_OPTIONS: Array<{ id: EmailAccountColorTag; label: string }> = [
  { id: "blue", label: "Biru" },
  { id: "indigo", label: "Indigo" },
  { id: "emerald", label: "Hijau" },
  { id: "amber", label: "Kuning" },
  { id: "rose", label: "Merah" },
  { id: "purple", label: "Ungu" },
  { id: "cyan", label: "Cyan" },
];

export function EmailAccountsModal({
  isOpen,
  onClose,
  accounts,
  actisUsers,
  initialEditAccount = null,
  initialViewMode = "list",
  onChanged,
}: EmailAccountsModalProps) {
  const [viewMode, setViewMode] = useState<"list" | "form">(initialViewMode);
  const [editingAccount, setEditingAccount] = useState<EmailInboxAccountPublic | null>(null);

  const [label, setLabel] = useState("");
  const [emailAddress, setEmailAddress] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [providerPreset, setProviderPreset] = useState<EmailInboxProviderPreset>("gmail");
  const [imapHost, setImapHost] = useState("imap.gmail.com");
  const [imapPort, setImapPort] = useState("993");
  const [imapEncryption, setImapEncryption] = useState<EmailInboxEncryptionMode>("ssl");
  const [imapRejectUnauthorized, setImapRejectUnauthorized] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [folderName, setFolderName] = useState("INBOX");
  const [colorTag, setColorTag] = useState<EmailAccountColorTag>("blue");
  const [isActive, setIsActive] = useState(true);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);
  const [syncIntervalMinutes, setSyncIntervalMinutes] = useState("5");
  const [initialFetchLimit, setInitialFetchLimit] = useState("50");
  const [syncNowOnCreate, setSyncNowOnCreate] = useState(true);

  const [smtpHost, setSmtpHost] = useState("smtp.gmail.com");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpEncryption, setSmtpEncryption] = useState<EmailInboxEncryptionMode>("tls");
  const [smtpRejectUnauthorized, setSmtpRejectUnauthorized] = useState(true);
  const [smtpUsername, setSmtpUsername] = useState("");
  const [smtpPassword, setSmtpPassword] = useState("");
  const [showSmtpPassword, setShowSmtpPassword] = useState(false);
  const [smtpFromName, setSmtpFromName] = useState("");
  const [isDefaultSender, setIsDefaultSender] = useState(false);
  const [gdriveSyncEnabled, setGdriveSyncEnabled] = useState(true);

  const [testing, setTesting] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const populateFormForAccount = (acc: EmailInboxAccountPublic | null) => {
    setFeedback(null);
    setShowPassword(false);
    setShowSmtpPassword(false);
    setEditingAccount(acc);

    if (acc) {
      setLabel(acc.label);
      setEmailAddress(acc.emailAddress);
      setOwnerName(acc.ownerName || "");
      setProviderPreset(acc.providerPreset || "custom");
      setImapHost(acc.imapHost);
      setImapPort(String(acc.imapPort || 993));
      setImapEncryption(acc.imapEncryption || "ssl");
      setImapRejectUnauthorized(acc.imapRejectUnauthorized !== false);
      setUsername(acc.username);
      setPassword("");
      setSmtpHost(
        acc.smtpHost || inferSmtpHostFromImap(acc.imapHost, acc.providerPreset)
      );
      setSmtpPort(String(acc.smtpPort || 587));
      setSmtpEncryption(acc.smtpEncryption || "tls");
      setSmtpRejectUnauthorized(acc.smtpRejectUnauthorized !== false);
      setSmtpUsername(acc.smtpUsername || acc.username || acc.emailAddress || "");
      setSmtpPassword("");
      setSmtpFromName(acc.smtpFromName || acc.ownerName || acc.label || "");
      setIsDefaultSender(Boolean(acc.isDefaultSender));
      setGdriveSyncEnabled(acc.gdriveSyncEnabled !== false);
      setFolderName(acc.folderName || "INBOX");
      setColorTag(acc.colorTag || "blue");
      setIsActive(acc.isActive !== false);
      setAutoSyncEnabled(acc.autoSyncEnabled !== false);
      setSyncIntervalMinutes(String(acc.syncIntervalMinutes ?? 5));
      setInitialFetchLimit(String(acc.initialFetchLimit ?? 50));
    } else {
      const nextColor = COLOR_OPTIONS[accounts.length % COLOR_OPTIONS.length]?.id || "blue";
      setLabel("");
      setEmailAddress("");
      setOwnerName("");
      setProviderPreset("gmail");
      setImapHost("imap.gmail.com");
      setImapPort("993");
      setImapEncryption("ssl");
      setImapRejectUnauthorized(true);
      setUsername("");
      setPassword("");
      setSmtpHost("smtp.gmail.com");
      setSmtpPort("587");
      setSmtpEncryption("tls");
      setSmtpRejectUnauthorized(true);
      setSmtpUsername("");
      setSmtpPassword("");
      setSmtpFromName("");
      setIsDefaultSender(accounts.length === 0);
      setGdriveSyncEnabled(true);
      setFolderName("INBOX");
      setColorTag(nextColor);
      setIsActive(true);
      setAutoSyncEnabled(true);
      setSyncIntervalMinutes("5");
      setInitialFetchLimit("50");
      setSyncNowOnCreate(true);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    if (initialEditAccount) {
      setViewMode("form");
      populateFormForAccount(initialEditAccount);
    } else if (accounts.length === 0 || initialViewMode === "form") {
      setViewMode("form");
      populateFormForAccount(null);
    } else {
      setViewMode("list");
      setEditingAccount(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialEditAccount, initialViewMode]);

  if (!isOpen) return null;

  const applyPreset = (presetId: EmailInboxProviderPreset) => {
    const found = IMAP_PROVIDER_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setProviderPreset(presetId);
    if (found.host) setImapHost(found.host);
    setImapPort(String(found.port));
    setImapEncryption(found.encryption);
    if (found.smtpHost) setSmtpHost(found.smtpHost);
    setSmtpPort(String(found.smtpPort));
    setSmtpEncryption(found.smtpEncryption);
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/email-inbox/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test_connection",
          imapHost,
          imapPort: parseInt(imapPort, 10) || 993,
          imapEncryption,
          imapRejectUnauthorized,
          username: username || emailAddress,
          password,
          existingAccountId: editingAccount?.id,
          folderName,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Tes koneksi IMAP gagal.");
      }
      setFeedback({ type: "success", text: json.message });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Tes koneksi IMAP gagal." });
    } finally {
      setTesting(false);
    }
  };

  const handleTestSmtpConnection = async () => {
    setTestingSmtp(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/email-inbox/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test_smtp_connection",
          smtpHost,
          smtpPort: parseInt(smtpPort, 10) || 587,
          smtpEncryption,
          smtpRejectUnauthorized,
          smtpUsername: smtpUsername || username || emailAddress,
          smtpPassword,
          password,
          emailAddress,
          existingAccountId: editingAccount?.id,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Tes koneksi SMTP gagal.");
      }
      setFeedback({ type: "success", text: json.message });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Tes koneksi SMTP gagal." });
    } finally {
      setTestingSmtp(false);
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const payload: Record<string, any> = {
        label,
        emailAddress,
        ownerName,
        providerPreset,
        imapHost,
        imapPort: parseInt(imapPort, 10) || 993,
        imapEncryption,
        imapRejectUnauthorized,
        username: username || emailAddress,
        smtpHost: smtpHost.trim(),
        smtpPort: parseInt(smtpPort, 10) || 587,
        smtpEncryption,
        smtpRejectUnauthorized,
        smtpUsername: smtpUsername.trim() || username || emailAddress,
        smtpFromName: smtpFromName.trim() || ownerName.trim() || label.trim(),
        isDefaultSender,
        gdriveSyncEnabled,
        folderName: folderName.trim() || "INBOX",
        colorTag,
        isActive,
        autoSyncEnabled,
        syncIntervalMinutes: parseInt(syncIntervalMinutes, 10) || 5,
        initialFetchLimit: parseInt(initialFetchLimit, 10) || 50,
      };
      if (password.trim()) {
        payload.password = password;
      }
      if (smtpPassword.trim()) {
        payload.smtpPassword = smtpPassword;
      }
      if (!editingAccount) {
        payload.syncNow = syncNowOnCreate;
      }

      const url = editingAccount
        ? `/api/email-inbox/accounts/${editingAccount.id}`
        : "/api/email-inbox/accounts";
      const method = editingAccount ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal menyimpan akun email.");
      }

      setFeedback({ type: "success", text: json.message });
      onChanged(json.message);
      setViewMode("list");
      setEditingAccount(null);
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Gagal menyimpan akun email." });
    } finally {
      setSaving(false);
    }
  };

  const handleSyncSingleAccount = async (acc: EmailInboxAccountPublic) => {
    setSyncingId(acc.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/email-inbox/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: acc.id }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Sinkronisasi gagal.");
      }
      setFeedback({ type: "success", text: json.message });
      onChanged(json.message);
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Sinkronisasi gagal." });
      onChanged();
    } finally {
      setSyncingId(null);
    }
  };

  const handleDeleteAccount = async (acc: EmailInboxAccountPublic) => {
    if (
      !window.confirm(
        `Hapus akun '${acc.label}' (${acc.emailAddress}) beserta salinan email masuknya dari ACTIS? Email asli di server webmail Anda tidak akan dihapus.`
      )
    ) {
      return;
    }

    setDeletingId(acc.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/email-inbox/accounts/${acc.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal menghapus akun.");
      }
      setFeedback({ type: "success", text: json.message });
      onChanged(json.message);
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Gagal menghapus akun." });
    } finally {
      setDeletingId(null);
    }
  };

  const activePresetInfo = IMAP_PROVIDER_PRESETS.find((p) => p.id === providerPreset);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/70 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <Inbox className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-white">
                Kelola Akun Login Email Penerima ({accounts.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hubungkan banyak akun login email (IMAP) agar semua email masuk terpantau terpusat di ACTIS.
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {viewMode === "form" && accounts.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setViewMode("list");
                  setEditingAccount(null);
                  setFeedback(null);
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Lihat Daftar Akun ({accounts.length})
              </button>
            )}
            {viewMode === "list" && (
              <button
                type="button"
                onClick={() => {
                  populateFormForAccount(null);
                  setViewMode("form");
                }}
                className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Akun Email</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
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

          {viewMode === "list" ? (
            <div className="space-y-3">
              {accounts.length === 0 ? (
                <div className="py-12 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-2xl space-y-3">
                  <Mail className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                    Belum ada akun login email penerima yang terhubung
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      populateFormForAccount(null);
                      setViewMode("form");
                    }}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Hubungkan Akun Email Pertama</span>
                  </button>
                </div>
              ) : (
                accounts.map((acc) => {
                  const style = ACCOUNT_COLOR_STYLES[acc.colorTag] || ACCOUNT_COLOR_STYLES.blue;
                  return (
                    <div
                      key={acc.id}
                      className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${style.badge}`}>
                            <span className={`w-2 h-2 rounded-full ${style.dot}`} />
                            <span>{acc.label}</span>
                          </span>
                          <span className="text-xs font-mono font-bold text-slate-800 dark:text-slate-100">
                            {acc.emailAddress}
                          </span>
                          {!acc.isActive && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                              Nonaktif
                            </span>
                          )}
                          {acc.lastSyncStatus === "SUCCESS" && (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Sinkron OK</span>
                            </span>
                          )}
                          {acc.lastSyncStatus === "FAILED" && (
                            <span
                              title={acc.lastSyncError || "Sinkronisasi gagal"}
                              className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                            >
                              <AlertTriangle className="w-3 h-3" />
                              <span>Gagal</span>
                            </span>
                          )}
                          {acc.smtpHost && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                              SMTP {acc.smtpPort}
                            </span>
                          )}
                          {acc.isDefaultSender && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                              Pengirim Default
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                          <span className="inline-flex items-center space-x-1">
                            <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                            <span>
                              Penerima/PIC:{" "}
                              <strong className="text-slate-800 dark:text-slate-200">
                                {acc.ownerName || "-"}
                              </strong>
                            </span>
                          </span>
                          <span className="font-mono">
                            {acc.imapHost}:{acc.imapPort} ({acc.imapEncryption.toUpperCase()}) •{" "}
                            {acc.folderName}
                          </span>
                          <span>
                            {acc.storedCount} email ({acc.unreadCount} belum dibaca)
                          </span>
                        </div>

                        {acc.lastSyncAt && (
                          <div className="text-[11px] text-slate-500">
                            Sinkron terakhir: {formatCreationTimestamp(acc.lastSyncAt)}
                            {acc.lastSyncError ? (
                              <span className="text-rose-600 dark:text-rose-400 ml-2">
                                — {acc.lastSyncError}
                              </span>
                            ) : null}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center space-x-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSyncSingleAccount(acc)}
                          disabled={syncingId === acc.id}
                          title="Tarik email baru sekarang"
                          className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${syncingId === acc.id ? "animate-spin" : ""}`}
                          />
                          <span>{syncingId === acc.id ? "Tarik..." : "Sync"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            populateFormForAccount(acc);
                            setViewMode("form");
                          }}
                          title="Edit akun"
                          className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/60"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAccount(acc)}
                          disabled={deletingId === acc.id}
                          title="Hapus akun dari ACTIS"
                          className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <form onSubmit={handleSaveAccount} className="space-y-4">
              {/* Presets */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Preset Provider IMAP
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {IMAP_PROVIDER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                        providerPreset === preset.id
                          ? "bg-blue-600 text-white border-blue-600"
                          : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-400"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                {activePresetInfo && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {activePresetInfo.hint}
                  </p>
                )}
              </div>

              {/* Identity */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Label Akun *
                  </label>
                  <input
                    type="text"
                    required
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="Contoh: NOC Support"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Alamat Email Penerima *
                  </label>
                  <input
                    type="email"
                    required
                    value={emailAddress}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setEmailAddress(nextVal);
                      if (!editingAccount && (!username || username === emailAddress)) {
                        setUsername(nextVal);
                      }
                    }}
                    placeholder="noc@jembatandata.com"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Pemilik / PIC Penerima
                  </label>
                  <input
                    type="text"
                    list="inbox-actis-users-list"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Misal: Permadi Pratama / Tim NOC"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <datalist id="inbox-actis-users-list">
                    {actisUsers.map((u) => (
                      <option key={u.id} value={`${u.nama} (${u.role})`} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* IMAP Connection */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-4">
                <div className="flex items-center space-x-2">
                  <Server className="w-4 h-4 text-blue-600" />
                  <span className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Koneksi Server IMAP &amp; Login
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      IMAP Host *
                    </label>
                    <input
                      type="text"
                      required
                      value={imapHost}
                      onChange={(e) => setImapHost(e.target.value)}
                      placeholder="imap.gmail.com"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Port
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={imapPort}
                      onChange={(e) => setImapPort(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Enkripsi
                    </label>
                    <select
                      value={imapEncryption}
                      onChange={(e) =>
                        setImapEncryption(e.target.value as EmailInboxEncryptionMode)
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
                    >
                      <option value="ssl">SSL/TLS (993)</option>
                      <option value="tls">STARTTLS (143)</option>
                      <option value="none">Tanpa Enkripsi</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Folder
                    </label>
                    <input
                      type="text"
                      value={folderName}
                      onChange={(e) => setFolderName(e.target.value)}
                      placeholder="INBOX"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Username Login IMAP *
                    </label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="noc@jembatandata.com"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Password / App Password {editingAccount ? "(Kosongkan jika tetap)" : "*"}
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        required={!editingAccount}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          editingAccount?.hasPassword
                            ? "•••••••••••• (sudah tersimpan aman)"
                            : "Password / App Password"
                        }
                        className="w-full pl-3.5 pr-10 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center space-x-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={imapRejectUnauthorized}
                      onChange={(e) => setImapRejectUnauthorized(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>Verifikasi sertifikat SSL/TLS server email (disarankan)</span>
                  </label>

                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={testing}
                    className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-bold hover:bg-blue-100 disabled:opacity-60"
                  >
                    <PlugZap className={`w-3.5 h-3.5 ${testing ? "animate-pulse" : ""}`} />
                    <span>{testing ? "Menguji Koneksi..." : "Tes Koneksi IMAP"}</span>
                  </button>
                </div>
              </div>

              {/* Outgoing SMTP Configuration */}
              <div className="p-4 rounded-2xl border border-sky-200/80 dark:border-sky-900/70 bg-sky-50/40 dark:bg-sky-950/20 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <Mail className="w-4 h-4 text-sky-600" />
                    <span className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      SMTP Keluar (Kirim Surat &amp; Balas Email via Akun Ini)
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Opsional: kosongkan sandi SMTP bila sama dengan sandi IMAP
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      SMTP Host
                    </label>
                    <input
                      type="text"
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                      placeholder="smtp.gmail.com / mail.domain.com"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Port SMTP
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Enkripsi SMTP
                    </label>
                    <select
                      value={smtpEncryption}
                      onChange={(e) => {
                        const mode = e.target.value as EmailInboxEncryptionMode;
                        setSmtpEncryption(mode);
                        if (mode === "ssl" && smtpPort === "587") setSmtpPort("465");
                        if (mode === "tls" && smtpPort === "465") setSmtpPort("587");
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
                    >
                      <option value="tls">STARTTLS (587)</option>
                      <option value="ssl">SSL/TLS (465)</option>
                      <option value="none">Tanpa Enkripsi (25)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nama Pengirim (From Name)
                    </label>
                    <input
                      type="text"
                      value={smtpFromName}
                      onChange={(e) => setSmtpFromName(e.target.value)}
                      placeholder={ownerName || label || "ACTIS Operations"}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Username SMTP
                    </label>
                    <input
                      type="text"
                      value={smtpUsername}
                      onChange={(e) => setSmtpUsername(e.target.value)}
                      placeholder={username || emailAddress || "noc@domain.com"}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Password SMTP {editingAccount?.hasSmtpPassword ? "(Tersimpan)" : "(Opsional)"}
                    </label>
                    <div className="relative">
                      <input
                        type={showSmtpPassword ? "text" : "password"}
                        value={smtpPassword}
                        onChange={(e) => setSmtpPassword(e.target.value)}
                        placeholder={
                          editingAccount?.hasSmtpPassword
                            ? "•••••••••••• (kosongkan jika tetap)"
                            : "Sama dengan IMAP jika kosong"
                        }
                        className="w-full pl-3 pr-9 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSmtpPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        {showSmtpPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center space-x-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={smtpRejectUnauthorized}
                      onChange={(e) => setSmtpRejectUnauthorized(e.target.checked)}
                      className="rounded border-slate-300 text-sky-600"
                    />
                    <span>Verifikasi sertifikat SSL/TLS SMTP ketat</span>
                  </label>

                  <button
                    type="button"
                    onClick={handleTestSmtpConnection}
                    disabled={testingSmtp}
                    className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 text-xs font-bold hover:bg-sky-100 disabled:opacity-60 cursor-pointer"
                  >
                    <PlugZap className={`w-3.5 h-3.5 ${testingSmtp ? "animate-pulse" : ""}`} />
                    <span>{testingSmtp ? "Menguji SMTP..." : "Tes Koneksi SMTP"}</span>
                  </button>
                </div>
              </div>

              {/* Sync & Badge Settings */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Interval Auto-Sync (Menit)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={syncIntervalMinutes}
                    onChange={(e) => setSyncIntervalMinutes(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Jumlah Tarik Awal (Terbaru)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={200}
                    value={initialFetchLimit}
                    onChange={(e) => setInitialFetchLimit(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Warna Badge Akun
                  </label>
                  <div className="flex items-center space-x-2">
                    {COLOR_OPTIONS.map((c) => {
                      const st = ACCOUNT_COLOR_STYLES[c.id];
                      const active = colorTag === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setColorTag(c.id)}
                          title={c.label}
                          className={`w-6 h-6 rounded-full ${st.dot} transition ${
                            active ? `ring-4 ${st.ring} scale-110` : "opacity-70 hover:opacity-100"
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-slate-700 dark:text-slate-300">
                <label className="inline-flex items-center space-x-2 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>Akun Aktif</span>
                </label>
                <label className="inline-flex items-center space-x-2 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={autoSyncEnabled}
                    onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>Auto-Sync Berkala di Background</span>
                </label>
                <label className="inline-flex items-center space-x-2 cursor-pointer font-semibold text-indigo-700 dark:text-indigo-300">
                  <input
                    type="checkbox"
                    checked={isDefaultSender}
                    onChange={(e) => setIsDefaultSender(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Jadikan Pengirim Default Surat</span>
                </label>
                <label className="inline-flex items-center space-x-2 cursor-pointer font-semibold text-emerald-700 dark:text-emerald-300">
                  <input
                    type="checkbox"
                    checked={gdriveSyncEnabled}
                    onChange={(e) => setGdriveSyncEnabled(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <span>Auto-Arsip ke Google Drive</span>
                </label>
                {!editingAccount && (
                  <label className="inline-flex items-center space-x-2 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={syncNowOnCreate}
                      onChange={(e) => setSyncNowOnCreate(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    <span>Langsung tarik email setelah disimpan</span>
                  </label>
                )}
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
                <div className="inline-flex items-center space-x-1.5 text-[11px] text-slate-500">
                  <Shield className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Password dienkripsi AES-256-GCM sebelum disimpan ke PostgreSQL.</span>
                </div>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (accounts.length > 0) {
                        setViewMode("list");
                        setEditingAccount(null);
                      } else {
                        onClose();
                      }
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center space-x-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-sm disabled:opacity-60"
                  >
                    {saving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {saving
                        ? "Menyimpan..."
                        : editingAccount
                          ? "Simpan Perubahan"
                          : "Simpan Akun Email"}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
