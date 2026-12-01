"use client";

import React, { useEffect, useState } from "react";
import {
  X,
  Send,
  AlertTriangle,
  RefreshCw,
  Mail,
  Paperclip,
  Trash2,
  Sparkles,
} from "lucide-react";
import {
  DOCUMENT_CATEGORY_LABELS,
  DOCUMENT_EMAIL_CATEGORIES,
  type CategoryEmailTemplateConfig,
  type DocumentEmailCategory,
  type SenderEmailAccountOption,
} from "@/lib/emailGatewayTypes";

export interface EmailComposeInitialDraft {
  senderAccountId?: string;
  to?: string;
  cc?: string;
  subject?: string;
  bodyText?: string;
  modeTitle?: string;
}

interface EmailComposeModalProps {
  isOpen: boolean;
  onClose: () => void;
  senderAccounts: SenderEmailAccountOption[];
  globalEnabled: boolean;
  globalConfigured: boolean;
  globalFromName: string;
  globalFromEmail: string;
  defaultCc: string;
  signatureText: string;
  categoryTemplates?: Record<DocumentEmailCategory, CategoryEmailTemplateConfig>;
  initialDraft?: EmailComposeInitialDraft | null;
  onSent: (message: string) => void;
  onOpenRedaksiTab?: () => void;
}

const MAX_COMPOSE_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export function EmailComposeModal({
  isOpen,
  onClose,
  senderAccounts,
  globalEnabled,
  globalConfigured,
  globalFromName,
  globalFromEmail,
  defaultCc,
  signatureText,
  categoryTemplates,
  initialDraft,
  onSent,
  onOpenRedaksiTab,
}: EmailComposeModalProps) {
  const [senderAccountId, setSenderAccountId] = useState("");
  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState<string>("plain");
  const [attachment, setAttachment] = useState<{
    filename: string;
    contentType: string;
    contentBase64: string;
    sizeBytes: number;
  } | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const readyDefault =
      senderAccounts.find((a) => a.id === initialDraft?.senderAccountId && a.smtpReady) ||
      senderAccounts.find((a) => a.isDefaultSender && a.smtpReady) ||
      senderAccounts.find((a) => a.smtpReady);

    setSenderAccountId(
      readyDefault?.id || (globalConfigured ? "GLOBAL" : senderAccounts[0]?.id || "")
    );
    setTo(initialDraft?.to || "");
    setCc(initialDraft?.cc ?? (initialDraft ? "" : defaultCc || ""));
    setSubject(initialDraft?.subject || "");
    setBodyText(
      initialDraft?.bodyText !== undefined
        ? initialDraft.bodyText
        : signatureText
          ? `\n\n--\n${signatureText}`
          : ""
    );
    setSelectedTemplate("plain");
    setAttachment(null);
    setError(null);
  }, [isOpen, initialDraft, senderAccounts, globalConfigured, defaultCc, signatureText]);

  if (!isOpen) return null;

  const readyAccountsCount = senderAccounts.filter((a) => a.smtpReady).length;
  const canSend = readyAccountsCount > 0 || (globalEnabled && globalConfigured);

  const handleApplyCategoryRedaksi = (catKey: string) => {
    setSelectedTemplate(catKey);
    if (catKey === "plain") return;
    const cat = catKey as DocumentEmailCategory;
    const tpl = categoryTemplates?.[cat];
    if (!tpl) return;

    if (!to.trim() && tpl.defaultRecipients) {
      setTo(tpl.defaultRecipients);
    }
    if (!subject.trim() && tpl.subjectPrefix) {
      setSubject(`${tpl.subjectPrefix} `);
    }
    const parts = [
      "Yth. Bapak/Ibu,",
      "",
      tpl.explanationIntro,
      "",
      tpl.closingNote,
      "",
      "Hormat kami,",
      signatureText || "ACTIS Operations",
    ].filter((v) => v !== undefined);
    setBodyText(parts.join("\n"));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_COMPOSE_ATTACHMENT_BYTES) {
      setError(`Ukuran file "${file.name}" melebihi batas 10 MB.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const base64 = result.includes(",") ? result.split(",").pop() || "" : result;
      setAttachment({
        filename: file.name,
        contentType: file.type || "application/octet-stream",
        contentBase64: base64,
        sizeBytes: file.size,
      });
      setError(null);
    };
    reader.onerror = () => {
      setError("Gagal membaca file lampiran.");
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/email-inbox/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          senderAccountId: senderAccountId || undefined,
          to,
          cc,
          subject,
          bodyText,
          category: selectedTemplate === "plain" ? "compose" : selectedTemplate,
          attachmentFilename: attachment?.filename,
          attachmentBase64: attachment?.contentBase64,
          attachmentContentType: attachment?.contentType,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal mengirim email.");
      }
      onSent(json.message);
      onClose();
    } catch (err: any) {
      setError(err?.message || "Gagal mengirim email.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <Mail className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {initialDraft?.modeTitle || "Tulis Email Baru"}
              </h3>
              <p className="text-xs text-slate-500">
                Pilih akun pengirim email Anda; setiap email terkirim otomatis tercatat di folder Terkirim &amp; diarsipkan ke Google Drive.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {!canSend && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Belum ada akun email SMTP yang dikonfigurasi atau Gateway Global aktif.
                </span>
              </div>
              {onOpenRedaksiTab && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRedaksiTab();
                  }}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-500 cursor-pointer"
                >
                  Atur SMTP &amp; Redaksi
                </button>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200 flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Sender + Optional Redaksi Template */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Kirim Dari Akun Email (From) *
              </label>
              <select
                value={senderAccountId}
                onChange={(e) => setSenderAccountId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
              >
                {senderAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id} disabled={!acc.smtpReady}>
                    {acc.label} ({acc.emailAddress})
                    {acc.isDefaultSender ? " — Default" : ""}
                    {!acc.smtpReady ? " [SMTP Belum Diset]" : ""}
                  </option>
                ))}
                {globalEnabled && globalConfigured && (
                  <option value="GLOBAL">
                    SMTP Gateway Global ({globalFromName || "ACTIS"} &lt;{globalFromEmail}&gt;)
                  </option>
                )}
                {!canSend && <option value="">-- Belum ada pengirim siap --</option>}
              </select>
            </div>

            <div>
              <label className="flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                <span>Sisipkan Template Redaksi Surat (Opsional)</span>
              </label>
              <select
                value={selectedTemplate}
                onChange={(e) => handleApplyCategoryRedaksi(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
              >
                <option value="plain">Email Biasa (Teks Manual)</option>
                {DOCUMENT_EMAIL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    Template: {DOCUMENT_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Kepada (To) *
              </label>
              <input
                type="text"
                required
                value={to}
                onChange={(e) => setTo(e.target.value)}
                placeholder="klien@perusahaan.co.id, tim@domain.com"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                CC (Opsional, pisahkan koma)
              </label>
              <input
                type="text"
                value={cc}
                onChange={(e) => setCc(e.target.value)}
                placeholder="noc@jembatandata.com"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Subjek *
            </label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subjek pesan email..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Isi Pesan Email *
            </label>
            <textarea
              rows={9}
              required
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              placeholder="Tulis isi email Anda..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
            />
          </div>

          {/* Optional File Attachment */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <Paperclip className="w-4 h-4 text-slate-400" />
              {attachment ? (
                <span className="font-semibold text-slate-800 dark:text-white">
                  {attachment.filename} ({(attachment.sizeBytes / 1024).toFixed(1)} KB)
                </span>
              ) : (
                <span>Lampiran opsional (maks. 10 MB)</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {attachment && (
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Hapus
                </button>
              )}
              <label className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer">
                <span>{attachment ? "Ganti File" : "Pilih File Lampiran"}</span>
                <input type="file" onChange={handleFileChange} className="hidden" />
              </label>
            </div>
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={sending || !canSend}
              className="inline-flex items-center space-x-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {sending ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{sending ? "Mengirim..." : "Kirim Email Sekarang"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
