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
  Clock,
  FileText,
  PenTool,
  Upload,
  Eraser,
  Mail,
  Users,
  Calendar,
} from 'lucide-react';
import {
  DEFAULT_SPL_DIVISI_PRESETS,
  DEFAULT_SPL_JENIS_OPTIONS,
  DEFAULT_SPL_LOKASI_PRESETS,
  DEFAULT_SPL_SIGNERS,
  type SuratPerintahLemburDocument,
  type SuratPerintahLemburItem,
} from '@/types/suratPerintahLembur';
import { useCurrentUser } from '@/context/UserContext';
import type { UserAccount } from '@/types/auth';
import type { ToastMessage } from '@/components/tools/Toast';
import { SuratPerintahLemburPaperDocument } from '@/components/tools/SuratPerintahLemburPaperDocument';
import {
  SendDocumentEmailModal,
  PostSaveEmailBanner,
} from '@/components/tools/SendDocumentEmailModal';
import { captureDocumentPdfAttachment } from '@/utils/documentEmailAttachment';
import {
  calculateOvertimeDurationLabel,
  generateSplArchiveCode,
  generateSuratPerintahLemburFileName,
  generateSuratPerintahLemburWhatsAppText,
} from '@/utils/suratPerintahLemburUtils';
import {
  SAMPLE_SURAT_PERINTAH_LEMBUR,
  suratPerintahLemburStorage,
} from '@/services/suratPerintahLemburStorage';
import {
  downloadSuratPerintahLemburExcel,
  generateSuratPerintahLemburExcelBase64,
} from '@/services/suratPerintahLemburExcelService';
import { PDFService } from '@/services/pdfService';
import { toDateInputString } from '@/utils/dateFormatter';

interface CreateSuratPerintahLemburPageProps {
  addToast: (type: ToastMessage['type'], title: string, message?: string) => void;
  initialEditData?: SuratPerintahLemburDocument | null;
  onSaved?: () => void;
  currentUser?: UserAccount | null;
  logoUrl?: string;
}

function createDefaultSplItem(
  defaultTanggal: string,
  defaultName = '',
  defaultJabatan = 'NOCS',
  customId?: string
): SuratPerintahLemburItem {
  return {
    id:
      customId ||
      `spl-item-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    tanggal: defaultTanggal || toDateInputString(),
    namaKaryawan: defaultName,
    jabatan: defaultJabatan,
    uraianTugas: '',
    jamMulai: '22:00',
    jamSelesai: '06:00',
    paraf: '',
  };
}

export const CreateSuratPerintahLemburPage: React.FC<
  CreateSuratPerintahLemburPageProps
> = ({ addToast, initialEditData, onSaved, currentUser, logoUrl }) => {
  const { currentUser: authUser } = useCurrentUser();
  const todayStr = toDateInputString();

  const defaultAuthorName =
    initialEditData?.dibuatOlehName || authUser?.nama || currentUser?.name || '';

  const [editingId, setEditingId] = useState<string | null>(
    initialEditData?.id || null
  );
  const [letterNumber, setLetterNumber] = useState<string>(
    initialEditData?.letterNumber || generateSplArchiveCode(todayStr, '001')
  );
  const [tanggalSpl, setTanggalSpl] = useState<string>(
    initialEditData?.tanggalSpl || todayStr
  );
  const [tanggalLembur, setTanggalLembur] = useState<string>(
    initialEditData?.tanggalLembur || todayStr
  );
  const [divisi, setDivisi] = useState<string>(
    initialEditData?.divisi || 'Operasional'
  );
  const [jenisLembur, setJenisLembur] = useState<string>(
    initialEditData?.jenisLembur || 'Kerja/Libur'
  );
  const [lemburLokasi, setLemburLokasi] = useState<string>(
    initialEditData?.lemburLokasi || 'KANTOR SUKABUMI'
  );
  const [keterangan, setKeterangan] = useState<string>(
    initialEditData?.keterangan || ''
  );

  const [items, setItems] = useState<SuratPerintahLemburItem[]>(() => {
    if (initialEditData?.items && initialEditData.items.length > 0) {
      return initialEditData.items;
    }
    return [createDefaultSplItem(todayStr, defaultAuthorName, 'NOCS', 'spl-item-1')];
  });

  const [dibuatOlehName, setDibuatOlehName] = useState<string>(defaultAuthorName);
  const [dibuatOlehJabatan, setDibuatOlehJabatan] = useState<string>(
    initialEditData?.dibuatOlehJabatan || 'NOCS'
  );
  const [dibuatOlehSignature, setDibuatOlehSignature] = useState<string>(
    initialEditData?.dibuatOlehSignature || ''
  );

  const [mengetahui1Name, setMengetahui1Name] = useState<string>(
    initialEditData?.mengetahui1Name || DEFAULT_SPL_SIGNERS.mengetahui1Name
  );
  const [mengetahui1Position, setMengetahui1Position] = useState<string>(
    initialEditData?.mengetahui1Position || DEFAULT_SPL_SIGNERS.mengetahui1Position
  );
  const [mengetahui2Name, setMengetahui2Name] = useState<string>(
    initialEditData?.mengetahui2Name || DEFAULT_SPL_SIGNERS.mengetahui2Name
  );
  const [mengetahui2Position, setMengetahui2Position] = useState<string>(
    initialEditData?.mengetahui2Position || DEFAULT_SPL_SIGNERS.mengetahui2Position
  );

  // UI state
  const [mobileTab, setMobileTab] = useState<'form' | 'preview'>('form');
  const [previewZoom, setPreviewZoom] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 34 : 68
  );
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [justSavedForEmail, setJustSavedForEmail] = useState(false);

  // Signature canvas ref
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  // Sync sequential archive code when creating a new SPL
  useEffect(() => {
    if (initialEditData?.id || editingId) return;
    let active = true;
    suratPerintahLemburStorage
      .getAllSpl()
      .then((list) => {
        if (!active) return;
        const seq = String(list.length + 1).padStart(3, '0');
        setLetterNumber(generateSplArchiveCode(tanggalSpl, seq));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialEditData, editingId, tanggalSpl]);

  // Sync initialEditData when switching between create / edit / duplicate
  useEffect(() => {
    if (initialEditData) {
      setEditingId(initialEditData.id || null);
      setLetterNumber(
        initialEditData.letterNumber ||
          generateSplArchiveCode(initialEditData.tanggalSpl || todayStr, '001')
      );
      setTanggalSpl(initialEditData.tanggalSpl || todayStr);
      setTanggalLembur(
        initialEditData.tanggalLembur || initialEditData.tanggalSpl || todayStr
      );
      setDivisi(initialEditData.divisi || 'Operasional');
      setJenisLembur(initialEditData.jenisLembur || 'Kerja/Libur');
      setLemburLokasi(initialEditData.lemburLokasi || 'KANTOR SUKABUMI');
      setKeterangan(initialEditData.keterangan || '');
      setItems(
        initialEditData.items && initialEditData.items.length > 0
          ? initialEditData.items
          : [createDefaultSplItem(todayStr)]
      );
      setDibuatOlehName(initialEditData.dibuatOlehName || '');
      setDibuatOlehJabatan(initialEditData.dibuatOlehJabatan || 'NOCS');
      setDibuatOlehSignature(initialEditData.dibuatOlehSignature || '');
      setMengetahui1Name(
        initialEditData.mengetahui1Name || DEFAULT_SPL_SIGNERS.mengetahui1Name
      );
      setMengetahui1Position(
        initialEditData.mengetahui1Position || DEFAULT_SPL_SIGNERS.mengetahui1Position
      );
      setMengetahui2Name(
        initialEditData.mengetahui2Name || DEFAULT_SPL_SIGNERS.mengetahui2Name
      );
      setMengetahui2Position(
        initialEditData.mengetahui2Position || DEFAULT_SPL_SIGNERS.mengetahui2Position
      );
    } else {
      setEditingId(null);
    }
  }, [initialEditData, todayStr]);

  const currentDoc: SuratPerintahLemburDocument = useMemo(() => {
    const resolvedId = editingId || letterNumber || `SPL-${Date.now()}`;
    return {
      id: resolvedId,
      letterNumber: letterNumber.trim() || resolvedId,
      tanggalSpl,
      tanggalLembur,
      divisi,
      jenisLembur,
      lemburLokasi,
      keterangan,
      items,
      dibuatOlehName,
      dibuatOlehJabatan,
      dibuatOlehSignature,
      mengetahui1Name,
      mengetahui1Position,
      mengetahui2Name,
      mengetahui2Position,
      companyName: 'PT JEMBATAN DATA PANGRANGO',
      createdAt: initialEditData?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: initialEditData?.createdBy || authUser?.id || currentUser?.id,
      createdByName:
        initialEditData?.createdByName ||
        authUser?.nama ||
        currentUser?.name ||
        dibuatOlehName ||
        'Staff ACTIS',
      createdByRole:
        initialEditData?.createdByRole ||
        authUser?.role ||
        currentUser?.position ||
        'user',
    };
  }, [
    editingId,
    letterNumber,
    tanggalSpl,
    tanggalLembur,
    divisi,
    jenisLembur,
    lemburLokasi,
    keterangan,
    items,
    dibuatOlehName,
    dibuatOlehJabatan,
    dibuatOlehSignature,
    mengetahui1Name,
    mengetahui1Position,
    mengetahui2Name,
    mengetahui2Position,
    initialEditData,
    authUser,
    currentUser,
  ]);

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      createDefaultSplItem(tanggalLembur || tanggalSpl, '', 'NOCS'),
    ]);
  };

  const handleUpdateItem = (
    id: string,
    updates: Partial<SuratPerintahLemburItem>
  ) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) {
      addToast(
        'info',
        'Minimal 1 Karyawan',
        'Surat Perintah Lembur harus memiliki minimal 1 baris karyawan.'
      );
      return;
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSyncItemDates = () => {
    const target = tanggalLembur || tanggalSpl;
    setItems((prev) => prev.map((item) => ({ ...item, tanggal: target })));
    addToast('info', 'Tanggal Diselaraskan', 'Semua baris karyawan mengikuti Tanggal Lembur.');
  };

  // Signature canvas handlers
  const startDrawing = (
    e:
      | React.MouseEvent<HTMLCanvasElement>
      | React.TouchEvent<HTMLCanvasElement>
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setIsDrawing(true);
    const rect = canvas.getBoundingClientRect();
    const x =
      'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y =
      'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;

    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const draw = (
    e:
      | React.MouseEvent<HTMLCanvasElement>
      | React.TouchEvent<HTMLCanvasElement>
  ) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const x =
      'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y =
      'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;

    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => setIsDrawing(false);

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
    setDibuatOlehSignature(canvas.toDataURL('image/png'));
    setShowSignatureModal(false);
    addToast(
      'success',
      'Tanda Tangan Disimpan',
      'TTD Dibuat Oleh berhasil disematkan ke SPL.'
    );
  };

  const handleUploadSignatureFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      addToast('error', 'Format Tidak Didukung', 'Unggah gambar PNG atau JPG.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result as string;
      if (result) {
        setDibuatOlehSignature(result);
        addToast('success', 'Gambar TTD Diunggah', 'TTD berhasil ditambahkan.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!divisi.trim()) {
      addToast('error', 'Divisi Kosong', 'Harap isi Divisi / Departemen.');
      return;
    }
    if (!lemburLokasi.trim()) {
      addToast('error', 'Lokasi Lembur Kosong', 'Harap isi Lembur Lokasi.');
      return;
    }
    if (
      items.some(
        (i) => !i.namaKaryawan.trim() || !i.uraianTugas.trim()
      )
    ) {
      addToast(
        'error',
        'Data Karyawan Belum Lengkap',
        'Setiap baris harus memiliki Nama Karyawan dan Uraian Tugas.'
      );
      return;
    }

    try {
      const ok = await suratPerintahLemburStorage.saveSpl(currentDoc);
      if (!ok) {
        addToast('error', 'Gagal Menyimpan', 'Tidak dapat menyimpan Surat Perintah Lembur.');
        return;
      }
      addToast(
        'success',
        editingId ? 'SPL Diperbarui' : 'SPL Disimpan',
        editingId
          ? `Perubahan ${currentDoc.letterNumber} berhasil diperbarui.`
          : `Surat Perintah Lembur ${currentDoc.letterNumber} berhasil disimpan ke Arsip Dokumen.`
      );
      if (!editingId) {
        setJustSavedForEmail(true);
      }
      onSaved?.();
    } catch {
      addToast('error', 'Gagal Menyimpan', 'Terjadi kesalahan sistem saat menyimpan SPL.');
    }
  };

  const handleGenerateEmailAttachment = useCallback(
    async (format: 'pdf' | 'xlsx') => {
      if (format === 'xlsx') {
        const contentBase64 = await generateSuratPerintahLemburExcelBase64(currentDoc);
        return {
          filename: generateSuratPerintahLemburFileName(currentDoc, 'xlsx'),
          contentBase64,
          contentType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        };
      }
      return captureDocumentPdfAttachment({
        elementId: 'spl-offscreen-export-doc',
        filename: generateSuratPerintahLemburFileName(currentDoc, 'pdf'),
      });
    },
    [currentDoc]
  );

  const handleDownloadPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    addToast(
      'info',
      'Membuat PDF...',
      'Sedang merender Surat Perintah Lembur (A4 Landscape)...'
    );
    setTimeout(async () => {
      try {
        const element = document.getElementById('spl-offscreen-export-doc');
        if (!element) {
          throw new Error('Elemen dokumen SPL tidak ditemukan.');
        }
        const filename = generateSuratPerintahLemburFileName(currentDoc, 'pdf');
        await PDFService.exportSinglePagePDF(element, filename);
        addToast('success', 'PDF Berhasil Diunduh', filename);
      } catch (e) {
        console.error('SPL PDF generation error:', e);
        addToast('error', 'Gagal Membuat PDF', 'Terjadi kesalahan saat merender PDF SPL.');
      } finally {
        setIsExportingPdf(false);
      }
    }, 200);
  };

  const handleDownloadExcel = async () => {
    setIsExportingExcel(true);
    try {
      await downloadSuratPerintahLemburExcel(currentDoc);
      const filename = generateSuratPerintahLemburFileName(currentDoc, 'xlsx');
      addToast('success', 'Excel Berhasil Dibuat', `${filename} siap dibuka.`);
    } catch (e) {
      console.error('SPL Excel error:', e);
      addToast('error', 'Gagal Membuat Excel', 'Terjadi kesalahan saat menyusun Excel.');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleCopyWhatsApp = async () => {
    try {
      await navigator.clipboard.writeText(
        generateSuratPerintahLemburWhatsAppText(currentDoc)
      );
      addToast(
        'success',
        'Teks WhatsApp Disalin',
        'Ringkasan Surat Perintah Lembur siap dikirim ke WhatsApp.'
      );
    } catch {
      addToast('error', 'Gagal', 'Tidak dapat menyalin ke clipboard.');
    }
  };

  const handleLoadSample = () => {
    const s = SAMPLE_SURAT_PERINTAH_LEMBUR;
    setTanggalSpl(s.tanggalSpl);
    setTanggalLembur(s.tanggalLembur);
    setDivisi(s.divisi);
    setJenisLembur(s.jenisLembur);
    setLemburLokasi(s.lemburLokasi);
    setKeterangan(s.keterangan);
    setItems(s.items.map((item) => ({ ...item })));
    setDibuatOlehName(s.dibuatOlehName);
    setDibuatOlehJabatan(s.dibuatOlehJabatan);
    setMengetahui1Name(s.mengetahui1Name);
    setMengetahui1Position(s.mengetahui1Position);
    setMengetahui2Name(s.mengetahui2Name);
    setMengetahui2Position(s.mengetahui2Position);
    addToast('info', 'Contoh SPL Dimuat', 'Contoh Surat Perintah Lembur berhasil dimuat.');
  };

  const handleClearForm = () => {
    const d = toDateInputString();
    setTanggalSpl(d);
    setTanggalLembur(d);
    setDivisi('Operasional');
    setJenisLembur('Kerja/Libur');
    setLemburLokasi('KANTOR SUKABUMI');
    setKeterangan('');
    setItems([createDefaultSplItem(d, authUser?.nama || currentUser?.name || '', 'NOCS')]);
    setDibuatOlehName(authUser?.nama || currentUser?.name || '');
    setDibuatOlehJabatan('NOCS');
    setDibuatOlehSignature('');
    setMengetahui1Name(DEFAULT_SPL_SIGNERS.mengetahui1Name);
    setMengetahui1Position(DEFAULT_SPL_SIGNERS.mengetahui1Position);
    setMengetahui2Name(DEFAULT_SPL_SIGNERS.mengetahui2Name);
    setMengetahui2Position(DEFAULT_SPL_SIGNERS.mengetahui2Position);
    addToast('info', 'Form Dikosongkan', 'Formulir Surat Perintah Lembur telah direset.');
  };

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-slate-50 font-sans">
      {/* Top Action Bar */}
      <div className="no-print bg-white border-b border-slate-200 px-3 sm:px-6 py-2.5 flex items-center justify-between gap-3 shrink-0 shadow-xs overflow-x-auto">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center font-bold shrink-0">
            <Clock className="w-4 h-4" />
          </div>
          <div className="truncate">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-slate-900 truncate">
                Surat Perintah Lembur (SPL)
              </h1>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-yellow-100 text-amber-900 border border-amber-300 uppercase tracking-wider">
                A4 Landscape
              </span>
              {editingId && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 uppercase">
                  Mode Edit
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 truncate hidden md:block">
              Terbitkan Surat Perintah Lembur resmi karyawan lengkap dengan uraian tugas, jam lembur, &amp; kolom paraf
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={handleClearForm}
            className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
            <span>Reset</span>
          </button>

          <button
            type="button"
            onClick={handleLoadSample}
            className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span>Contoh</span>
          </button>

          <button
            type="button"
            onClick={() => setShowEmailModal(true)}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5 text-sky-600" />
            <span className="hidden sm:inline">Kirim Email</span>
          </button>

          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">Salin WA</span>
          </button>

          <button
            type="button"
            onClick={() => setTimeout(() => window.print(), 100)}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">Cetak</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isExportingPdf}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            <FileDown className="w-3.5 h-3.5 text-rose-600" />
            <span className="hidden sm:inline">Unduh PDF</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadExcel}
            disabled={isExportingExcel}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Unduh Excel</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{editingId ? 'Simpan Perubahan' : 'Simpan'}</span>
          </button>
        </div>
      </div>

      {/* Mobile Tab Switcher */}
      <div className="md:hidden bg-white border-b border-slate-200 p-1.5 flex gap-1 shrink-0 no-print">
        <button
          type="button"
          onClick={() => setMobileTab('form')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-bold ${
            mobileTab === 'form'
              ? 'bg-amber-50 text-amber-800 border border-amber-200'
              : 'text-slate-600'
          }`}
        >
          Formulir SPL
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('preview')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-bold ${
            mobileTab === 'preview'
              ? 'bg-amber-50 text-amber-800 border border-amber-200'
              : 'text-slate-600'
          }`}
        >
          Preview Lembar
        </button>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Form */}
        <div
          className={`w-full md:w-[46%] lg:w-[44%] xl:w-[42%] h-full overflow-y-auto p-3 sm:p-5 space-y-4 border-r border-slate-200 bg-white shrink-0 no-print ${
            mobileTab === 'preview' ? 'hidden md:block' : 'block'
          }`}
        >
          {/* Section 1: Metadata Header SPL */}
          <div className="bg-slate-50/70 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-amber-600" />
                1. Informasi Surat Perintah Lembur
              </h2>
              <span className="text-[10px] font-mono font-bold text-slate-500">
                {currentDoc.letterNumber}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tanggal SPL
                </label>
                <input
                  type="date"
                  value={tanggalSpl}
                  onChange={(e) => setTanggalSpl(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Tanggal Lembur
                  </label>
                  <button
                    type="button"
                    onClick={() => setTanggalLembur(tanggalSpl)}
                    className="text-[10px] font-bold text-amber-700 hover:underline cursor-pointer"
                  >
                    Samakan SPL
                  </button>
                </div>
                <input
                  type="date"
                  value={tanggalLembur}
                  onChange={(e) => setTanggalLembur(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Divisi / Departemen <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={divisi}
                onChange={(e) => setDivisi(e.target.value)}
                placeholder="Contoh: Operasional"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {DEFAULT_SPL_DIVISI_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDivisi(preset)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer transition ${
                      divisi === preset
                        ? 'bg-amber-100 border-amber-400 text-amber-900'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jenis Lembur
              </label>
              <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                {DEFAULT_SPL_JENIS_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setJenisLembur(opt)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer transition ${
                      jenisLembur === opt
                        ? 'bg-amber-600 border-amber-600 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
                <input
                  type="text"
                  value={jenisLembur}
                  onChange={(e) => setJenisLembur(e.target.value)}
                  placeholder="Atau ketik jenis lembur..."
                  className="flex-1 min-w-[140px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Lembur Lokasi <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={lemburLokasi}
                onChange={(e) => setLemburLokasi(e.target.value)}
                placeholder="Contoh: KANTOR SUKABUMI"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold uppercase"
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {DEFAULT_SPL_LOKASI_PRESETS.map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => setLemburLokasi(loc)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer transition ${
                      lemburLokasi === loc
                        ? 'bg-amber-100 border-amber-400 text-amber-900'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {loc}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Keterangan Lembur
              </label>
              <input
                type="text"
                value={keterangan}
                onChange={(e) => setKeterangan(e.target.value)}
                placeholder="Contoh: LEMBUR GANTI SHIFT PAK NANDAN"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold uppercase"
              />
            </div>
          </div>

          {/* Section 2: Daftar Karyawan & Jam Lembur */}
          <div className="bg-slate-50/70 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 pb-2">
              <div>
                <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-amber-600" />
                  2. Daftar Karyawan Lembur ({items.length} Baris)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Tabel di kertas otomatis minimal 6 baris sesuai format resmi
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSyncItemDates}
                  className="px-2 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
                  title="Samakan tanggal semua baris dengan Tanggal Lembur"
                >
                  <Calendar className="w-3 h-3" />
                  <span>Samakan Tgl</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Karyawan</span>
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {items.map((item, idx) => {
                const durLabel = calculateOvertimeDurationLabel(
                  item.jamMulai,
                  item.jamSelesai
                );
                return (
                  <div
                    key={item.id}
                    className="p-3 bg-white border border-slate-200 rounded-xl space-y-2.5 shadow-2xs"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-slate-700 uppercase">
                          Karyawan #{idx + 1}
                        </span>
                        {durLabel && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            Durasi: {durLabel}
                          </span>
                        )}
                      </div>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                          title="Hapus baris"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-5">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                          Nama Karyawan <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={item.namaKaryawan}
                          onChange={(e) =>
                            handleUpdateItem(item.id, {
                              namaKaryawan: e.target.value,
                            })
                          }
                          placeholder="Fitra Maulana Fauzi"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                        />
                      </div>

                      <div className="col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                          Jabatan
                        </label>
                        <input
                          type="text"
                          value={item.jabatan}
                          onChange={(e) =>
                            handleUpdateItem(item.id, { jabatan: e.target.value })
                          }
                          placeholder="NOCS"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                        />
                      </div>

                      <div className="col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                          Tanggal
                        </label>
                        <input
                          type="date"
                          value={item.tanggal}
                          onChange={(e) =>
                            handleUpdateItem(item.id, { tanggal: e.target.value })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                        Uraian Tugas <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={item.uraianTugas}
                        onChange={(e) =>
                          handleUpdateItem(item.id, {
                            uraianTugas: e.target.value,
                          })
                        }
                        placeholder="Contoh: Jaga shift malam"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                          Jam Mulai
                        </label>
                        <input
                          type="time"
                          value={item.jamMulai}
                          onChange={(e) =>
                            handleUpdateItem(item.id, { jamMulai: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                        />
                      </div>
                      <div className="col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                          Jam Selesai
                        </label>
                        <input
                          type="time"
                          value={item.jamSelesai}
                          onChange={(e) =>
                            handleUpdateItem(item.id, {
                              jamSelesai: e.target.value,
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                        />
                      </div>
                      <div className="col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                          Catatan Paraf
                        </label>
                        <input
                          type="text"
                          value={item.paraf || ''}
                          onChange={(e) =>
                            handleUpdateItem(item.id, { paraf: e.target.value })
                          }
                          placeholder="Kosong utk paraf"
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleAddItem}
              className="w-full py-2 border-2 border-dashed border-slate-300 hover:border-amber-400 text-slate-600 hover:text-amber-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Karyawan Lembur Lainnya</span>
            </button>
          </div>

          {/* Section 3: Dibuat Oleh & Mengetahui */}
          <div className="bg-slate-50/70 border border-slate-200 rounded-2xl p-4 space-y-3">
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-200/60 pb-2">
              <PenTool className="w-4 h-4 text-amber-600" />
              3. Penandatangan (Dibuat Oleh &amp; Mengetahui)
            </h2>

            <div className="p-3 bg-white border border-amber-200 rounded-xl space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Dibuat Oleh (Nama)
                  </label>
                  <input
                    type="text"
                    value={dibuatOlehName}
                    onChange={(e) => setDibuatOlehName(e.target.value)}
                    placeholder="Fitra Maulana Fauzi"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Jabatan Pembuat
                  </label>
                  <input
                    type="text"
                    value={dibuatOlehJabatan}
                    onChange={(e) => setDibuatOlehJabatan(e.target.value)}
                    placeholder="NOCS"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowSignatureModal(true)}
                  className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  <span>
                    {dibuatOlehSignature ? 'Gambar Ulang TTD' : 'Tanda Tangan (Canvas)'}
                  </span>
                </button>
                <label className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah Gambar TTD</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadSignatureFile}
                    className="hidden"
                  />
                </label>
                {dibuatOlehSignature && (
                  <button
                    type="button"
                    onClick={() => setDibuatOlehSignature('')}
                    className="px-2.5 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 text-xs font-medium cursor-pointer"
                  >
                    Hapus TTD
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-700">
                  Pejabat Mengetahui (Dept. Head)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMengetahui1Name(DEFAULT_SPL_SIGNERS.mengetahui1Name);
                    setMengetahui1Position(DEFAULT_SPL_SIGNERS.mengetahui1Position);
                    setMengetahui2Name(DEFAULT_SPL_SIGNERS.mengetahui2Name);
                    setMengetahui2Position(DEFAULT_SPL_SIGNERS.mengetahui2Position);
                  }}
                  className="text-[10px] font-bold text-amber-700 hover:underline cursor-pointer"
                >
                  Reset Default
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1.5 p-2.5 bg-white rounded-xl border border-slate-200">
                  <input
                    type="text"
                    value={mengetahui1Name}
                    onChange={(e) => setMengetahui1Name(e.target.value)}
                    placeholder={DEFAULT_SPL_SIGNERS.mengetahui1Name}
                    className="w-full px-2 py-1 rounded-lg border border-slate-300 text-xs font-semibold"
                  />
                  <input
                    type="text"
                    value={mengetahui1Position}
                    onChange={(e) => setMengetahui1Position(e.target.value)}
                    placeholder={DEFAULT_SPL_SIGNERS.mengetahui1Position}
                    className="w-full px-2 py-1 rounded-lg border border-slate-300 text-[11px] italic"
                  />
                </div>
                <div className="space-y-1.5 p-2.5 bg-white rounded-xl border border-slate-200">
                  <input
                    type="text"
                    value={mengetahui2Name}
                    onChange={(e) => setMengetahui2Name(e.target.value)}
                    placeholder={DEFAULT_SPL_SIGNERS.mengetahui2Name}
                    className="w-full px-2 py-1 rounded-lg border border-slate-300 text-xs font-semibold"
                  />
                  <input
                    type="text"
                    value={mengetahui2Position}
                    onChange={(e) => setMengetahui2Position(e.target.value)}
                    placeholder={DEFAULT_SPL_SIGNERS.mengetahui2Position}
                    className="w-full px-2 py-1 rounded-lg border border-slate-300 text-[11px] italic"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Live A4 Landscape Preview */}
        <div
          className={`flex-1 h-full overflow-auto bg-slate-200/80 p-3 sm:p-6 flex flex-col items-center select-none ${
            mobileTab === 'form' ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="no-print bg-white/90 backdrop-blur-xs border border-slate-300/80 rounded-xl px-3 py-1.5 mb-4 shadow-xs flex items-center gap-3 sticky top-0 z-10 text-xs text-slate-700">
            <span className="font-semibold text-slate-900 flex items-center gap-1">
              <Eye className="w-3.5 h-3.5 text-amber-600" />
              Preview A4 Landscape
            </span>
            <div className="h-4 w-px bg-slate-200" />
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPreviewZoom((z) => Math.max(30, z - 5))}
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
                onClick={() => setPreviewZoom((z) => Math.min(110, z + 5))}
                className="p-1 rounded-md hover:bg-slate-100 text-slate-600 cursor-pointer"
                title="Perbesar"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPreviewZoom(68)}
              className="text-[11px] text-amber-700 hover:underline cursor-pointer"
            >
              Fit
            </button>
          </div>

          <div
            style={{
              transform: `scale(${previewZoom / 100})`,
              transformOrigin: 'top center',
              transition: 'transform 0.15s ease-out',
            }}
          >
            <SuratPerintahLemburPaperDocument
              id="create-spl-preview-doc"
              doc={currentDoc}
              logoUrl={logoUrl}
            />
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
                  <PenTool className="w-4 h-4 text-amber-600" />
                  Goreskan Tanda Tangan (Dibuat oleh)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Gunakan mouse atau layar sentuh untuk menandatangani SPL
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSignatureModal(false)}
                className="text-slate-400 hover:text-slate-700 text-xs p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="border-2 border-dashed border-amber-200 rounded-xl overflow-hidden bg-slate-50 flex items-center justify-center">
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
                  className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  Gunakan TTD Ini
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Offscreen 1:1 1123px A4 Landscape container for PDF Download & Email attachment */}
      {(showEmailModal || isExportingPdf) && (
        <div
          aria-hidden="true"
          className="no-print"
          style={{
            position: 'fixed',
            left: '-14000px',
            top: 0,
            width: '1123px',
            opacity: 0,
            pointerEvents: 'none',
            zIndex: -1,
          }}
        >
          <SuratPerintahLemburPaperDocument
            id="spl-offscreen-export-doc"
            doc={currentDoc}
            logoUrl={logoUrl}
          />
        </div>
      )}

      <PostSaveEmailBanner
        visible={justSavedForEmail}
        categoryLabel="Surat Perintah Lembur"
        documentNumber={currentDoc.letterNumber}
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
          category: 'surat-lembur',
          suratLembur: currentDoc,
        }}
        onGenerateAttachment={handleGenerateEmailAttachment}
        addToast={addToast}
      />
    </div>
  );
};

export default CreateSuratPerintahLemburPage;
