import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Save,
  Copy,
  Plus,
  Trash2,
  RotateCcw,
  Sparkles,
  Eye,
  ZoomIn,
  ZoomOut,
  Printer,
  FileSpreadsheet,
  FileDown,
  Banknote,
  FileText,
  PenTool,
  Upload,
  Eraser,
  Lock,
  Mail,
} from 'lucide-react';
import {
  DEFAULT_KAS_FINANCE_APPROVALS,
  DEFAULT_KAS_FINANCE_COMPANY,
  type KasFinanceDocument,
  type KasFinanceItem,
} from '@/types/kasFinance';
import { useCurrentUser } from '@/context/UserContext';
import type { UserAccount } from '@/types/auth';
import type { ToastMessage } from '@/components/tools/Toast';
import { KasFinancePaperDocument } from '@/components/tools/KasFinancePaperDocument';
import {
  SendDocumentEmailModal,
  PostSaveEmailBanner,
} from '@/components/tools/SendDocumentEmailModal';
import { captureDocumentPdfAttachment } from '@/utils/documentEmailAttachment';
import {
  generateVoucherNumber,
  calculateTotalAmount,
  generateKasFinanceWhatsAppText,
  generateKasFinanceFileName,
  formatCurrencyNumber,
  getVoucherDateSuffix,
} from '@/utils/kasFinanceUtils';
import { terbilangRupiah } from '@/utils/terbilang';
import { kasFinanceStorage, SAMPLE_KAS_FINANCE } from '@/services/kasFinanceStorage';
import {
  downloadKasFinanceExcel,
  generateKasFinanceExcelBase64,
} from '@/services/kasFinanceExcelService';
import { PDFService } from '@/services/pdfService';
import { toDateInputString } from '@/utils/dateFormatter';

interface CreateKasFinancePageProps {
  addToast: (type: ToastMessage['type'], title: string, message?: string) => void;
  initialEditData?: KasFinanceDocument | null;
  onSaved?: () => void;
  currentUser?: UserAccount | null;
}

function createDefaultKasItem(customId?: string): KasFinanceItem {
  return {
    id: customId || `kas-item-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    description: '',
    amount: 0,
    accNo: '',
    accName: '',
  };
}

export const CreateKasFinancePage: React.FC<CreateKasFinancePageProps> = ({
  addToast,
  initialEditData,
  onSaved,
  currentUser,
}) => {
  const { currentUser: authUser } = useCurrentUser();
  const isAdministrator = authUser
    ? authUser.role === 'admin'
    : currentUser?.position === 'admin';

  // Form State
  const [editingId, setEditingId] = useState<string | null>(initialEditData?.id || null);
  const [payTo, setPayTo] = useState<string>(
    initialEditData?.payTo || 'PERMADI PRATAMA'
  );
  const [voucherDate, setVoucherDate] = useState<string>(
    initialEditData?.voucherDate || toDateInputString()
  );
  const [voucherPrefix, setVoucherPrefix] = useState<string>(
    initialEditData?.voucherPrefix || 'VO-'
  );
  const [voucherSequence, setVoucherSequence] = useState<string>(
    initialEditData?.voucherSequence || ''
  );

  // Rincian Pengeluaran Kas (default 1 baris kosong)
  const [items, setItems] = useState<KasFinanceItem[]>(() => {
    if (initialEditData?.items && initialEditData.items.length > 0) {
      return initialEditData.items;
    }
    return [createDefaultKasItem('item-1')];
  });

  // Signatures / Approvals
  const [preparedByName, setPreparedByName] = useState<string>(
    initialEditData?.preparedByName || ''
  );
  const [preparedBySignature, setPreparedBySignature] = useState<string>(
    initialEditData?.preparedBySignature || ''
  );
  const [approvedByName, setApprovedByName] = useState<string>(
    initialEditData?.approvedByName || DEFAULT_KAS_FINANCE_APPROVALS.approvedByName
  );
  const [processedName, setProcessedName] = useState<string>(
    initialEditData?.processedName || DEFAULT_KAS_FINANCE_APPROVALS.processedName
  );
  const [recordedByName, setRecordedByName] = useState<string>(
    initialEditData?.recordedByName || DEFAULT_KAS_FINANCE_APPROVALS.recordedByName
  );
  const [acknowledgedByName, setAcknowledgedByName] = useState<string>(
    initialEditData?.acknowledgedByName || DEFAULT_KAS_FINANCE_APPROVALS.acknowledgedByName
  );

  // Company Details (PENGELUARAN KAS layout)
  const [companyName, setCompanyName] = useState<string>(
    initialEditData?.companyName || DEFAULT_KAS_FINANCE_COMPANY.companyName
  );
  const [companyAddress, setCompanyAddress] = useState<string>(
    initialEditData?.companyAddress || DEFAULT_KAS_FINANCE_COMPANY.companyAddress
  );
  const [companyCountry, setCompanyCountry] = useState<string>(
    initialEditData?.companyCountry || DEFAULT_KAS_FINANCE_COMPANY.companyCountry
  );

  // UI States
  const [mobileTab, setMobileTab] = useState<'form' | 'preview'>('form');
  const [previewZoom, setPreviewZoom] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 45 : 90
  );
  const [isExportingExcel, setIsExportingExcel] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [showSignatureModal, setShowSignatureModal] = useState<boolean>(false);
  const [showEmailModal, setShowEmailModal] = useState<boolean>(false);
  const [justSavedForEmail, setJustSavedForEmail] = useState<boolean>(false);

  // Signature Canvas Ref
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState<boolean>(false);

  // Perhitungan otomatis nomor voucher & terbilang
  const voucherNumber = useMemo(() => {
    return generateVoucherNumber(voucherPrefix, voucherSequence, voucherDate);
  }, [voucherPrefix, voucherSequence, voucherDate]);

  const totalAmount = useMemo(() => calculateTotalAmount(items), [items]);
  const inWord = useMemo(() => terbilangRupiah(totalAmount), [totalAmount]);

  // Sync initialEditData
  useEffect(() => {
    if (initialEditData) {
      setEditingId(initialEditData.id || null);
      setPayTo(initialEditData.payTo || '');
      setVoucherDate(initialEditData.voucherDate || toDateInputString());
      setVoucherPrefix(initialEditData.voucherPrefix || 'VO-');
      setVoucherSequence(initialEditData.voucherSequence || '');
      setItems(
        initialEditData.items && initialEditData.items.length > 0
          ? initialEditData.items
          : [createDefaultKasItem('item-1')]
      );
      setPreparedByName(initialEditData.preparedByName || '');
      setPreparedBySignature(initialEditData.preparedBySignature || '');
      setApprovedByName(
        initialEditData.approvedByName || DEFAULT_KAS_FINANCE_APPROVALS.approvedByName
      );
      setProcessedName(
        initialEditData.processedName || DEFAULT_KAS_FINANCE_APPROVALS.processedName
      );
      setRecordedByName(
        initialEditData.recordedByName || DEFAULT_KAS_FINANCE_APPROVALS.recordedByName
      );
      setAcknowledgedByName(
        initialEditData.acknowledgedByName || DEFAULT_KAS_FINANCE_APPROVALS.acknowledgedByName
      );
      if (initialEditData.companyName) setCompanyName(initialEditData.companyName);
      if (initialEditData.companyAddress) setCompanyAddress(initialEditData.companyAddress);
      if (initialEditData.companyCountry) setCompanyCountry(initialEditData.companyCountry);
    } else {
      setEditingId(null);
    }
  }, [initialEditData]);

  const currentDoc: KasFinanceDocument = useMemo(() => {
    const resolvedApprovedBy = isAdministrator
      ? approvedByName
      : initialEditData?.approvedByName || DEFAULT_KAS_FINANCE_APPROVALS.approvedByName;
    const resolvedProcessed = isAdministrator
      ? processedName
      : initialEditData?.processedName || DEFAULT_KAS_FINANCE_APPROVALS.processedName;
    const resolvedRecordedBy = isAdministrator
      ? recordedByName
      : initialEditData?.recordedByName || DEFAULT_KAS_FINANCE_APPROVALS.recordedByName;
    const resolvedAcknowledgedBy = isAdministrator
      ? acknowledgedByName
      : initialEditData?.acknowledgedByName ||
        DEFAULT_KAS_FINANCE_APPROVALS.acknowledgedByName;

    return {
      id: editingId || `KAS-${Date.now()}`,
      voucherNumber,
      voucherPrefix,
      voucherSequence,
      voucherDate,
      payTo,
      totalAmount,
      inWord,
      items,
      preparedByName,
      preparedBySignature,
      approvedByName: resolvedApprovedBy,
      processedName: resolvedProcessed,
      recordedByName: resolvedRecordedBy,
      acknowledgedByName: resolvedAcknowledgedBy,
      companyName,
      companyAddress,
      companyCountry,
      createdAt: initialEditData?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: initialEditData?.createdBy || authUser?.id || currentUser?.id,
      createdByName:
        initialEditData?.createdByName || authUser?.nama || currentUser?.name || 'Permadi Pratama',
      createdByRole:
        initialEditData?.createdByRole || authUser?.role || currentUser?.position || 'user',
    };
  }, [
    editingId,
    voucherNumber,
    voucherPrefix,
    voucherSequence,
    voucherDate,
    payTo,
    totalAmount,
    inWord,
    items,
    preparedByName,
    preparedBySignature,
    processedName,
    recordedByName,
    approvedByName,
    acknowledgedByName,
    companyName,
    companyAddress,
    companyCountry,
    initialEditData,
    currentUser,
    authUser,
    isAdministrator,
  ]);

  const handleAddItem = () => {
    setItems((prev) => [...prev, createDefaultKasItem()]);
  };

  const handleUpdateItem = (id: string, updates: Partial<KasFinanceItem>) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) {
      addToast('info', 'Minimal 1 Baris', 'Form Pengeluaran Kas harus memiliki minimal satu baris transaksi.');
      return;
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  // Signature Canvas Drawing
  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setIsDrawing(true);
    const rect = canvas.getBoundingClientRect();
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;

    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;

    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const handleSaveCanvasSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    setPreparedBySignature(dataUrl);
    setShowSignatureModal(false);
    addToast('success', 'Tanda Tangan Disimpan', 'TTD Prepared By berhasil ditambahkan.');
  };

  const handleUploadSignatureFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      addToast('error', 'Format Tidak Didukung', 'Silakan pilih berkas gambar (PNG, JPG).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) {
        setPreparedBySignature(result);
        addToast('success', 'Berkas TTD Diunggah', 'Gambar tanda tangan berhasil disematkan.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!payTo.trim()) {
      addToast('error', 'Pay To Kosong', 'Harap isi nama penerima pembayaran kas (Pay To).');
      return;
    }

    if (items.some((i) => !i.description.trim())) {
      addToast('error', 'Deskripsi Kosong', 'Semua baris pengeluaran kas harus memiliki deskripsi.');
      return;
    }

    try {
      const success = await kasFinanceStorage.saveKas(currentDoc);
      if (success) {
        addToast(
          'success',
          editingId ? 'Pengeluaran Kas Diperbarui' : 'Pengeluaran Kas Disimpan',
          editingId
            ? `Perubahan ${currentDoc.voucherNumber} telah disimpan ke arsip.`
            : `Dokumen ${currentDoc.voucherNumber} berhasil diarsipkan ke Arsip Dokumen.`
        );
        if (!editingId) {
          setJustSavedForEmail(true);
        }
        onSaved?.();
      } else {
        addToast('error', 'Gagal Menyimpan', 'Terjadi kesalahan sistem saat menyimpan dokumen.');
      }
    } catch {
      addToast('error', 'Gagal Menyimpan', 'Terjadi kesalahan saat memproses data pengeluaran kas.');
    }
  };

  const handleGenerateEmailAttachment = useCallback(
    async (format: 'pdf' | 'xlsx') => {
      if (format === 'xlsx') {
        const contentBase64 = await generateKasFinanceExcelBase64(currentDoc);
        return {
          filename: generateKasFinanceFileName(currentDoc, 'xlsx'),
          contentBase64,
          contentType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        };
      }
      return captureDocumentPdfAttachment({
        elementId: 'kas-offscreen-export-doc',
        filename: generateKasFinanceFileName(currentDoc, 'pdf'),
      });
    },
    [currentDoc]
  );

  const handlePrint = () => {
    setTimeout(() => window.print(), 100);
  };

  const handleDownloadPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    addToast('info', 'Membuat PDF...', 'Sedang merender dokumen Pengeluaran Kas (A4)...');
    setTimeout(async () => {
      try {
        const element = document.getElementById('kas-offscreen-export-doc');
        if (!element) {
          throw new Error('Elemen dokumen A4 tidak ditemukan.');
        }
        const filename = generateKasFinanceFileName(currentDoc, 'pdf');
        await PDFService.exportSinglePagePDF(element, filename);
        addToast('success', 'PDF Berhasil Diunduh', filename);
      } catch (e) {
        console.error('Kas Finance PDF generation error:', e);
        addToast('error', 'Gagal Membuat PDF', 'Terjadi kesalahan saat menyusun berkas PDF.');
      } finally {
        setIsExportingPdf(false);
      }
    }, 200);
  };

  const handleDownloadExcel = async () => {
    setIsExportingExcel(true);
    try {
      await downloadKasFinanceExcel(currentDoc);
      const filename = generateKasFinanceFileName(currentDoc, 'xlsx');
      addToast(
        'success',
        'Excel Berhasil Dibuat',
        `File ${filename} berhasil digenerate sesuai format Pengeluaran Kas.`
      );
    } catch (e) {
      console.error('Kas Finance Excel generation error:', e);
      addToast('error', 'Gagal Membuat Excel', 'Terjadi kesalahan saat menyusun berkas Excel.');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleCopyWhatsApp = async () => {
    const text = generateKasFinanceWhatsAppText(currentDoc);
    try {
      await navigator.clipboard.writeText(text);
      addToast('success', 'Teks WhatsApp Disalin', 'Rincian Pengeluaran Kas siap dikirim via WhatsApp.');
    } catch {
      addToast('error', 'Gagal', 'Tidak dapat mengakses clipboard browser.');
    }
  };

  const handleLoadSample = () => {
    setPayTo(SAMPLE_KAS_FINANCE.payTo);
    setVoucherDate(SAMPLE_KAS_FINANCE.voucherDate);
    setVoucherPrefix(SAMPLE_KAS_FINANCE.voucherPrefix || 'VO-');
    setVoucherSequence(SAMPLE_KAS_FINANCE.voucherSequence || '');
    setItems(SAMPLE_KAS_FINANCE.items);
    setPreparedByName(SAMPLE_KAS_FINANCE.preparedByName || '');
    setApprovedByName(
      SAMPLE_KAS_FINANCE.approvedByName || DEFAULT_KAS_FINANCE_APPROVALS.approvedByName
    );
    setProcessedName(
      SAMPLE_KAS_FINANCE.processedName || DEFAULT_KAS_FINANCE_APPROVALS.processedName
    );
    setRecordedByName(
      SAMPLE_KAS_FINANCE.recordedByName || DEFAULT_KAS_FINANCE_APPROVALS.recordedByName
    );
    setAcknowledgedByName(
      SAMPLE_KAS_FINANCE.acknowledgedByName || DEFAULT_KAS_FINANCE_APPROVALS.acknowledgedByName
    );
    addToast('info', 'Data Contoh Dimuat', 'Data contoh Pengeluaran Kas berhasil dimuat.');
  };

  const handleClearForm = () => {
    setPayTo('');
    setVoucherDate(toDateInputString());
    setVoucherSequence('');
    setItems([createDefaultKasItem()]);
    setPreparedByName('');
    setPreparedBySignature('');
    if (!isAdministrator) {
      setApprovedByName(DEFAULT_KAS_FINANCE_APPROVALS.approvedByName);
      setProcessedName(DEFAULT_KAS_FINANCE_APPROVALS.processedName);
      setRecordedByName(DEFAULT_KAS_FINANCE_APPROVALS.recordedByName);
      setAcknowledgedByName(DEFAULT_KAS_FINANCE_APPROVALS.acknowledgedByName);
    }
    addToast('info', 'Form Dikosongkan', 'Formulir Kas Finance telah dikosongkan.');
  };

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-slate-50 font-sans">
      {/* Top Action Header Bar */}
      <div className="no-print bg-white border-b border-slate-200 px-3 sm:px-6 py-2.5 flex items-center justify-between gap-3 shrink-0 shadow-xs overflow-x-auto">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center font-bold shrink-0">
            <Banknote className="w-4 h-4" />
          </div>
          <div className="truncate">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-slate-900 truncate">
                Kas Finance (Pengeluaran Kas / Cash)
              </h1>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200 uppercase tracking-wider">
                Cash
              </span>
              {editingId && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 uppercase tracking-wider">
                  Mode Edit
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 truncate hidden md:block">
              Buat dan terbitkan voucher Pengeluaran Kas tunai sesuai format resmi tanpa rekening bank
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={handleClearForm}
            className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
            title="Kosongkan formulir"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
            <span>Reset</span>
          </button>

          <button
            type="button"
            onClick={handleLoadSample}
            className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
            title="Muat contoh Pengeluaran Kas"
          >
            <Sparkles className="w-3.5 h-3.5 text-teal-600" />
            <span>Contoh</span>
          </button>

          <button
            type="button"
            onClick={() => setShowEmailModal(true)}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold transition-colors cursor-pointer"
            title="Kirim Pengeluaran Kas via Email Gateway"
          >
            <Mail className="w-3.5 h-3.5 text-sky-600" />
            <span className="hidden sm:inline">Kirim Email</span>
          </button>

          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
            title="Salin ringkasan ke format WhatsApp"
          >
            <Copy className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">Salin WA</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
            title="Cetak Pengeluaran Kas"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">Cetak</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isExportingPdf}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
            title="Unduh PDF format PENGELUARAN KAS"
          >
            <FileDown className="w-3.5 h-3.5 text-rose-600" />
            <span className="hidden sm:inline">Unduh PDF</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadExcel}
            disabled={isExportingExcel}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
            title="Unduh Excel (.xlsx) format Pengeluaran Kas"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Unduh Excel</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
            title="Simpan Pengeluaran Kas ke arsip dokumen"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{editingId ? 'Simpan Perubahan' : 'Simpan'}</span>
          </button>
        </div>
      </div>

      {/* Mobile Switcher */}
      <div className="md:hidden bg-white border-b border-slate-200 p-1.5 flex gap-1 shrink-0 no-print">
        <button
          type="button"
          onClick={() => setMobileTab('form')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
            mobileTab === 'form'
              ? 'bg-teal-50 text-teal-700 border border-teal-200 shadow-xs'
              : 'text-slate-600'
          }`}
        >
          Formulir Kas
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('preview')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
            mobileTab === 'preview'
              ? 'bg-teal-50 text-teal-700 border border-teal-200 shadow-xs'
              : 'text-slate-600'
          }`}
        >
          Preview Lembar
        </button>
      </div>

      {/* Main Workspace Grid */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Form Area */}
        <div
          className={`w-full md:w-[48%] lg:w-[46%] xl:w-[44%] h-full overflow-y-auto p-3 sm:p-5 space-y-4 border-r border-slate-200 bg-white shrink-0 no-print ${
            mobileTab === 'preview' ? 'hidden md:block' : 'block'
          }`}
        >
          {/* Section 1: Informasi Utama */}
          <div className="bg-slate-50/70 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-teal-600" />
                Informasi Utama Pengeluaran Kas
              </h2>
              <span className="text-[10px] font-mono text-slate-500 font-bold">
                {currentDoc.voucherNumber}
              </span>
            </div>

            {/* Pay To */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Pay To (Penerima Pembayaran) <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={payTo}
                onChange={(e) => {
                  const val = e.target.value;
                  setPayTo(val);
                  if (!preparedByName || preparedByName === payTo) {
                    setPreparedByName(val);
                  }
                }}
                placeholder="PERMADI PRATAMA"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold uppercase focus:ring-2 focus:ring-teal-500 outline-none"
              />
            </div>

            {/* Grid Date & No Voucher */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tanggal Voucher <span className="text-slate-400 font-normal">(Otomatis)</span>
                </label>
                <input
                  type="date"
                  value={voucherDate}
                  onChange={(e) => setVoucherDate(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono font-medium focus:ring-2 focus:ring-teal-500 outline-none"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Bulan Romawi &amp; Tahun mengikuti tanggal ini
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  No. Urut Voucher <span className="text-slate-400 font-normal">(Opsional)</span>
                </label>
                <div className="flex items-center gap-1">
                  <span className="px-2 py-1.5 bg-slate-100 border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-600">
                    VO-
                  </span>
                  <input
                    type="text"
                    value={voucherSequence}
                    onChange={(e) => setVoucherSequence(e.target.value)}
                    placeholder="kosongkan / 001"
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono focus:ring-2 focus:ring-teal-500 outline-none"
                  />
                  <span className="px-2 py-1.5 bg-slate-100 border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-600">
                    {getVoucherDateSuffix(voucherDate)}
                  </span>
                </div>
              </div>
            </div>

            {/* Total Amount & In Word */}
            <div className="bg-teal-50/70 border border-teal-200/80 rounded-xl p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-teal-900">Total Amount:</span>
                <span className="text-sm font-extrabold text-teal-950 font-mono">
                  Rp {formatCurrencyNumber(totalAmount)}
                </span>
              </div>
              <div className="pt-1 border-t border-teal-200/60">
                <span className="text-[11px] font-semibold text-teal-800 block mb-0.5">
                  In Word (Bilangan Terbilang):
                </span>
                <p className="text-xs italic text-teal-950 font-medium leading-relaxed bg-white/70 p-2 rounded-lg border border-teal-100">
                  {inWord}
                </p>
              </div>
            </div>
          </div>

          {/* Section 2: Rincian Transaksi */}
          <div className="bg-slate-50/70 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
              <div>
                <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Rincian Transaksi ({items.length} Baris)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Tambahkan satu atau lebih deskripsi pengeluaran kas &amp; nominal
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddItem}
                className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Baris</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {items.map((item, index) => (
                <div
                  key={item.id}
                  className="p-3 bg-white border border-slate-200 rounded-xl space-y-2 relative group shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-600 uppercase">
                      Baris #{index + 1}
                    </span>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        className="text-slate-400 hover:text-rose-600 p-0.5 transition-colors cursor-pointer"
                        title="Hapus baris ini"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Description <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) => handleUpdateItem(item.id, { description: e.target.value })}
                      placeholder="Contoh: Pembelian konsumsi & operasional visit lapangan"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-teal-500 outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-12 gap-2">
                    <div className="col-span-6">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                        Amount (Nominal Rp) <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={item.amount === 0 ? '' : item.amount}
                        onChange={(e) =>
                          handleUpdateItem(item.id, {
                            amount: parseFloat(e.target.value) || 0,
                          })
                        }
                        placeholder="150000"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs font-semibold focus:ring-2 focus:ring-teal-500 outline-none"
                      />
                    </div>

                    <div className="col-span-3">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                        Acc No
                      </label>
                      <input
                        type="text"
                        value={item.accNo || ''}
                        onChange={(e) => handleUpdateItem(item.id, { accNo: e.target.value })}
                        placeholder="Opsional"
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                      />
                    </div>

                    <div className="col-span-3">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                        Acc Name
                      </label>
                      <input
                        type="text"
                        value={item.accName || ''}
                        onChange={(e) => handleUpdateItem(item.id, { accName: e.target.value })}
                        placeholder="Opsional"
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleAddItem}
              className="w-full py-2 border-2 border-dashed border-slate-300 hover:border-teal-400 text-slate-600 hover:text-teal-600 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Baris Transaksi Lainnya</span>
            </button>
          </div>

          {/* Section 3: Prepared by (TTD & Nama) serta Persetujuan */}
          <div className="bg-slate-50/70 border border-slate-200 rounded-2xl p-4 space-y-3">
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-200/60 pb-2">
              <PenTool className="w-4 h-4 text-teal-600" />
              Kolom Prepared by (TTD &amp; Nama) serta Approval
            </h2>

            <div className="p-3 bg-white border border-teal-200 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-teal-950 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-teal-600" />
                  Prepared by
                </span>
                <span className="text-[10px] text-teal-700 font-semibold bg-teal-50 px-2 py-0.5 rounded-full border border-teal-200">
                  TTD &amp; Nama Pembuat
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                  Nama Pembuat / Yang Menyiapkan:
                </label>
                <input
                  type="text"
                  value={preparedByName}
                  onChange={(e) => setPreparedByName(e.target.value)}
                  placeholder="Permadi Pratama"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Tanda Tangan Prepared by:
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSignatureModal(true)}
                    className="px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    <span>{preparedBySignature ? 'Gambar Ulang TTD' : 'Tanda Tangan (Canvas)'}</span>
                  </button>

                  <label className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Unggah Gambar TTD</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadSignatureFile}
                      className="hidden"
                    />
                  </label>

                  {preparedBySignature && (
                    <button
                      type="button"
                      onClick={() => setPreparedBySignature('')}
                      className="px-2.5 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 text-xs font-medium transition-colors cursor-pointer"
                    >
                      Hapus
                    </button>
                  )}
                </div>

                {preparedBySignature && (
                  <div className="mt-2 p-2 bg-slate-50 border border-slate-200 rounded-lg inline-block">
                    <img
                      src={preparedBySignature}
                      alt="Preview TTD"
                      className="max-h-12 max-w-[120px] object-contain mix-blend-multiply"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* 4 Pejabat Persetujuan Pengeluaran Kas */}
            <div className="pt-1 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-700">
                  Pejabat Persetujuan &amp; Pengesahan
                </span>
                {!isAdministrator ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                    <Lock className="w-3 h-3" />
                    Default — Hanya Administrator dapat mengedit
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Mode Administrator (Dapat Diedit)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[
                  {
                    id: 'kas-approved-by',
                    label: 'Approved by:',
                    value: approvedByName,
                    setter: setApprovedByName,
                    placeholder: DEFAULT_KAS_FINANCE_APPROVALS.approvedByName,
                  },
                  {
                    id: 'kas-processed-by',
                    label: 'Processed:',
                    value: processedName,
                    setter: setProcessedName,
                    placeholder: DEFAULT_KAS_FINANCE_APPROVALS.processedName,
                  },
                  {
                    id: 'kas-recorded-by',
                    label: 'Recorded by:',
                    value: recordedByName,
                    setter: setRecordedByName,
                    placeholder: DEFAULT_KAS_FINANCE_APPROVALS.recordedByName,
                  },
                  {
                    id: 'kas-acknowledged-by',
                    label: 'Acknowledged by:',
                    value: acknowledgedByName,
                    setter: setAcknowledgedByName,
                    placeholder: DEFAULT_KAS_FINANCE_APPROVALS.acknowledgedByName,
                  },
                ].map((field) => (
                  <div key={field.id}>
                    <label
                      htmlFor={field.id}
                      className="block text-[11px] font-semibold text-slate-700 mb-0.5"
                    >
                      {field.label}
                    </label>
                    <input
                      id={field.id}
                      type="text"
                      value={field.value}
                      readOnly={!isAdministrator}
                      disabled={!isAdministrator}
                      onChange={(e) => {
                        if (isAdministrator) field.setter(e.target.value);
                      }}
                      placeholder={field.placeholder}
                      className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${
                        isAdministrator
                          ? 'border-slate-300 bg-white text-slate-900'
                          : 'border-slate-200 bg-slate-100 text-slate-600 cursor-not-allowed'
                      }`}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right Live A4 Paper Preview Area */}
        <div
          className={`flex-1 h-full overflow-y-auto bg-slate-200/80 p-3 sm:p-6 flex flex-col items-center select-none ${
            mobileTab === 'form' ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="no-print bg-white/90 backdrop-blur-xs border border-slate-300/80 rounded-xl px-3 py-1.5 mb-4 shadow-xs flex items-center gap-3 sticky top-0 z-10 text-xs text-slate-700">
            <span className="font-semibold text-slate-900 flex items-center gap-1">
              <Eye className="w-3.5 h-3.5 text-teal-600" />
              Preview Lembar A4
            </span>
            <div className="h-4 w-px bg-slate-200" />
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPreviewZoom((z) => Math.max(35, z - 5))}
                className="p-1 rounded-md hover:bg-slate-100 text-slate-600 cursor-pointer"
                title="Perkecil"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-xs w-10 text-center font-bold">
                {previewZoom}%
              </span>
              <button
                type="button"
                onClick={() => setPreviewZoom((z) => Math.min(120, z + 5))}
                className="p-1 rounded-md hover:bg-slate-100 text-slate-600 cursor-pointer"
                title="Perbesar"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPreviewZoom(90)}
              className="text-[11px] text-teal-600 hover:underline cursor-pointer"
            >
              Reset 90%
            </button>
          </div>

          <div
            style={{
              transform: `scale(${previewZoom / 100})`,
              transformOrigin: 'top center',
              transition: 'transform 0.15s ease-out',
            }}
          >
            <KasFinancePaperDocument id="create-kas-preview-doc" doc={currentDoc} />
          </div>
        </div>
      </div>

      {/* Signature Canvas Modal */}
      {showSignatureModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <PenTool className="w-4 h-4 text-teal-600" />
                  Goreskan Tanda Tangan (Prepared by)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Gunakan mouse atau layar sentuh untuk menandatangani
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSignatureModal(false)}
                className="text-slate-400 hover:text-slate-700 text-xs p-1"
              >
                ✕
              </button>
            </div>

            <div className="border-2 border-dashed border-teal-200 rounded-xl overflow-hidden bg-slate-50 flex items-center justify-center">
              <canvas
                ref={canvasRef}
                width={380}
                height={160}
                onMouseDown={startDrawing}
                onMouseMove={draw}
                onMouseUp={stopDrawing}
                onMouseLeave={stopDrawing}
                onTouchStart={startDrawing}
                onTouchMove={draw}
                onTouchEnd={stopDrawing}
                className="w-full h-40 bg-white cursor-crosshair touch-none"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={handleClearCanvas}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium flex items-center gap-1 cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Bersihkan</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowSignatureModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSaveCanvasSignature}
                  className="px-4 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  Gunakan TTD Ini
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Offscreen 1:1 794px capture container for PDF Download & Email Gateway PDF Attachment */}
      {(showEmailModal || isExportingPdf) && (
        <div
          aria-hidden="true"
          className="no-print"
          style={{
            position: 'fixed',
            left: '-12000px',
            top: 0,
            width: '794px',
            opacity: 0,
            pointerEvents: 'none',
            zIndex: -1,
          }}
        >
          <KasFinancePaperDocument id="kas-offscreen-export-doc" doc={currentDoc} />
        </div>
      )}

      <PostSaveEmailBanner
        visible={justSavedForEmail}
        categoryLabel="Kas Finance (Pengeluaran Kas)"
        documentNumber={currentDoc.voucherNumber}
        onSendEmail={() => {
          setJustSavedForEmail(false);
          setShowEmailModal(true);
        }}
        onDismiss={() => setJustSavedForEmail(false)}
      />

      <SendDocumentEmailModal
        isOpen={showEmailModal}
        onClose={() => setShowEmailModal(false)}
        draftInput={{
          category: 'kas-finance',
          kasFinance: currentDoc,
        }}
        onGenerateAttachment={handleGenerateEmailAttachment}
        addToast={addToast}
      />
    </div>
  );
};

export default CreateKasFinancePage;
