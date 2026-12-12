import React from 'react';
import { AlertCircle, ClipboardList, FileText, PackageCheck, CreditCard, Banknote, Clock } from 'lucide-react';
import type { ActiveTab, RFODocument, RFOTemplate } from '@/types/rfo';
import type { SuratTugasDocument, SuratTugasTemplate } from '@/types/suratTugas';
import type { BeritaAcaraDocument, BeritaAcaraTemplate } from '@/types/beritaAcara';
import type { PermitBarangDocument, PermitBarangTemplate } from '@/types/permitBarang';
import type { BankPaymentVoucherDocument } from '@/types/bankPaymentVoucher';
import type { KasFinanceDocument } from '@/types/kasFinance';
import type { SuratPerintahLemburDocument } from '@/types/suratPerintahLembur';
import type { UserAccount } from '@/types/auth';
import type { ToastMessage } from '@/components/tools/Toast';

import { CreateRFOPage } from './CreateRFOPage';
import { CreateSuratTugasPage } from './CreateSuratTugasPage';
import { CreateBeritaAcaraPage } from './CreateBeritaAcaraPage';
import { CreatePermitBarangPage } from './CreatePermitBarangPage';
import { CreateBankPaymentVoucherPage } from './CreateBankPaymentVoucherPage';
import { CreateKasFinancePage } from './CreateKasFinancePage';
import { CreateSuratPerintahLemburPage } from './CreateSuratPerintahLemburPage';

interface CreateUnifiedDocumentPageProps {
  activeTab: 'create' | 'create-st' | 'create-ba' | 'create-pm' | 'create-bpv' | 'create-kas' | 'create-spl';
  setActiveTab: (tab: ActiveTab) => void;
  // RFO Props
  template: RFOTemplate;
  editingRFO: RFODocument | null;
  onRFOSaved: () => void;
  // Surat Tugas Props
  suratTugasTemplate: SuratTugasTemplate;
  editingSuratTugas: SuratTugasDocument | null;
  onSuratTugasSaved: () => void;
  // Berita Acara Props
  beritaAcaraTemplate: BeritaAcaraTemplate;
  editingBeritaAcara: BeritaAcaraDocument | null;
  onBeritaAcaraSaved: () => void;
  // Permit Barang Props
  permitBarangTemplate?: PermitBarangTemplate;
  editingPermitBarang?: PermitBarangDocument | null;
  onPermitBarangSaved?: () => void;
  // Bank Payment Voucher Props
  editingBankPaymentVoucher?: BankPaymentVoucherDocument | null;
  onBankPaymentVoucherSaved?: () => void;
  // Kas Finance Props
  editingKasFinance?: KasFinanceDocument | null;
  onKasFinanceSaved?: () => void;
  // Surat Perintah Lembur Props
  editingSuratLembur?: SuratPerintahLemburDocument | null;
  onSuratLemburSaved?: () => void;
  // Common
  addToast: (type: ToastMessage['type'], title: string, message?: string) => void;
  currentUser: UserAccount | null;
}

export const CreateUnifiedDocumentPage: React.FC<CreateUnifiedDocumentPageProps> = ({
  activeTab,
  setActiveTab,
  template,
  editingRFO,
  onRFOSaved,
  suratTugasTemplate,
  editingSuratTugas,
  onSuratTugasSaved,
  beritaAcaraTemplate,
  editingBeritaAcara,
  onBeritaAcaraSaved,
  permitBarangTemplate,
  editingPermitBarang,
  onPermitBarangSaved,
  editingBankPaymentVoucher,
  onBankPaymentVoucherSaved,
  editingKasFinance,
  onKasFinanceSaved,
  editingSuratLembur,
  onSuratLemburSaved,
  addToast,
  currentUser,
}) => {
  return (
    <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-slate-50">
      {/* Top Document Type Selector Header Bar */}
      <div className="bg-white border-b border-slate-200 px-3 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-3 shrink-0 z-10 shadow-xs overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider hidden md:inline shrink-0">
            Pilih Jenis Dokumen:
          </span>
          <div className="flex items-center gap-1 sm:gap-1.5 p-1 bg-slate-100 border border-slate-200 rounded-xl overflow-x-auto no-scrollbar shrink-0">
            {/* 1. RFO Switcher */}
            <button
              type="button"
              onClick={() => setActiveTab('create')}
              className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer shrink-0 ${
                activeTab === 'create'
                  ? 'bg-white text-blue-700 border border-slate-200 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              <AlertCircle className={`w-3.5 h-3.5 ${activeTab === 'create' ? 'text-blue-600' : 'text-slate-400'}`} />
              <span className="sm:hidden">RFO</span>
              <span className="hidden sm:inline">RFO (Reason For Outage)</span>
            </button>

            {/* 2. Surat Tugas Switcher */}
            <button
              type="button"
              onClick={() => setActiveTab('create-st')}
              className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer shrink-0 ${
                activeTab === 'create-st'
                  ? 'bg-white text-blue-700 border border-slate-200 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              <ClipboardList className={`w-3.5 h-3.5 ${activeTab === 'create-st' ? 'text-blue-600' : 'text-slate-400'}`} />
              <span className="sm:hidden">Surat Tugas</span>
              <span className="hidden sm:inline">Surat Tugas Visit</span>
            </button>

            {/* 3. Berita Acara Switcher */}
            <button
              type="button"
              onClick={() => setActiveTab('create-ba')}
              className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer shrink-0 ${
                activeTab === 'create-ba'
                  ? 'bg-white text-blue-700 border border-slate-200 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              <FileText className={`w-3.5 h-3.5 ${activeTab === 'create-ba' ? 'text-blue-600' : 'text-slate-400'}`} />
              <span className="sm:hidden">Berita Acara</span>
              <span className="hidden sm:inline">Berita Acara Visit</span>
            </button>

            {/* 4. Permit Barang Switcher */}
            <button
              type="button"
              onClick={() => setActiveTab('create-pm')}
              className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer shrink-0 ${
                activeTab === 'create-pm'
                  ? 'bg-white text-blue-700 border border-slate-200 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              <PackageCheck className={`w-3.5 h-3.5 ${activeTab === 'create-pm' ? 'text-blue-600' : 'text-slate-400'}`} />
              <span className="sm:hidden">Permit Barang</span>
              <span className="hidden sm:inline">Permit Masuk & Keluar</span>
            </button>

            {/* 5. Bank Payment Voucher Switcher */}
            <button
              type="button"
              onClick={() => setActiveTab('create-bpv')}
              className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer shrink-0 ${
                activeTab === 'create-bpv'
                  ? 'bg-white text-indigo-700 border border-slate-200 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              <CreditCard className={`w-3.5 h-3.5 ${activeTab === 'create-bpv' ? 'text-indigo-600' : 'text-slate-400'}`} />
              <span className="sm:hidden">Payment Voucher</span>
              <span className="hidden sm:inline">Payment Voucher</span>
            </button>

            {/* 6. Kas Finance (Cash) Switcher */}
            <button
              type="button"
              onClick={() => setActiveTab('create-kas')}
              className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer shrink-0 ${
                activeTab === 'create-kas'
                  ? 'bg-white text-teal-700 border border-slate-200 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              <Banknote className={`w-3.5 h-3.5 ${activeTab === 'create-kas' ? 'text-teal-600' : 'text-slate-400'}`} />
              <span className="sm:hidden">Kas Finance</span>
              <span className="hidden sm:inline">Kas Finance (Cash)</span>
            </button>

            {/* 7. Surat Perintah Lembur Switcher */}
            <button
              type="button"
              onClick={() => setActiveTab('create-spl')}
              className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer shrink-0 ${
                activeTab === 'create-spl'
                  ? 'bg-white text-amber-800 border border-amber-300 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              <Clock className={`w-3.5 h-3.5 ${activeTab === 'create-spl' ? 'text-amber-600' : 'text-slate-400'}`} />
              <span className="sm:hidden">Surat Lembur</span>
              <span className="hidden sm:inline">Surat Perintah Lembur</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Generator Body */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {activeTab === 'create' && (
          <CreateRFOPage
            template={template}
            addToast={addToast}
            initialEditData={editingRFO}
            onSaved={onRFOSaved}
            currentUser={currentUser}
          />
        )}

        {activeTab === 'create-st' && (
          <CreateSuratTugasPage
            template={template}
            suratTugasTemplate={suratTugasTemplate}
            addToast={addToast}
            initialEditData={editingSuratTugas}
            onSaved={onSuratTugasSaved}
            currentUser={currentUser}
          />
        )}

        {activeTab === 'create-ba' && (
          <CreateBeritaAcaraPage
            template={template}
            beritaAcaraTemplate={beritaAcaraTemplate}
            addToast={addToast}
            initialEditData={editingBeritaAcara}
            onSaved={onBeritaAcaraSaved}
            currentUser={currentUser}
          />
        )}

        {activeTab === 'create-pm' && (
          <CreatePermitBarangPage
            template={template}
            permitBarangTemplate={permitBarangTemplate}
            addToast={addToast}
            initialEditData={editingPermitBarang}
            onSaved={onPermitBarangSaved}
            currentUser={currentUser}
          />
        )}

        {activeTab === 'create-bpv' && currentUser?.role === 'admin' && (
          <CreateBankPaymentVoucherPage
            addToast={addToast}
            initialEditData={editingBankPaymentVoucher}
            onSaved={onBankPaymentVoucherSaved}
            currentUser={currentUser}
          />
        )}

        {activeTab === 'create-kas' && currentUser?.role === 'admin' && (
          <CreateKasFinancePage
            addToast={addToast}
            initialEditData={editingKasFinance}
            onSaved={onKasFinanceSaved}
            currentUser={currentUser}
          />
        )}

        {activeTab === 'create-spl' && (
          <CreateSuratPerintahLemburPage
            addToast={addToast}
            initialEditData={editingSuratLembur}
            onSaved={onSuratLemburSaved}
            currentUser={currentUser}
            logoUrl={template?.logoUrl}
          />
        )}
      </div>
    </div>
  );
};
