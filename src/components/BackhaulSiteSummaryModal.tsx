"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import {
  Activity,
  Building2,
  Check,
  Copy,
  Gauge,
  Globe,
  MapPin,
  Network,
  Phone,
  Server,
  User,
  X,
} from "lucide-react";
import type { BackhaulSiteSummaryBase } from "@/lib/backhaulTelkomStore";

interface BackhaulSiteSummaryModalProps {
  site: BackhaulSiteSummaryBase | null;
  onClose: () => void;
}

let cachedSupportsTopLayerExit: boolean | undefined;

function supportsTopLayerExit(): boolean {
  if (cachedSupportsTopLayerExit !== undefined) {
    return cachedSupportsTopLayerExit;
  }
  if (
    typeof window === "undefined" ||
    !window.CSS?.supports?.("overlay", "auto") ||
    !window.CSS?.supports?.("transition-behavior", "allow-discrete") ||
    !document.body
  ) {
    cachedSupportsTopLayerExit = false;
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText =
    "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = "none";
  cachedSupportsTopLayerExit = getComputedStyle(probe).display === "block";
  probe.remove();
  return cachedSupportsTopLayerExit;
}

async function closeTopLayerWithFallback(
  dialog: HTMLDialogElement,
  returnValue = ""
) {
  if (!dialog.open) return;

  if (!supportsTopLayerExit()) {
    dialog.setAttribute("data-closing", "");
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 350)),
      ]);
    }
    if (!dialog.hasAttribute("data-closing")) return;
    dialog.removeAttribute("data-closing");
  }

  dialog.close(returnValue);
}

function formatGoLiveDate(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getStatusBadgeClass(status: string): string {
  if (status === "Active") {
    return "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800";
  }
  if (status === "Isolir") {
    return "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800";
  }
  if (status === "Maintenance") {
    return "bg-sky-100 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800";
  }
  return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";
}

function getServiceBadgeClass(category: BackhaulSiteSummaryBase["serviceCategory"]): string {
  if (category === "localloop") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800";
  }
  if (category === "enterprise_dedicated") {
    return "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800";
  }
  return "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800";
}

export function BackhaulSiteSummaryModal({
  site,
  onClose,
}: BackhaulSiteSummaryModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (site && !dialog.open) {
      dialog.removeAttribute("data-closing");
      dialog.returnValue = "";
      dialog.showModal();
    } else if (!site && dialog.open) {
      void closeTopLayerWithFallback(dialog, "");
    }
  }, [site]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      setCopiedKey(null);
      onClose();
    };

    const handleCancel = (event: Event) => {
      if (!supportsTopLayerExit()) {
        event.preventDefault();
        void closeTopLayerWithFallback(dialog, "");
      }
    };

    // Progressive fallback untuk browser tanpa dukungan declarative closedby="any" (mis. Safari)
    let cleanupLightDismiss: (() => void) | undefined;
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) {
          void closeTopLayerWithFallback(dialog, "");
        }
        pressedOutside = false;
      };
      dialog.addEventListener("pointerdown", onPointerDown);
      dialog.addEventListener("pointerup", onPointerUp);
      cleanupLightDismiss = () => {
        dialog.removeEventListener("pointerdown", onPointerDown);
        dialog.removeEventListener("pointerup", onPointerUp);
      };
    }

    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("cancel", handleCancel);

    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("cancel", handleCancel);
      cleanupLightDismiss?.();
    };
  }, [onClose]);

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (!supportsTopLayerExit()) {
      e.preventDefault();
      const submitter = (e.nativeEvent as SubmitEvent)
        .submitter as HTMLButtonElement | null;
      void closeTopLayerWithFallback(dialog, submitter?.value || "");
    }
  };

  const handleCopy = async (key: string, value: string | null) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const infraMedia = [site?.infrastruktur, site?.media_koneksi]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join(" • ");

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby={titleId}
      className="actis-dialog p-0 m-auto bg-transparent border-0 shadow-none w-full max-w-[calc(100vw-2rem)] sm:max-w-xl max-h-[calc(100dvh-2rem)] overflow-visible"
    >
      {site && (
        <div className="rounded-2xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 shadow-2xl shadow-slate-950/25 dark:shadow-black/70 text-left flex flex-col max-h-[calc(100dvh-2rem)]">
          {/* Top Accent */}
          <div className="h-1.5 w-full bg-gradient-to-r from-indigo-600 via-blue-500 to-cyan-500 shrink-0" />

          <form
            method="dialog"
            onSubmit={handleFormSubmit}
            className="flex flex-col min-h-0 flex-1"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 font-mono text-xs font-extrabold text-indigo-700 dark:text-indigo-300">
                    {site.site_id}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy("site_id", site.site_id)}
                    className="p-1 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 transition cursor-pointer"
                    title="Salin Kode Site"
                    aria-label="Salin Kode Site"
                  >
                    {copiedKey === "site_id" ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${getServiceBadgeClass(
                      site.serviceCategory
                    )}`}
                  >
                    {site.serviceLabel}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${getStatusBadgeClass(
                      site.status_layanan
                    )}`}
                  >
                    <Activity className="w-2.5 h-2.5" />
                    {site.status_layanan}
                  </span>
                </div>

                <h1
                  id={titleId}
                  className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight leading-snug truncate flex items-center gap-2"
                >
                  <Building2 className="w-4 h-4 text-indigo-500 shrink-0" />
                  <span className="truncate">{site.nama_display}</span>
                </h1>
              </div>

              <button
                type="submit"
                value="close"
                aria-label="Tutup ringkasan site"
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body - Only Essential Data */}
            <div className="p-5 space-y-4 overflow-y-auto overscroll-contain flex-1">
              {/* Highlight: Bandwidth & Backhaul */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/70">
                  <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    <Gauge className="w-3.5 h-3.5" />
                    <span>Bandwidth Layanan</span>
                  </div>
                  <p className="mt-1 text-lg font-mono font-black text-slate-900 dark:text-white">
                    {site.bandwidthLabel}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {site.bandwidthMbps > 0
                      ? `${site.bandwidthMbps.toLocaleString("id-ID")} Mbps`
                      : "Belum terukur"}
                    {site.waktu_go_live
                      ? ` • Go-Live: ${formatGoLiveDate(site.waktu_go_live)}`
                      : ""}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700">
                  <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Network className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Jalur Backhaul &amp; Server</span>
                  </div>
                  <p className="mt-1 text-sm font-bold text-indigo-700 dark:text-indigo-300 truncate">
                    {site.backhaul || "Belum ditentukan"}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1 mt-0.5 truncate">
                    <Server className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate">
                      {site.server || "-"}
                      {infraMedia ? ` (${infraMedia})` : ""}
                    </span>
                  </p>
                </div>
              </div>

              {/* Essential Network & Telkom Identifiers */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 divide-y divide-slate-100 dark:divide-slate-800">
                <div className="px-3.5 py-2 bg-slate-50/80 dark:bg-slate-800/50 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Globe className="w-3.5 h-3.5 text-blue-500" />
                  <span>Data Jaringan &amp; Telkom / Metronexia</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 p-3.5 text-xs">
                  <div>
                    <p className="text-[10px] font-semibold text-slate-400 uppercase">
                      IP Public
                    </p>
                    <div className="mt-0.5 flex items-center gap-1 font-mono font-bold text-slate-800 dark:text-slate-100">
                      <span className="truncate">{site.ip_public || "-"}</span>
                      {site.ip_public && (
                        <button
                          type="button"
                          onClick={() => handleCopy("ip_public", site.ip_public)}
                          className="p-0.5 rounded text-slate-400 hover:text-indigo-600 cursor-pointer shrink-0"
                          title="Salin IP Public"
                          aria-label="Salin IP Public"
                        >
                          {copiedKey === "ip_public" ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="text-[10px] font-semibold text-slate-400 uppercase">
                      IP Private
                    </p>
                    <p className="mt-0.5 font-mono font-bold text-slate-800 dark:text-slate-100 truncate">
                      {site.ip_private || "-"}
                    </p>
                  </div>

                  <div>
                    <p className="text-[10px] font-semibold text-slate-400 uppercase">
                      VLAN ID
                    </p>
                    <p className="mt-0.5 font-mono font-bold text-slate-800 dark:text-slate-100">
                      {site.vlan !== null && site.vlan !== undefined
                        ? site.vlan
                        : "-"}
                    </p>
                  </div>

                  <div>
                    <p className="text-[10px] font-semibold text-slate-400 uppercase">
                      SID
                    </p>
                    <div className="mt-0.5 flex items-center gap-1 font-mono font-bold text-indigo-700 dark:text-indigo-300">
                      <span className="truncate">{site.sid || "-"}</span>
                      {site.sid && (
                        <button
                          type="button"
                          onClick={() => handleCopy("sid", site.sid)}
                          className="p-0.5 rounded text-slate-400 hover:text-indigo-600 cursor-pointer shrink-0"
                          title="Salin SID"
                          aria-label="Salin SID"
                        >
                          {copiedKey === "sid" ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="text-[10px] font-semibold text-slate-400 uppercase">
                      AO
                    </p>
                    <p className="mt-0.5 font-mono font-bold text-slate-800 dark:text-slate-100 truncate">
                      {site.ao || "-"}
                    </p>
                  </div>

                  <div>
                    <p className="text-[10px] font-semibold text-slate-400 uppercase">
                      No. Order
                    </p>
                    <p className="mt-0.5 font-mono font-bold text-slate-800 dark:text-slate-100 truncate">
                      {site.nomor_order || "-"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Essential PIC & Installation Location */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-3.5 space-y-2 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="flex items-start gap-2">
                    <User className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold text-slate-400 uppercase">
                        PIC
                      </p>
                      <p className="font-bold text-slate-800 dark:text-slate-100 truncate">
                        {site.nama_pic || "-"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2">
                    <Phone className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold text-slate-400 uppercase">
                        Kontak PIC
                      </p>
                      <p className="font-mono font-semibold text-slate-800 dark:text-slate-100 break-words">
                        {site.kontak_pic || "-"}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold text-slate-400 uppercase">
                      Lokasi / Alamat Instalasi
                    </p>
                    <p className="font-medium text-slate-700 dark:text-slate-200 leading-relaxed break-words">
                      {site.alamat_instalasi || "-"}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 bg-slate-50/90 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <span className="text-[11px] text-slate-400 dark:text-slate-500 hidden sm:inline">
                Tekan{" "}
                <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                  Esc
                </kbd>{" "}
                atau klik di luar kotak untuk tutup
              </span>

              <button
                type="submit"
                value="close"
                {...({ autofocus: "" } as Record<string, string>)}
                className="ml-auto px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-bold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                Tutup
              </button>
            </div>
          </form>
        </div>
      )}
    </dialog>
  );
}
