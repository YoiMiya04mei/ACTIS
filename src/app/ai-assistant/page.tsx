"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  Sparkles,
  Settings,
  Send,
  ShieldCheck,
  ShieldAlert,
  Play,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Lock,
  ChevronDown,
  ChevronRight,
  Cpu,
  Wrench,
  ImagePlus,
  X,
  Save,
  History,
  MessageSquare,
  Download,
  FileText,
  FileSpreadsheet,
  Presentation,
  FileCode2,
  FileArchive,
  Paperclip,
  File as FileIcon,
} from "lucide-react";
import { useCurrentUser } from "@/context/UserContext";
import { AiSettingsModal } from "@/components/ai/AiSettingsModal";
import { AiMarkdownRenderer } from "@/components/ai/AiMarkdownRenderer";
import { AiHistorySidebar } from "@/components/ai/AiHistorySidebar";
import type {
  SerializedAiChatMessage,
  SerializedAiChatSessionSummary,
} from "@/lib/aiHistoryStore";
import type { AiGeneratedFileMeta } from "@/lib/aiFileGenerator";
import type {
  AiExecutionPolicy,
  AiProviderType,
  SafeAiSettings,
} from "@/lib/aiSettingsStore";
import type {
  AiPendingCommandAction,
  AiPendingDevicePayload,
  AiToolTrace,
} from "@/lib/aiTools";
import {
  ALLOWED_AI_IMAGE_MIMES,
  MAX_AI_IMAGE_BYTES,
} from "@/lib/aiImageUtils";
import {
  MAX_AI_FILES_PER_MESSAGE,
  MAX_AI_FILE_BYTES,
  MAX_AI_TOTAL_UPLOAD_BYTES,
  getAttachmentBadgeLabel,
  inferClientAttachmentCategory,
  type AiAttachmentCategory,
} from "@/lib/aiFileTypes";

interface UploadedChatImage {
  id: string;
  kind?: "image" | "file";
  name: string;
  mimeType: string;
  dataUrl?: string;
  sizeBytes: number;
  omitted?: boolean;
  category?: AiAttachmentCategory;
  fileExt?: string;
  summary?: string;
  entryCount?: number;
  pageCount?: number;
  truncated?: boolean;
  rawFile?: File;
}

interface NetworkDeviceOption {
  id: string;
  name: string;
  host: string;
  port: number;
  vendor: string;
  platform?: string | null;
  device_group?: string | null;
  protocol: string;
  last_status?: string | null;
  pop_site?: { id: string; site_id: string; nama_pic: string } | null;
}

interface ApprovalExecutionState {
  status: "pending" | "executing" | "executed" | "rejected" | "error";
  output?: string;
  error?: string;
  durationMs?: number;
}

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  images?: UploadedChatImage[];
  createdAt: string;
  provider?: AiProviderType;
  model?: string;
  traces?: AiToolTrace[];
  pendingApprovals?: AiPendingCommandAction[];
  generatedFiles?: AiGeneratedFileMeta[];
  tokensUsed?: number | null;
  isError?: boolean;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileFormatBadge(format: string): {
  label: string;
  classes: string;
  icon: "doc" | "sheet" | "ppt" | "code";
} {
  switch (format.toLowerCase()) {
    case "docx":
      return {
        label: "WORD (.DOCX)",
        classes: "bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300 border-blue-200 dark:border-blue-800",
        icon: "doc",
      };
    case "xlsx":
    case "csv":
      return {
        label: format.toLowerCase() === "xlsx" ? "EXCEL (.XLSX)" : "CSV (.CSV)",
        classes: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
        icon: "sheet",
      };
    case "pptx":
      return {
        label: "PPT (.PPTX)",
        classes: "bg-orange-100 text-orange-800 dark:bg-orange-950/70 dark:text-orange-300 border-orange-200 dark:border-orange-800",
        icon: "ppt",
      };
    case "pdf":
      return {
        label: "PDF (.PDF)",
        classes: "bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border-rose-200 dark:border-rose-800",
        icon: "doc",
      };
    case "png":
      return {
        label: "SCREENSHOT (.PNG)",
        classes: "bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300 border-violet-200 dark:border-violet-800",
        icon: "code",
      };
    default:
      return {
        label: format.toUpperCase(),
        classes: "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700",
        icon: "code",
      };
  }
}

function formatHttpHtmlError(status: number, rawText: string): string {
  const cleanTitle = rawText.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim();
  if (status === 504 || /504|gateway time-?out/i.test(rawText)) {
    return "Koneksi melewati batas waktu server/proxy (HTTP 504 Gateway Timeout). Pastikan perangkat SSH dapat dijangkau atau ulangi permintaan.";
  }
  if (status === 502 || /502|bad gateway/i.test(rawText)) {
    return "Server aplikasi sedang tidak merespons (HTTP 502 Bad Gateway). Silakan cek status container ACTIS.";
  }
  return `Server mengembalikan respons HTML non-JSON (HTTP ${status}${cleanTitle ? `: ${cleanTitle}` : ""}).`;
}

async function parseJsonSafe(res: Response): Promise<any> {
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return res.json();
  }
  const text = await res.text().catch(() => "");
  if (text.trim().startsWith("<")) {
    throw new Error(formatHttpHtmlError(res.status, text));
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(text.slice(0, 220) || `HTTP ${res.status} respons tidak valid.`);
  }
}

function renderAttachmentIcon(category?: AiAttachmentCategory, className = "w-4 h-4") {
  switch (category) {
    case "archive":
      return <FileArchive className={className} />;
    case "spreadsheet":
      return <FileSpreadsheet className={className} />;
    case "presentation":
      return <Presentation className={className} />;
    case "code":
    case "config":
      return <FileCode2 className={className} />;
    case "pdf":
    case "document":
    case "text":
      return <FileText className={className} />;
    default:
      return <FileIcon className={className} />;
  }
}

const STARTER_PROMPTS = [
  "Cek daftar perangkat network saya & tes koneksi SSH yang siap dipakai",
  "Buatkan file Excel laporan ringkasan operasional ACTIS (POP Site, Enterprise, Monitoring, Backhaul, Inventory)",
  "Buatkan dokumentasi & panduan penggunaan ACTIS dalam format Word (.docx)",
  "Buatkan presentasi PowerPoint (.pptx) overview status jaringan & operasional ACTIS",
  "Tarik backup config terbaru dari perangkat network saya lalu cek apakah ada perubahan",
];

export default function ActisAiAssistantPage() {
  const { currentUser, isLoading: authLoading } = useCurrentUser();
  const isAdmin = currentUser?.role === "admin";

  // AI Settings & Device Inventory
  const [aiSettings, setAiSettings] = useState<SafeAiSettings | null>(null);
  const [aiPresets, setAiPresets] = useState<any>(null);
  const [settingsLoadError, setSettingsLoadError] = useState<string | null>(null);
  const [devices, setDevices] = useState<NetworkDeviceOption[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [updatingPolicy, setUpdatingPolicy] = useState(false);
  const [policyNotice, setPolicyNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Chat History Sidebar State
  const [sessions, setSessions] = useState<SerializedAiChatSessionSummary[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeSessionTitle, setActiveSessionTitle] = useState<string | null>(null);
  const [loadingSessionDetail, setLoadingSessionDetail] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(true);
  const [isMobileHistoryOpen, setIsMobileHistoryOpen] = useState(false);

  // Chat State
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [inputMessage, setInputMessage] = useState("");
  const [pendingImages, setPendingImages] = useState<UploadedChatImage[]>([]);
  const [lightboxImage, setLightboxImage] = useState<UploadedChatImage | null>(null);
  const [isDraggingImages, setIsDraggingImages] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [sendingChat, setSendingChat] = useState(false);
  const [streamingStatus, setStreamingStatus] = useState<string>("");
  const [streamingTraces, setStreamingTraces] = useState<AiToolTrace[]>([]);
  const [geminiInteractionId, setGeminiInteractionId] = useState<string | null>(null);
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [approvalStates, setApprovalStates] = useState<
    Record<string, ApprovalExecutionState>
  >({});
  const [approvalCmdDrafts, setApprovalCmdDrafts] = useState<Record<string, string>>({});
  const [approvalDeviceDrafts, setApprovalDeviceDrafts] = useState<
    Record<string, AiPendingDevicePayload & { password?: string }>
  >({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const activeSessionUpdatedAtRef = useRef<string | null>(null);
  const activeSessionMsgCountRef = useRef<number>(0);
  const activeSessionIdRef = useRef<string | null>(null);
  const historySearchRef = useRef<string>("");
  const sendingChatRef = useRef<boolean>(false);
  const loadingSessionDetailRef = useRef<boolean>(false);

  activeSessionIdRef.current = activeSessionId;
  historySearchRef.current = historySearch;
  sendingChatRef.current = sendingChat;
  loadingSessionDetailRef.current = loadingSessionDetail;

  const sshDevices = useMemo(
    () => devices.filter((d) => d.protocol === "ssh"),
    [devices]
  );

  const loadInitialData = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingInit(true);
    try {
      const [settingsRes, devRes] = await Promise.all([
        fetch("/api/ai/settings", { cache: "no-store" }),
        fetch("/api/ai/execute-device", { cache: "no-store" }),
      ]);
      if (settingsRes.ok) {
        const sJson = await parseJsonSafe(settingsRes);
        if (sJson?.success) {
          setAiSettings(sJson.settings || null);
          setAiPresets(sJson.presets || null);
          setSettingsLoadError(null);
        } else {
          setSettingsLoadError(sJson?.error || "Gagal memuat pengaturan AI.");
        }
      } else {
        await parseJsonSafe(settingsRes).catch((err) => {
          setSettingsLoadError(
            err instanceof Error
              ? err.message
              : `Gagal memuat pengaturan AI (HTTP ${settingsRes.status}).`
          );
        });
      }
      if (devRes.ok) {
        const dJson = await parseJsonSafe(devRes);
        if (dJson?.success && Array.isArray(dJson.devices)) {
          setDevices(dJson.devices);
        }
      }
    } catch {
      // handled gracefully in UI
    } finally {
      setLoadingInit(false);
    }
  }, [isAdmin]);

  const syncSessionUrl = useCallback((sessionId: string | null) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (sessionId) {
      url.searchParams.set("session", sessionId);
    } else {
      url.searchParams.delete("session");
    }
    window.history.replaceState({}, "", url.pathname + url.search);
  }, []);

  const fetchSessions = useCallback(
    async (query = "", opts?: { silent?: boolean }) => {
      if (!isAdmin) return null;
      if (!opts?.silent) setLoadingSessions(true);
      try {
        const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
        const res = await fetch(`/api/ai/sessions${qs}`, { cache: "no-store" });
        if (res.ok) {
          const json = await parseJsonSafe(res);
          if (json?.success && Array.isArray(json.sessions)) {
            setSessions(json.sessions);
            return json.sessions as SerializedAiChatSessionSummary[];
          }
        }
      } catch {
        // ignore transient history errors
      } finally {
        if (!opts?.silent) setLoadingSessions(false);
      }
      return null;
    },
    [isAdmin]
  );

  const openSession = useCallback(
    async (sessionId: string, opts?: { silent?: boolean }) => {
      if (!isAdmin || !sessionId) return;
      if (!opts?.silent) {
        setLoadingSessionDetail(true);
        setIsMobileHistoryOpen(false);
      }
      try {
        const res = await fetch(`/api/ai/sessions/${encodeURIComponent(sessionId)}`, {
          cache: "no-store",
        });
        if (res.status === 404 && opts?.silent) {
          // Deleted from another account/tab
          setActiveSessionId(null);
          setActiveSessionTitle(null);
          activeSessionUpdatedAtRef.current = null;
          activeSessionMsgCountRef.current = 0;
          setMessages([]);
          syncSessionUrl(null);
          return;
        }
        const json = await parseJsonSafe(res);
        if (!res.ok || !json?.success) {
          throw new Error(json?.error || "Gagal membuka riwayat chat.");
        }
        const loadedSession = json.session as SerializedAiChatSessionSummary & {
          geminiInteractionId: string | null;
        };
        const loadedMessages = (json.messages || []) as SerializedAiChatMessage[];

        const mergedApprovalStates: Record<string, ApprovalExecutionState> = {};
        const nextCmdDrafts: Record<string, string> = {};
        const nextDeviceDrafts: Record<
          string,
          AiPendingDevicePayload & { password?: string }
        > = {};

        for (const m of loadedMessages) {
          if (m.approvalStates) {
            for (const [k, v] of Object.entries(m.approvalStates)) {
              mergedApprovalStates[k] = v as unknown as ApprovalExecutionState;
            }
          }
          if (m.pendingApprovals) {
            for (const a of m.pendingApprovals) {
              if (!mergedApprovalStates[a.id]) {
                mergedApprovalStates[a.id] = { status: "pending" };
              }
              if (
                (!a.actionType || a.actionType === "cli_exec") &&
                nextCmdDrafts[a.id] === undefined
              ) {
                nextCmdDrafts[a.id] = a.commands.join("\n");
              }
              if (
                (a.actionType === "device_create" || a.actionType === "device_update") &&
                a.devicePayload &&
                !nextDeviceDrafts[a.id]
              ) {
                nextDeviceDrafts[a.id] = { ...a.devicePayload, password: "" };
              }
            }
          }
        }

        setActiveSessionId(loadedSession.id);
        setActiveSessionTitle(loadedSession.title);
        activeSessionUpdatedAtRef.current = loadedSession.updatedAt;
        activeSessionMsgCountRef.current = loadedSession.messageCount;
        setGeminiInteractionId(loadedSession.geminiInteractionId || null);
        setMessages(
          loadedMessages.map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            images: m.images,
            createdAt: m.createdAt,
            provider: m.provider as AiProviderType | undefined,
            model: m.model,
            traces: m.traces,
            pendingApprovals: m.pendingApprovals,
            generatedFiles: m.generatedFiles,
            tokensUsed: m.tokensUsed ?? null,
            isError: m.isError,
          }))
        );
        setApprovalStates(mergedApprovalStates);
        setApprovalCmdDrafts((prev) => (opts?.silent ? { ...nextCmdDrafts, ...prev } : nextCmdDrafts));
        setApprovalDeviceDrafts((prev) => (opts?.silent ? { ...nextDeviceDrafts, ...prev } : nextDeviceDrafts));
        if (!opts?.silent) setExpandedTraces({});
        syncSessionUrl(loadedSession.id);
      } catch (err) {
        if (!opts?.silent) {
          setPolicyNotice({
            type: "error",
            text:
              err instanceof Error ? err.message : "Gagal memuat riwayat chat.",
          });
        }
      } finally {
        if (!opts?.silent) setLoadingSessionDetail(false);
      }
    },
    [isAdmin, syncSessionUrl]
  );

  // Centralized cross-account & cross-browser sync (polling + focus/visibility)
  const syncCentralizedState = useCallback(async () => {
    if (!isAdmin || sendingChatRef.current || loadingSessionDetailRef.current) return;
    try {
      const [settingsRes, latestSessions] = await Promise.all([
        fetch("/api/ai/settings", { cache: "no-store" }),
        fetchSessions(historySearchRef.current, { silent: true }),
      ]);

      if (settingsRes.ok) {
        const sJson = await parseJsonSafe(settingsRes);
        if (sJson?.success && sJson.settings) {
          setAiSettings(sJson.settings);
          setAiPresets(sJson.presets || null);
          setSettingsLoadError(null);
        }
      }

      const currentSid = activeSessionIdRef.current;
      if (currentSid && latestSessions && !sendingChatRef.current) {
        const matched = latestSessions.find((s) => s.id === currentSid);
        if (matched) {
          if (
            matched.updatedAt !== activeSessionUpdatedAtRef.current ||
            matched.messageCount !== activeSessionMsgCountRef.current
          ) {
            await openSession(currentSid, { silent: true });
          }
        } else if (!historySearchRef.current.trim()) {
          // Active chat was deleted from another browser/admin account
          setActiveSessionId(null);
          setActiveSessionTitle(null);
          activeSessionUpdatedAtRef.current = null;
          activeSessionMsgCountRef.current = 0;
          setMessages([]);
          setGeminiInteractionId(null);
          syncSessionUrl(null);
        }
      }
    } catch {
      // silent retry on next interval/focus
    }
  }, [isAdmin, fetchSessions, openSession, syncSessionUrl]);

  useEffect(() => {
    if (!isAdmin) return;
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        syncCentralizedState();
      }
    };
    const interval = setInterval(onFocusOrVisible, 15000);
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [isAdmin, syncCentralizedState]);

  const handleRenameSession = useCallback(
    async (sessionId: string, nextTitle: string) => {
      const res = await fetch(`/api/ai/sessions/${encodeURIComponent(sessionId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: nextTitle }),
      });
      const json = await parseJsonSafe(res);
      if (!res.ok || !json?.success) {
        setPolicyNotice({
          type: "error",
          text: json?.error || "Gagal mengganti judul chat.",
        });
        return;
      }
      setSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, title: json.session.title } : s))
      );
      if (activeSessionId === sessionId) {
        setActiveSessionTitle(json.session.title);
      }
    },
    [activeSessionId]
  );

  const handleDeleteSession = useCallback(
    async (sessionId: string) => {
      const res = await fetch(`/api/ai/sessions/${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
      });
      const json = await parseJsonSafe(res);
      if (!res.ok || !json?.success) {
        setPolicyNotice({
          type: "error",
          text: json?.error || "Gagal menghapus riwayat chat.",
        });
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) {
        setActiveSessionId(null);
        setActiveSessionTitle(null);
        setMessages([]);
        setGeminiInteractionId(null);
        setApprovalStates({});
        setApprovalCmdDrafts({});
        setApprovalDeviceDrafts({});
        setExpandedTraces({});
        syncSessionUrl(null);
      }
    },
    [activeSessionId, syncSessionUrl]
  );

  const persistApprovalState = useCallback(
    (
      messageId: string,
      actionId: string,
      approvalState: ApprovalExecutionState,
      targetSessionId?: string | null
    ) => {
      const sid = targetSessionId ?? activeSessionId;
      if (!sid || !messageId || messageId.startsWith("ai-")) return;
      fetch(`/api/ai/sessions/${encodeURIComponent(sid)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messageId,
          actionId,
          approvalState,
        }),
      }).catch(() => { });
    },
    [activeSessionId]
  );

  useEffect(() => {
    if (isAdmin) {
      loadInitialData();
      const params =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search)
          : null;
      const initialSession = params?.get("session");
      if (initialSession) {
        openSession(initialSession);
      }
    } else if (!authLoading) {
      setLoadingInit(false);
    }
  }, [isAdmin, authLoading, loadInitialData, openSession]);

  useEffect(() => {
    if (!isAdmin) return;
    const timer = setTimeout(() => {
      fetchSessions(historySearch);
    }, historySearch ? 250 : 0);
    return () => clearTimeout(timer);
  }, [isAdmin, historySearch, fetchSessions]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sendingChat]);

  const refreshDevicesOnly = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const devRes = await fetch("/api/ai/execute-device", { cache: "no-store" });
      if (devRes.ok) {
        const dJson = await parseJsonSafe(devRes);
        if (dJson?.success && Array.isArray(dJson.devices)) {
          setDevices(dJson.devices);
        }
      }
    } catch {
      // ignore refresh failures
    }
  }, [isAdmin]);

  const handlePolicyChange = async (nextPolicy: AiExecutionPolicy) => {
    if (!aiSettings || updatingPolicy || aiSettings.executionPolicy === nextPolicy) return;
    setUpdatingPolicy(true);
    setPolicyNotice(null);
    try {
      const res = await fetch("/api/ai/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_policy",
          executionPolicy: nextPolicy,
        }),
      });
      const json = await parseJsonSafe(res);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal mengubah mode eksekusi AI.");
      }
      setAiSettings(json.settings);
      setPolicyNotice({
        type: "success",
        text:
          nextPolicy === "allow_all_with_confirm_critical"
            ? "Mode Ubah Config Langsung aktif (perintah kritis tetap konfirmasi)."
            : nextPolicy === "read_only_only"
              ? "Mode Read-Only aktif (hanya perintah baca/diagnostik)."
              : "Mode Konfirmasi Config aktif (ubah config meminta persetujuan di chat).",
      });
      setTimeout(() => setPolicyNotice(null), 4000);
    } catch (err: unknown) {
      setPolicyNotice({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal memperbarui mode eksekusi.",
      });
    } finally {
      setUpdatingPolicy(false);
    }
  };

  const addImageFiles = useCallback(
    async (files: FileList | File[]) => {
      setUploadError(null);
      const list = Array.from(files || []);
      if (list.length === 0) return;

      const availableSlots = Math.max(0, MAX_AI_FILES_PER_MESSAGE - pendingImages.length);
      if (availableSlots === 0) {
        setUploadError(`Maksimum ${MAX_AI_FILES_PER_MESSAGE} lampiran file per pesan.`);
        return;
      }

      const toProcess = list.slice(0, availableSlots);
      let runningBytes = pendingImages.reduce((acc, f) => acc + (f.sizeBytes || 0), 0);
      const loaded: UploadedChatImage[] = [];

      for (const file of toProcess) {
        const name = file.name || "lampiran";
        if (file.size === 0) {
          setUploadError(`File '${name}' kosong (0 byte).`);
          continue;
        }
        if (file.size > MAX_AI_FILE_BYTES) {
          setUploadError(`Ukuran '${name}' (${formatFileSize(file.size)}) melebihi batas maksimum 20 MB.`);
          continue;
        }
        if (runningBytes + file.size > MAX_AI_TOTAL_UPLOAD_BYTES) {
          setUploadError("Total ukuran seluruh lampiran melebihi batas 40 MB per pesan.");
          break;
        }

        const category = inferClientAttachmentCategory(name, file.type);
        const isPreviewableImage =
          ALLOWED_AI_IMAGE_MIMES.has(file.type) && file.size <= MAX_AI_IMAGE_BYTES;

        let dataUrl: string | undefined;
        if (isPreviewableImage) {
          dataUrl =
            (await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ""));
              reader.onerror = () => reject(new Error("Gagal membaca file."));
              reader.readAsDataURL(file);
            }).catch(() => "")) || undefined;
        }

        runningBytes += file.size;
        loaded.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: isPreviewableImage ? "image" : "file",
          name,
          mimeType: file.type || "application/octet-stream",
          dataUrl,
          sizeBytes: file.size,
          category,
          rawFile: file,
        });
      }

      if (loaded.length > 0) {
        setPendingImages((prev) =>
          [...prev, ...loaded].slice(0, MAX_AI_FILES_PER_MESSAGE)
        );
      }
    },
    [pendingImages]
  );

  const sendChatMessage = async (overridePrompt?: string) => {
    const rawText = (overridePrompt ?? inputMessage).trim();
    const attached = overridePrompt ? [] : pendingImages;
    if ((!rawText && attached.length === 0) || sendingChat || !isAdmin) return;

    const hasNonImageFile = attached.some((a) => a.kind === "file");
    const text =
      rawText ||
      (hasNonImageFile
        ? "Tolong baca dan analisis isi lampiran file ini secara detail."
        : "Tolong analisis foto/screenshot ini secara detail dan bantu tindakan yang diperlukan.");

    const tempUserId = `user-${Date.now()}`;
    const userMsg: ChatMessageItem = {
      id: tempUserId,
      role: "user",
      content: text,
      images: attached.length > 0 ? attached : undefined,
      createdAt: new Date().toISOString(),
    };

    const historySnapshot = messages.slice(-14).map((m) => ({
      role: m.role,
      content:
        m.images && m.images.length > 0
          ? `${m.content}\n[Lampiran: ${m.images.map((x) => x.name).join(", ")}]`
          : m.content,
    }));

    setMessages((prev) => [...prev, userMsg]);
    if (!overridePrompt) {
      setInputMessage("");
      setPendingImages([]);
      setUploadError(null);
    }
    setSendingChat(true);
    setStreamingStatus(
      hasNonImageFile ? "Mengunggah & membaca lampiran file..." : "Menghubungi ACTIS AI..."
    );
    setStreamingTraces([]);

    let resolvedSessionId: string | null = activeSessionId;

    const registerApprovals = (nextApprovals: AiPendingCommandAction[]) => {
      if (nextApprovals.length === 0) return;
      setApprovalStates((prev) => {
        const updated = { ...prev };
        for (const a of nextApprovals) {
          if (!updated[a.id]) updated[a.id] = { status: "pending" };
        }
        return updated;
      });
      setApprovalCmdDrafts((prev) => {
        const updated = { ...prev };
        for (const a of nextApprovals) {
          if ((!a.actionType || a.actionType === "cli_exec") && updated[a.id] === undefined) {
            updated[a.id] = a.commands.join("\n");
          }
        }
        return updated;
      });
      setApprovalDeviceDrafts((prev) => {
        const updated = { ...prev };
        for (const a of nextApprovals) {
          if (
            (a.actionType === "device_create" || a.actionType === "device_update") &&
            a.devicePayload &&
            !updated[a.id]
          ) {
            updated[a.id] = { ...a.devicePayload, password: "" };
          }
        }
        return updated;
      });
    };

    try {
      const hasRawFiles = attached.some((a) => Boolean(a.rawFile));
      let res: Response;

      if (hasRawFiles) {
        const fd = new FormData();
        if (activeSessionId) fd.append("sessionId", activeSessionId);
        fd.append("message", rawText);
        fd.append("history", JSON.stringify(historySnapshot));
        if (geminiInteractionId) fd.append("previousInteractionId", geminiInteractionId);
        fd.append("stream", "true");
        for (const item of attached) {
          if (item.rawFile) {
            fd.append("files", item.rawFile, item.name);
          }
        }
        res = await fetch("/api/ai/chat", {
          method: "POST",
          headers: {
            Accept: "text/event-stream, application/json",
          },
          body: fd,
        });
      } else {
        res = await fetch("/api/ai/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream, application/json",
          },
          body: JSON.stringify({
            sessionId: activeSessionId,
            message: text,
            history: historySnapshot,
            previousInteractionId: geminiInteractionId,
            stream: true,
            images: attached
              .filter((img) => Boolean(img.dataUrl))
              .map((img) => ({
                name: img.name,
                mimeType: img.mimeType,
                dataBase64: img.dataUrl,
              })),
          }),
        });
      }

      const contentType = res.headers.get("content-type") || "";
      let data: any = null;

      if (contentType.includes("text/event-stream") && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let boundaryIdx = buffer.indexOf("\n\n");
          while (boundaryIdx !== -1) {
            const rawEvent = buffer.slice(0, boundaryIdx);
            buffer = buffer.slice(boundaryIdx + 2);
            boundaryIdx = buffer.indexOf("\n\n");

            const lines = rawEvent.split(/\r?\n/);
            let eventName = "message";
            const dataLines: string[] = [];
            for (const line of lines) {
              if (line.startsWith("event:")) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith("data:")) {
                dataLines.push(line.slice(5).trim());
              }
            }
            if (dataLines.length === 0) continue;

            let payload: any = null;
            try {
              payload = JSON.parse(dataLines.join("\n"));
            } catch {
              continue;
            }

            if (eventName === "session" && payload?.sessionId) {
              resolvedSessionId = String(payload.sessionId);
              setActiveSessionId(resolvedSessionId);
              if (payload.sessionTitle) {
                setActiveSessionTitle(String(payload.sessionTitle));
              }
              syncSessionUrl(resolvedSessionId);
              if (payload.userMessageId) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === tempUserId
                      ? {
                          ...m,
                          id: String(payload.userMessageId),
                          images:
                            Array.isArray(payload.attachments) && payload.attachments.length > 0
                              ? (payload.attachments as UploadedChatImage[])
                              : m.images,
                        }
                      : m
                  )
                );
              }
            } else if (eventName === "status" && payload?.message) {
              setStreamingStatus(String(payload.message));
            } else if (eventName === "trace" && payload?.trace) {
              setStreamingTraces((prev) => [...prev, payload.trace as AiToolTrace]);
            } else if (eventName === "done" && payload?.data) {
              data = payload.data;
            } else if (eventName === "error") {
              if (payload?.sessionId) {
                resolvedSessionId = String(payload.sessionId);
                setActiveSessionId(resolvedSessionId);
                if (payload.sessionTitle) {
                  setActiveSessionTitle(String(payload.sessionTitle));
                }
                syncSessionUrl(resolvedSessionId);
              }
              throw new Error(payload?.error || "Gagal memproses permintaan AI.");
            }
          }
        }

        if (!data) {
          throw new Error(
            "Koneksi streaming AI terputus sebelum balasan selesai. Silakan coba ulang."
          );
        }
      } else {
        const json = await parseJsonSafe(res);
        if (!res.ok || !json.success) {
          throw new Error(json?.error || "Gagal memproses permintaan AI.");
        }
        data = json.data;
      }

      if (data.sessionId) {
        resolvedSessionId = String(data.sessionId);
        setActiveSessionId(resolvedSessionId);
        if (data.sessionTitle) {
          setActiveSessionTitle(String(data.sessionTitle));
        }
        syncSessionUrl(resolvedSessionId);
      }

      if (data.interactionId) {
        setGeminiInteractionId(data.interactionId);
      }

      const nextApprovals: AiPendingCommandAction[] = Array.isArray(
        data.pendingApprovals
      )
        ? data.pendingApprovals
        : [];
      registerApprovals(nextApprovals);

      const assistantMsg: ChatMessageItem = {
        id: data.assistantMessageId || `ai-${Date.now()}`,
        role: "assistant",
        content: data.reply || "Tidak ada respons.",
        createdAt: new Date().toISOString(),
        provider: data.provider,
        model: data.model,
        traces: Array.isArray(data.traces) ? data.traces : [],
        pendingApprovals: nextApprovals,
        generatedFiles: Array.isArray(data.generatedFiles)
          ? data.generatedFiles
          : [],
        tokensUsed: data.tokensUsed ?? null,
      };
      setMessages((prev) => [...prev, assistantMsg]);
      const refreshed = await fetchSessions(historySearch, { silent: true });
      const matchedAfter = refreshed?.find((s) => s.id === resolvedSessionId);
      if (matchedAfter) {
        activeSessionUpdatedAtRef.current = matchedAfter.updatedAt;
        activeSessionMsgCountRef.current = matchedAfter.messageCount;
      }
    } catch (err: unknown) {
      const errText =
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat menghubungi AI.";
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: `**Gagal memproses permintaan:** ${errText}`,
          createdAt: new Date().toISOString(),
          isError: true,
        },
      ]);
      if (resolvedSessionId) {
        fetchSessions(historySearch);
      }
    } finally {
      setSendingChat(false);
      setStreamingStatus("");
      setStreamingTraces([]);
    }
  };

  const handleExecuteApprovedAction = async (
    messageId: string,
    action: AiPendingCommandAction
  ) => {
    setApprovalStates((prev) => ({
      ...prev,
      [action.id]: { status: "executing" },
    }));

    try {
      if (action.actionType === "device_create" || action.actionType === "device_update") {
        const draft = approvalDeviceDrafts[action.id] || action.devicePayload;
        if (!draft) throw new Error("Data perangkat tidak ditemukan.");

        const res = await fetch("/api/ai/execute-device", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: action.actionType === "device_create" ? "create_device" : "update_device",
            deviceId: action.actionType === "device_update" ? action.deviceId : undefined,
            ...draft,
            confirmed: true,
          }),
        });
        const json = await parseJsonSafe(res);
        if (!res.ok || !json.success) {
          throw new Error(json?.error || "Gagal menyimpan perangkat.");
        }

        await refreshDevicesOnly();
        const doneState: ApprovalExecutionState = {
          status: "executed",
          output: json.message || "Data perangkat berhasil disimpan ke Backup Config.",
        };
        setApprovalStates((prev) => ({
          ...prev,
          [action.id]: doneState,
        }));
        persistApprovalState(messageId, action.id, doneState);
        return;
      }

      const editedText =
        approvalCmdDrafts[action.id] !== undefined
          ? approvalCmdDrafts[action.id]
          : action.commands.join("\n");
      const editedCommands = editedText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (editedCommands.length === 0) {
        throw new Error("Perintah CLI tidak boleh kosong.");
      }

      const res = await fetch("/api/ai/execute-device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "exec",
          deviceId: action.deviceId,
          commands: editedCommands,
          confirmed: true,
        }),
      });
      const json = await parseJsonSafe(res);
      if (!res.ok || !json.success) {
        throw new Error(json?.error || "Eksekusi perintah SSH gagal.");
      }

      const doneState: ApprovalExecutionState = {
        status: "executed",
        output: json.data?.output || "(ok)",
        durationMs: json.data?.durationMs,
      };
      setApprovalStates((prev) => ({
        ...prev,
        [action.id]: doneState,
      }));
      persistApprovalState(messageId, action.id, doneState);
    } catch (err: unknown) {
      const errState: ApprovalExecutionState = {
        status: "error",
        error: err instanceof Error ? err.message : "Eksekusi gagal.",
      };
      setApprovalStates((prev) => ({
        ...prev,
        [action.id]: errState,
      }));
      persistApprovalState(messageId, action.id, errState);
    }
  };

  const handleResetChat = () => {
    setActiveSessionId(null);
    setActiveSessionTitle(null);
    activeSessionUpdatedAtRef.current = null;
    activeSessionMsgCountRef.current = 0;
    setMessages([]);
    setGeminiInteractionId(null);
    setApprovalStates({});
    setApprovalCmdDrafts({});
    setApprovalDeviceDrafts({});
    setExpandedTraces({});
    setIsMobileHistoryOpen(false);
    syncSessionUrl(null);
  };

  // Hard UI guard: Non-administrator cannot access or use AI page
  if (!authLoading && !isAdmin) {
    return (
      <div className="max-w-lg mx-auto my-12 p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
          <Lock className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 uppercase tracking-wider">
            Eksklusif Administrator
          </span>
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 pt-1">
            Akses ACTIS AI Dibatasi
          </h1>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Fitur ACTIS AI Assistant &amp; Eksekusi Perangkat Network hanya tersedia untuk akun level{" "}
          <strong>Administrator</strong>.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition shadow-xs"
        >
          Kembali ke Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-violet-600 via-indigo-600 to-blue-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/20 shrink-0">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
                ACTIS AI Assistant
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 dark:bg-violet-950/70 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-800 inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                Khusus Administrator
              </span>
              {aiSettings && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  {aiSettings.provider} &bull; {aiSettings.model}
                </span>
              )}
              <Link
                href="/backups"
                title="Kelola daftar perangkat SSH di menu Backup Config"
                className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition"
              >
                {sshDevices.length} Perangkat SSH Siap
              </Link>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Asisten AI untuk membaca, mengubah konfigurasi, backup, &amp; diagnosa perangkat network langsung lewat obrolan, panduan fitur ACTIS, serta tanya jawab umum.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {aiSettings && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs">
              <ShieldAlert
                className={`w-3.5 h-3.5 shrink-0 ${aiSettings.executionPolicy === "allow_all_with_confirm_critical"
                    ? "text-emerald-600"
                    : aiSettings.executionPolicy === "read_only_only"
                      ? "text-slate-500"
                      : "text-amber-600"
                  }`}
              />
              <select
                value={aiSettings.executionPolicy}
                disabled={updatingPolicy}
                onChange={(e) =>
                  handlePolicyChange(e.target.value as AiExecutionPolicy)
                }
                aria-label="Mode Eksekusi Perangkat AI"
                className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-100 outline-none cursor-pointer disabled:opacity-60"
              >
                <option
                  value="allow_all_with_confirm_critical"
                  className="bg-white dark:bg-slate-900"
                >
                  Mode: Ubah Config Langsung
                </option>
                <option
                  value="approval_for_config"
                  className="bg-white dark:bg-slate-900"
                >
                  Mode: Konfirmasi Config
                </option>
                <option
                  value="read_only_only"
                  className="bg-white dark:bg-slate-900"
                >
                  Mode: Read-Only
                </option>
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              if (typeof window !== "undefined" && window.innerWidth < 1024) {
                setIsMobileHistoryOpen(true);
              } else {
                setIsHistoryOpen((prev) => !prev);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer transition"
          >
            <History className="w-3.5 h-3.5 text-indigo-600" />
            <span>Riwayat ({sessions.length})</span>
          </button>

          <button
            type="button"
            onClick={handleResetChat}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Chat Baru</span>
          </button>

          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer transition"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Pengaturan AI</span>
          </button>
        </div>
      </div>

      {/* Inline Policy Switch Notice */}
      {policyNotice && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${policyNotice.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
            }`}
        >
          <span>{policyNotice.text}</span>
          <button
            type="button"
            onClick={() => setPolicyNotice(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Warning Banner when API Key missing */}
      {!loadingInit &&
        aiSettings &&
        !aiSettings.hasEffectiveApiKey &&
        aiSettings.provider !== "openai_compatible" && (
          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  API Key AI ({aiSettings.provider}) belum dikonfigurasi
                </p>
                <p className="text-[11px] opacity-90 mt-0.5">
                  Masukkan Gemini / OpenAI / Anthropic API Key atau pilih Ollama lokal melalui{" "}
                  <strong>Pengaturan AI</strong> untuk mulai menggunakan asisten AI dan mengelola perangkat jaringan via chat.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0 cursor-pointer transition"
            >
              Atur API Key AI
            </button>
          </div>
        )}

      {/* Main Workspace: Collapsible History Sidebar + Full-Width Chat */}
      <div className="flex gap-4 items-stretch" style={{ minHeight: "620px", maxHeight: "80vh" }}>
        {/* Desktop Collapsible History Sidebar */}
        {isHistoryOpen && (
          <aside className="hidden lg:block w-72 shrink-0 h-auto">
            <AiHistorySidebar
              sessions={sessions}
              activeSessionId={activeSessionId}
              loading={loadingSessions}
              searchQuery={historySearch}
              onSearchChange={setHistorySearch}
              onNewChat={handleResetChat}
              onSelectSession={openSession}
              onRenameSession={handleRenameSession}
              onDeleteSession={handleDeleteSession}
              onCloseSidebar={() => setIsHistoryOpen(false)}
            />
          </aside>
        )}

        {/* Mobile History Drawer */}
        {isMobileHistoryOpen && (
          <div
            className="fixed inset-0 z-40 lg:hidden bg-slate-950/60 backdrop-blur-xs flex"
            onClick={() => setIsMobileHistoryOpen(false)}
          >
            <div
              className="w-80 max-w-[88vw] h-full p-2"
              onClick={(e) => e.stopPropagation()}
            >
              <AiHistorySidebar
                sessions={sessions}
                activeSessionId={activeSessionId}
                loading={loadingSessions}
                searchQuery={historySearch}
                onSearchChange={setHistorySearch}
                onNewChat={handleResetChat}
                onSelectSession={openSession}
                onRenameSession={handleRenameSession}
                onDeleteSession={handleDeleteSession}
                onCloseSidebar={() => setIsMobileHistoryOpen(false)}
              />
            </div>
          </div>
        )}

        {/* Chat Workspace */}
        <div
          onDragOver={(e) => {
            if (e.dataTransfer?.types?.includes("Files")) {
              e.preventDefault();
              setIsDraggingImages(true);
            }
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node)) return;
            setIsDraggingImages(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingImages(false);
            if (e.dataTransfer?.files?.length) {
              addImageFiles(e.dataTransfer.files);
            }
          }}
          className={`relative flex-1 min-w-0 bg-white dark:bg-slate-900 border ${isDraggingImages
              ? "border-indigo-500 ring-2 ring-indigo-500/30"
              : "border-slate-200/90 dark:border-slate-800"
            } rounded-2xl shadow-sm flex flex-col overflow-hidden`}
          style={{ minHeight: "620px", maxHeight: "80vh" }}
        >
          {activeSessionId && activeSessionTitle && (
            <div className="px-4 py-2 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 flex items-center justify-between gap-2 text-[11px] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquare className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span className="text-slate-500 dark:text-slate-400 shrink-0">
                  Melanjutkan:
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                  {activeSessionTitle}
                </span>
              </div>
              <button
                type="button"
                onClick={handleResetChat}
                className="text-[10px] font-bold text-indigo-600 hover:underline shrink-0 cursor-pointer"
              >
                + Chat Baru
              </button>
            </div>
          )}

          {loadingSessionDetail && (
            <div className="absolute inset-0 z-30 bg-white/75 dark:bg-slate-950/75 backdrop-blur-[1px] flex items-center justify-center">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-sm text-xs font-bold text-slate-700 dark:text-slate-200">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>Memuat riwayat percakapan...</span>
              </div>
            </div>
          )}
          {isDraggingImages && (
            <div className="absolute inset-0 z-20 bg-indigo-600/10 backdrop-blur-[1px] flex items-center justify-center pointer-events-none">
              <div className="px-5 py-3 rounded-2xl bg-indigo-600 text-white text-xs sm:text-sm font-bold shadow-lg flex items-center gap-2">
                <Paperclip className="w-5 h-5" />
                <span>Lepas file apa saja di sini untuk dibaca AI (ZIP, PDF, Office, kode, log, foto)</span>
              </div>
            </div>
          )}
          {/* Message Feed */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {messages.length === 0 ? (
              <div className="py-8 max-w-2xl mx-auto text-center space-y-5">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                  <Cpu className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                    Halo {currentUser?.nama || "Administrator"}, ada yang bisa saya bantu?
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Minta saya membaca, mengubah konfigurasi, mem-backup perangkat MikroTik/Huawei/Cisco/Juniper lewat obrolan, membuat file <strong>Word (.docx)</strong>, <strong>PowerPoint (.pptx)</strong>, <strong>Excel (.xlsx)</strong>, <strong>PDF</strong>, &amp; <strong>CSV</strong> dari data live ACTIS maupun request custom, atau upload/drag <strong>file apa saja</strong> (ZIP, TAR.GZ, PDF, Office, kode, config, log, foto) untuk dibaca &amp; dianalisis.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left pt-2">
                  {STARTER_PROMPTS.map((prompt, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => sendChatMessage(prompt)}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/40 hover:border-indigo-300 dark:hover:border-indigo-700 text-xs font-medium text-slate-700 dark:text-slate-200 transition text-left cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"
                    }`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[88%] rounded-2xl p-3.5 sm:p-4 space-y-2.5 shadow-2xs ${msg.role === "user"
                        ? "bg-indigo-600 text-white"
                        : msg.isError
                          ? "bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200"
                          : "bg-slate-50 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700/80 text-slate-800 dark:text-slate-100"
                      }`}
                  >
                    {msg.role === "user" ? (
                      <div className="space-y-2">
                        {msg.images && msg.images.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {msg.images.map((img) => {
                              const isImgPreview = img.kind !== "file" && Boolean(img.dataUrl);
                              if (isImgPreview) {
                                return (
                                  <button
                                    key={img.id}
                                    type="button"
                                    onClick={() => setLightboxImage(img)}
                                    className="rounded-xl overflow-hidden border border-white/25 hover:opacity-90 transition cursor-pointer bg-black/20"
                                    title={`Perbesar ${img.name}`}
                                  >
                                    <img
                                      src={img.dataUrl}
                                      alt={img.name}
                                      className="w-28 h-24 sm:w-36 sm:h-28 object-cover"
                                    />
                                  </button>
                                );
                              }
                              const cat =
                                img.category ||
                                inferClientAttachmentCategory(img.name, img.mimeType);
                              const badgeText = getAttachmentBadgeLabel(img.name, cat);
                              return (
                                <div
                                  key={img.id}
                                  className="px-2.5 py-2 rounded-xl border border-white/25 bg-white/15 text-[10px] flex items-center gap-2 max-w-[260px]"
                                >
                                  <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
                                    {renderAttachmentIcon(cat, "w-4 h-4")}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-bold truncate">{img.name}</div>
                                    <div className="opacity-85 flex items-center gap-1.5 truncate">
                                      <span className="font-mono font-black">{badgeText}</span>
                                      <span>&bull;</span>
                                      <span>{formatFileSize(img.sizeBytes)}</span>
                                      {img.summary && (
                                        <>
                                          <span>&bull;</span>
                                          <span className="truncate">{img.summary}</span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <p className="text-xs sm:text-[13px] whitespace-pre-wrap leading-relaxed">
                          {msg.content}
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Tool Execution Traces */}
                        {msg.traces && msg.traces.length > 0 && (
                          <div className="space-y-1.5 pb-2 border-b border-slate-200/80 dark:border-slate-700">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                              <Wrench className="w-3 h-3 text-indigo-500" />
                              <span>Aktivitas Tool ({msg.traces.length})</span>
                            </div>
                            {msg.traces.map((tr) => {
                              const isOpen = Boolean(expandedTraces[tr.id]);
                              return (
                                <div
                                  key={tr.id}
                                  className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px]"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedTraces((prev) => ({
                                        ...prev,
                                        [tr.id]: !prev[tr.id],
                                      }))
                                    }
                                    className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span
                                        className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase shrink-0 ${tr.status === "success"
                                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                                            : tr.status === "approval_required"
                                              ? "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                                              : "bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300"
                                          }`}
                                      >
                                        {tr.toolName}
                                      </span>
                                      <span className="truncate text-slate-700 dark:text-slate-300 font-medium">
                                        {tr.summary}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0 text-slate-400">
                                      {typeof tr.durationMs === "number" && (
                                        <span className="font-mono text-[10px]">
                                          {tr.durationMs}ms
                                        </span>
                                      )}
                                      {isOpen ? (
                                        <ChevronDown className="w-3.5 h-3.5" />
                                      ) : (
                                        <ChevronRight className="w-3.5 h-3.5" />
                                      )}
                                    </div>
                                  </button>
                                  {isOpen && (
                                    <div className="px-2.5 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-950 text-emerald-300 font-mono text-[10px] space-y-1 overflow-x-auto">
                                      <div className="text-slate-400">
                                        Args: {JSON.stringify(tr.args)}
                                      </div>
                                      {tr.outputPreview && (
                                        <pre className="whitespace-pre-wrap break-all">
                                          {tr.outputPreview}
                                        </pre>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Markdown Reply */}
                        <AiMarkdownRenderer content={msg.content} />

                        {/* Generated Downloadable Files & Inline Live Screenshots */}
                        {msg.generatedFiles && msg.generatedFiles.length > 0 && (
                          <div className="space-y-2.5 pt-2">
                            {msg.generatedFiles.map((file) => {
                              const badge = getFileFormatBadge(file.format);
                              const isImage =
                                file.format.toLowerCase() === "png" ||
                                file.mimeType?.startsWith("image/");

                              if (isImage) {
                                const inlineUrl = `${file.downloadUrl}?inline=1`;
                                return (
                                  <div
                                    key={file.id}
                                    className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 overflow-hidden shadow-2xs"
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLightboxImage({
                                          id: file.id,
                                          name: file.filename,
                                          mimeType: file.mimeType || "image/png",
                                          dataUrl: inlineUrl,
                                          sizeBytes: file.sizeBytes,
                                        })
                                      }
                                      className="block w-full bg-slate-100 dark:bg-slate-950 hover:opacity-95 transition cursor-pointer overflow-hidden"
                                      title={`Perbesar ${file.filename}`}
                                    >
                                      <img
                                        src={inlineUrl}
                                        alt={file.description || file.filename}
                                        className="w-full max-h-80 object-contain"
                                      />
                                    </button>
                                    <div className="p-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                      <div className="min-w-0 space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate max-w-[260px] sm:max-w-md">
                                            {file.filename}
                                          </span>
                                          <span
                                            className={`px-1.5 py-0.2 rounded text-[9px] font-black border ${badge.classes}`}
                                          >
                                            {badge.label}
                                          </span>
                                        </div>
                                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                          {formatFileSize(file.sizeBytes)}
                                          {file.description ? ` • ${file.description}` : ""}
                                        </div>
                                      </div>
                                      <a
                                        href={file.downloadUrl}
                                        download={file.filename}
                                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold shadow-xs shrink-0 transition"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                        <span>Unduh PNG</span>
                                      </a>
                                    </div>
                                  </div>
                                );
                              }

                              return (
                                <div
                                  key={file.id}
                                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xs"
                                >
                                  <div className="flex items-start gap-2.5 min-w-0">
                                    <div
                                      className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${badge.classes}`}
                                    >
                                      {badge.icon === "sheet" ? (
                                        <FileSpreadsheet className="w-4 h-4" />
                                      ) : badge.icon === "ppt" ? (
                                        <Presentation className="w-4 h-4" />
                                      ) : badge.icon === "code" ? (
                                        <FileCode2 className="w-4 h-4" />
                                      ) : (
                                        <FileText className="w-4 h-4" />
                                      )}
                                    </div>
                                    <div className="min-w-0 space-y-0.5">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate max-w-[260px] sm:max-w-md">
                                          {file.filename}
                                        </span>
                                        <span
                                          className={`px-1.5 py-0.2 rounded text-[9px] font-black border ${badge.classes}`}
                                        >
                                          {badge.label}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                        {formatFileSize(file.sizeBytes)}
                                        {file.description ? ` • ${file.description}` : ""}
                                      </div>
                                    </div>
                                  </div>
                                  <a
                                    href={file.downloadUrl}
                                    download={file.filename}
                                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs shrink-0 transition"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>Unduh File</span>
                                  </a>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Pending Command / Device Write Approval Cards */}
                        {msg.pendingApprovals && msg.pendingApprovals.length > 0 && (
                          <div className="space-y-2.5 pt-2">
                            {msg.pendingApprovals.map((act) => {
                              const st = approvalStates[act.id] || {
                                status: "pending",
                              };
                              const isDeviceAction =
                                act.actionType === "device_create" ||
                                act.actionType === "device_update";
                              const devDraft =
                                approvalDeviceDrafts[act.id] || act.devicePayload;

                              return (
                                <div
                                  key={act.id}
                                  className={`rounded-xl border p-3 space-y-2.5 text-xs ${act.riskLevel === "critical"
                                      ? "bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800"
                                      : isDeviceAction
                                        ? "bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-800"
                                        : "bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800"
                                    }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                                      {isDeviceAction ? (
                                        <Save className="w-4 h-4 shrink-0 text-indigo-600" />
                                      ) : (
                                        <ShieldAlert
                                          className={`w-4 h-4 shrink-0 ${act.riskLevel === "critical"
                                              ? "text-rose-600"
                                              : "text-amber-600"
                                            }`}
                                        />
                                      )}
                                      <span>
                                        {act.actionType === "device_create"
                                          ? `Persetujuan Tambah Perangkat: ${act.deviceName}`
                                          : act.actionType === "device_update"
                                            ? `Persetujuan Update Perangkat: ${act.deviceName}`
                                            : `Persetujuan Eksekusi CLI: ${act.deviceName} (${act.host}:${act.port})`}
                                      </span>
                                    </div>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${act.riskLevel === "critical"
                                          ? "bg-rose-600 text-white"
                                          : isDeviceAction
                                            ? "bg-indigo-600 text-white"
                                            : "bg-amber-500 text-white"
                                        }`}
                                    >
                                      {isDeviceAction ? act.actionType : act.riskLevel}
                                    </span>
                                  </div>

                                  {act.reasons.length > 0 && (
                                    <p className="text-[11px] text-slate-700 dark:text-slate-300">
                                      {act.reasons[0]}
                                    </p>
                                  )}

                                  {isDeviceAction && devDraft ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                                      <input
                                        type="text"
                                        value={devDraft.name}
                                        disabled={st.status !== "pending"}
                                        onChange={(e) =>
                                          setApprovalDeviceDrafts((prev) => ({
                                            ...prev,
                                            [act.id]: { ...devDraft, name: e.target.value },
                                          }))
                                        }
                                        placeholder="Nama Perangkat"
                                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                                      />
                                      <input
                                        type="text"
                                        value={devDraft.host}
                                        disabled={st.status !== "pending"}
                                        onChange={(e) =>
                                          setApprovalDeviceDrafts((prev) => ({
                                            ...prev,
                                            [act.id]: { ...devDraft, host: e.target.value },
                                          }))
                                        }
                                        placeholder="Host / IP"
                                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                                      />
                                      <input
                                        type="number"
                                        value={devDraft.port}
                                        disabled={st.status !== "pending"}
                                        onChange={(e) =>
                                          setApprovalDeviceDrafts((prev) => ({
                                            ...prev,
                                            [act.id]: {
                                              ...devDraft,
                                              port: parseInt(e.target.value, 10) || 22,
                                            },
                                          }))
                                        }
                                        placeholder="Port SSH"
                                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                                      />
                                      <select
                                        value={devDraft.vendor}
                                        disabled={st.status !== "pending"}
                                        onChange={(e) =>
                                          setApprovalDeviceDrafts((prev) => ({
                                            ...prev,
                                            [act.id]: { ...devDraft, vendor: e.target.value },
                                          }))
                                        }
                                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                                      >
                                        <option value="mikrotik">MikroTik</option>
                                        <option value="huawei">Huawei VRP/OLT</option>
                                        <option value="cisco">Cisco IOS/NX-OS</option>
                                        <option value="juniper">Juniper Junos</option>
                                        <option value="custom">Custom</option>
                                      </select>
                                      <input
                                        type="text"
                                        value={devDraft.username || ""}
                                        disabled={st.status !== "pending"}
                                        onChange={(e) =>
                                          setApprovalDeviceDrafts((prev) => ({
                                            ...prev,
                                            [act.id]: { ...devDraft, username: e.target.value },
                                          }))
                                        }
                                        placeholder="Username SSH"
                                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                                      />
                                      <input
                                        type="password"
                                        value={(devDraft as any).password || ""}
                                        disabled={st.status !== "pending"}
                                        onChange={(e) =>
                                          setApprovalDeviceDrafts((prev) => ({
                                            ...prev,
                                            [act.id]: { ...devDraft, password: e.target.value },
                                          }))
                                        }
                                        placeholder={
                                          act.actionType === "device_update"
                                            ? "Password baru (kosongkan jika tetap)"
                                            : "Password SSH perangkat"
                                        }
                                        autoComplete="new-password"
                                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                                      />
                                    </div>
                                  ) : (
                                    <div className="space-y-1">
                                      <label className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                                        Perintah CLI (dapat diedit sebelum dieksekusi):
                                      </label>
                                      <textarea
                                        rows={Math.min(8, Math.max(2, act.commands.length + 1))}
                                        value={
                                          approvalCmdDrafts[act.id] !== undefined
                                            ? approvalCmdDrafts[act.id]
                                            : act.commands.join("\n")
                                        }
                                        disabled={st.status !== "pending"}
                                        onChange={(e) =>
                                          setApprovalCmdDrafts((prev) => ({
                                            ...prev,
                                            [act.id]: e.target.value,
                                          }))
                                        }
                                        className="w-full p-2.5 rounded-lg bg-slate-950 text-amber-300 font-mono text-[11px] border border-slate-700 outline-none focus:ring-2 focus:ring-amber-500 disabled:opacity-70"
                                      />
                                    </div>
                                  )}

                                  {st.status === "pending" && (
                                    <div className="flex flex-wrap items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleExecuteApprovedAction(msg.id, act)
                                        }
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs cursor-pointer transition"
                                      >
                                        {isDeviceAction ? (
                                          <>
                                            <Save className="w-3.5 h-3.5" />
                                            <span>Konfirmasi &amp; Simpan Perangkat</span>
                                          </>
                                        ) : (
                                          <>
                                            <Play className="w-3.5 h-3.5" />
                                            <span>Konfirmasi &amp; Eksekusi via SSH</span>
                                          </>
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const rejectedState: ApprovalExecutionState = {
                                            status: "rejected",
                                          };
                                          setApprovalStates((prev) => ({
                                            ...prev,
                                            [act.id]: rejectedState,
                                          }));
                                          persistApprovalState(
                                            msg.id,
                                            act.id,
                                            rejectedState
                                          );
                                        }}
                                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold hover:bg-slate-100 cursor-pointer"
                                      >
                                        Tolak
                                      </button>
                                    </div>
                                  )}

                                  {st.status === "executing" && (
                                    <div className="inline-flex items-center gap-2 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                      <span>
                                        {isDeviceAction
                                          ? `Menyimpan data ${act.deviceName}...`
                                          : `Mengeksekusi perintah di ${act.host}...`}
                                      </span>
                                    </div>
                                  )}

                                  {st.status === "rejected" && (
                                    <div className="text-[11px] font-semibold text-slate-500">
                                      Dibatalkan oleh Administrator.
                                    </div>
                                  )}

                                  {st.status === "error" && (
                                    <div className="p-2 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 text-[11px] font-semibold">
                                      Gagal: {st.error}
                                    </div>
                                  )}

                                  {st.status === "executed" && (
                                    <div className="space-y-2">
                                      <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        <span>
                                          {isDeviceAction
                                            ? st.output || "Berhasil disimpan ke Backup Config."
                                            : `Berhasil dieksekusi (${st.durationMs ?? 0} ms)`}
                                        </span>
                                      </div>
                                      {!isDeviceAction && st.output && (
                                        <>
                                          <pre className="p-2.5 rounded-lg bg-slate-950 text-emerald-300 font-mono text-[10px] overflow-x-auto max-h-48">
                                            {st.output}
                                          </pre>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              sendChatMessage(
                                                `Berikut hasil eksekusi perintah pada perangkat ${act.deviceName} (${act.host}):\n\`\`\`\n${st.output}\n\`\`\`\nTolong analisis hasilnya.`
                                              )
                                            }
                                            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                                          >
                                            Analisis Hasil oleh AI
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {(msg.model || typeof msg.tokensUsed === "number") && (
                          <div className="pt-1 text-[10px] text-slate-400 flex items-center justify-between gap-2">
                            <span>
                              {msg.provider} &bull; {msg.model}
                            </span>
                            {typeof msg.tokensUsed === "number" && (
                              <span>{msg.tokensUsed.toLocaleString()} tokens</span>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))
            )}

            {sendingChat && (
              <div className="flex justify-start">
                <div className="rounded-2xl px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs text-slate-600 dark:text-slate-300 max-w-md">
                  <div className="flex items-center gap-2 font-semibold">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
                    <span>
                      {streamingStatus || "ACTIS AI sedang berpikir & memeriksa perangkat..."}
                    </span>
                  </div>
                  {streamingTraces.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-slate-200/80 dark:border-slate-700">
                      {streamingTraces.map((tr) => (
                        <div
                          key={tr.id}
                          className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5"
                        >
                          <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                          <span className="truncate">{tr.summary}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Prompt Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendChatMessage();
            }}
            className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 space-y-2"
          >
            {uploadError && (
              <div className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-700 dark:text-rose-200 flex items-center justify-between gap-2">
                <span>{uploadError}</span>
                <button
                  type="button"
                  onClick={() => setUploadError(null)}
                  className="text-rose-500 hover:text-rose-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {pendingImages.length > 0 && (
              <div className="flex flex-wrap gap-2 pb-1">
                {pendingImages.map((img) => {
                  const cat =
                    img.category || inferClientAttachmentCategory(img.name, img.mimeType);
                  const badgeText = getAttachmentBadgeLabel(img.name, cat);
                  return (
                    <div
                      key={img.id}
                      className="relative group rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-1.5 pr-7 flex items-center gap-2 text-[10px]"
                    >
                      {img.dataUrl ? (
                        <img
                          src={img.dataUrl}
                          alt={img.name}
                          className="w-9 h-9 rounded-lg object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
                          {renderAttachmentIcon(cat, "w-4 h-4")}
                        </div>
                      )}
                      <div className="max-w-[170px]">
                        <div className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                          {img.name}
                        </div>
                        <div className="text-slate-400 flex items-center gap-1">
                          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            {badgeText}
                          </span>
                          <span>&bull;</span>
                          <span>{formatFileSize(img.sizeBytes)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingImages((prev) => prev.filter((x) => x.id !== img.id))
                        }
                        className="absolute top-1 right-1 p-0.5 rounded-full bg-slate-200 dark:bg-slate-800 hover:bg-rose-500 hover:text-white text-slate-600 dark:text-slate-300 cursor-pointer transition"
                        title="Hapus lampiran"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  addImageFiles(e.target.files);
                }
                e.target.value = "";
              }}
            />

            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={sendingChat || pendingImages.length >= MAX_AI_FILES_PER_MESSAGE}
                className="p-3 rounded-xl bg-white dark:bg-slate-950 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-600 dark:text-slate-300 hover:text-indigo-600 border border-slate-300 dark:border-slate-700 shadow-2xs cursor-pointer disabled:opacity-50 shrink-0 transition"
                title="Upload file apa saja: ZIP, TAR.GZ, PDF, Word, Excel, PPT, kode, config, log, gambar, dll. (maks. 6 file ≤ 20 MB)"
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <textarea
                rows={2}
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                onPaste={(e) => {
                  const items = e.clipboardData?.items;
                  if (!items) return;
                  const pastedFiles: File[] = [];
                  for (let i = 0; i < items.length; i++) {
                    const it = items[i];
                    if (it.kind === "file") {
                      const f = it.getAsFile();
                      if (f) pastedFiles.push(f);
                    }
                  }
                  if (pastedFiles.length > 0) {
                    e.preventDefault();
                    addImageFiles(pastedFiles);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendChatMessage();
                  }
                }}
                placeholder="Tanya fitur ACTIS, suruh AI lihat/tulis/eksekusi perangkat, atau upload/drag file apa saja (ZIP, PDF, Word, Excel, kode, foto)..."
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
                disabled={sendingChat}
              />
              <button
                type="submit"
                disabled={
                  sendingChat || (!inputMessage.trim() && pendingImages.length === 0)
                }
                className="px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition"
              >
                {sendingChat ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span className="hidden sm:inline">Kirim</span>
              </button>
            </div>
            <div className="text-[10px] text-slate-400 flex flex-wrap items-center justify-between gap-1">
              <span>Enter kirim • Shift+Enter baris baru • Ctrl+V / Drag file apa saja (maks. 20 MB/file)</span>
              <span>Hanya Administrator dapat mengeksekusi &amp; menulis perangkat</span>
            </div>
          </form>
        </div>
      </div>

      {/* Image Lightbox Modal */}
      {lightboxImage && lightboxImage.dataUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] bg-slate-900 rounded-2xl border border-slate-700 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-3 text-xs text-slate-200">
              <span className="font-semibold truncate">{lightboxImage.name}</span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightboxImage.dataUrl}
              alt={lightboxImage.name}
              className="max-w-full max-h-[82vh] object-contain bg-black"
            />
          </div>
        </div>
      )}

      {/* AI Settings Modal */}
      <AiSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={aiSettings}
        presets={aiPresets}
        loadError={settingsLoadError}
        onSaved={(next) => {
          setAiSettings(next);
          setSettingsLoadError(null);
        }}
      />
    </div>
  );
}
