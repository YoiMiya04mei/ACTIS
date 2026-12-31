"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Fingerprint,
  MapPin,
  Laptop,
  Clock,
  LogIn,
  LogOut,
  Timer,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Search,
  Pencil,
  Trash2,
  X,
  Save,
  Calendar,
} from "lucide-react";
import { useCurrentUser } from "@/context/UserContext";
import { SHIFT_META, type ShiftCode } from "@/lib/jadwalData";
import {
  SHIFT_START_HHMM,
  computeLateMinutes,
  formatAbsenDateId,
  formatLateDuration,
  getWibDateParts,
  type AbsenRecord,
  type AbsenShiftChoice,
  type ResolvedShiftInfo,
} from "@/lib/absenUtils";
import {
  GpsGuideModal,
  type GpsErrorReason,
} from "@/components/absen/GpsGuideModal";

class GpsCaptureError extends Error {
  reason: GpsErrorReason;
  constructor(reason: GpsErrorReason, message: string) {
    super(message);
    this.reason = reason;
  }
}

const MANUAL_SHIFT_OPTIONS: Array<{ value: AbsenShiftChoice; label: string }> = [
  { value: "P", label: "PAGI (06:00 - 14:00)" },
  { value: "S", label: "SORE (14:00 - 22:00)" },
  { value: "M", label: "MALAM (22:00 - 06:00)" },
  { value: "L", label: "LIBUR (Masuk Lembur / Pengganti)" },
  { value: "NON_SHIFT", label: "Non-Shift (Fleksibel)" },
];

export default function AbsenPage() {
  const { currentUser } = useCurrentUser();
  const isAdmin = currentUser?.role === "admin";

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [records, setRecords] = useState<AbsenRecord[]>([]);
  const [todayRecord, setTodayRecord] = useState<AbsenRecord | null>(null);
  const [todayShift, setTodayShift] = useState<ResolvedShiftInfo | null>(null);
  const [manualShift, setManualShift] = useState<AbsenShiftChoice>("NON_SHIFT");

  // Live WIB Clock
  const [nowWib, setNowWib] = useState(() => getWibDateParts(new Date()));

  // Strict GPS capture state (auto-generated on Masuk, never shown as an input box)
  const [locLoading, setLocLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsErrorReason, setGpsErrorReason] = useState<GpsErrorReason>("denied");
  const [gpsGuideOpen, setGpsGuideOpen] = useState(false);
  const [gpsReadyInfo, setGpsReadyInfo] = useState<{
    lokasi: string;
    latitude: number;
    longitude: number;
    accuracyMeters: number;
  } | null>(null);
  const [pendingGps, setPendingGps] = useState<{
    lokasi: string;
    latitude: number;
    longitude: number;
    accuracyMeters: number;
  } | null>(null);

  // Notice banner
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Late reason popup modal
  const [lateModalOpen, setLateModalOpen] = useState(false);
  const [lateModalInfo, setLateModalInfo] = useState<{
    lateMinutes: number;
    scheduledStart: string;
    shiftLabel: string;
  } | null>(null);
  const [lateReason, setLateReason] = useState("");
  const [lateError, setLateError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFilter, setDateFilter] = useState("");

  // Admin Edit modal
  const [editingRecord, setEditingRecord] = useState<AbsenRecord | null>(null);
  const [editDraft, setEditDraft] = useState<{
    userName: string;
    lokasi: string;
    device: string;
    tanggal: string;
    mulai: string;
    pulang: string;
    masukLembur: string;
    pulangLembur: string;
    lateReason: string;
    editNote: string;
  } | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowWib(getWibDateParts(new Date()));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const acquireStrictGps = useCallback(async (): Promise<{
    lokasi: string;
    latitude: number;
    longitude: number;
    accuracyMeters: number;
  }> => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      throw new GpsCaptureError(
        "unsupported",
        "Browser tidak mendukung GPS. Gunakan browser modern dengan fitur lokasi aktif."
      );
    }

    if (!window.isSecureContext) {
      throw new GpsCaptureError(
        "insecure_http",
        "GPS browser memerlukan koneksi HTTPS. Buka ACTIS melalui HTTPS agar lokasi GPS dapat diakses."
      );
    }

    const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      });
    }).catch((err: GeolocationPositionError) => {
      const msg = String(err?.message || "");
      if (/permissions policy|feature policy|disabled in this document/i.test(msg)) {
        throw new GpsCaptureError(
          "denied",
          "Geolocation diblokir oleh header Permissions-Policy server/proxy. Pastikan header Permissions-Policy mengizinkan geolocation=(self) lalu muat ulang halaman."
        );
      }
      if (err?.code === 1) {
        throw new GpsCaptureError(
          "denied",
          "Akses lokasi GPS ditolak. Izinkan akses lokasi di browser & hidupkan GPS perangkat untuk bisa absen masuk."
        );
      }
      if (err?.code === 2) {
        throw new GpsCaptureError(
          "unavailable",
          "Sinyal GPS tidak tersedia. Hidupkan GPS / Layanan Lokasi pada perangkat Anda lalu coba lagi."
        );
      }
      throw new GpsCaptureError(
        "timeout",
        "Waktu pencarian lokasi GPS habis. Pastikan GPS aktif dan sinyal lokasi memadai, lalu klik Masuk kembali."
      );
    });

    const latitude = Number(pos.coords.latitude.toFixed(6));
    const longitude = Number(pos.coords.longitude.toFixed(6));
    const accuracyMeters = Math.round(pos.coords.accuracy || 0);
    let lokasi = `${latitude}, ${longitude} (±${accuracyMeters}m)`;

    // Best-effort reverse geocode in browser; falls back cleanly to real GPS coordinates
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 4000);
      const geoRes = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&zoom=16&accept-language=id`,
        { signal: controller.signal }
      );
      clearTimeout(t);
      if (geoRes.ok) {
        const geoJson = await geoRes.json().catch(() => null);
        const addr = geoJson?.address || {};
        const shortParts = [
          addr.road || addr.neighbourhood || addr.suburb,
          addr.village || addr.city_district || addr.town || addr.city,
          addr.state,
        ].filter(Boolean);
        const place =
          shortParts.length > 0
            ? shortParts.slice(0, 3).join(", ")
            : typeof geoJson?.display_name === "string"
            ? geoJson.display_name.split(",").slice(0, 3).join(",").trim()
            : "";
        if (place) {
          lokasi = `${place} (${latitude}, ${longitude})`;
        }
      }
    } catch {
      // keep verified GPS coordinate string
    }

    return { lokasi, latitude, longitude, accuracyMeters };
  }, []);

  const fetchAbsenData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/absen", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal memuat data absen.");
      }
      setRecords(Array.isArray(json.records) ? json.records : []);
      setTodayRecord(json.todayRecord || null);
      setTodayShift(json.todayShift || null);
      if (json.todayShift?.shiftCode && json.todayShift.source === "jadwal") {
        setManualShift(json.todayShift.shiftCode);
      }
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal memuat data absen.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAbsenData();
  }, [fetchAbsenData]);

  // Proactively trigger the browser's native "Allow Location" popup on entering /absen
  // whenever permission hasn't been decided yet ('prompt') and user hasn't checked in today.
  useEffect(() => {
    if (loading || todayRecord) return;
    if (typeof window === "undefined" || !window.isSecureContext) return;
    if (!("geolocation" in navigator) || !("permissions" in navigator)) return;

    let active = true;
    navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((perm) => {
        if (!active || perm.state !== "prompt") return;
        navigator.geolocation.getCurrentPosition(
          () => {
            // Permission granted via native popup — cleared quietly without showing input boxes
          },
          () => {
            // Handled explicitly when user clicks Masuk
          },
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
        );
      })
      .catch(() => {
        // ignore if browser does not support geolocation permission query
      });

    return () => {
      active = false;
    };
  }, [loading, todayRecord]);

  useEffect(() => {
    if (!lateModalOpen && !editingRecord && !gpsGuideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLateModalOpen(false);
        setGpsGuideOpen(false);
        setEditingRecord(null);
        setEditDraft(null);
        setConfirmDeleteId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lateModalOpen, editingRecord, gpsGuideOpen]);

  const checkGpsFromGuide = useCallback(async () => {
    if (locLoading) return;
    setLocLoading(true);
    try {
      const gps = await acquireStrictGps();
      setGpsReadyInfo(gps);
      setGpsError(null);
    } catch (err) {
      setGpsReadyInfo(null);
      if (err instanceof GpsCaptureError) {
        setGpsErrorReason(err.reason);
        setGpsError(err.message);
      } else {
        setGpsErrorReason("unavailable");
        setGpsError(
          err instanceof Error
            ? err.message
            : "GPS belum aktif. Silakan ikuti panduan di atas."
        );
      }
    } finally {
      setLocLoading(false);
    }
  }, [acquireStrictGps, locLoading]);

  // Live listener: automatically detects the moment user enables Location permission in browser
  useEffect(() => {
    if (!gpsGuideOpen || gpsReadyInfo) return;
    if (typeof navigator === "undefined" || !("permissions" in navigator)) return;

    let active = true;
    let statusObj: PermissionStatus | null = null;

    navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((perm) => {
        if (!active) return;
        statusObj = perm;
        if (perm.state === "granted") {
          checkGpsFromGuide();
        }
        perm.onchange = () => {
          if (!active) return;
          if (perm.state === "granted") {
            checkGpsFromGuide();
          }
        };
      })
      .catch(() => {
        // browser doesn't support geolocation permission query
      });

    return () => {
      active = false;
      if (statusObj) statusObj.onchange = null;
    };
  }, [gpsGuideOpen, gpsReadyInfo, checkGpsFromGuide]);

  // Effective shift used for check-in lateness preview
  const effectiveShift = useMemo(() => {
    if (todayShift?.source === "jadwal") {
      return {
        shiftCode: todayShift.shiftCode,
        shiftLabel: todayShift.shiftLabel,
        hoursText: todayShift.hoursText,
        scheduledStart: todayShift.scheduledStart,
        isFromJadwal: true,
      };
    }
    const start =
      manualShift === "P" || manualShift === "S" || manualShift === "M"
        ? SHIFT_START_HHMM[manualShift]
        : null;
    const meta =
      manualShift === "P" || manualShift === "S" || manualShift === "M" || manualShift === "L"
        ? SHIFT_META[manualShift]
        : null;
    return {
      shiftCode: manualShift,
      shiftLabel: meta ? meta.label : "NON-SHIFT",
      hoursText: meta ? meta.hours : "Fleksibel",
      scheduledStart: start,
      isFromJadwal: false,
    };
  }, [todayShift, manualShift]);

  const previewLateMinutes = useMemo(() => {
    return computeLateMinutes(
      effectiveShift.scheduledStart,
      nowWib,
      effectiveShift.shiftCode
    );
  }, [effectiveShift.scheduledStart, effectiveShift.shiftCode, nowWib]);

  const submitCheckIn = async (
    gps: {
      lokasi: string;
      latitude: number;
      longitude: number;
      accuracyMeters: number;
    },
    reasonText = ""
  ) => {
    setSubmitting("check_in");
    setNotice(null);
    setLateError(null);
    setGpsError(null);
    try {
      const res = await fetch("/api/absen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "check_in",
          lokasi: gps.lokasi,
          latitude: gps.latitude,
          longitude: gps.longitude,
          accuracyMeters: gps.accuracyMeters,
          manualShift: effectiveShift.isFromJadwal ? undefined : effectiveShift.shiftCode,
          lateReason: reasonText.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        if (json?.requiresGps) {
          setGpsError(
            json.error ||
              "GPS wajib aktif untuk melakukan absen masuk."
          );
          return;
        }
        if (json?.requiresLateReason) {
          setPendingGps(gps);
          setLateModalInfo({
            lateMinutes: Number(json.lateMinutes) || 1,
            scheduledStart: String(json.scheduledStart || effectiveShift.scheduledStart || ""),
            shiftLabel: String(json.shiftLabel || effectiveShift.shiftLabel),
          });
          setLateModalOpen(true);
          return;
        }
        throw new Error(json?.error || "Gagal menyimpan absen masuk.");
      }

      if (json.todayRecord) setTodayRecord(json.todayRecord);
      if (Array.isArray(json.records)) setRecords(json.records);
      setLateModalOpen(false);
      setPendingGps(null);
      setLateReason("");
      setNotice({ type: "success", text: json.message || "Absen masuk berhasil." });
      setTimeout(() => setNotice(null), 4500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan absen masuk.";
      if (lateModalOpen) setLateError(msg);
      else setNotice({ type: "error", text: msg });
    } finally {
      setSubmitting(null);
    }
  };

  const proceedWithVerifiedGps = useCallback(
    async (gps: {
      lokasi: string;
      latitude: number;
      longitude: number;
      accuracyMeters: number;
    }) => {
      const latestWib = getWibDateParts(new Date());
      const lateNow = computeLateMinutes(
        effectiveShift.scheduledStart,
        latestWib,
        effectiveShift.shiftCode
      );
      if (lateNow > 0 && effectiveShift.scheduledStart) {
        setPendingGps(gps);
        setLateModalInfo({
          lateMinutes: lateNow,
          scheduledStart: effectiveShift.scheduledStart,
          shiftLabel: effectiveShift.shiftLabel,
        });
        setLateReason("");
        setLateError(null);
        setLateModalOpen(true);
        return;
      }
      await submitCheckIn(gps);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveShift.scheduledStart, effectiveShift.shiftCode, effectiveShift.shiftLabel]
  );

  const handleClickMasuk = async () => {
    if (submitting || locLoading || todayRecord) return;
    setNotice(null);
    setGpsError(null);
    setGpsReadyInfo(null);
    setLocLoading(true);
    let gps: {
      lokasi: string;
      latitude: number;
      longitude: number;
      accuracyMeters: number;
    };
    try {
      gps = await acquireStrictGps();
    } catch (err) {
      if (err instanceof GpsCaptureError) {
        setGpsErrorReason(err.reason);
        setGpsError(err.message);
      } else {
        setGpsErrorReason("unavailable");
        setGpsError(
          err instanceof Error
            ? err.message
            : "GPS wajib diaktifkan untuk melakukan absen masuk."
        );
      }
      setGpsGuideOpen(true);
      setLocLoading(false);
      return;
    } finally {
      setLocLoading(false);
    }

    await proceedWithVerifiedGps(gps);
  };

  const handleAbsenAction = async (
    action: "overtime_in" | "overtime_out" | "check_out"
  ) => {
    if (submitting || !todayRecord) return;
    setSubmitting(action);
    setNotice(null);
    try {
      const res = await fetch("/api/absen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal memproses absen.");
      }
      if (json.todayRecord) setTodayRecord(json.todayRecord);
      if (Array.isArray(json.records)) setRecords(json.records);
      setNotice({ type: "success", text: json.message || "Data absen diperbarui." });
      setTimeout(() => setNotice(null), 4500);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal memproses absen.",
      });
    } finally {
      setSubmitting(null);
    }
  };

  const openEditModal = (rec: AbsenRecord) => {
    setEditingRecord(rec);
    setConfirmDeleteId(null);
    setEditDraft({
      userName: rec.userName,
      lokasi: rec.lokasi,
      device: rec.device,
      tanggal: rec.tanggal,
      mulai: rec.mulai,
      pulang: rec.pulang || "",
      masukLembur: rec.masukLembur || "",
      pulangLembur: rec.pulangLembur || "",
      lateReason: rec.lateReason || "",
      editNote: rec.editNote || "",
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord || !editDraft || editSaving) return;
    setEditSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/absen", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingRecord.id,
          ...editDraft,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal menyimpan perubahan data absen.");
      }
      if (Array.isArray(json.records)) setRecords(json.records);
      if (todayRecord && json.record && todayRecord.id === json.record.id) {
        setTodayRecord(json.record);
      }
      setEditingRecord(null);
      setEditDraft(null);
      setNotice({ type: "success", text: json.message || "Data absen diperbarui." });
      setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menyimpan perubahan.",
      });
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    if (editSaving) return;
    setEditSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/absen?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal menghapus data absen.");
      }
      if (Array.isArray(json.records)) setRecords(json.records);
      if (todayRecord && todayRecord.id === id) setTodayRecord(null);
      setEditingRecord(null);
      setEditDraft(null);
      setConfirmDeleteId(null);
      setNotice({ type: "success", text: json.message || "Data absen dihapus." });
      setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menghapus data absen.",
      });
    } finally {
      setEditSaving(false);
    }
  };

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (dateFilter && r.tanggal !== dateFilter) return false;
      if (!q) return true;
      return (
        r.userName.toLowerCase().includes(q) ||
        r.lokasi.toLowerCase().includes(q) ||
        r.device.toLowerCase().includes(q) ||
        r.tanggal.includes(q) ||
        formatAbsenDateId(r.tanggal).includes(q) ||
        (r.lateReason || "").toLowerCase().includes(q)
      );
    });
  }, [records, searchQuery, dateFilter]);

  const shiftBadgeMeta =
    effectiveShift.shiftCode !== "NON_SHIFT"
      ? SHIFT_META[effectiveShift.shiftCode as ShiftCode]
      : null;

  return (
    <div className="space-y-4">
      {/* Top Header with Right-Side Lembur & Pulang Actions (Shown once checked in today) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl px-4 py-4 sm:px-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Fingerprint className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                  Absen Harian
                </h1>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                  {formatAbsenDateId(nowWib.dateKey)} &bull; {nowWib.timeHHMMSS} WIB
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Akun aktif:{" "}
                <strong className="text-slate-800 dark:text-slate-200">
                  {currentUser?.nama || "-"}
                </strong>
                {todayShift?.matchedGroupLabel
                  ? ` • ${todayShift.matchedGroupLabel} (${todayShift.matchedMember})`
                  : ""}
              </p>
            </div>
          </div>

          {/* Kanan Atas: Pilihan Lembur & Pulang setelah absen masuk */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {todayRecord && !todayRecord.pulang && (
              <>
                {!todayRecord.masukLembur ? (
                  <button
                    type="button"
                    disabled={Boolean(submitting)}
                    onClick={() => handleAbsenAction("overtime_in")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60 transition"
                    title="Catat waktu Masuk Lembur hari ini"
                  >
                    {submitting === "overtime_in" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Timer className="w-3.5 h-3.5" />
                    )}
                    <span>Lembur</span>
                  </button>
                ) : !todayRecord.pulangLembur ? (
                  <button
                    type="button"
                    disabled={Boolean(submitting)}
                    onClick={() => handleAbsenAction("overtime_out")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60 transition"
                    title="Catat waktu Pulang Lembur hari ini"
                  >
                    {submitting === "overtime_out" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Timer className="w-3.5 h-3.5" />
                    )}
                    <span>Pulang Lembur</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-[11px] font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Lembur {todayRecord.masukLembur.slice(0, 5)}–{todayRecord.pulangLembur.slice(0, 5)}
                  </span>
                )}

                <button
                  type="button"
                  disabled={Boolean(submitting)}
                  onClick={() => handleAbsenAction("check_out")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60 transition"
                  title="Catat waktu Pulang dan akhiri absen hari ini"
                >
                  {submitting === "check_out" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5" />
                  )}
                  <span>Pulang</span>
                </button>
              </>
            )}

            {todayRecord && todayRecord.pulang && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" />
                Absen Hari Ini Selesai
              </span>
            )}
          </div>
        </div>

        {/* Notice Banner */}
        {notice && (
          <div
            className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
              notice.type === "success"
                ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
                : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Today's Attendance Summary (Only shown after checking in) */}
        {loading ? (
          <div className="py-4 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
            <span>Memuat status absen...</span>
          </div>
        ) : todayRecord ? (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700">
              <div className="text-[10px] font-bold uppercase text-slate-400">Mulai</div>
              <div className="font-mono font-black text-emerald-700 dark:text-emerald-400">
                {todayRecord.mulai}
              </div>
              {todayRecord.lateMinutes > 0 && (
                <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                  Telat {formatLateDuration(todayRecord.lateMinutes)}
                </div>
              )}
            </div>
            <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700">
              <div className="text-[10px] font-bold uppercase text-slate-400">Pulang</div>
              <div className="font-mono font-black text-slate-800 dark:text-slate-100">
                {todayRecord.pulang || "-"}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700">
              <div className="text-[10px] font-bold uppercase text-slate-400">Masuk Lembur</div>
              <div className="font-mono font-black text-amber-700 dark:text-amber-400">
                {todayRecord.masukLembur || "-"}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700">
              <div className="text-[10px] font-bold uppercase text-slate-400">Pulang Lembur</div>
              <div className="font-mono font-black text-orange-700 dark:text-orange-400">
                {todayRecord.pulangLembur || "-"}
              </div>
            </div>
            <div
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700"
              title={todayRecord.lokasi}
            >
              <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                <MapPin className="w-3 h-3 text-rose-500" />
                Lokasi
              </div>
              <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                {todayRecord.lokasi}
              </div>
            </div>
            <div
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700"
              title={todayRecord.device}
            >
              <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                <Laptop className="w-3 h-3 text-blue-500" />
                Device
              </div>
              <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                {todayRecord.device}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Centered Masuk Button Right Above Data Absensi (Lokasi & Device auto-generated via GPS + UA) */}
      {!loading && !todayRecord && (
        <div className="flex flex-col items-center justify-center gap-2.5 py-2">
          <div className="flex items-center gap-2 text-xs">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            {effectiveShift.isFromJadwal ? (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                {shiftBadgeMeta && (
                  <span
                    className="px-1.5 py-0.5 rounded text-[10px] font-black border"
                    style={{
                      backgroundColor: shiftBadgeMeta.bgHex,
                      color: shiftBadgeMeta.textHex,
                      borderColor: shiftBadgeMeta.borderHex,
                    }}
                  >
                    {shiftBadgeMeta.code}
                  </span>
                )}
                <span className="font-bold text-slate-900 dark:text-white">
                  Shift {effectiveShift.shiftLabel}
                </span>
                <span className="text-[11px] text-slate-500 font-mono">
                  {effectiveShift.hoursText}
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <select
                  value={manualShift}
                  onChange={(e) => setManualShift(e.target.value as AbsenShiftChoice)}
                  aria-label="Pilih Jadwal Shift"
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 shadow-2xs"
                >
                  {MANUAL_SHIFT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {todayShift?.yearMismatch && (
                  <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                    (Jadwal tersimpan tahun {todayShift.scheduleYear})
                  </span>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={Boolean(submitting) || locLoading}
            onClick={handleClickMasuk}
            className={`inline-flex items-center justify-center gap-2.5 px-10 py-3 rounded-2xl text-white text-sm font-black shadow-md cursor-pointer disabled:opacity-60 transition ${
              previewLateMinutes > 0
                ? "bg-amber-600 hover:bg-amber-700 shadow-amber-500/25"
                : "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/25"
            }`}
          >
            {submitting === "check_in" || locLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <LogIn className="w-4 h-4" />
            )}
            <span>
              {locLoading
                ? "Mengambil Lokasi GPS..."
                : submitting === "check_in"
                ? "Menyimpan..."
                : "Masuk"}
            </span>
          </button>

          {previewLateMinutes > 0 && effectiveShift.scheduledStart && !gpsError && (
            <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
              Telat {formatLateDuration(previewLateMinutes)} dari jam masuk {effectiveShift.scheduledStart} WIB
            </p>
          )}

          {gpsError && (
            <div className="max-w-xl px-4 py-2.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-xs font-semibold text-rose-700 dark:text-rose-200 flex flex-col sm:flex-row sm:items-center gap-2.5 text-left">
              <div className="flex items-start gap-2 flex-1">
                <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{gpsError}</span>
              </div>
              <button
                type="button"
                onClick={() => setGpsGuideOpen(true)}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold shrink-0 cursor-pointer transition"
              >
                Panduan Aktifkan GPS
              </button>
            </div>
          )}
        </div>
      )}

      {/* Attendance Database Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
              Data Absensi
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              {filteredRecords.length} data
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="pl-8 pr-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter("")}
                className="px-2 py-1.5 rounded-xl text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Reset
              </button>
            )}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, lokasi, device..."
                className="pl-8 pr-3 py-1.5 w-48 sm:w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="bg-slate-900 dark:bg-slate-950 text-white text-[10px] font-black uppercase tracking-wider">
                <th className="py-2.5 px-3 text-center w-12">NO</th>
                <th className="py-2.5 px-3">Nama</th>
                <th className="py-2.5 px-3">Lokasi</th>
                <th className="py-2.5 px-3">Device</th>
                <th className="py-2.5 px-3 text-center">Mulai</th>
                <th className="py-2.5 px-3 text-center">Pulang</th>
                <th className="py-2.5 px-3 text-center">Masuk Lembur</th>
                <th className="py-2.5 px-3 text-center">Pulang Lembur</th>
                <th className="py-2.5 px-3 text-center">Tanggal</th>
                {isAdmin && <th className="py-2.5 px-3 text-center w-20">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td
                    colSpan={isAdmin ? 10 : 9}
                    className="py-12 text-center text-slate-500 dark:text-slate-400"
                  >
                    Belum ada data absensi{dateFilter || searchQuery ? " yang cocok dengan filter." : "."}
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec, idx) => (
                  <tr
                    key={rec.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition"
                  >
                    <td className="py-2.5 px-3 text-center font-bold text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {rec.userName}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {rec.shiftLabel}
                        {rec.scheduledStart ? ` (${rec.scheduledStart})` : ""}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 max-w-[240px]">
                      <div
                        className="text-slate-700 dark:text-slate-200 truncate"
                        title={rec.lokasi}
                      >
                        {rec.lokasi}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 max-w-[200px]">
                      <div
                        className="text-slate-700 dark:text-slate-200 truncate"
                        title={`${rec.device} • IP: ${rec.ipAddress}`}
                      >
                        {rec.device}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {rec.mulai}
                      </div>
                      {rec.lateMinutes > 0 && (
                        <div
                          className="mt-0.5 inline-flex items-center px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-[9px] font-bold max-w-[160px] truncate"
                          title={
                            rec.lateReason
                              ? `Telat ${formatLateDuration(rec.lateMinutes)} — Alasan: ${rec.lateReason}`
                              : `Telat ${formatLateDuration(rec.lateMinutes)}`
                          }
                        >
                          Telat {formatLateDuration(rec.lateMinutes)}
                        </div>
                      )}
                      {rec.lateReason && (
                        <div
                          className="text-[9px] text-slate-500 dark:text-slate-400 max-w-[160px] truncate mx-auto"
                          title={rec.lateReason}
                        >
                          {rec.lateReason}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {rec.pulang || "-"}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                      {rec.masukLembur || "-"}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-semibold text-orange-700 dark:text-orange-400 whitespace-nowrap">
                      {rec.pulangLembur || "-"}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      <div>{formatAbsenDateId(rec.tanggal)}</div>
                      {rec.updatedBy && (
                        <div
                          className="text-[9px] font-sans font-medium text-indigo-600 dark:text-indigo-400"
                          title={`Diedit oleh ${rec.updatedBy}${rec.editNote ? ` — ${rec.editNote}` : ""}`}
                        >
                          diedit admin
                        </div>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => openEditModal(rec)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-700 dark:text-slate-200 hover:text-indigo-700 text-[11px] font-bold cursor-pointer transition"
                          title="Edit data absen (khusus Administrator)"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* POP UP Alasan Terlambat */}
      {lateModalOpen && lateModalInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
          onClick={() => setLateModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-slate-900 dark:text-white">
                    Alasan Terlambat
                  </h2>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold">
                    Shift {lateModalInfo.shiftLabel} ({lateModalInfo.scheduledStart} WIB) &bull; Telat{" "}
                    {formatLateDuration(lateModalInfo.lateMinutes)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLateModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/50 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (lateReason.trim().length < 3) {
                  setLateError("Mohon isi alasan terlambat minimal 3 karakter.");
                  return;
                }
                if (!pendingGps) {
                  setLateModalOpen(false);
                  setGpsError(
                    "Lokasi GPS belum tersedia. Aktifkan GPS perangkat lalu klik Masuk kembali."
                  );
                  return;
                }
                submitCheckIn(pendingGps, lateReason);
              }}
              className="p-5 space-y-3.5"
            >
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Waktu absen masuk saat ini (<strong>{nowWib.timeHHMMSS} WIB</strong>) melewati jam masuk shift{" "}
                <strong>{lateModalInfo.scheduledStart} WIB</strong>. Silakan tuliskan alasan keterlambatan Anda:
              </p>

              <textarea
                rows={3}
                autoFocus
                required
                maxLength={300}
                value={lateReason}
                onChange={(e) => {
                  setLateReason(e.target.value);
                  setLateError(null);
                }}
                placeholder="Contoh: Ban motor bocor di jalan / macet parah / habis penanganan gangguan site..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-amber-500 resize-none"
              />

              {lateError && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {lateError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setLateModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting === "check_in" || lateReason.trim().length < 3}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {submitting === "check_in" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogIn className="w-3.5 h-3.5" />
                  )}
                  <span>Kirim &amp; Absen Masuk</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin-Only Edit Record Modal */}
      {isAdmin && editingRecord && editDraft && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
          onClick={() => {
            setEditingRecord(null);
            setEditDraft(null);
            setConfirmDeleteId(null);
          }}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <Pencil className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-slate-900 dark:text-white">
                    Edit Data Absen (Administrator)
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    ID: {editingRecord.id.slice(0, 14)}...
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingRecord(null);
                  setEditDraft(null);
                  setConfirmDeleteId(null);
                }}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nama
                  </label>
                  <input
                    type="text"
                    required
                    value={editDraft.userName}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, userName: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    required
                    value={editDraft.tanggal}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, tanggal: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Lokasi
                  </label>
                  <input
                    type="text"
                    value={editDraft.lokasi}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, lokasi: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Device
                  </label>
                  <input
                    type="text"
                    value={editDraft.device}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, device: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Mulai
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="HH:MM:SS"
                    value={editDraft.mulai}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, mulai: e.target.value })
                    }
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Pulang
                  </label>
                  <input
                    type="text"
                    placeholder="HH:MM:SS"
                    value={editDraft.pulang}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, pulang: e.target.value })
                    }
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Masuk Lembur
                  </label>
                  <input
                    type="text"
                    placeholder="HH:MM:SS"
                    value={editDraft.masukLembur}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, masukLembur: e.target.value })
                    }
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Pulang Lembur
                  </label>
                  <input
                    type="text"
                    placeholder="HH:MM:SS"
                    value={editDraft.pulangLembur}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, pulangLembur: e.target.value })
                    }
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Alasan Terlambat (opsional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={editDraft.lateReason}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, lateReason: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Edit Admin (opsional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  placeholder="Mis. koreksi jam pulang lupa klik"
                  value={editDraft.editNote}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, editNote: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                {confirmDeleteId === editingRecord.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={editSaving}
                      onClick={() => handleDeleteRecord(editingRecord.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                    >
                      Ya, Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 text-[11px] font-semibold cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(editingRecord.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-[11px] font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingRecord(null);
                      setEditDraft(null);
                      setConfirmDeleteId(null);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    disabled={editSaving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {editSaving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>Simpan Perubahan</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Interactive Step-by-Step GPS Activation Guide Modal */}
      <GpsGuideModal
        isOpen={gpsGuideOpen}
        onClose={() => setGpsGuideOpen(false)}
        reason={gpsErrorReason}
        errorMessage={
          gpsError ||
          "Akses lokasi GPS belum aktif. Ikuti panduan di bawah sampai status berubah aktif."
        }
        gpsActive={Boolean(gpsReadyInfo)}
        accuracyMeters={gpsReadyInfo?.accuracyMeters}
        checking={locLoading}
        onRetryGps={checkGpsFromGuide}
        onProceedCheckIn={() => {
          if (!gpsReadyInfo) return;
          const verified = gpsReadyInfo;
          setGpsGuideOpen(false);
          setGpsReadyInfo(null);
          proceedWithVerifiedGps(verified);
        }}
      />
    </div>
  );
}
