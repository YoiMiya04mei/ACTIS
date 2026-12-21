"use client";

import React, { useRef, useState } from "react";
import { Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";

export interface LoginPasswordFieldProps {
  id: string;
  password: string;
  showPassword: boolean;
  onToggleShowPassword: () => void;
  onPasswordChange: (nextPassword: string) => void;
  isSavedTokenActive: boolean;
  canRestoreSavedToken?: boolean;
  onRestoreSavedToken?: () => void;
  pendingRememberHint?: string;
  submitLabel: string;
  enterKeyHint?: React.InputHTMLAttributes<HTMLInputElement>["enterKeyHint"];
}

/**
 * Shared password input with active visibility toggle and OWASP-compliant
 * Remember-Me token UX (never embeds fake dot sentinels or disables the eye toggle).
 */
export function LoginPasswordField({
  id,
  password,
  showPassword,
  onToggleShowPassword,
  onPasswordChange,
  isSavedTokenActive,
  canRestoreSavedToken = false,
  onRestoreSavedToken,
  pendingRememberHint,
  submitLabel,
  enterKeyHint,
}: LoginPasswordFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [savedEyeNotice, setSavedEyeNotice] = useState(false);

  const showOwaspRevealNote =
    savedEyeNotice && isSavedTokenActive && password.length === 0 && showPassword;

  const hasHint = isSavedTokenActive || Boolean(pendingRememberHint);
  const hintId = hasHint ? `${id}-hint` : undefined;

  const handleEyeToggle = () => {
    const willShow = !showPassword;
    if (willShow && isSavedTokenActive && password.length === 0) {
      setSavedEyeNotice(true);
    } else if (!willShow) {
      setSavedEyeNotice(false);
    }
    onToggleShowPassword();
    if (willShow) {
      inputRef.current?.focus();
    }
  };

  const handleRestoreToken = () => {
    setSavedEyeNotice(false);
    onRestoreSavedToken?.();
  };

  const placeholder =
    isSavedTokenActive && password.length === 0
      ? showOwaspRevealNote
        ? "Ketik password di sini untuk melihat teksnya..."
        : "Kosongkan untuk Masuk Cepat (atau ketik sandi)"
      : "Masukkan password";

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <label
          htmlFor={id}
          className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider"
        >
          Password
        </label>
        {isSavedTokenActive ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="w-3 h-3" />
            Token Tersimpan
          </span>
        ) : (
          canRestoreSavedToken &&
          onRestoreSavedToken && (
            <button
              type="button"
              onClick={handleRestoreToken}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              <ShieldCheck className="w-3 h-3" />
              <span>Pakai Token Tersimpan</span>
            </button>
          )
        )}
      </div>

      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
          <Lock className="w-4 h-4" />
        </div>
        <input
          ref={inputRef}
          id={id}
          name="password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          enterKeyHint={enterKeyHint}
          value={password}
          onChange={(e) => {
            setSavedEyeNotice(false);
            onPasswordChange(e.target.value);
          }}
          aria-describedby={hintId}
          placeholder={placeholder}
          className="w-full min-h-[46px] pl-10 pr-12 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-ellipsis focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900 transition"
          required={!isSavedTokenActive}
        />
        <button
          type="button"
          onClick={handleEyeToggle}
          aria-pressed={showPassword}
          aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
          title={showPassword ? "Sembunyikan password" : "Tampilkan password"}
          className="absolute inset-y-0 right-0 px-3.5 flex items-center text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 focus:outline-none focus-visible:text-blue-600 cursor-pointer transition-colors"
        >
          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>

      {showOwaspRevealNote && (
        <p
          id={hintId}
          role="status"
          className="mt-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed"
        >
          Demi keamanan standar OWASP, password asli tidak disimpan server sehingga token tersimpan tidak menampilkan teks sandi.{" "}
          <span className="font-semibold">Ketik password Anda</span> di atas untuk melihat isinya langsung, atau biarkan kosong dan klik{" "}
          <span className="font-semibold">{submitLabel}</span> memakai Token Tersimpan.
        </p>
      )}

      {isSavedTokenActive && !showOwaspRevealNote && (
        <p
          id={hintId}
          className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-1.5 leading-relaxed"
        >
          Token Ingat Saya aktif (password asli tidak disimpan server demi keamanan). Langsung klik{" "}
          <span className="font-semibold">{submitLabel}</span> atau ketik password manual untuk memeriksa/mengganti.
        </p>
      )}

      {!isSavedTokenActive && pendingRememberHint && (
        <p
          id={hintId}
          className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed"
        >
          {pendingRememberHint}
        </p>
      )}
    </div>
  );
}
