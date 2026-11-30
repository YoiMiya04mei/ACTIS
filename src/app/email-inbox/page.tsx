"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Inbox,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Star,
  Paperclip,
  Download,
  Reply,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Users,
  Settings,
  MailOpen,
  UserCheck,
  Filter,
  Send,
  Layers,
  Code2,
  FileText,
} from "lucide-react";
import { useCurrentUser } from "@/context/UserContext";
import { resolveDefaultLandingHref } from "@/lib/accessLevels";
import {
  ACCOUNT_COLOR_STYLES,
  buildSenderAggregates,
  formatFileSizeBytes,
  type EmailInboxAccountPublic,
  type ReceivedEmailDetail,
  type ReceivedEmailSummary,
} from "@/lib/emailInboxTypes";
import { EmailAccountsModal } from "@/components/email-inbox/EmailAccountsModal";
import { EmailReplyModal } from "@/components/email-inbox/EmailReplyModal";
import { formatCreationTimestamp } from "@/utils/dateFormatter";

interface InboxSummary {
  totalAccounts: number;
  activeAccounts: number;
  failedAccounts: number;
  totalMessages: number;
  unreadCount: number;
  uniqueSenders: number;
}

interface SenderDirectoryEntry {
  fromEmail: string;
  count: number;
  latestAt: string;
  recipientAccountLabels: string[];
}

function buildSafeSandboxSrcDoc(safeHtml: string): string {
  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="referrer" content="no-referrer" />
<style>
  html, body {
    margin: 0;
    padding: 16px;
    background: #ffffff;
    color: #0f172a;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    font-size: 14px;
    line-height: 1.6;
    word-break: break-word;
  }
  img { max-width: 100%; height: auto; }
  table { max-width: 100%; border-collapse: collapse; }
  a { color: #2563eb; }
  blockquote {
    margin: 8px 0;
    padding-left: 12px;
    border-left: 3px solid #cbd5e1;
    color: #475569;
  }
  pre {
    background: #f8fafc;
    padding: 10px;
    border-radius: 8px;
    overflow-x: auto;
  }
</style>
</head>
<body>${safeHtml}</body>
</html>`;
}

export default function CentralizedEmailInboxPage() {
  const { currentUser, allowedMenus, hasMenuAccess } = useCurrentUser();
  const isAdmin = currentUser?.role === "admin";
  const canViewInbox = hasMenuAccess("email_inbox");
  const fallbackHref = resolveDefaultLandingHref(allowedMenus);

  const [loading, setLoading] = useState(true);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncingAccountId, setSyncingAccountId] = useState<string | null>(null);
  const [authError, setAuthError] = useState<"NONE" | "AUTH_REQUIRED" | "FORBIDDEN">("NONE");
  const [canManageAccounts, setCanManageAccounts] = useState(false);

  const [summary, setSummary] = useState<InboxSummary>({
    totalAccounts: 0,
    activeAccounts: 0,
    failedAccounts: 0,
    totalMessages: 0,
    unreadCount: 0,
    uniqueSenders: 0,
  });
  const [accounts, setAccounts] = useState<EmailInboxAccountPublic[]>([]);
  const [messages, setMessages] = useState<ReceivedEmailSummary[]>([]);
  const [filteredTotal, setFilteredTotal] = useState(0);
  const [senderDirectory, setSenderDirectory] = useState<SenderDirectoryEntry[]>([]);
  const [actisUsers, setActisUsers] = useState<
    Array<{ id: string; nama: string; email: string; role: string }>
  >([]);
  const [gatewayStatus, setGatewayStatus] = useState({
    enabled: false,
    isConfigured: false,
    fromEmail: "",
    fromName: "",
  });

  // Filters & view mode
  const [viewTab, setViewTab] = useState<"inbox" | "senders">("inbox");
  const [selectedAccountId, setSelectedAccountId] = useState<string>("ALL");
  const [selectedSender, setSelectedSender] = useState<string>("ALL");
  const [readFilter, setReadFilter] = useState<
    "ALL" | "UNREAD" | "READ" | "STARRED" | "HAS_ATTACHMENT"
  >("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Active reading state
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activeDetail, setActiveDetail] = useState<ReceivedEmailDetail | null>(null);
  const [bodyRenderMode, setBodyRenderMode] = useState<"html" | "text">("html");

  // Modals & Banner
  const [showAccountsModal, setShowAccountsModal] = useState(false);
  const [accountsModalInitMode, setAccountsModalInitMode] = useState<"list" | "form">("list");
  const [accountsModalEditTarget, setAccountsModalEditTarget] =
    useState<EmailInboxAccountPublic | null>(null);
  const [showReplyModal, setShowReplyModal] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const showToast = (type: "success" | "error", text: string) => {
    setBanner({ type, text });
    setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 6000);
  };

  const fetchInbox = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const sp = new URLSearchParams();
        if (selectedAccountId !== "ALL") sp.set("accountId", selectedAccountId);
        if (selectedSender !== "ALL") sp.set("sender", selectedSender);
        if (readFilter !== "ALL") sp.set("readFilter", readFilter);
        if (searchQuery.trim()) sp.set("search", searchQuery.trim());
        sp.set("limit", "100");

        const res = await fetch(`/api/email-inbox?${sp.toString()}`, { cache: "no-store" });
        const json = await res.json();

        if (res.status === 401) {
          setAuthError("AUTH_REQUIRED");
          return;
        }
        if (res.status === 403) {
          setAuthError("FORBIDDEN");
          return;
        }
        if (!res.ok || !json.success) {
          throw new Error(json.error || "Gagal memuat data kotak masuk terpusat.");
        }

        setAuthError("NONE");
        setCanManageAccounts(Boolean(json.canManageAccounts));
        setSummary(json.data.summary);
        setAccounts(json.data.accounts || []);
        setMessages(json.data.messages || []);
        setFilteredTotal(json.data.filteredTotal ?? 0);
        setSenderDirectory(json.data.senderDirectory || []);
        setGatewayStatus(
          json.data.gatewayStatus || {
            enabled: false,
            isConfigured: false,
            fromEmail: "",
            fromName: "",
          }
        );
        setActisUsers(json.data.actisUsers || []);
      } catch (err: any) {
        showToast("error", err?.message || "Gagal menghubungi server.");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [selectedAccountId, selectedSender, readFilter, searchQuery]
  );

  useEffect(() => {
    if (!canViewInbox) {
      setLoading(false);
      return;
    }
    fetchInbox(false);
  }, [canViewInbox, fetchInbox]);

  // Auto-refresh list silently every 60s when visible
  useEffect(() => {
    if (!canViewInbox) return;
    const timer = setInterval(() => {
      fetchInbox(true);
    }, 60_000);
    return () => clearInterval(timer);
  }, [canViewInbox, fetchInbox]);

  const openMessageDetail = useCallback(async (msg: ReceivedEmailSummary) => {
    setSelectedMessageId(msg.id);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/email-inbox/messages/${msg.id}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal memuat isi email.");
      }
      const detail = json.data as ReceivedEmailDetail;
      setActiveDetail(detail);
      setBodyRenderMode(detail.htmlBodySafe ? "html" : "text");

      if (!msg.isRead) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, isRead: true } : m))
        );
        setSummary((prev) => ({
          ...prev,
          unreadCount: Math.max(0, prev.unreadCount - 1),
        }));
        setAccounts((prev) =>
          prev.map((a) =>
            a.id === msg.accountId
              ? { ...a, unreadCount: Math.max(0, a.unreadCount - 1) }
              : a
          )
        );
      }
    } catch (err: any) {
      showToast("error", err?.message || "Gagal memuat isi email.");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleSyncAll = async () => {
    setSyncingAll(true);
    try {
      const res = await fetch("/api/email-inbox/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal sinkronisasi semua akun.");
      }
      showToast("success", json.message);
      await fetchInbox(true);
    } catch (err: any) {
      showToast("error", err?.message || "Gagal sinkronisasi email.");
      await fetchInbox(true);
    } finally {
      setSyncingAll(false);
    }
  };

  const handleSyncOneAccount = async (accountId: string) => {
    setSyncingAccountId(accountId);
    try {
      const res = await fetch("/api/email-inbox/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal sinkronisasi akun.");
      }
      showToast("success", json.message);
      await fetchInbox(true);
    } catch (err: any) {
      showToast("error", err?.message || "Gagal sinkronisasi akun.");
      await fetchInbox(true);
    } finally {
      setSyncingAccountId(null);
    }
  };

  const handleToggleMessageFlag = async (
    msgId: string,
    patch: { isRead?: boolean; isStarred?: boolean }
  ) => {
    try {
      const res = await fetch(`/api/email-inbox/messages/${msgId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error);

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                ...(patch.isRead !== undefined ? { isRead: json.data.isRead } : {}),
                ...(patch.isStarred !== undefined ? { isStarred: json.data.isStarred } : {}),
              }
            : m
        )
      );
      if (activeDetail?.id === msgId) {
        setActiveDetail((prev) =>
          prev
            ? {
                ...prev,
                isRead: json.data.isRead,
                isStarred: json.data.isStarred,
                readBy: json.data.readBy,
                readAt: json.data.readAt,
              }
            : null
        );
      }
      await fetchInbox(true);
    } catch (err: any) {
      showToast("error", err?.message || "Gagal mengubah status email.");
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const res = await fetch("/api/email-inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mark_all_read",
          accountId: selectedAccountId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error);
      showToast("success", json.message);
      await fetchInbox(true);
    } catch (err: any) {
      showToast("error", err?.message || "Gagal menandai email sudah dibaca.");
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!isAdmin) return;
    if (
      !window.confirm(
        "Hapus salinan email ini dari arsip kotak masuk ACTIS? (Email di server webmail asli tetap ada)."
      )
    ) {
      return;
    }

    try {
      const res = await fetch(`/api/email-inbox/messages/${msgId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error);
      if (selectedMessageId === msgId) {
        setSelectedMessageId(null);
        setActiveDetail(null);
      }
      showToast("success", json.message);
      await fetchInbox(true);
    } catch (err: any) {
      showToast("error", err?.message || "Gagal menghapus email.");
    }
  };

  const senderMatrix = useMemo(() => buildSenderAggregates(messages), [messages]);
  const sandboxHtmlSrcDoc = useMemo(() => {
    if (!activeDetail?.htmlBodySafe) return "";
    return buildSafeSandboxSrcDoc(activeDetail.htmlBodySafe);
  }, [activeDetail?.htmlBodySafe]);

  if (authError === "AUTH_REQUIRED") {
    return (
      <div className="max-w-xl mx-auto mt-16 p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-4 shadow-sm">
        <Lock className="w-10 h-10 text-amber-500 mx-auto" />
        <h2 className="text-lg font-black text-slate-900 dark:text-white">
          Sesi Login Diperlukan
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Silakan masuk terlebih dahulu untuk mengakses Kotak Masuk Email Terpusat ACTIS.
        </p>
        <Link
          href="/login"
          className="inline-flex items-center px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold"
        >
          Masuk ke ACTIS
        </Link>
      </div>
    );
  }

  if (authError === "FORBIDDEN" || !canViewInbox) {
    return (
      <div className="max-w-xl mx-auto mt-16 p-8 rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 text-center space-y-4 shadow-sm">
        <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
        <h2 className="text-lg font-black text-slate-900 dark:text-white">
          Akses Dibatasi
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Level akses akun Anda belum memiliki izin untuk membuka{" "}
          <strong>Kotak Masuk Email Terpusat</strong>. Hubungi Administrator jika akses diperlukan.
        </p>
        {fallbackHref && (
          <Link
            href={fallbackHref}
            className="inline-flex items-center px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
          >
            Kembali ke Menu Utama
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center space-x-2">
              <Inbox className="w-6 h-6 text-blue-600" />
              <span>Penerimaan Email Terpusat</span>
            </h1>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
              Multi-Akun IMAP • {summary.activeAccounts} Aktif
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Gabungkan seluruh email masuk dari berbagai login email dalam satu tempat, lengkap dengan identitas pengirim &amp; akun penerima.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncAll}
            disabled={syncingAll || accounts.length === 0}
            className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-sm disabled:opacity-60 transition"
          >
            <RefreshCw className={`w-4 h-4 ${syncingAll ? "animate-spin" : ""}`} />
            <span>{syncingAll ? "Menarik Email..." : "Sinkronkan Semua Akun"}</span>
          </button>

          {canManageAccounts && (
            <button
              type="button"
              onClick={() => {
                setAccountsModalEditTarget(null);
                setAccountsModalInitMode(accounts.length === 0 ? "form" : "list");
                setShowAccountsModal(true);
              }}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-xs"
            >
              <Settings className="w-4 h-4" />
              <span>Kelola Akun Email ({accounts.length})</span>
            </button>
          )}

          {hasMenuAccess("settings_email_gateway") && (
            <Link
              href="/settings/email-gateway"
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Send className="w-3.5 h-3.5 text-indigo-500" />
              <span>SMTP Gateway</span>
            </Link>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            banner.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
          }`}
        >
          <div className="flex items-center space-x-2">
            {banner.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
            )}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline">
            Tutup
          </button>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>Akun Login Penerima</span>
            <Mail className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">
              {summary.totalAccounts}
            </span>
            <span className="text-xs text-slate-500">
              ({summary.activeAccounts} aktif sinkron)
            </span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>Total Email Terpusat</span>
            <Inbox className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">
              {summary.totalMessages}
            </span>
            {summary.unreadCount > 0 && (
              <span className="text-xs font-bold text-blue-600">
                • {summary.unreadCount} belum dibaca
              </span>
            )}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>Pengirim Unik</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-black text-emerald-600">
              {summary.uniqueSenders}
            </span>
            <span className="text-xs text-slate-500">alamat pengirim</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>Kesehatan Sinkron IMAP</span>
            {summary.failedAccounts > 0 ? (
              <AlertTriangle className="w-4 h-4 text-rose-600" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            )}
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span
              className={`text-2xl font-black ${
                summary.failedAccounts > 0 ? "text-rose-600" : "text-emerald-600"
              }`}
            >
              {summary.failedAccounts > 0 ? `${summary.failedAccounts} Error` : "Normal"}
            </span>
            <span className="text-xs text-slate-500">auto polling aktif</span>
          </div>
        </div>
      </div>

      {/* Onboarding Empty State if no IMAP Accounts connected yet */}
      {!loading && accounts.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center space-y-4 shadow-xs">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600">
            <Inbox className="w-7 h-7" />
          </div>
          <div className="max-w-lg mx-auto space-y-2">
            <h2 className="text-lg font-black text-slate-900 dark:text-white">
              Belum Ada Akun Login Email yang Dihubungkan
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Tambahkan akun login email perusahaan atau personal Anda (Gmail, Microsoft 365, Zimbra, atau Webmail Corporate IMAP) agar semua email masuk terkumpul terpusat di ACTIS.
            </p>
          </div>
          {canManageAccounts && (
            <button
              type="button"
              onClick={() => {
                setAccountsModalEditTarget(null);
                setAccountsModalInitMode("form");
                setShowAccountsModal(true);
              }}
              className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Akun Login Email</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Recipient Account Pills Strip ("Penerima Oleh Akun Siapa") */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center space-x-1.5">
                <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                <span>Filter Akun Login Penerima</span>
              </span>
              {canManageAccounts && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountsModalEditTarget(null);
                    setAccountsModalInitMode("form");
                    setShowAccountsModal(true);
                  }}
                  className="inline-flex items-center space-x-1 text-xs font-bold text-blue-600 hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Akun Email Baru</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedAccountId("ALL")}
                className={`inline-flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                  selectedAccountId === "ALL"
                    ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white shadow-xs"
                    : "bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-slate-400"
                }`}
              >
                <span>Semua Akun ({summary.totalMessages})</span>
                {summary.unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-blue-600 text-white">
                    {summary.unreadCount} baru
                  </span>
                )}
              </button>

              {accounts.map((acc) => {
                const style = ACCOUNT_COLOR_STYLES[acc.colorTag] || ACCOUNT_COLOR_STYLES.blue;
                const active = selectedAccountId === acc.id;
                const isSyncingOne = syncingAccountId === acc.id;
                return (
                  <div
                    key={acc.id}
                    className={`inline-flex items-center rounded-xl border transition ${
                      active
                        ? "bg-blue-50 dark:bg-blue-950/60 border-blue-500 ring-2 ring-blue-500/20"
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-blue-400"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedAccountId(active ? "ALL" : acc.id)}
                      className="px-3 py-1.5 text-left flex items-center space-x-2"
                    >
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${style.dot}`} />
                      <div>
                        <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-900 dark:text-white">
                          <span>{acc.label}</span>
                          {acc.unreadCount > 0 && (
                            <span className="px-1.5 py-0.2 rounded-full bg-blue-600 text-white text-[10px]">
                              {acc.unreadCount}
                            </span>
                          )}
                          <span className="text-[11px] font-normal text-slate-500">
                            ({acc.storedCount})
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          {acc.emailAddress}
                          {acc.ownerName ? ` • ${acc.ownerName}` : ""}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSyncOneAccount(acc.id)}
                      disabled={isSyncingOne}
                      title={`Sinkronkan ${acc.emailAddress}`}
                      className="pr-2.5 pl-1 py-2 text-slate-400 hover:text-emerald-600 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isSyncingOne ? "animate-spin text-emerald-600" : ""}`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Search & Filter Toolbar + View Mode Tabs */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              {/* View Mode Switch */}
              <div className="flex items-center space-x-1.5">
                <button
                  type="button"
                  onClick={() => setViewTab("inbox")}
                  className={`inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                    viewTab === "inbox"
                      ? "bg-blue-600 text-white shadow-2xs"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  <Inbox className="w-3.5 h-3.5" />
                  <span>Kotak Masuk Terpusat ({filteredTotal})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewTab("senders")}
                  className={`inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                    viewTab === "senders"
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Rekap Pengirim &amp; Penerima ({senderMatrix.length})</span>
                </button>
              </div>

              {/* Search & Dropdown Filters */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:flex-initial min-w-[210px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari subjek, pengirim, penerima, isi..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="inline-flex items-center space-x-1">
                  <Filter className="w-3.5 h-3.5 text-slate-400" />
                  <select
                    value={selectedSender}
                    onChange={(e) => setSelectedSender(e.target.value)}
                    className="max-w-[220px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                  >
                    <option value="ALL">Semua Pengirim ({senderDirectory.length})</option>
                    {senderDirectory.map((s) => (
                      <option key={s.fromEmail} value={s.fromEmail}>
                        {s.fromEmail} ({s.count})
                      </option>
                    ))}
                  </select>
                </div>

                <select
                  value={readFilter}
                  onChange={(e) => setReadFilter(e.target.value as any)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                >
                  <option value="ALL">Semua Status</option>
                  <option value="UNREAD">Belum Dibaca</option>
                  <option value="READ">Sudah Dibaca</option>
                  <option value="STARRED">Berbintang</option>
                  <option value="HAS_ATTACHMENT">Ada Lampiran</option>
                </select>

                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={summary.unreadCount === 0}
                  className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <MailOpen className="w-3.5 h-3.5 text-blue-600" />
                  <span>Tandai Dibaca</span>
                </button>
              </div>
            </div>

            {/* Active Filters Indicator */}
            {(selectedAccountId !== "ALL" || selectedSender !== "ALL" || readFilter !== "ALL" || searchQuery.trim()) && (
              <div className="px-5 py-2 bg-blue-50/60 dark:bg-blue-950/30 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-200">
                  <span className="font-bold">Filter aktif:</span>
                  {selectedAccountId !== "ALL" && (
                    <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 font-semibold">
                      Penerima:{" "}
                      {accounts.find((a) => a.id === selectedAccountId)?.emailAddress ||
                        selectedAccountId}
                    </span>
                  )}
                  {selectedSender !== "ALL" && (
                    <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 font-semibold">
                      Pengirim: {selectedSender}
                    </span>
                  )}
                  {readFilter !== "ALL" && (
                    <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold">
                      Status: {readFilter}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAccountId("ALL");
                    setSelectedSender("ALL");
                    setReadFilter("ALL");
                    setSearchQuery("");
                  }}
                  className="text-xs font-bold text-blue-600 hover:underline"
                >
                  Reset Filter
                </button>
              </div>
            )}

            {viewTab === "senders" ? (
              /* SENDER <-> RECIPIENT ACCOUNT SUMMARY TABLE */
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/40">
                      <th className="py-3 px-5">Pengirim (Dari Siapa)</th>
                      <th className="py-3 px-4">Total / Baru</th>
                      <th className="py-3 px-4">Diterima Oleh Akun Siapa</th>
                      <th className="py-3 px-4">Terakhir Masuk</th>
                      <th className="py-3 px-5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {senderMatrix.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-500">
                          Belum ada data email masuk pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      senderMatrix.map((row) => (
                        <tr
                          key={row.fromEmail}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition"
                        >
                          <td className="py-3.5 px-5">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {row.fromName}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {row.fromEmail}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="font-black text-slate-800 dark:text-slate-100">
                              {row.count} email
                            </span>
                            {row.unreadCount > 0 && (
                              <span className="ml-2 px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold">
                                {row.unreadCount} baru
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex flex-wrap gap-1.5">
                              {row.recipientAccounts.map((acc) => {
                                const style =
                                  ACCOUNT_COLOR_STYLES[acc.colorTag] ||
                                  ACCOUNT_COLOR_STYLES.blue;
                                return (
                                  <button
                                    key={acc.accountId}
                                    type="button"
                                    onClick={() => {
                                      setSelectedSender(row.fromEmail);
                                      setSelectedAccountId(acc.accountId);
                                      setViewTab("inbox");
                                    }}
                                    title={`Filter email dari ${row.fromEmail} ke ${acc.emailAddress}`}
                                    className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold hover:opacity-85 ${style.badge}`}
                                  >
                                    <span className={`w-2 h-2 rounded-full ${style.dot}`} />
                                    <span>
                                      {acc.label} ({acc.emailAddress})
                                      {acc.ownerName ? ` • ${acc.ownerName}` : ""}
                                    </span>
                                    <span className="opacity-75">[{acc.count}]</span>
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                            {formatCreationTimestamp(row.latestAt)}
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSender(row.fromEmail);
                                setViewTab("inbox");
                              }}
                              className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold hover:bg-blue-100"
                            >
                              Lihat Email
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              /* SPLIT VIEW: LEFT LIST + RIGHT DETAIL READER */
              <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[560px]">
                {/* Left Column: Centralized Email List */}
                <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 max-h-[680px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {loading && messages.length === 0 ? (
                    <div className="py-16 text-center text-xs text-slate-500">
                      <RefreshCw className="w-6 h-6 animate-spin text-blue-600 mx-auto mb-2" />
                      Memuat kotak masuk terpusat...
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="py-16 px-6 text-center text-xs text-slate-500 space-y-2">
                      <Mail className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                      <p className="font-bold text-slate-700 dark:text-slate-200">
                        Belum ada email masuk untuk filter ini.
                      </p>
                      <p>
                        Klik <strong>Sinkronkan Semua Akun</strong> di kanan atas untuk menarik email terbaru dari server IMAP.
                      </p>
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isSelected = selectedMessageId === msg.id;
                      const style =
                        ACCOUNT_COLOR_STYLES[msg.account.colorTag] ||
                        ACCOUNT_COLOR_STYLES.blue;
                      return (
                        <div
                          key={msg.id}
                          onClick={() => openMessageDetail(msg)}
                          className={`p-4 cursor-pointer transition space-y-2 ${
                            isSelected
                              ? "bg-blue-50/80 dark:bg-blue-950/40"
                              : !msg.isRead
                                ? "bg-slate-50/90 dark:bg-slate-800/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/70"
                                : "hover:bg-slate-50 dark:hover:bg-slate-800/30"
                          }`}
                        >
                          {/* Row 1: Sender + Time + Star */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center space-x-2 min-w-0">
                              {!msg.isRead && (
                                <span
                                  title="Belum dibaca"
                                  className="w-2 h-2 rounded-full bg-blue-600 shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                                <span
                                  className={`text-xs truncate block ${
                                    !msg.isRead
                                      ? "font-black text-slate-900 dark:text-white"
                                      : "font-bold text-slate-700 dark:text-slate-200"
                                  }`}
                                >
                                  Dari: {msg.fromName}
                                </span>
                                <span className="text-[11px] font-mono text-slate-500 truncate block">
                                  &lt;{msg.fromEmail}&gt;
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center space-x-1.5 shrink-0">
                              <span className="text-[10px] font-mono text-slate-500">
                                {formatCreationTimestamp(msg.receivedAt)}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleMessageFlag(msg.id, {
                                    isStarred: !msg.isStarred,
                                  });
                                }}
                                title={msg.isStarred ? "Hapus Bintang" : "Beri Bintang"}
                                className="p-0.5 text-slate-400 hover:text-amber-500"
                              >
                                <Star
                                  className={`w-3.5 h-3.5 ${
                                    msg.isStarred
                                      ? "fill-amber-400 text-amber-500"
                                      : ""
                                  }`}
                                />
                              </button>
                            </div>
                          </div>

                          {/* Row 2: Subject & Attachment */}
                          <div className="flex items-center justify-between gap-2">
                            <div
                              className={`text-xs truncate ${
                                !msg.isRead
                                  ? "font-bold text-slate-900 dark:text-white"
                                  : "font-semibold text-slate-700 dark:text-slate-300"
                              }`}
                            >
                              {msg.subject}
                            </div>
                            {msg.hasAttachments && (
                              <span className="inline-flex items-center space-x-0.5 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                                <Paperclip className="w-3 h-3" />
                                <span>{msg.attachmentCount}</span>
                              </span>
                            )}
                          </div>

                          {/* Row 3: Snippet */}
                          {msg.snippet && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                              {msg.snippet}
                            </p>
                          )}

                          {/* Row 4: Explicit Receiver Badge ("Penerima oleh akun siapa") */}
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span
                              className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${style.badge}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                              <span>
                                Diterima: {msg.account.label} ({msg.account.emailAddress})
                                {msg.account.ownerName
                                  ? ` • PIC: ${msg.account.ownerName}`
                                  : ""}
                              </span>
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Right Column: Email Reader Panel */}
                <div className="lg:col-span-7 flex flex-col bg-slate-50/40 dark:bg-slate-950/30">
                  {detailLoading ? (
                    <div className="flex-1 flex items-center justify-center p-12 text-xs text-slate-500">
                      <RefreshCw className="w-5 h-5 animate-spin text-blue-600 mr-2" />
                      Memuat isi email...
                    </div>
                  ) : !activeDetail ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-12 text-center space-y-2 text-slate-400">
                      <MailOpen className="w-10 h-10 opacity-40" />
                      <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                        Pilih email di sebelah kiri untuk membaca detailnya
                      </p>
                      <p className="text-xs max-w-sm">
                        Anda dapat melihat identitas lengkap pengirim, akun email penerima, lampiran, dan membalas pesan secara langsung.
                      </p>
                    </div>
                  ) : (
                    <div className="p-5 sm:p-6 space-y-4 flex-1 flex flex-col">
                      {/* Subject & Action Buttons */}
                      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                        <div className="space-y-1 min-w-0 flex-1">
                          <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white break-words">
                            {activeDetail.subject}
                          </h2>
                          <div className="text-[11px] font-mono text-slate-500">
                            Diterima: {formatCreationTimestamp(activeDetail.receivedAt)} • Folder:{" "}
                            {activeDetail.folderName} (UID #{activeDetail.imapUid})
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setShowReplyModal(true)}
                            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-2xs"
                          >
                            <Reply className="w-3.5 h-3.5" />
                            <span>Balas</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleMessageFlag(activeDetail.id, {
                                isRead: !activeDetail.isRead,
                              })
                            }
                            className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>
                              {activeDetail.isRead ? "Tandai Belum Dibaca" : "Tandai Dibaca"}
                            </span>
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMessage(activeDetail.id)}
                              title="Hapus dari arsip ACTIS"
                              className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Sender & Recipient Metadata Card */}
                      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-bold text-slate-500 mr-2">Pengirim (Dari):</span>
                            <span className="font-black text-slate-900 dark:text-white">
                              {activeDetail.fromRaw}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSender(activeDetail.fromEmail);
                              setViewTab("inbox");
                            }}
                            className="text-[11px] font-bold text-blue-600 hover:underline"
                          >
                            Filter semua dari pengirim ini
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-500">Diterima oleh Akun Login:</span>
                          {(() => {
                            const st =
                              ACCOUNT_COLOR_STYLES[activeDetail.account.colorTag] ||
                              ACCOUNT_COLOR_STYLES.blue;
                            return (
                              <span
                                className={`inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${st.badge}`}
                              >
                                <span className={`w-2 h-2 rounded-full ${st.dot}`} />
                                <span>
                                  {activeDetail.account.label} ({activeDetail.account.emailAddress})
                                  {activeDetail.account.ownerName
                                    ? ` — PIC: ${activeDetail.account.ownerName}`
                                    : ""}
                                </span>
                              </span>
                            );
                          })()}
                        </div>

                        <div className="text-slate-600 dark:text-slate-300">
                          <span className="font-bold text-slate-500 mr-2">Header Kepada (To):</span>
                          <span className="font-mono text-[11px]">
                            {activeDetail.recipientSummary || activeDetail.account.emailAddress}
                          </span>
                        </div>

                        {activeDetail.deliveredTo && (
                          <div className="text-slate-600 dark:text-slate-300">
                            <span className="font-bold text-slate-500 mr-2">Delivered-To:</span>
                            <span className="font-mono text-[11px]">{activeDetail.deliveredTo}</span>
                          </div>
                        )}

                        {activeDetail.readBy && (
                          <div className="text-[11px] text-slate-400">
                            Dibaca oleh <strong>{activeDetail.readBy}</strong>
                            {activeDetail.readAt
                              ? ` pada ${formatCreationTimestamp(activeDetail.readAt)}`
                              : ""}
                          </div>
                        )}
                      </div>

                      {/* Attachments Strip */}
                      {activeDetail.attachments.length > 0 && (
                        <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                          <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center space-x-1.5">
                            <Paperclip className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Lampiran ({activeDetail.attachments.length})</span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {activeDetail.attachments.map((att) => (
                              <a
                                key={att.id}
                                href={`/api/email-inbox/messages/${activeDetail.id}/attachments/${att.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`inline-flex items-center space-x-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${
                                  att.storageOmitted
                                    ? "border-amber-200 bg-amber-50 text-amber-800"
                                    : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-400"
                                }`}
                              >
                                <Download className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                <span className="max-w-[200px] truncate">{att.filename}</span>
                                <span className="text-[10px] text-slate-500 font-mono">
                                  ({formatFileSizeBytes(att.sizeBytes)})
                                  {att.storageOmitted ? " • >8MB" : ""}
                                </span>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Body Viewer Controls */}
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-500">Isi Pesan</span>
                        <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-700 text-[11px]">
                          <button
                            type="button"
                            disabled={!activeDetail.htmlBodySafe}
                            onClick={() => setBodyRenderMode("html")}
                            className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg font-bold disabled:opacity-40 ${
                              bodyRenderMode === "html"
                                ? "bg-blue-600 text-white"
                                : "text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            <Code2 className="w-3 h-3" />
                            <span>HTML Aman</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setBodyRenderMode("text")}
                            className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg font-bold ${
                              bodyRenderMode === "text"
                                ? "bg-blue-600 text-white"
                                : "text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            <FileText className="w-3 h-3" />
                            <span>Teks Polos</span>
                          </button>
                        </div>
                      </div>

                      {/* Sandboxed HTML or Plaintext Body */}
                      {bodyRenderMode === "html" && activeDetail.htmlBodySafe ? (
                        <iframe
                          title={`Isi email ${activeDetail.subject}`}
                          sandbox="allow-popups allow-popups-to-escape-sandbox"
                          referrerPolicy="no-referrer"
                          srcDoc={sandboxHtmlSrcDoc}
                          className="w-full min-h-[380px] flex-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white"
                        />
                      ) : (
                        <pre className="w-full min-h-[320px] flex-1 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-sans text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words overflow-auto">
                          {activeDetail.textBody ||
                            (activeDetail.htmlBodySafe
                              ? activeDetail.htmlBodySafe.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
                              : "(Email tidak memiliki isi teks)")}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Modals */}
      {canManageAccounts && (
        <EmailAccountsModal
          isOpen={showAccountsModal}
          onClose={() => setShowAccountsModal(false)}
          accounts={accounts}
          actisUsers={actisUsers}
          initialViewMode={accountsModalInitMode}
          initialEditAccount={accountsModalEditTarget}
          onChanged={(msg) => {
            if (msg) showToast("success", msg);
            fetchInbox(true);
          }}
        />
      )}

      <EmailReplyModal
        isOpen={showReplyModal}
        onClose={() => setShowReplyModal(false)}
        email={activeDetail}
        gatewayEnabled={gatewayStatus.enabled}
        gatewayConfigured={gatewayStatus.isConfigured}
        gatewayFromEmail={gatewayStatus.fromEmail}
        onSent={(msg) => showToast("success", msg)}
      />
    </div>
  );
}
