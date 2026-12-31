"use client";

import React, { useEffect, useState } from "react";
import {
  MapPin,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Loader2,
  Monitor,
  Smartphone,
  X,
  Lock,
  ShieldAlert,
  ArrowRight,
  RotateCw,
} from "lucide-react";

export type GpsErrorReason =
  | "denied"
  | "unavailable"
  | "timeout"
  | "insecure_http"
  | "unsupported";

type PlatformTab = "desktop" | "android" | "ios";

interface GpsGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  reason: GpsErrorReason;
  errorMessage: string;
  gpsActive: boolean;
  accuracyMeters?: number | null;
  checking: boolean;
  onRetryGps: () => void;
  onProceedCheckIn: () => void;
}

function detectInitialTab(): PlatformTab {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

function getReasonHeadline(reason: GpsErrorReason): string {
  switch (reason) {
    case "insecure_http":
      return "Koneksi Belum Menggunakan HTTPS";
    case "unsupported":
      return "Browser Tidak Mendukung GPS";
    case "unavailable":
      return "Sinyal GPS / Lokasi Belum Aktif";
    case "timeout":
      return "Waktu Pencarian Sinyal GPS Habis";
    default:
      return "Izin Lokasi GPS Ditolak Browser";
  }
}

export function GpsGuideModal({
  isOpen,
  onClose,
  reason,
  errorMessage,
  gpsActive,
  accuracyMeters,
  checking,
  onRetryGps,
  onProceedCheckIn,
}: GpsGuideModalProps) {
  const [tab, setTab] = useState<PlatformTab>("desktop");
  const [httpsUrl, setHttpsUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab(detectInitialTab());
    if (
      typeof window !== "undefined" &&
      window.location.protocol === "http:" &&
      reason === "insecure_http"
    ) {
      setHttpsUrl(window.location.href.replace(/^http:/i, "https:"));
    } else {
      setHttpsUrl(null);
    }
  }, [isOpen, reason]);

  if (!isOpen) return null;

  const steps: Record<PlatformTab, Array<{ title: string; desc: string }>> = {
    desktop: [
      {
        title: "Buka Setelan Situs di Address Bar",
        desc: "Klik ikon gembok / setelan situs (sliders) tepat di sebelah kiri alamat URL di bagian atas browser (Chrome / Edge / Firefox).",
      },
      {
        title: "Ubah Izin Lokasi Menjadi Izinkan",
        desc: "Cari opsi Lokasi (Location), lalu ubah dari Blokir (Block) menjadi Izinkan (Allow) — atau klik 'Reset izin' jika tidak muncul.",
      },
      {
        title: "Pastikan Lokasi Sistem Perangkat Aktif",
        desc: "Windows: Settings → Privacy & security → Location → aktifkan 'Location services' & 'Let desktop apps access your location'. macOS: System Settings → Privacy & Security → Location Services → aktifkan untuk browser.",
      },
      {
        title: "Muat Ulang & Cek Ulang GPS",
        desc: "Klik tombol 'Muat Ulang Halaman' bila izin baru saja diubah, lalu klik 'Cek Ulang GPS' di bawah sampai status berubah hijau.",
      },
    ],
    android: [
      {
        title: "Nyalakan GPS di Panel Cepat HP",
        desc: "Tarik bilah notifikasi dari atas layar ke bawah, lalu aktifkan ikon Lokasi / GPS.",
      },
      {
        title: "Izinkan Lokasi di Browser",
        desc: "Ketuk ikon gembok / setelan di sebelah kiri URL browser → pilih Izin (Permissions) → Lokasi → pilih Izinkan.",
      },
      {
        title: "Cek Pengaturan Aplikasi Jika Masih Diblokir",
        desc: "Buka Pengaturan HP → Aplikasi → Chrome → Izin → Lokasi → pilih 'Izinkan saat aplikasi digunakan' dan aktifkan 'Gunakan lokasi presisi'.",
      },
      {
        title: "Cek Ulang Sampai Aktif",
        desc: "Kembali ke tab ini, lalu tekan tombol 'Cek Ulang GPS' di bawah.",
      },
    ],
    ios: [
      {
        title: "Aktifkan Layanan Lokasi iPhone / iPad",
        desc: "Buka Pengaturan (Settings) → Privasi & Keamanan → Layanan Lokasi → pastikan tombol dalam posisi ON.",
      },
      {
        title: "Izinkan Browser Mengakses Lokasi",
        desc: "Gulir ke bawah dan pilih Situs Web Safari (atau Chrome) → pilih 'Saat Menggunakan Aplikasi'.",
      },
      {
        title: "Aktifkan Lokasi Tepat (Precise Location)",
        desc: "Pastikan toggle 'Lokasi Tepat / Precise Location' berada dalam posisi ON agar koordinat terbaca akurat.",
      },
      {
        title: "Kembali & Cek Ulang GPS",
        desc: "Kembali ke halaman ini, lalu klik tombol 'Cek Ulang GPS' (atau 'Muat Ulang Halaman' jika diperlukan).",
      },
    ],
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-lg max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 border rounded-2xl shadow-2xl overflow-hidden ${
          gpsActive
            ? "border-emerald-400 dark:border-emerald-600"
            : "border-rose-300 dark:border-rose-800"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`px-5 py-3.5 border-b flex items-center justify-between shrink-0 ${
            gpsActive
              ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800"
              : "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 ${
                gpsActive ? "bg-emerald-600" : "bg-rose-600"
              }`}
            >
              {gpsActive ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : reason === "insecure_http" ? (
                <ShieldAlert className="w-5 h-5" />
              ) : (
                <MapPin className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-slate-900 dark:text-white truncate">
                {gpsActive ? "GPS Sudah Aktif!" : "Panduan Mengaktifkan GPS"}
              </h2>
              <p
                className={`text-[11px] font-semibold truncate ${
                  gpsActive
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-rose-700 dark:text-rose-300"
                }`}
              >
                {gpsActive
                  ? `Lokasi GPS berhasil terbaca${
                      typeof accuracyMeters === "number" && accuracyMeters > 0
                        ? ` (±${accuracyMeters}m)`
                        : ""
                    } — siap absen masuk`
                  : getReasonHeadline(reason)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {gpsActive ? (
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <p className="text-sm font-black text-emerald-900 dark:text-emerald-200">
                Lokasi GPS Terverifikasi
              </p>
              <p className="text-xs text-emerald-800 dark:text-emerald-300">
                Sensor lokasi perangkat &amp; izin browser sudah aktif. Klik tombol{" "}
                <strong>Lanjut Absen Masuk</strong> di bawah untuk langsung mencatat absen.
              </p>
            </div>
          ) : (
            <>
              {/* Exact Error Summary */}
              <div className="px-3.5 py-2.5 rounded-xl bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/80 text-rose-800 dark:text-rose-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{errorMessage}</span>
              </div>

              {/* Special HTTPS Banner if opened via plain HTTP */}
              {reason === "insecure_http" && httpsUrl && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 space-y-2.5">
                  <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200 font-semibold">
                    <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <span>
                      Browser modern memblokir GPS secara otomatis pada alamat{" "}
                      <code className="font-mono font-bold">http://</code> (non-localhost).
                      Gunakan alamat <code className="font-mono font-bold">https://</code> agar
                      izin lokasi bisa diaktifkan.
                    </span>
                  </div>
                  <a
                    href={httpsUrl}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs transition"
                  >
                    <span>Buka Versi HTTPS</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              {/* Platform Switcher */}
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setTab("desktop")}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    tab === "desktop"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-800"
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Laptop / PC</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab("android")}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    tab === "android"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-800"
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Android</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab("ios")}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    tab === "ios"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-800"
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>iPhone / iPad</span>
                </button>
              </div>

              {/* Numbered Checklist */}
              <ol className="space-y-2.5">
                {steps[tab].map((step, i) => (
                  <li
                    key={step.title}
                    className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80"
                  >
                    <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <div className="space-y-0.5">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {step.title}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        {step.desc}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                Setelah izin diaktifkan, halaman ini akan mendeteksi otomatis — atau tekan{" "}
                <strong>Cek Ulang GPS</strong> di bawah.
              </p>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {gpsActive ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={onProceedCheckIn}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm cursor-pointer transition"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Lanjut Absen Masuk</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== "undefined") window.location.reload();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Muat Ulang</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={checking}
                  onClick={onRetryGps}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60 transition"
                >
                  {checking ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>{checking ? "Memeriksa..." : "Cek Ulang GPS"}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
