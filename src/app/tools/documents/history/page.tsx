"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, FilePlus2, Sliders } from "lucide-react";
import { HistoryPage } from "@/components/tools/pages/HistoryPage";
import { ToastContainer, ToastMessage } from "@/components/tools/Toast";
import { useCurrentUser } from "@/context/UserContext";
import { useSharedDocumentSync } from "@/hooks/useSharedDocumentSync";
import { SHARED_TEMPLATE_KEYS } from "@/lib/sharedDocumentKeys";
import type { RFODocument, RFOTemplate } from "@/types/rfo";
import { DEFAULT_RFO_TEMPLATE } from "@/templates/rfoTemplate";
import { storageService } from "@/services/storageService";
import type { SuratTugasDocument, SuratTugasTemplate } from "@/types/suratTugas";
import { DEFAULT_SURAT_TUGAS_TEMPLATE } from "@/types/suratTugas";
import { suratTugasStorage } from "@/services/suratTugasStorage";
import type { BeritaAcaraDocument, BeritaAcaraTemplate } from "@/types/beritaAcara";
import { DEFAULT_BERITA_ACARA_TEMPLATE } from "@/types/beritaAcara";
import { beritaAcaraStorage } from "@/services/beritaAcaraStorage";
import type { PermitBarangDocument, PermitBarangTemplate } from "@/types/permitBarang";
import { DEFAULT_PERMIT_BARANG_TEMPLATE } from "@/types/permitBarang";
import { permitBarangStorage } from "@/services/permitBarangStorage";
import type { BankPaymentVoucherDocument } from "@/types/bankPaymentVoucher";

export default function DocumentHistoryRoute() {
  const router = useRouter();
  const { currentUser } = useCurrentUser();
  const isSuperAdmin = currentUser?.role === "admin";
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [template, setTemplate] = useState<RFOTemplate>(DEFAULT_RFO_TEMPLATE);
  const [suratTugasTemplate, setSuratTugasTemplate] = useState<SuratTugasTemplate>(
    DEFAULT_SURAT_TUGAS_TEMPLATE
  );
  const [beritaAcaraTemplate, setBeritaAcaraTemplate] = useState<BeritaAcaraTemplate>(
    DEFAULT_BERITA_ACARA_TEMPLATE
  );
  const [permitBarangTemplate, setPermitBarangTemplate] = useState<PermitBarangTemplate>(
    DEFAULT_PERMIT_BARANG_TEMPLATE
  );

  const loadTemplates = useCallback(async () => {
    const [rfoTpl, stTpl, baTpl, pmTpl] = await Promise.all([
      storageService.getTemplate().catch(() => null),
      suratTugasStorage.getTemplate().catch(() => null),
      beritaAcaraStorage.getTemplate().catch(() => null),
      permitBarangStorage.getTemplate().catch(() => null),
    ]);
    if (rfoTpl) setTemplate((prev) => (JSON.stringify(prev) === JSON.stringify(rfoTpl) ? prev : rfoTpl));
    if (stTpl) setSuratTugasTemplate((prev) => (JSON.stringify(prev) === JSON.stringify(stTpl) ? prev : stTpl));
    if (baTpl) setBeritaAcaraTemplate((prev) => (JSON.stringify(prev) === JSON.stringify(baTpl) ? prev : baTpl));
    if (pmTpl) setPermitBarangTemplate((prev) => (JSON.stringify(prev) === JSON.stringify(pmTpl) ? prev : pmTpl));
  }, []);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  useSharedDocumentSync(SHARED_TEMPLATE_KEYS, () => {
    loadTemplates();
  });

  const addToast = useCallback(
    (type: ToastMessage["type"], title: string, message?: string) => {
      const id = Date.now().toString() + Math.random().toString(36).substring(2, 6);
      setToasts((prev) => [...prev, { id, type, title, message }]);
    },
    []
  );

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toolUser = useMemo(
    () =>
      currentUser
        ? {
            id: currentUser.id,
            username: currentUser.username || currentUser.email.split("@")[0],
            name: currentUser.nama,
            role: "admin" as const,
            position: currentUser.role,
            avatarColor: "from-blue-600 to-indigo-600",
            createdAt: currentUser.created_at || "2026-01-01T00:00:00.000Z",
          }
        : {
            id: "default-admin",
            username: "admin",
            name: "Admin NOC",
            role: "admin" as const,
            position: "admin",
            avatarColor: "from-blue-600 to-indigo-600",
            createdAt: "2026-01-01T00:00:00.000Z",
          },
    [
      currentUser?.id,
      currentUser?.username,
      currentUser?.email,
      currentUser?.nama,
      currentUser?.role,
      currentUser?.created_at,
    ]
  );

  return (
    <div className="space-y-4 animate-fadeIn">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center space-x-2">
          <Link
            href="/tools/documents"
            className="inline-flex items-center text-xs font-bold text-slate-500 hover:text-blue-600 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            Kembali ke Buat Surat
          </Link>
          <span className="text-slate-300 dark:text-slate-700">&bull;</span>
          <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
            Arsip & Riwayat Dokumen Resmi
          </span>
        </div>

        <div className="flex items-center space-x-2">
          <Link
            href="/tools/documents"
            className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center transition shadow-2xs"
          >
            <FilePlus2 className="w-3.5 h-3.5 mr-1.5" />
            Buat Dokumen Baru
          </Link>
          {isSuperAdmin && (
            <Link
              href="/tools/templates"
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center transition border border-slate-200 dark:border-slate-700 shadow-2xs"
            >
              <Sliders className="w-3.5 h-3.5 mr-1.5 text-purple-600" />
              Template Surat
            </Link>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
        <HistoryPage
          template={template}
          suratTugasTemplate={suratTugasTemplate}
          beritaAcaraTemplate={beritaAcaraTemplate}
          permitBarangTemplate={permitBarangTemplate}
          onEditRFO={(doc) => {
            router.push(`/tools/documents?mode=edit&type=rfo&id=${encodeURIComponent(doc.id)}`);
          }}
          onDuplicateRFO={(doc) => {
            router.push(`/tools/documents?mode=duplicate&type=rfo&id=${encodeURIComponent(doc.id)}`);
          }}
          onEditSuratTugas={(doc) => {
            router.push(`/tools/documents?mode=edit&type=surat-tugas&id=${encodeURIComponent(doc.id)}`);
          }}
          onDuplicateSuratTugas={(doc) => {
            router.push(`/tools/documents?mode=duplicate&type=surat-tugas&id=${encodeURIComponent(doc.id)}`);
          }}
          onEditBeritaAcara={(doc) => {
            router.push(`/tools/documents?mode=edit&type=berita-acara&id=${encodeURIComponent(doc.id)}`);
          }}
          onDuplicateBeritaAcara={(doc) => {
            router.push(`/tools/documents?mode=duplicate&type=berita-acara&id=${encodeURIComponent(doc.id)}`);
          }}
          onEditPermitBarang={(doc) => {
            router.push(`/tools/documents?mode=edit&type=permit-barang&id=${encodeURIComponent(doc.id)}`);
          }}
          onDuplicatePermitBarang={(doc) => {
            router.push(`/tools/documents?mode=duplicate&type=permit-barang&id=${encodeURIComponent(doc.id)}`);
          }}
          onEditBankPaymentVoucher={(doc) => {
            router.push(`/tools/documents?mode=edit&type=bank-voucher&id=${encodeURIComponent(doc.id)}`);
          }}
          onDuplicateBankPaymentVoucher={(doc) => {
            router.push(`/tools/documents?mode=duplicate&type=bank-voucher&id=${encodeURIComponent(doc.id)}`);
          }}
          onEditKasFinance={(doc) => {
            router.push(`/tools/documents?mode=edit&type=kas-finance&id=${encodeURIComponent(doc.id)}`);
          }}
          onDuplicateKasFinance={(doc) => {
            router.push(`/tools/documents?mode=duplicate&type=kas-finance&id=${encodeURIComponent(doc.id)}`);
          }}
          onEditSuratLembur={(doc) => {
            router.push(`/tools/documents?mode=edit&type=surat-lembur&id=${encodeURIComponent(doc.id)}`);
          }}
          onDuplicateSuratLembur={(doc) => {
            router.push(`/tools/documents?mode=duplicate&type=surat-lembur&id=${encodeURIComponent(doc.id)}`);
          }}
          addToast={addToast}
          currentUser={toolUser}
        />
      </div>

      <ToastContainer toasts={toasts} onDismiss={removeToast} />
    </div>
  );
}
