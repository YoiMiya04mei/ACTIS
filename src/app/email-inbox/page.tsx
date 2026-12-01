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
  Forward,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Users,
  Settings,
  MailOpen,
  Filter,
  Send,
  Layers,
  Code2,
  FileText,
  PenSquare,
  HardDrive,
  CloudUpload,
  ExternalLink,
  SlidersHorizontal,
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
  type SentEmailDetail,
  type SentEmailSummary,
} from "@/lib/emailInboxTypes";
import {
  DEFAULT_CATEGORY_EMAIL_TEMPLATES,
  DOCUMENT_CATEGORY_LABELS,
  type DocumentEmailCategory,
  type EmailGatewayUserStatus,
} from "@/lib/emailGatewayTypes";
import { EmailAccountsModal } from "@/components/email-inbox/EmailAccountsModal";
import { EmailReplyModal } from "@/components/email-inbox/EmailReplyModal";
import {
  EmailComposeModal,
  type EmailComposeInitialDraft,
} from "@/components/email-inbox/EmailComposeModal";
import EmailGatewaySettingsPanel, {
  type EmailGDriveArchiveStatusProps,
} from "@/components/email-inbox/EmailGatewaySettingsPanel";
import { formatCreationTimestamp } from "@/utils/dateFormatter";

interface InboxSummary {
  totalAccounts: number;
  activeAccounts: number;
  failedAccounts: number;
  totalMessages: number;
  unreadCount: number;
  uniqueSenders: number;
  totalSent: number;
}

interface SenderDirectoryEntry {
  fromEmail: string;
  count: number;
  latestAt: string;
  recipientAccountLabels: string[];
}

type ThunderbirdViewMode = "inbox" | "sent" | "senders" | "redaksi";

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

function getCategoryLabelSafe(cat?: string | null): string {
  if (!cat) return "Email Manual";
  if (cat === "reply") return "Balasan Email";
  if (cat === "compose") return "Tulis Baru";
  return (
    DOCUMENT_CATEGORY_LABELS[cat as DocumentEmailCategory] ||
    cat.toUpperCase()
  );
}

export default function CentralizedEmailInboxPage() {
  const { currentUser, allowedMenus, hasMenuAccess } = useCurrentUser();
  const isAdmin = currentUser?.role === "admin";
  const canViewInbox = hasMenuAccess("email_inbox");
  const fallbackHref = resolveDefaultLandingHref(allowedMenus);

  const [loading, setLoading] = useState(true);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncingAccountId, setSyncingAccountId] = useState<string | null>(null);
  const [syncingGDriveAll, setSyncingGDriveAll] = useState(false);
  const [syncingGDriveSingleKey, setSyncingGDriveSingleKey] = useState<string | null>(null);
  const [authError, setAuthError] = useState<"NONE" | "AUTH_REQUIRED" | "FORBIDDEN">("NONE");
  const [canManageAccounts, setCanManageAccounts] = useState(false);

  const [summary, setSummary] = useState<InboxSummary>({
    totalAccounts: 0,
    activeAccounts: 0,
    failedAccounts: 0,
    totalMessages: 0,
    unreadCount: 0,
    uniqueSenders: 0,
    totalSent: 0,
  });
  const [gdriveStats, setGdriveStats] = useState<EmailGDriveArchiveStatusProps>({
    inboxSynced: 0,
    inboxPending: 0,
    inboxFailed: 0,
    sentSynced: 0,
    sentPending: 0,
    sentFailed: 0,
  });
  const [gdriveConnected, setGdriveConnected] = useState(false);

  const [accounts, setAccounts] = useState<EmailInboxAccountPublic[]>([]);
  const [messages, setMessages] = useState<ReceivedEmailSummary[]>([]);
  const [filteredTotal, setFilteredTotal] = useState(0);
  const [sentMessages, setSentMessages] = useState<SentEmailSummary[]>([]);
  const [sentTotal, setSentTotal] = useState(0);
  const [senderDirectory, setSenderDirectory] = useState<SenderDirectoryEntry[]>([]);
  const [actisUsers, setActisUsers] = useState<
    Array<{ id: string; nama: string; email: string; role: string }>
  >([]);
  const [gatewayStatus, setGatewayStatus] = useState<EmailGatewayUserStatus>({
    enabled: false,
    isConfigured: false,
    fromEmail: "",
    fromName: "",
    defaultCc: "",
    signatureText: "",
    categoryTemplates: DEFAULT_CATEGORY_EMAIL_TEMPLATES,
    senderAccounts: [],
  });

  // Thunderbird navigation & filters
  const [viewMode, setViewMode] = useState<ThunderbirdViewMode>("inbox");
  const [selectedAccountId, setSelectedAccountId] = useState<string>("ALL");
  const [selectedSender, setSelectedSender] = useState<string>("ALL");
  const [readFilter, setReadFilter] = useState<
    "ALL" | "UNREAD" | "READ" | "STARRED" | "HAS_ATTACHMENT"
  >("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Reader pane states (Inbox + Sent)
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activeDetail, setActiveDetail] = useState<ReceivedEmailDetail | null>(null);

  const [selectedSentId, setSelectedSentId] = useState<string | null>(null);
  const [sentDetailLoading, setSentDetailLoading] = useState(false);
  const [activeSentDetail, setActiveSentDetail] = useState<SentEmailDetail | null>(null);

  const [bodyRenderMode, setBodyRenderMode] = useState<"html" | "text">("html");

  // Modals & Banner
  const [showAccountsModal, setShowAccountsModal] = useState(false);
  const [accountsModalInitMode, setAccountsModalInitMode] = useState<"list" | "form">("list");
  const [accountsModalEditTarget, setAccountsModalEditTarget] =
    useState<EmailInboxAccountPublic | null>(null);
  const [showReplyModal, setShowReplyModal] = useState(false);
  const [showComposeModal, setShowComposeModal] = useState(false);
  const [composeInitialDraft, setComposeInitialDraft] =
    useState<EmailComposeInitialDraft | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Sync URL ?tab=redaksi or ?folder=sent cleanly on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const tab = sp.get("tab") || sp.get("folder");
    if (tab === "redaksi" || tab === "gateway") {
      setViewMode("redaksi");
    } else if (tab === "sent") {
      setViewMode("sent");
    } else if (tab === "senders") {
      setViewMode("senders");
    }
  }, []);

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
          throw new Error(json.error || "Gagal memuat data pusat email.");
        }

        setAuthError("NONE");
        setCanManageAccounts(Boolean(json.canManageAccounts));
        setSummary(
          json.data.summary || {
            totalAccounts: 0,
            activeAccounts: 0,
            failedAccounts: 0,
            totalMessages: 0,
            unreadCount: 0,
            uniqueSenders: 0,
            totalSent: 0,
          }
        );
        if (json.data.gdriveStats) {
          setGdriveStats(json.data.gdriveStats);
        }
        setGdriveConnected(Boolean(json.data.gdriveArchive?.connection?.isConfigured));
        setAccounts(json.data.accounts || []);
        setMessages(json.data.messages || []);
        setFilteredTotal(json.data.filteredTotal ?? 0);
        setSentMessages(json.data.sentMessages || []);
        setSentTotal(json.data.sentTotal ?? 0);
        setSenderDirectory(json.data.senderDirectory || []);
        setGatewayStatus(
          json.data.gatewayStatus || {
            enabled: false,
            isConfigured: false,
            fromEmail: "",
            fromName: "",
            defaultCc: "",
            signatureText: "",
            categoryTemplates: DEFAULT_CATEGORY_EMAIL_TEMPLATES,
            senderAccounts: [],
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

  const openSentDetail = useCallback(async (msg: SentEmailSummary) => {
    setSelectedSentId(msg.id);
    setSentDetailLoading(true);
    try {
      const res = await fetch(`/api/email-inbox/sent/${msg.id}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal memuat detail email terkirim.");
      }
      const detail = json.data as SentEmailDetail;
      setActiveSentDetail(detail);
      setBodyRenderMode(detail.htmlBodySafe ? "html" : "text");
    } catch (err: any) {
      showToast("error", err?.message || "Gagal memuat detail email terkirim.");
    } finally {
      setSentDetailLoading(false);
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

  const handleSyncPendingGDrive = async () => {
    setSyncingGDriveAll(true);
    try {
      const res = await fetch("/api/email-inbox/gdrive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_all_pending", maxBatch: 25 }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal mengarsipkan email ke Google Drive.");
      }
      showToast("success", json.message);
      await fetchInbox(true);
    } catch (err: any) {
      showToast("error", err?.message || "Gagal sinkronisasi Google Drive.");
      await fetchInbox(true);
    } finally {
      setSyncingGDriveAll(false);
    }
  };

  const handleSyncSingleEmailToGDrive = async (
    direction: "INBOX" | "SENT",
    id: string
  ) => {
    const lockKey = `${direction}:${id}`;
    setSyncingGDriveSingleKey(lockKey);
    try {
      const res = await fetch("/api/email-inbox/gdrive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_single", direction, id }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || json.message || "Gagal mengarsipkan email ke Google Drive.");
      }
      showToast("success", json.message);
      await fetchInbox(true);
      if (direction === "INBOX" && activeDetail?.id === id) {
        const refRes = await fetch(`/api/email-inbox/messages/${id}`, { cache: "no-store" });
        const refJson = await refRes.json().catch(() => null);
        if (refJson?.success) setActiveDetail(refJson.data);
      } else if (direction === "SENT" && activeSentDetail?.id === id) {
        const refRes = await fetch(`/api/email-inbox/sent/${id}`, { cache: "no-store" });
        const refJson = await refRes.json().catch(() => null);
        if (refJson?.success) setActiveSentDetail(refJson.data);
      }
    } catch (err: any) {
      showToast("error", err?.message || "Gagal upload ke Google Drive.");
    } finally {
      setSyncingGDriveSingleKey(null);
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

  const handleDeleteSentMessage = async (sentId: string) => {
    if (!isAdmin) return;
    if (!window.confirm("Hapus riwayat email terkirim ini dari database ACTIS?")) {
      return;
    }

    try {
      const res = await fetch(`/api/email-inbox/sent/${sentId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error);
      if (selectedSentId === sentId) {
        setSelectedSentId(null);
        setActiveSentDetail(null);
      }
      showToast("success", json.message);
      await fetchInbox(true);
    } catch (err: any) {
      showToast("error", err?.message || "Gagal menghapus riwayat terkirim.");
    }
  };

  const openNewCompose = (draft?: EmailComposeInitialDraft) => {
    setComposeInitialDraft(draft || null);
    setShowComposeModal(true);
  };

  const senderMatrix = useMemo(() => buildSenderAggregates(messages), [messages]);
  const sandboxHtmlSrcDoc = useMemo(() => {
    const html =
      viewMode === "sent" ? activeSentDetail?.htmlBodySafe : activeDetail?.htmlBodySafe;
    if (!html) return "";
    return buildSafeSandboxSrcDoc(html);
  }, [viewMode, activeDetail?.htmlBodySafe, activeSentDetail?.htmlBodySafe]);

  const gdriveTotalSynced = gdriveStats.inboxSynced + gdriveStats.sentSynced;
  const gdriveTotalPending =
    gdriveStats.inboxPending +
    gdriveStats.sentPending +
    gdriveStats.inboxFailed +
    gdriveStats.sentFailed;

  if (authError === "AUTH_REQUIRED") {
    return (
      <div className="max-w-xl mx-auto mt-16 p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-4 shadow-sm">
        <Lock className="w-10 h-10 text-amber-500 mx-auto" />
        <h2 className="text-lg font-black text-slate-900 dark:text-white">
          Sesi Login Diperlukan
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Silakan masuk terlebih dahulu untuk mengakses Pusat Email &amp; Gateway ACTIS.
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
          <strong>Kotak Masuk &amp; Email Gateway</strong>. Hubungi Administrator jika akses diperlukan.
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
    <div className="space-y-4">
      {/* Unified Thunderbird Top Header Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight flex items-center space-x-2">
              <Inbox className="w-6 h-6 text-blue-600" />
              <span>Kotak Masuk, Email Gateway &amp; Arsip</span>
            </h1>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
              Thunderbird Hub &bull; {summary.activeAccounts} Akun Aktif
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Kelola multi-akun email (IMAP/SMTP), pilih akun pengirim saat kirim surat, atur kata-kata redaksi kategori surat, &amp; arsipkan ke Google Drive.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              openNewCompose(
                selectedAccountId !== "ALL" && selectedAccountId !== "GLOBAL"
                  ? { senderAccountId: selectedAccountId }
                  : undefined
              )
            }
            className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black shadow-sm cursor-pointer"
          >
            <PenSquare className="w-4 h-4" />
            <span>Tulis Email Baru</span>
          </button>

          <button
            type="button"
            onClick={handleSyncAll}
            disabled={syncingAll || accounts.length === 0}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? "animate-spin" : ""}`} />
            <span>{syncingAll ? "Menarik Email..." : "Sinkron IMAP"}</span>
          </button>

          <button
            type="button"
            onClick={handleSyncPendingGDrive}
            disabled={syncingGDriveAll || !gdriveConnected}
            title={
              gdriveConnected
                ? "Upload email yang belum tersimpan ke Google Drive"
                : "Hubungkan Google Drive ACTIS di menu Backup Config atau tab Redaksi & Gateway"
            }
            className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-200 text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <CloudUpload className={`w-3.5 h-3.5 ${syncingGDriveAll ? "animate-pulse" : ""}`} />
            <span>
              {syncingGDriveAll
                ? "Sync Drive..."
                : `Arsip GDrive (${gdriveTotalSynced}${
                    gdriveTotalPending > 0 ? ` / ${gdriveTotalPending} antre` : ""
                  })`}
            </span>
          </button>

          {canManageAccounts && (
            <button
              type="button"
              onClick={() => {
                setAccountsModalEditTarget(null);
                setAccountsModalInitMode(accounts.length === 0 ? "form" : "list");
                setShowAccountsModal(true);
              }}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-blue-600" />
              <span>Kelola Akun ({accounts.length})</span>
            </button>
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

      {/* Compact Thunderbird Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="px-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Kotak Masuk</span>
            <Inbox className="w-3.5 h-3.5 text-blue-600" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-black text-slate-900 dark:text-white">
              {summary.totalMessages}
            </span>
            {summary.unreadCount > 0 && (
              <span className="text-[11px] font-bold text-blue-600">
                {summary.unreadCount} belum dibaca
              </span>
            )}
          </div>
        </div>

        <div className="px-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Terkirim (Sent)</span>
            <Send className="w-3.5 h-3.5 text-indigo-600" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-black text-slate-900 dark:text-white">
              {summary.totalSent}
            </span>
            <span className="text-[11px] text-slate-500">surat &amp; balasan</span>
          </div>
        </div>

        <div className="px-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Akun Email</span>
            <Mail className="w-3.5 h-3.5 text-sky-600" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-black text-slate-900 dark:text-white">
              {summary.totalAccounts}
            </span>
            <span className="text-[11px] text-slate-500">{summary.activeAccounts} aktif</span>
          </div>
        </div>

        <div className="px-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Pengirim Unik</span>
            <Users className="w-3.5 h-3.5 text-violet-600" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-black text-slate-900 dark:text-white">
              {summary.uniqueSenders}
            </span>
            <span className="text-[11px] text-slate-500">pengirim terdata</span>
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 px-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Arsip Google Drive</span>
            <HardDrive className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-black text-emerald-600">
              {gdriveTotalSynced}
            </span>
            <span className="text-[11px] text-slate-500">
              {gdriveConnected
                ? gdriveTotalPending > 0
                  ? `${gdriveTotalPending} antre`
                  : "terarsip penuh"
                : "Drive belum aktif"}
            </span>
          </div>
        </div>
      </div>

      {/* Onboarding CTA if zero email accounts */}
      {accounts.length === 0 && !loading && viewMode !== "redaksi" && (
        <div className="p-6 rounded-2xl bg-gradient-to-br from-blue-50 via-white to-indigo-50 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/30 border border-blue-200 dark:border-blue-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              Hubungkan Akun Email Pertama Anda
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
              Tambahkan login email (Gmail, Outlook, cPanel/Roundcube, atau IMAP/SMTP Custom). Semua email masuk, email terkirim, dan pengiriman surat resmi akan terpusat dan dapat dicadangkan otomatis ke Google Drive.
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
              className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black shadow-sm shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Akun Email Sekarang</span>
            </button>
          )}
        </div>
      )}

      {/* THUNDERBIRD WORKSPACE CONTAINER */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* PANE 1: LEFT FOLDER & ACCOUNT TREE */}
        <aside className="xl:col-span-3 2xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shadow-2xs space-y-4">
          <button
            type="button"
            onClick={() =>
              openNewCompose(
                selectedAccountId !== "ALL" && selectedAccountId !== "GLOBAL"
                  ? { senderAccountId: selectedAccountId }
                  : undefined
              )
            }
            className="w-full py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center justify-center gap-2 shadow-xs cursor-pointer"
          >
            <PenSquare className="w-4 h-4" />
            <span>Tulis Email Baru</span>
          </button>

          {/* Primary Folders */}
          <div className="space-y-1">
            <div className="px-2 text-[10px] font-black uppercase tracking-wider text-slate-400">
              Folder Email
            </div>
            <button
              type="button"
              onClick={() => {
                setViewMode("inbox");
                setReadFilter("ALL");
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                viewMode === "inbox" && readFilter === "ALL"
                  ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                  : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <span className="flex items-center gap-2">
                <Inbox className="w-4 h-4 text-blue-600" />
                <span>Kotak Masuk</span>
              </span>
              <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-bold">
                {summary.unreadCount > 0 ? summary.unreadCount : summary.totalMessages}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode("inbox");
                setReadFilter("UNREAD");
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                viewMode === "inbox" && readFilter === "UNREAD"
                  ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                  : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <span className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-amber-500" />
                <span>Belum Dibaca</span>
              </span>
              <span className="text-[11px] font-mono">{summary.unreadCount}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode("inbox");
                setReadFilter("STARRED");
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                viewMode === "inbox" && readFilter === "STARRED"
                  ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                  : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <span className="flex items-center gap-2">
                <Star className="w-4 h-4 text-amber-400" />
                <span>Berbintang</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode("sent");
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                viewMode === "sent"
                  ? "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300"
                  : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <span className="flex items-center gap-2">
                <Send className="w-4 h-4 text-indigo-600" />
                <span>Terkirim (Sent)</span>
              </span>
              <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-bold">
                {summary.totalSent}
              </span>
            </button>
          </div>

          {/* Accounts Tree */}
          <div className="space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="px-2 flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400">
              <span>Akun Email ({accounts.length})</span>
              {canManageAccounts && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountsModalEditTarget(null);
                    setAccountsModalInitMode("form");
                    setShowAccountsModal(true);
                  }}
                  className="text-blue-600 hover:underline cursor-pointer"
                >
                  + Tambah
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedAccountId("ALL");
                if (viewMode === "senders" || viewMode === "redaksi") {
                  setViewMode("inbox");
                }
              }}
              className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                selectedAccountId === "ALL" && (viewMode === "inbox" || viewMode === "sent")
                  ? "bg-slate-900 dark:bg-blue-600 text-white"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <span>Semua Akun Email</span>
              <span className="text-[10px] opacity-80">{summary.totalMessages}</span>
            </button>

            <div className="space-y-1 max-h-[240px] overflow-y-auto pr-0.5">
              {accounts.map((acc) => {
                const style = ACCOUNT_COLOR_STYLES[acc.colorTag] || ACCOUNT_COLOR_STYLES.blue;
                const active = selectedAccountId === acc.id;
                return (
                  <div
                    key={acc.id}
                    className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 border transition ${
                      active
                        ? "bg-blue-50/90 dark:bg-blue-950/50 border-blue-300 dark:border-blue-800"
                        : "border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAccountId(acc.id);
                        if (viewMode === "senders" || viewMode === "redaksi") {
                          setViewMode("inbox");
                        }
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} />
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {acc.label}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 truncate pl-3.5">
                        {acc.emailAddress}
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0 ml-1">
                      {acc.unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold">
                          {acc.unreadCount}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSyncOneAccount(acc.id)}
                        disabled={syncingAccountId === acc.id}
                        title={`Tarik email ${acc.emailAddress}`}
                        className="p-1 rounded-lg text-slate-400 hover:text-emerald-600 cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${syncingAccountId === acc.id ? "animate-spin text-emerald-600" : ""}`}
                        />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Analytics & Redaksi Gateway Settings */}
          <div className="space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="px-2 text-[10px] font-black uppercase tracking-wider text-slate-400">
              Laporan &amp; Konfigurasi
            </div>
            <button
              type="button"
              onClick={() => setViewMode("senders")}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                viewMode === "senders"
                  ? "bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300"
                  : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <span className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-violet-600" />
                <span>Rekap Pengirim</span>
              </span>
              <span className="text-[11px] font-mono">{senderMatrix.length}</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode("redaksi")}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                viewMode === "redaksi"
                  ? "bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800"
                  : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-sky-600" />
                <span>Redaksi &amp; Gateway</span>
              </span>
            </button>
          </div>
        </aside>

        {/* PANE 2 + PANE 3: MAIN THUNDERBIRD CONTENT AREA */}
        <section className="xl:col-span-9 2xl:col-span-10 min-w-0">
          {viewMode === "redaksi" ? (
            <EmailGatewaySettingsPanel
              gdriveStats={gdriveStats}
              onUpdated={() => fetchInbox(true)}
              onSyncGDriveAll={handleSyncPendingGDrive}
              syncingGDrive={syncingGDriveAll}
            />
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xs overflow-hidden">
              {/* Toolbar Filter */}
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider">
                    {viewMode === "inbox"
                      ? `Kotak Masuk (${filteredTotal})`
                      : viewMode === "sent"
                        ? `Riwayat Terkirim (${sentTotal})`
                        : `Rekap Pengirim & Penerima (${senderMatrix.length})`}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari subjek, email, surat..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  {viewMode === "inbox" && (
                    <>
                      <div className="inline-flex items-center space-x-1">
                        <Filter className="w-3.5 h-3.5 text-slate-400" />
                        <select
                          value={selectedSender}
                          onChange={(e) => setSelectedSender(e.target.value)}
                          className="max-w-[200px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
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
                        className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                      >
                        <MailOpen className="w-3.5 h-3.5 text-blue-600" />
                        <span>Tandai Dibaca</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Active Filters Strip */}
              {(selectedAccountId !== "ALL" ||
                selectedSender !== "ALL" ||
                readFilter !== "ALL" ||
                searchQuery.trim()) && (
                <div className="px-4 py-2 bg-blue-50/60 dark:bg-blue-950/30 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-200">
                    <span className="font-bold">Filter aktif:</span>
                    {selectedAccountId !== "ALL" && (
                      <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 font-semibold">
                        Akun:{" "}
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
                    className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                  >
                    Reset Filter
                  </button>
                </div>
              )}

              {viewMode === "senders" ? (
                /* SENDER <-> RECIPIENT MATRIX */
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
                                        setViewMode("inbox");
                                      }}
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
                                  setViewMode("inbox");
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
              ) : viewMode === "sent" ? (
                /* SENT FOLDER 2-PANE SPLIT */
                <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[600px]">
                  <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 max-h-[700px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {loading && sentMessages.length === 0 ? (
                      <div className="py-16 text-center text-xs text-slate-500">
                        <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto mb-2" />
                        Memuat riwayat email terkirim...
                      </div>
                    ) : sentMessages.length === 0 ? (
                      <div className="py-16 px-6 text-center text-xs text-slate-500 space-y-2">
                        <Send className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                        <p className="font-bold text-slate-700 dark:text-slate-200">
                          Belum ada riwayat email terkirim.
                        </p>
                        <p>
                          Setiap surat (RFO, Surat Tugas, Berita Acara, Permit, Voucher), balasan, atau email baru yang Anda kirim akan terekam di sini.
                        </p>
                      </div>
                    ) : (
                      sentMessages.map((msg) => {
                        const isSelected = selectedSentId === msg.id;
                        const style = msg.account
                          ? ACCOUNT_COLOR_STYLES[msg.account.colorTag] || ACCOUNT_COLOR_STYLES.blue
                          : ACCOUNT_COLOR_STYLES.indigo;
                        return (
                          <div
                            key={msg.id}
                            onClick={() => openSentDetail(msg)}
                            className={`p-3.5 cursor-pointer transition space-y-1.5 ${
                              isSelected
                                ? "bg-indigo-50/80 dark:bg-indigo-950/40"
                                : "hover:bg-slate-50 dark:hover:bg-slate-800/30"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-xs font-black text-slate-900 dark:text-white truncate block">
                                  Kepada: {msg.recipientSummary || "-"}
                                </span>
                                <span className="text-[11px] font-mono text-slate-500 truncate block">
                                  Dari: {msg.senderEmail} &bull; Oleh: {msg.sentBy}
                                </span>
                              </div>
                              <span className="text-[10px] font-mono text-slate-500 shrink-0">
                                {formatCreationTimestamp(msg.sentAt)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                                {msg.subject}
                              </div>
                              {msg.attachmentCount > 0 && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                                  <Paperclip className="w-3 h-3" />
                                  <span>{msg.attachmentCount}</span>
                                </span>
                              )}
                            </div>

                            {msg.snippet && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                                {msg.snippet}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${style.badge}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                                <span>
                                  {msg.account
                                    ? `${msg.account.label} (${msg.account.emailAddress})`
                                    : `Gateway (${msg.senderEmail})`}
                                </span>
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-bold">
                                {getCategoryLabelSafe(msg.category)}
                              </span>
                              {msg.status === "FAILED" ? (
                                <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 text-[10px] font-bold">
                                  Gagal Kirim
                                </span>
                              ) : msg.gdriveStatus === "SYNCED" ? (
                                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                  GDrive OK
                                </span>
                              ) : msg.gdriveStatus === "FAILED" ? (
                                <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                                  GDrive Gagal
                                </span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Right Column: Sent Email Reader */}
                  <div className="lg:col-span-7 flex flex-col bg-slate-50/40 dark:bg-slate-950/30">
                    {sentDetailLoading ? (
                      <div className="flex-1 flex items-center justify-center p-12 text-xs text-slate-500">
                        <RefreshCw className="w-5 h-5 animate-spin text-indigo-600 mr-2" />
                        Memuat detail email terkirim...
                      </div>
                    ) : !activeSentDetail ? (
                      <div className="flex-1 flex flex-col items-center justify-center p-12 text-center space-y-2 text-slate-400">
                        <Send className="w-10 h-10 opacity-40" />
                        <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                          Pilih email terkirim di sebelah kiri untuk melihat detail
                        </p>
                        <p className="text-xs max-w-sm">
                          Lihat isi surat/email yang telah dikirim, status arsip Google Drive, lampiran, dan kirim ulang jika diperlukan.
                        </p>
                      </div>
                    ) : (
                      <div className="p-5 space-y-4 flex-1 flex flex-col">
                        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[11px] font-bold">
                                {getCategoryLabelSafe(activeSentDetail.category)}
                              </span>
                              {activeSentDetail.documentNumber && (
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-mono font-bold">
                                  {activeSentDetail.documentNumber}
                                </span>
                              )}
                            </div>
                            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white break-words">
                              {activeSentDetail.subject}
                            </h2>
                            <div className="text-[11px] font-mono text-slate-500">
                              Dikirim: {formatCreationTimestamp(activeSentDetail.sentAt)} &bull; Oleh:{" "}
                              <strong>{activeSentDetail.sentBy}</strong>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                openNewCompose({
                                  modeTitle: "Kirim Ulang / Teruskan Email",
                                  senderAccountId: activeSentDetail.accountId || undefined,
                                  to: activeSentDetail.toAddresses.map((x) => x.address).join(", "),
                                  cc: activeSentDetail.ccAddresses.map((x) => x.address).join(", "),
                                  subject: activeSentDetail.subject,
                                  bodyText: activeSentDetail.bodyText,
                                })
                              }
                              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-2xs cursor-pointer"
                            >
                              <Forward className="w-3.5 h-3.5" />
                              <span>Kirim Ulang / Teruskan</span>
                            </button>

                            {activeSentDetail.gdriveStatus === "SYNCED" &&
                            activeSentDetail.gdriveFileUrl ? (
                              <a
                                href={activeSentDetail.gdriveFileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Buka di Drive</span>
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  handleSyncSingleEmailToGDrive("SENT", activeSentDetail.id)
                                }
                                disabled={
                                  syncingGDriveSingleKey === `SENT:${activeSentDetail.id}` ||
                                  !gdriveConnected
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-800 text-xs font-bold hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                              >
                                <CloudUpload className="w-3.5 h-3.5" />
                                <span>Arsipkan ke GDrive</span>
                              </button>
                            )}

                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDeleteSentMessage(activeSentDetail.id)}
                                className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                          <div>
                            <span className="font-bold text-slate-500 mr-2">Pengirim (Akun):</span>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {activeSentDetail.senderName} &lt;{activeSentDetail.senderEmail}&gt;
                            </span>
                          </div>
                          <div>
                            <span className="font-bold text-slate-500 mr-2">Kepada / CC:</span>
                            <span className="font-mono text-[11px] text-slate-700 dark:text-slate-200">
                              {activeSentDetail.recipientSummary || "-"}
                            </span>
                          </div>
                          {activeSentDetail.attachmentNames.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <span className="font-bold text-slate-500 mr-1">Lampiran:</span>
                              {activeSentDetail.attachmentNames.map((name, i) => (
                                <span
                                  key={i}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold"
                                >
                                  <Paperclip className="w-3 h-3 text-indigo-600" />
                                  {name}
                                </span>
                              ))}
                            </div>
                          )}
                          {activeSentDetail.errorMessage && (
                            <div className="text-rose-600 font-semibold">
                              Error Pengiriman: {activeSentDetail.errorMessage}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-500">Isi Email Terkirim</span>
                          {activeSentDetail.htmlBodySafe && (
                            <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-700 text-[11px]">
                              <button
                                type="button"
                                onClick={() => setBodyRenderMode("html")}
                                className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg font-bold ${
                                  bodyRenderMode === "html"
                                    ? "bg-indigo-600 text-white"
                                    : "text-slate-600 dark:text-slate-300"
                                }`}
                              >
                                <Code2 className="w-3 h-3" />
                                <span>HTML</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setBodyRenderMode("text")}
                                className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg font-bold ${
                                  bodyRenderMode === "text"
                                    ? "bg-indigo-600 text-white"
                                    : "text-slate-600 dark:text-slate-300"
                                }`}
                              >
                                <FileText className="w-3 h-3" />
                                <span>Teks</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {bodyRenderMode === "html" && activeSentDetail.htmlBodySafe ? (
                          <iframe
                            title={`Email terkirim ${activeSentDetail.subject}`}
                            sandbox="allow-popups allow-popups-to-escape-sandbox"
                            referrerPolicy="no-referrer"
                            srcDoc={sandboxHtmlSrcDoc}
                            className="w-full min-h-[380px] flex-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white"
                          />
                        ) : (
                          <pre className="w-full min-h-[320px] flex-1 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-sans text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words overflow-auto">
                            {activeSentDetail.bodyText}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* INBOX 2-PANE SPLIT (TOTAL 3-PANE THUNDERBIRD WITH LEFT SIDEBAR) */
                <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[600px]">
                  {/* Middle Column: Centralized Email List */}
                  <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 max-h-[700px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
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
                          Klik <strong>Sinkron IMAP</strong> di atas untuk menarik email terbaru.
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
                            className={`p-3.5 cursor-pointer transition space-y-1.5 ${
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
                                    {msg.fromName}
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
                                      msg.isStarred ? "fill-amber-400 text-amber-500" : ""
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

                            {/* Row 4: Account Badge + GDrive Badge */}
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <span
                                className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${style.badge}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                                <span>
                                  {msg.account.label} ({msg.account.emailAddress})
                                </span>
                              </span>
                              {msg.gdriveStatus === "SYNCED" && (
                                <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                  Drive OK
                                </span>
                              )}
                              {msg.gdriveStatus === "FAILED" && (
                                <span className="px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                                  Drive Gagal
                                </span>
                              )}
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
                          Anda dapat membalas dari akun email pilihan, meneruskan pesan, mengunduh lampiran, atau mengarsipkan ke Google Drive.
                        </p>
                      </div>
                    ) : (
                      <div className="p-5 space-y-4 flex-1 flex flex-col">
                        {/* Subject & Action Buttons */}
                        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                          <div className="space-y-1 min-w-0 flex-1">
                            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white break-words">
                              {activeDetail.subject}
                            </h2>
                            <div className="text-[11px] font-mono text-slate-500">
                              Diterima: {formatCreationTimestamp(activeDetail.receivedAt)} &bull;{" "}
                              {activeDetail.folderName} (UID #{activeDetail.imapUid})
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setShowReplyModal(true)}
                              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-2xs cursor-pointer"
                            >
                              <Reply className="w-3.5 h-3.5" />
                              <span>Balas</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                openNewCompose({
                                  modeTitle: "Teruskan Email (Forward)",
                                  senderAccountId: activeDetail.accountId,
                                  subject: /^fwd:/i.test(activeDetail.subject)
                                    ? activeDetail.subject
                                    : `Fwd: ${activeDetail.subject}`,
                                  bodyText: `\n\n---------- Pesan Diteruskan ----------\nDari: ${activeDetail.fromRaw}\nTanggal: ${formatCreationTimestamp(
                                    activeDetail.receivedAt
                                  )}\nSubjek: ${activeDetail.subject}\nKepada: ${
                                    activeDetail.recipientSummary || activeDetail.account.emailAddress
                                  }\n\n${activeDetail.textBody || activeDetail.snippet || ""}`,
                                })
                              }
                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
                            >
                              <Forward className="w-3.5 h-3.5" />
                              <span>Teruskan</span>
                            </button>

                            {activeDetail.gdriveStatus === "SYNCED" &&
                            activeDetail.gdriveFileUrl ? (
                              <a
                                href={activeDetail.gdriveFileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Buka di Drive</span>
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  handleSyncSingleEmailToGDrive("INBOX", activeDetail.id)
                                }
                                disabled={
                                  syncingGDriveSingleKey === `INBOX:${activeDetail.id}` ||
                                  !gdriveConnected
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-800 text-xs font-bold hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                              >
                                <CloudUpload className="w-3.5 h-3.5" />
                                <span>Arsip GDrive</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                handleToggleMessageFlag(activeDetail.id, {
                                  isRead: !activeDetail.isRead,
                                })
                              }
                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              <span>{activeDetail.isRead ? "Belum Dibaca" : "Dibaca"}</span>
                            </button>

                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDeleteMessage(activeDetail.id)}
                                title="Hapus dari arsip ACTIS"
                                className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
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
                                setViewMode("inbox");
                              }}
                              className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                            >
                              Filter pengirim ini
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
                              <span className="font-mono text-[11px]">
                                {activeDetail.deliveredTo}
                              </span>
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
                                ? activeDetail.htmlBodySafe
                                    .replace(/<[^>]+>/g, " ")
                                    .replace(/\s+/g, " ")
                                    .trim()
                                : "(Email tidak memiliki isi teks)")}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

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
        senderAccounts={gatewayStatus.senderAccounts || []}
        gatewayEnabled={gatewayStatus.enabled}
        gatewayConfigured={gatewayStatus.isConfigured}
        gatewayFromEmail={gatewayStatus.fromEmail}
        onSent={(msg) => {
          showToast("success", msg);
          fetchInbox(true);
        }}
        onOpenRedaksiTab={() => setViewMode("redaksi")}
      />

      <EmailComposeModal
        isOpen={showComposeModal}
        onClose={() => setShowComposeModal(false)}
        senderAccounts={gatewayStatus.senderAccounts || []}
        globalEnabled={gatewayStatus.enabled}
        globalConfigured={gatewayStatus.isConfigured}
        globalFromName={gatewayStatus.fromName}
        globalFromEmail={gatewayStatus.fromEmail}
        defaultCc={gatewayStatus.defaultCc || ""}
        signatureText={gatewayStatus.signatureText || ""}
        categoryTemplates={gatewayStatus.categoryTemplates}
        initialDraft={composeInitialDraft}
        onSent={(msg) => {
          showToast("success", msg);
          setViewMode("sent");
          fetchInbox(true);
        }}
        onOpenRedaksiTab={() => setViewMode("redaksi")}
      />
    </div>
  );
}
