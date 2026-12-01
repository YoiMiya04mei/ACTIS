"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { X, Send, AlertTriangle, RefreshCw, Mail } from "lucide-react";
import type { ReceivedEmailDetail } from "@/lib/emailInboxTypes";
import type { SenderEmailAccountOption } from "@/lib/emailGatewayTypes";
import { formatCreationTimestamp } from "@/utils/dateFormatter";

interface EmailReplyModalProps {
  isOpen: boolean;
  onClose: () => void;
  email: ReceivedEmailDetail | null;
  senderAccounts?: SenderEmailAccountOption[];
  gatewayEnabled: boolean;
  gatewayConfigured: boolean;
  gatewayFromEmail: string;
  onSent: (message: string) => void;
  onOpenRedaksiTab?: () => void;
}

export function EmailReplyModal({
  isOpen,
  onClose,
  email,
  senderAccounts = [],
  gatewayEnabled,
  gatewayConfigured,
  gatewayFromEmail,
  onSent,
  onOpenRedaksiTab,
}: EmailReplyModalProps) {
  const [senderAccountId, setSenderAccountId] = useState("");
  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");
  const [replyTo, setReplyTo] = useState("");
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !email) return;
    const defaultTo =
      email.replyToAddresses[0]?.address || email.fromEmail || "";
    const subj = /^re:/i.test(email.subject) ? email.subject : `Re: ${email.subject}`;
    const originalBody = (email.textBody || email.snippet || "").slice(0, 1500);
    const receivedTime = formatCreationTimestamp(email.receivedAt);

    const matchingOriginAcc = senderAccounts.find(
      (a) => a.id === email.accountId && a.smtpReady
    );
    const readyDefault =
      matchingOriginAcc ||
      senderAccounts.find((a) => a.isDefaultSender && a.smtpReady) ||
      senderAccounts.find((a) => a.smtpReady);

    setSenderAccountId(readyDefault?.id || (gatewayConfigured ? "GLOBAL" : ""));
    setTo(defaultTo);
    setCc("");
    setReplyTo(readyDefault?.emailAddress || email.account.emailAddress || "");
    setSubject(subj);
    setBodyText(
      `\n\n--- Pada ${receivedTime}, ${email.fromRaw} menulis (ke ${email.account.emailAddress}): ---\n${originalBody}`
    );
    setError(null);
  }, [isOpen, email, senderAccounts, gatewayConfigured]);

  if (!isOpen || !email) return null;

  const readyAccountsCount = senderAccounts.filter((a) => a.smtpReady).length;
  const canSend = readyAccountsCount > 0 || (gatewayEnabled && gatewayConfigured);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/email-inbox/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messageId: email.id,
          senderAccountId: senderAccountId || undefined,
          to,
          cc,
          replyTo,
          subject,
          bodyText,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal mengirim balasan email.");
      }
      onSent(json.message);
      onClose();
    } catch (err: any) {
      setError(err?.message || "Gagal mengirim balasan email.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <Mail className="w-5 h-5 text-blue-600" />
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                Balas Email Masuk
              </h3>
              <p className="text-xs text-slate-500">
                Dikirim langsung dari akun email pilihan Anda &amp; otomatis diarsipkan ke folder Terkirim.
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
                  Belum ada SMTP akun atau Gateway Global yang aktif/dikonfigurasi.
                </span>
              </div>
              {onOpenRedaksiTab ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRedaksiTab();
                  }}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-500 cursor-pointer"
                >
                  Buka SMTP
                </button>
              ) : (
                <Link
                  href="/email-inbox?tab=redaksi"
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-500"
                >
                  Buka SMTP
                </Link>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200 flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Kirim Balasan Menggunakan Akun Email *
            </label>
            <select
              value={senderAccountId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSenderAccountId(nextId);
                if (nextId === "GLOBAL") {
                  setReplyTo(email.account.emailAddress || gatewayFromEmail || "");
                } else {
                  const found = senderAccounts.find((a) => a.id === nextId);
                  if (found) setReplyTo(found.emailAddress);
                }
              }}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
            >
              {senderAccounts.map((acc) => (
                <option key={acc.id} value={acc.id} disabled={!acc.smtpReady}>
                  {acc.label} ({acc.emailAddress})
                  {acc.id === email.accountId ? " — Akun Penerima Asal" : ""}
                  {!acc.smtpReady ? " [SMTP Belum Diset]" : ""}
                </option>
              ))}
              {gatewayEnabled && gatewayConfigured && (
                <option value="GLOBAL">
                  SMTP Gateway Global ({gatewayFromEmail || "SMTP ACTIS"})
                </option>
              )}
              {!canSend && <option value="">-- Belum ada pengirim SMTP siap --</option>}
            </select>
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
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Reply-To (Akun Penerima)
              </label>
              <input
                type="email"
                value={replyTo}
                onChange={(e) => setReplyTo(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                CC (Opsional, pisahkan koma)
              </label>
              <input
                type="text"
                value={cc}
                onChange={(e) => setCc(e.target.value)}
                placeholder="opsional@domain.com"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white"
              />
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
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Isi Balasan *
            </label>
            <textarea
              rows={9}
              required
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
            />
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
              className="inline-flex items-center space-x-1.5 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold disabled:opacity-50"
            >
              {sending ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{sending ? "Mengirim..." : "Kirim Balasan"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
