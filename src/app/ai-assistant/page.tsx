"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  Sparkles,
  Settings,
  Send,
  Terminal,
  Server,
  ShieldCheck,
  ShieldAlert,
  Play,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Lock,
  Activity,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  Cpu,
  MessageSquare,
  Wrench,
} from "lucide-react";
import { useCurrentUser } from "@/context/UserContext";
import { AiSettingsModal } from "@/components/ai/AiSettingsModal";
import { AiMarkdownRenderer } from "@/components/ai/AiMarkdownRenderer";
import type { AiProviderType, SafeAiSettings } from "@/lib/aiSettingsStore";
import type { AiPendingCommandAction, AiToolTrace } from "@/lib/aiTools";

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
  createdAt: string;
  provider?: AiProviderType;
  model?: string;
  traces?: AiToolTrace[];
  pendingApprovals?: AiPendingCommandAction[];
  tokensUsed?: number | null;
  isError?: boolean;
}

const STARTER_PROMPTS = [
  "Cek daftar perangkat network saya & tes koneksi SSH yang siap dipakai",
  "Cek status operasional live ACTIS (POP Site, ICMP Monitor, Antrean Aktif)",
  "Jelaskan semua fitur utama yang ada di web-app ACTIS",
  "Periksa penggunaan CPU, memory & interface aktif pada router MikroTik saya",
  "Apa perbedaan strategi routing eBGP vs iBGP beserta contoh konfigurasi?",
];

const VENDOR_QUICK_CMDS: Record<
  string,
  Array<{ label: string; commands: string }>
> = {
  mikrotik: [
    { label: "Resource & Identity", commands: "/system identity print\n/system resource print" },
    { label: "Interfaces & IP", commands: "/interface print brief\n/ip address print" },
    { label: "Routes & BGP", commands: "/ip route print\n/routing bgp connection print" },
  ],
  huawei: [
    { label: "Version & Device", commands: "display version\ndisplay device" },
    { label: "Interface Brief", commands: "display interface brief" },
    { label: "BGP Peer & Routes", commands: "display bgp peer\ndisplay ip routing-table statistics" },
  ],
  cisco: [
    { label: "Version & Uptime", commands: "show version | include IOS|uptime" },
    { label: "IP Interface Brief", commands: "show ip interface brief" },
    { label: "BGP & Routes", commands: "show ip bgp summary\nshow ip route summary" },
  ],
  juniper: [
    { label: "Version & Alarms", commands: "show version\nshow system alarms" },
    { label: "Interface Terse", commands: "show interfaces terse" },
    { label: "BGP Summary", commands: "show bgp summary" },
  ],
  custom: [
    { label: "System Info", commands: "uname -a\nuptime" },
    { label: "IP & Routes", commands: "ip addr\nip route" },
  ],
};

export default function ActisAiAssistantPage() {
  const { currentUser, isLoading: authLoading } = useCurrentUser();
  const isAdmin = currentUser?.role === "admin";

  // AI Settings & Device Inventory
  const [aiSettings, setAiSettings] = useState<SafeAiSettings | null>(null);
  const [aiPresets, setAiPresets] = useState<any>(null);
  const [devices, setDevices] = useState<NetworkDeviceOption[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Mobile pane toggle
  const [mobileTab, setMobileTab] = useState<"chat" | "console">("chat");

  // Chat State
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [inputMessage, setInputMessage] = useState("");
  const [sendingChat, setSendingChat] = useState(false);
  const [geminiInteractionId, setGeminiInteractionId] = useState<string | null>(null);
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [approvalStates, setApprovalStates] = useState<
    Record<string, ApprovalExecutionState>
  >({});

  // Direct SSH & Ping Console State
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [consoleCommands, setConsoleCommands] = useState<string>(
    "/system identity print\n/system resource print"
  );
  const [consoleRunning, setConsoleRunning] = useState(false);
  const [consoleConfirmPending, setConsoleConfirmPending] = useState<{
    riskLevel: string;
    reasons: string[];
    commands: string[];
  } | null>(null);
  const [consoleOutput, setConsoleOutput] = useState<string>("");
  const [consoleMeta, setConsoleMeta] = useState<string>("");
  const [consoleError, setConsoleError] = useState<string | null>(null);
  const [copiedConsole, setCopiedConsole] = useState(false);
  const [pingTarget, setPingTarget] = useState("8.8.8.8");
  const [pingRunning, setPingRunning] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  const sshDevices = useMemo(
    () => devices.filter((d) => d.protocol === "ssh"),
    [devices]
  );

  const selectedDevice = useMemo(
    () => devices.find((d) => d.id === selectedDeviceId) || null,
    [devices, selectedDeviceId]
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
        const sJson = await settingsRes.json();
        if (sJson?.success) {
          setAiSettings(sJson.settings || null);
          setAiPresets(sJson.presets || null);
        }
      }
      if (devRes.ok) {
        const dJson = await devRes.json();
        if (dJson?.success && Array.isArray(dJson.devices)) {
          setDevices(dJson.devices);
          const firstSsh = dJson.devices.find(
            (d: NetworkDeviceOption) => d.protocol === "ssh"
          );
          if (firstSsh) {
            setSelectedDeviceId((prev) => prev || firstSsh.id);
            const presets =
              VENDOR_QUICK_CMDS[firstSsh.vendor.toLowerCase()] ||
              VENDOR_QUICK_CMDS.custom;
            if (presets[0]) {
              setConsoleCommands(presets[0].commands);
            }
          }
        }
      }
    } catch {
      // handled gracefully in UI
    } finally {
      setLoadingInit(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      loadInitialData();
    } else if (!authLoading) {
      setLoadingInit(false);
    }
  }, [isAdmin, authLoading, loadInitialData]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sendingChat]);

  const sendChatMessage = async (overridePrompt?: string) => {
    const text = (overridePrompt ?? inputMessage).trim();
    if (!text || sendingChat || !isAdmin) return;

    const userMsg: ChatMessageItem = {
      id: `user-${Date.now()}`,
      role: "user",
      content: text,
      createdAt: new Date().toISOString(),
    };

    const historySnapshot = messages.slice(-14).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg]);
    if (!overridePrompt) setInputMessage("");
    setSendingChat(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          history: historySnapshot,
          previousInteractionId: geminiInteractionId,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error || "Gagal memproses permintaan AI.");
      }

      const data = json.data;
      if (data.interactionId) {
        setGeminiInteractionId(data.interactionId);
      }

      const nextApprovals: AiPendingCommandAction[] = Array.isArray(
        data.pendingApprovals
      )
        ? data.pendingApprovals
        : [];
      if (nextApprovals.length > 0) {
        setApprovalStates((prev) => {
          const updated = { ...prev };
          for (const a of nextApprovals) {
            if (!updated[a.id]) {
              updated[a.id] = { status: "pending" };
            }
          }
          return updated;
        });
      }

      const assistantMsg: ChatMessageItem = {
        id: `ai-${Date.now()}`,
        role: "assistant",
        content: data.reply || "Tidak ada respons.",
        createdAt: new Date().toISOString(),
        provider: data.provider,
        model: data.model,
        traces: Array.isArray(data.traces) ? data.traces : [],
        pendingApprovals: nextApprovals,
        tokensUsed: data.tokensUsed ?? null,
      };
      setMessages((prev) => [...prev, assistantMsg]);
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
    } finally {
      setSendingChat(false);
    }
  };

  const handleExecuteApprovedAction = async (action: AiPendingCommandAction) => {
    setApprovalStates((prev) => ({
      ...prev,
      [action.id]: { status: "executing" },
    }));

    try {
      const res = await fetch("/api/ai/execute-device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "exec",
          deviceId: action.deviceId,
          commands: action.commands,
          confirmed: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error || "Eksekusi perintah SSH gagal.");
      }

      setApprovalStates((prev) => ({
        ...prev,
        [action.id]: {
          status: "executed",
          output: json.data?.output || "(ok)",
          durationMs: json.data?.durationMs,
        },
      }));
    } catch (err: unknown) {
      setApprovalStates((prev) => ({
        ...prev,
        [action.id]: {
          status: "error",
          error: err instanceof Error ? err.message : "Eksekusi SSH gagal.",
        },
      }));
    }
  };

  const handleConsoleExecute = async (confirmed = false) => {
    if (!selectedDeviceId || consoleRunning) return;
    setConsoleRunning(true);
    setConsoleError(null);
    if (!confirmed) setConsoleConfirmPending(null);

    try {
      const res = await fetch("/api/ai/execute-device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "exec",
          deviceId: selectedDeviceId,
          command: consoleCommands,
          confirmed,
        }),
      });
      const json = await res.json();
      if (res.status === 409 && json?.code === "CONFIRMATION_REQUIRED") {
        setConsoleConfirmPending({
          riskLevel: json.riskLevel,
          reasons: json.reasons || [],
          commands: json.commands || [],
        });
        return;
      }
      if (!res.ok || !json.success) {
        throw new Error(json?.error || "Eksekusi perintah SSH gagal.");
      }

      setConsoleConfirmPending(null);
      setConsoleOutput(json.data?.output || "(ok)");
      setConsoleMeta(
        `${json.data?.device?.name || ""} (${json.data?.device?.host || ""}) • ${
          json.data?.durationMs ?? 0
        } ms`
      );
    } catch (err: unknown) {
      setConsoleError(
        err instanceof Error ? err.message : "Gagal mengeksekusi SSH."
      );
    } finally {
      setConsoleRunning(false);
    }
  };

  const handleConsoleTestSsh = async () => {
    if (!selectedDeviceId || consoleRunning) return;
    setConsoleRunning(true);
    setConsoleError(null);
    setConsoleConfirmPending(null);
    try {
      const res = await fetch("/api/ai/execute-device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test_ssh",
          deviceId: selectedDeviceId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error || "Tes SSH gagal.");
      }
      setConsoleOutput(
        `${json.data?.message || "OK"}\n${json.data?.preview ? `\nPreview:\n${json.data.preview}` : ""}`
      );
      setConsoleMeta(`Tes SSH • ${json.data?.durationMs ?? 0} ms`);
    } catch (err: unknown) {
      setConsoleError(err instanceof Error ? err.message : "Tes SSH gagal.");
    } finally {
      setConsoleRunning(false);
    }
  };

  const handleQuickPing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pingTarget.trim() || pingRunning) return;
    setPingRunning(true);
    setConsoleError(null);
    try {
      const res = await fetch("/api/ai/execute-device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ping",
          target: pingTarget.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error || "Ping gagal.");
      }
      const d = json.data;
      setConsoleOutput(
        `ICMP Ping -> ${pingTarget.trim()}\nStatus: ${d.status}\nLatency: ${
          d.latency_ms !== null ? `${d.latency_ms} ms` : "-"
        }\nInfo: ${d.msg}`
      );
      setConsoleMeta(`ICMP Ping • ${d.status}`);
    } catch (err: unknown) {
      setConsoleError(err instanceof Error ? err.message : "Ping gagal.");
    } finally {
      setPingRunning(false);
    }
  };

  const handleResetChat = () => {
    setMessages([]);
    setGeminiInteractionId(null);
    setApprovalStates({});
    setExpandedTraces({});
  };

  const handleLoadCommandFromAi = (cmdBlock: string) => {
    setConsoleCommands(cmdBlock);
    setConsoleConfirmPending(null);
    setMobileTab("console");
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
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                {sshDevices.length} Perangkat SSH Siap
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Asisten AI untuk eksekusi &amp; diagnosa perangkat network via SSH/ICMP, panduan seluruh fitur ACTIS, serta tanya jawab teknis umum.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetChat}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Sesi Baru</span>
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
                  <strong>Pengaturan AI</strong>. Konsol SSH &amp; Ping langsung di sebelah kanan tetap siap dipakai kapan saja.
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

      {/* Mobile View Switcher */}
      <div className="xl:hidden grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
        <button
          type="button"
          onClick={() => setMobileTab("chat")}
          className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
            mobileTab === "chat"
              ? "bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs"
              : "text-slate-600 dark:text-slate-400"
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Chat AI Agent</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("console")}
          className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
            mobileTab === "console"
              ? "bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-xs"
              : "text-slate-600 dark:text-slate-400"
          }`}
        >
          <Terminal className="w-3.5 h-3.5" />
          <span>Konsol SSH &amp; Ping ({sshDevices.length})</span>
        </button>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT: AI Chat Workspace */}
        <div
          className={`xl:col-span-7 2xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-sm flex flex-col overflow-hidden ${
            mobileTab === "chat" ? "flex" : "hidden xl:flex"
          }`}
          style={{ minHeight: "640px", maxHeight: "78vh" }}
        >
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
                    Saya dapat mengeksekusi &amp; mendiagnosa perangkat MikroTik/Huawei/Cisco/Juniper Anda lewat SSH,
                    memeriksa data live ACTIS, menjelaskan fitur web-app, atau membahas topik teknis jaringan maupun umum.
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
                  className={`flex ${
                    msg.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[88%] rounded-2xl p-3.5 sm:p-4 space-y-2.5 shadow-2xs ${
                      msg.role === "user"
                        ? "bg-indigo-600 text-white"
                        : msg.isError
                        ? "bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200"
                        : "bg-slate-50 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700/80 text-slate-800 dark:text-slate-100"
                    }`}
                  >
                    {msg.role === "user" ? (
                      <p className="text-xs sm:text-[13px] whitespace-pre-wrap leading-relaxed">
                        {msg.content}
                      </p>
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
                                        className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase shrink-0 ${
                                          tr.status === "success"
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
                        <AiMarkdownRenderer
                          content={msg.content}
                          onLoadCommandToConsole={handleLoadCommandFromAi}
                        />

                        {/* Pending Command Approval Cards */}
                        {msg.pendingApprovals && msg.pendingApprovals.length > 0 && (
                          <div className="space-y-2.5 pt-2">
                            {msg.pendingApprovals.map((act) => {
                              const st = approvalStates[act.id] || {
                                status: "pending",
                              };
                              return (
                                <div
                                  key={act.id}
                                  className={`rounded-xl border p-3 space-y-2.5 text-xs ${
                                    act.riskLevel === "critical"
                                      ? "bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800"
                                      : "bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800"
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                                      <ShieldAlert
                                        className={`w-4 h-4 shrink-0 ${
                                          act.riskLevel === "critical"
                                            ? "text-rose-600"
                                            : "text-amber-600"
                                        }`}
                                      />
                                      <span>
                                        Persetujuan Eksekusi CLI: {act.deviceName} (
                                        {act.host}:{act.port})
                                      </span>
                                    </div>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                        act.riskLevel === "critical"
                                          ? "bg-rose-600 text-white"
                                          : "bg-amber-500 text-white"
                                      }`}
                                    >
                                      {act.riskLevel}
                                    </span>
                                  </div>

                                  {act.reasons.length > 0 && (
                                    <p className="text-[11px] text-slate-700 dark:text-slate-300">
                                      {act.reasons[0]}
                                    </p>
                                  )}

                                  <pre className="p-2.5 rounded-lg bg-slate-950 text-amber-300 font-mono text-[11px] overflow-x-auto">
                                    {act.commands.join("\n")}
                                  </pre>

                                  {st.status === "pending" && (
                                    <div className="flex flex-wrap items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleExecuteApprovedAction(act)
                                        }
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs cursor-pointer transition"
                                      >
                                        <Play className="w-3.5 h-3.5" />
                                        <span>Konfirmasi &amp; Eksekusi via SSH</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setApprovalStates((prev) => ({
                                            ...prev,
                                            [act.id]: { status: "rejected" },
                                          }))
                                        }
                                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold hover:bg-slate-100 cursor-pointer"
                                      >
                                        Tolak
                                      </button>
                                    </div>
                                  )}

                                  {st.status === "executing" && (
                                    <div className="inline-flex items-center gap-2 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                      <span>Mengeksekusi perintah di {act.host}...</span>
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
                                          Berhasil dieksekusi ({st.durationMs ?? 0} ms)
                                        </span>
                                      </div>
                                      {st.output && (
                                        <pre className="p-2.5 rounded-lg bg-slate-950 text-emerald-300 font-mono text-[10px] overflow-x-auto max-h-48">
                                          {st.output}
                                        </pre>
                                      )}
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
                <div className="rounded-2xl px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                  <span>ACTIS AI sedang berpikir &amp; memeriksa perangkat/data...</span>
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
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendChatMessage();
                  }
                }}
                placeholder="Tanya tentang fitur ACTIS, suruh AI cek/eksekusi router MikroTik/Huawei/Cisco, atau tanyakan hal umum lainnya..."
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
                disabled={sendingChat}
              />
              <button
                type="submit"
                disabled={sendingChat || !inputMessage.trim()}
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
            <div className="text-[10px] text-slate-400 flex items-center justify-between">
              <span>Enter untuk kirim • Shift+Enter untuk baris baru</span>
              <span>Hanya Administrator dapat mengeksekusi tool jaringan</span>
            </div>
          </form>
        </div>

        {/* RIGHT: Direct SSH & Ping Network Console */}
        <div
          className={`xl:col-span-5 2xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-sm p-4 space-y-3.5 ${
            mobileTab === "console" ? "block" : "hidden xl:block"
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Terminal className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                  Konsol Eksekusi Network (SSH)
                </h2>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  Terhubung ke daftar perangkat pada menu{" "}
                  <Link href="/backups" className="text-blue-600 hover:underline font-semibold">
                    Backup Config
                  </Link>
                </p>
              </div>
            </div>
          </div>

          {/* Device Selector */}
          <div className="space-y-1.5 text-xs">
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-blue-600" />
              <span>Pilih Perangkat Target (SSH)</span>
            </label>
            <div className="flex gap-2">
              <select
                value={selectedDeviceId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedDeviceId(id);
                  setConsoleConfirmPending(null);
                  const dev = devices.find((d) => d.id === id);
                  if (dev) {
                    const presets =
                      VENDOR_QUICK_CMDS[dev.vendor.toLowerCase()] ||
                      VENDOR_QUICK_CMDS.custom;
                    if (presets[0]) setConsoleCommands(presets[0].commands);
                  }
                }}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                {sshDevices.length === 0 ? (
                  <option value="">Belum ada perangkat SSH terdaftar</option>
                ) : (
                  sshDevices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.vendor.toUpperCase()} • {d.host}:{d.port})
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                onClick={handleConsoleTestSsh}
                disabled={!selectedDeviceId || consoleRunning}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
              >
                Tes SSH
              </button>
            </div>
          </div>

          {/* Quick Vendor Presets */}
          {selectedDevice && (
            <div className="flex flex-wrap gap-1.5">
              {(
                VENDOR_QUICK_CMDS[selectedDevice.vendor.toLowerCase()] ||
                VENDOR_QUICK_CMDS.custom
              ).map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setConsoleCommands(preset.commands);
                    setConsoleConfirmPending(null);
                  }}
                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold cursor-pointer transition"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}

          {/* Command Textarea */}
          <div className="space-y-1.5 text-xs">
            <label className="font-bold text-slate-700 dark:text-slate-300 block">
              Perintah CLI (1 perintah per baris)
            </label>
            <textarea
              rows={4}
              value={consoleCommands}
              onChange={(e) => {
                setConsoleCommands(e.target.value);
                setConsoleConfirmPending(null);
              }}
              placeholder="Contoh MikroTik: /interface print"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-950 text-emerald-300 font-mono text-xs outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="button"
              onClick={() => handleConsoleExecute(false)}
              disabled={!selectedDeviceId || consoleRunning || !consoleCommands.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50 transition"
            >
              {consoleRunning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>Eksekusi ke Perangkat</span>
            </button>
          </div>

          {/* Inline Confirmation Banner if Configuration/Critical */}
          {consoleConfirmPending && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 space-y-2 text-xs">
              <p className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                Konfirmasi Eksekusi ({consoleConfirmPending.riskLevel.toUpperCase()})
              </p>
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                {consoleConfirmPending.reasons[0] ||
                  "Perintah terdeteksi mengubah konfigurasi atau berdampak kritis."}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleConsoleExecute(true)}
                  disabled={consoleRunning}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
                >
                  Ya, Tetap Eksekusi
                </button>
                <button
                  type="button"
                  onClick={() => setConsoleConfirmPending(null)}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          {/* Live ICMP Ping Mini Tool */}
          <form
            onSubmit={handleQuickPing}
            className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs"
          >
            <Activity className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <input
              type="text"
              value={pingTarget}
              onChange={(e) => setPingTarget(e.target.value)}
              placeholder="IP / Host untuk Ping..."
              className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono text-xs outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={pingRunning || !pingTarget.trim()}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer disabled:opacity-50 shrink-0"
            >
              {pingRunning ? "..." : "Ping"}
            </button>
          </form>

          {/* Terminal Error / Output Box */}
          {consoleError && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-[11px] font-semibold">
              {consoleError}
            </div>
          )}

          {consoleOutput && (
            <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950 text-slate-100">
              <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 text-[10px]">
                <span className="font-mono text-slate-400 truncate">
                  {consoleMeta || "Terminal Output"}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(consoleOutput);
                      setCopiedConsole(true);
                      setTimeout(() => setCopiedConsole(false), 1500);
                    }}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedConsole ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedConsole ? "Disalin" : "Salin"}</span>
                  </button>
                </div>
              </div>
              <pre className="p-3 max-h-60 overflow-auto text-[11px] font-mono text-emerald-300 whitespace-pre-wrap break-all leading-relaxed">
                {consoleOutput}
              </pre>
              <div className="px-3 py-2 bg-slate-900 border-t border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setMobileTab("chat");
                    sendChatMessage(
                      `Berikut output dari konsol ${consoleMeta || "perangkat"}:\n\`\`\`\n${consoleOutput.slice(0, 6000)}\n\`\`\`\nTolong analisis status, potensi masalah, dan sarankan langkah berikutnya.`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer transition"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Analisis Output dengan AI</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* AI Settings Modal */}
      <AiSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={aiSettings}
        presets={aiPresets}
        onSaved={(next) => {
          setAiSettings(next);
        }}
      />
    </div>
  );
}
