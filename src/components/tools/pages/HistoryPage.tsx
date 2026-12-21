import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSharedDocumentSync } from '@/hooks/useSharedDocumentSync';
import { SHARED_DOCUMENT_KEYS } from '@/lib/sharedDocumentKeys';
import { PageSizeSelector, PaginationNavigator } from '@/components/Pagination';
import {
  buildDocsSignature,
  getArchiveDocKey,
  paginateArchiveItems,
  type ArchiveDocFingerprintInput,
} from '@/utils/historyArchiveUtils';
import {
  Search,
  Eye,
  Edit3,
  Copy,
  Trash2,
  FileDown,
  Printer,
  MessageSquare,
  Calendar,
  X,
  FileText,
  ClipboardList,
  AlertCircle,
  Layers,
  UserCheck,
  RotateCcw,
  Clock,
  Loader2,
  PackageCheck,
  CreditCard,
  Banknote,
  FileSpreadsheet,
  History,
  Mail,
  RefreshCw,
  CheckSquare,
  LayoutGrid,
  List,
  ExternalLink,
} from 'lucide-react';
import {
  SendDocumentEmailModal,
  type EmailAttachmentPayload,
} from '@/components/tools/SendDocumentEmailModal';
import { captureDocumentPdfAttachment } from '@/utils/documentEmailAttachment';
import type { BuildDocumentEmailInput } from '@/utils/documentEmailTemplates';
import type { RFODocument, RFOTemplate, ActiveTab } from '@/types/rfo';
import type { SuratTugasDocument, SuratTugasTemplate } from '@/types/suratTugas';
import type { BeritaAcaraDocument, BeritaAcaraTemplate } from '@/types/beritaAcara';
import type { PermitBarangDocument, PermitBarangTemplate } from '@/types/permitBarang';
import type { BankPaymentVoucherDocument } from '@/types/bankPaymentVoucher';
import type { KasFinanceDocument } from '@/types/kasFinance';
import type { SuratPerintahLemburDocument } from '@/types/suratPerintahLembur';
import type { DocumentEditEntry } from '@/types/documentAudit';
import type { UserAccount } from '@/types/auth';
import type { ToastMessage } from '@/components/tools/Toast';
import { authService } from '@/services/authService';
import { storageService } from '@/services/storageService';
import { suratTugasStorage } from '@/services/suratTugasStorage';
import { beritaAcaraStorage } from '@/services/beritaAcaraStorage';
import { permitBarangStorage } from '@/services/permitBarangStorage';
import { bankPaymentVoucherStorage } from '@/services/bankPaymentVoucherStorage';
import { kasFinanceStorage } from '@/services/kasFinanceStorage';
import { suratPerintahLemburStorage } from '@/services/suratPerintahLemburStorage';
import { RFOService } from '@/services/rfoService';
import { PDFService } from '@/services/pdfService';
import { RFOPaperDocument } from '@/components/tools/RFOPaperDocument';
import { SuratTugasPaperDocument } from '@/components/tools/SuratTugasPaperDocument';
import { BeritaAcaraPaperDocument } from '@/components/tools/BeritaAcaraPaperDocument';
import { PermitBarangPaperDocument } from '@/components/tools/PermitBarangPaperDocument';
import { BankPaymentVoucherPaperDocument } from '@/components/tools/BankPaymentVoucherPaperDocument';
import { KasFinancePaperDocument } from '@/components/tools/KasFinancePaperDocument';
import { SuratPerintahLemburPaperDocument } from '@/components/tools/SuratPerintahLemburPaperDocument';
import { formatIndonesianDateOnly, formatCreationTimestamp } from '@/utils/dateFormatter';
import {
  formatSuratTugasExecutionDate,
  generateSuratTugasWhatsAppText,
  generateSuratTugasFileName,
} from '@/utils/suratTugasUtils';
import {
  formatBeritaAcaraExecutionDate,
  generateBeritaAcaraWhatsAppText,
  generateBeritaAcaraFileName,
} from '@/utils/beritaAcaraUtils';
import {
  formatPermitBarangDate,
  generatePermitBarangWhatsAppText,
  generatePermitBarangFileName,
  isPermitBarangMultiPage,
} from '@/utils/permitBarangUtils';
import {
  formatRupiahFull,
  generateBankPaymentVoucherWhatsAppText,
  generateBankPaymentVoucherFileName,
} from '@/utils/bankPaymentVoucherUtils';
import {
  downloadBankPaymentVoucherExcel,
  generateBankPaymentVoucherExcelBase64,
} from '@/services/bankPaymentVoucherExcelService';
import {
  generateKasFinanceWhatsAppText,
  generateKasFinanceFileName,
} from '@/utils/kasFinanceUtils';
import {
  downloadKasFinanceExcel,
  generateKasFinanceExcelBase64,
} from '@/services/kasFinanceExcelService';
import {
  formatSplHeaderDate,
  generateSuratPerintahLemburWhatsAppText,
  generateSuratPerintahLemburFileName,
} from '@/utils/suratPerintahLemburUtils';
import {
  downloadSuratPerintahLemburExcel,
  generateSuratPerintahLemburExcelBase64,
} from '@/services/suratPerintahLemburExcelService';
import { generateRFOFileName } from '@/utils/slugify';

export type UnifiedDocType = 'rfo' | 'surat-tugas' | 'berita-acara' | 'permit-barang' | 'bank-voucher' | 'kas-finance' | 'surat-lembur';

export interface UnifiedDocumentItem {
  id: string;
  type: UnifiedDocType;
  typeLabel: string;
  number: string;
  title: string;
  subtitle?: string;
  date: string;
  createdDate: string;
  createdAt: string;
  creator?: string;
  creatorRole?: string;
  updatedAt?: string;
  lastEditedAt?: string | null;
  lastEditedByName?: string | null;
  lastEditedByUsername?: string | null;
  lastEditedByRole?: string | null;
  editHistory: DocumentEditEntry[];
  rawRFO?: RFODocument;
  rawSuratTugas?: SuratTugasDocument;
  rawBeritaAcara?: BeritaAcaraDocument;
  rawPermitBarang?: PermitBarangDocument;
  rawBankPaymentVoucher?: BankPaymentVoucherDocument;
  rawKasFinance?: KasFinanceDocument;
  rawSuratLembur?: SuratPerintahLemburDocument;
}

function normalizeDocEditMeta(doc: {
  updatedAt?: string;
  lastEditedAt?: string | null;
  lastEditedByName?: string | null;
  lastEditedByUsername?: string | null;
  lastEditedByRole?: string | null;
  editHistory?: DocumentEditEntry[];
}) {
  const history = Array.isArray(doc.editHistory) ? doc.editHistory : [];
  const latest = history[0];
  return {
    updatedAt: doc.updatedAt,
    lastEditedAt: doc.lastEditedAt || latest?.editedAt || null,
    lastEditedByName: doc.lastEditedByName || latest?.editedByName || null,
    lastEditedByUsername: doc.lastEditedByUsername || latest?.editedByUsername || null,
    lastEditedByRole: doc.lastEditedByRole || latest?.editedByRole || null,
    editHistory: history,
  };
}

function setDocsIfChanged<T extends ArchiveDocFingerprintInput>(
  setter: React.Dispatch<React.SetStateAction<T[]>>,
  nextDocs: T[]
): void {
  const nextSig = buildDocsSignature(nextDocs);
  setter((prev) => (buildDocsSignature(prev) === nextSig ? prev : nextDocs));
}

interface HistoryPageProps {
  template: RFOTemplate;
  suratTugasTemplate?: SuratTugasTemplate;
  beritaAcaraTemplate?: BeritaAcaraTemplate;
  permitBarangTemplate?: PermitBarangTemplate;
  setActiveTab?: (tab: ActiveTab) => void;
  onEditRFO: (rfo: RFODocument) => void;
  onDuplicateRFO: (rfo: RFODocument) => void;
  onEditSuratTugas: (doc: SuratTugasDocument) => void;
  onDuplicateSuratTugas: (doc: SuratTugasDocument) => void;
  onEditBeritaAcara: (doc: BeritaAcaraDocument) => void;
  onDuplicateBeritaAcara: (doc: BeritaAcaraDocument) => void;
  onEditPermitBarang?: (doc: PermitBarangDocument) => void;
  onDuplicatePermitBarang?: (doc: PermitBarangDocument) => void;
  onEditBankPaymentVoucher?: (doc: BankPaymentVoucherDocument) => void;
  onDuplicateBankPaymentVoucher?: (doc: BankPaymentVoucherDocument) => void;
  onEditKasFinance?: (doc: KasFinanceDocument) => void;
  onDuplicateKasFinance?: (doc: KasFinanceDocument) => void;
  onEditSuratLembur?: (doc: SuratPerintahLemburDocument) => void;
  onDuplicateSuratLembur?: (doc: SuratPerintahLemburDocument) => void;
  addToast: (type: ToastMessage['type'], title: string, message?: string) => void;
  currentUser?: UserAccount | null;
  initialTypeFilter?: 'all' | UnifiedDocType;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({
  template,
  suratTugasTemplate,
  beritaAcaraTemplate,
  permitBarangTemplate,
  setActiveTab: _setActiveTab,
  onEditRFO,
  onDuplicateRFO,
  onEditSuratTugas,
  onDuplicateSuratTugas,
  onEditBeritaAcara,
  onDuplicateBeritaAcara,
  onEditPermitBarang,
  onDuplicatePermitBarang,
  onEditBankPaymentVoucher,
  onDuplicateBankPaymentVoucher,
  onEditKasFinance,
  onDuplicateKasFinance,
  onEditSuratLembur,
  onDuplicateSuratLembur,
  addToast,
  currentUser,
  initialTypeFilter = 'all',
}) => {
  // Raw documents from storages
  const [rfos, setRfos] = useState<RFODocument[]>([]);
  const [suratTugasList, setSuratTugasList] = useState<SuratTugasDocument[]>([]);
  const [beritaAcaraList, setBeritaAcaraList] = useState<BeritaAcaraDocument[]>([]);
  const [permitBarangList, setPermitBarangList] = useState<PermitBarangDocument[]>([]);
  const [bankVoucherList, setBankVoucherList] = useState<BankPaymentVoucherDocument[]>([]);
  const [kasFinanceList, setKasFinanceList] = useState<KasFinanceDocument[]>([]);
  const [suratLemburList, setSuratLemburList] = useState<SuratPerintahLemburDocument[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Filters, Search, View Mode & Pagination
  const [typeFilter, setTypeFilter] = useState<'all' | UnifiedDocType>(
    initialTypeFilter
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterDate, setFilterDate] = useState<string>('');
  const [filterCreator, setFilterCreator] = useState<string>('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest'>('newest');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [selectedDocKeys, setSelectedDocKeys] = useState<string[]>([]);
  const [copiedDocNumbers, setCopiedDocNumbers] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Preview Modals
  const [selectedRFO, setSelectedRFO] = useState<RFODocument | null>(null);
  const [selectedSuratTugas, setSelectedSuratTugas] = useState<SuratTugasDocument | null>(null);
  const [selectedBeritaAcara, setSelectedBeritaAcara] = useState<BeritaAcaraDocument | null>(null);
  const [selectedPermitBarang, setSelectedPermitBarang] = useState<PermitBarangDocument | null>(null);
  const [selectedBankPaymentVoucher, setSelectedBankPaymentVoucher] = useState<BankPaymentVoucherDocument | null>(null);
  const [selectedKasFinance, setSelectedKasFinance] = useState<KasFinanceDocument | null>(null);
  const [selectedSuratLembur, setSelectedSuratLembur] = useState<SuratPerintahLemburDocument | null>(null);
  const [baModalPageTab, setBaModalPageTab] = useState<'all' | number>('all');
  const [pmModalPageTab, setPmModalPageTab] = useState<'all' | 1 | 2>('all');

  // Delete Confirmation State
  const [deleteConfirmItem, setDeleteConfirmItem] = useState<{
    id: string;
    type: UnifiedDocType;
    number: string;
  } | null>(null);

  // Edit History Modal Target
  const [editHistoryModalTarget, setEditHistoryModalTarget] = useState<{
    id: string;
    type: UnifiedDocType;
  } | null>(null);

  // Downloading State indicator
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // Background PDF Export (direct download without opening overview modal)
  const [exportingItem, setExportingItem] = useState<UnifiedDocumentItem | null>(null);

  // Email Gateway modal target
  const [emailTargetItem, setEmailTargetItem] = useState<UnifiedDocumentItem | null>(null);

  const emailDraftInput = useMemo<BuildDocumentEmailInput | null>(() => {
    if (!emailTargetItem) return null;
    if (emailTargetItem.type === 'rfo' && emailTargetItem.rawRFO) {
      return { category: 'rfo', rfo: emailTargetItem.rawRFO, rfoTemplate: template };
    }
    if (emailTargetItem.type === 'surat-tugas' && emailTargetItem.rawSuratTugas) {
      return { category: 'surat-tugas', suratTugas: emailTargetItem.rawSuratTugas };
    }
    if (emailTargetItem.type === 'berita-acara' && emailTargetItem.rawBeritaAcara) {
      return { category: 'berita-acara', beritaAcara: emailTargetItem.rawBeritaAcara };
    }
    if (emailTargetItem.type === 'permit-barang' && emailTargetItem.rawPermitBarang) {
      return { category: 'permit-barang', permitBarang: emailTargetItem.rawPermitBarang };
    }
    if (emailTargetItem.type === 'bank-voucher' && emailTargetItem.rawBankPaymentVoucher) {
      return { category: 'bank-voucher', bankVoucher: emailTargetItem.rawBankPaymentVoucher };
    }
    if (emailTargetItem.type === 'kas-finance' && emailTargetItem.rawKasFinance) {
      return { category: 'kas-finance', kasFinance: emailTargetItem.rawKasFinance };
    }
    if (emailTargetItem.type === 'surat-lembur' && emailTargetItem.rawSuratLembur) {
      return { category: 'surat-lembur', suratLembur: emailTargetItem.rawSuratLembur };
    }
    return null;
  }, [emailTargetItem, template]);

  const handleGenerateEmailAttachment = useCallback(
    async (format: 'pdf' | 'xlsx'): Promise<EmailAttachmentPayload | null> => {
      if (!emailTargetItem) return null;
      if (emailTargetItem.type === 'rfo' && emailTargetItem.rawRFO) {
        return captureDocumentPdfAttachment({
          elementId: 'direct-export-rfo-doc',
          filename: generateRFOFileName(
            emailTargetItem.rawRFO.rfoDate,
            emailTargetItem.rawRFO.rootCause
          ),
        });
      }
      if (emailTargetItem.type === 'surat-tugas' && emailTargetItem.rawSuratTugas) {
        return captureDocumentPdfAttachment({
          elementId: 'direct-export-st-doc',
          filename: generateSuratTugasFileName(
            emailTargetItem.rawSuratTugas.letterNumber,
            emailTargetItem.rawSuratTugas.visitLocation
          ),
        });
      }
      if (emailTargetItem.type === 'berita-acara' && emailTargetItem.rawBeritaAcara) {
        return captureDocumentPdfAttachment({
          multiPageSelector:
            '#direct-export-ba-doc .berita-acara-page, #direct-export-ba-doc .berita-acara-single-page',
          elementId: 'direct-export-ba-doc',
          filename: generateBeritaAcaraFileName(
            emailTargetItem.rawBeritaAcara.letterNumber,
            emailTargetItem.rawBeritaAcara.purpose,
            emailTargetItem.rawBeritaAcara.visitLocation
          ),
        });
      }
      if (emailTargetItem.type === 'permit-barang' && emailTargetItem.rawPermitBarang) {
        return captureDocumentPdfAttachment({
          multiPageSelector:
            '#direct-export-pm-doc .permit-barang-page, #direct-export-pm-doc .permit-barang-single-page',
          elementId: 'direct-export-pm-doc',
          filename: generatePermitBarangFileName(
            emailTargetItem.rawPermitBarang.subject,
            emailTargetItem.rawPermitBarang.location,
            emailTargetItem.rawPermitBarang.permitDate ||
              emailTargetItem.rawPermitBarang.createdDate
          ),
        });
      }
      if (emailTargetItem.type === 'bank-voucher' && emailTargetItem.rawBankPaymentVoucher) {
        if (format === 'xlsx') {
          const contentBase64 = await generateBankPaymentVoucherExcelBase64(
            emailTargetItem.rawBankPaymentVoucher
          );
          return {
            filename: generateBankPaymentVoucherFileName(
              emailTargetItem.rawBankPaymentVoucher,
              'xlsx'
            ),
            contentBase64,
            contentType:
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          };
        }
        return captureDocumentPdfAttachment({
          elementId: 'direct-export-bpv-doc',
          filename: generateBankPaymentVoucherFileName(
            emailTargetItem.rawBankPaymentVoucher,
            'pdf'
          ),
        });
      }
      if (emailTargetItem.type === 'kas-finance' && emailTargetItem.rawKasFinance) {
        if (format === 'xlsx') {
          const contentBase64 = await generateKasFinanceExcelBase64(
            emailTargetItem.rawKasFinance
          );
          return {
            filename: generateKasFinanceFileName(
              emailTargetItem.rawKasFinance,
              'xlsx'
            ),
            contentBase64,
            contentType:
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          };
        }
        return captureDocumentPdfAttachment({
          elementId: 'direct-export-kas-doc',
          filename: generateKasFinanceFileName(
            emailTargetItem.rawKasFinance,
            'pdf'
          ),
        });
      }
      if (emailTargetItem.type === 'surat-lembur' && emailTargetItem.rawSuratLembur) {
        if (format === 'xlsx') {
          const contentBase64 = await generateSuratPerintahLemburExcelBase64(
            emailTargetItem.rawSuratLembur
          );
          return {
            filename: generateSuratPerintahLemburFileName(
              emailTargetItem.rawSuratLembur,
              'xlsx'
            ),
            contentBase64,
            contentType:
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          };
        }
        return captureDocumentPdfAttachment({
          elementId: 'direct-export-spl-doc',
          filename: generateSuratPerintahLemburFileName(
            emailTargetItem.rawSuratLembur,
            'pdf'
          ),
        });
      }
      return null;
    },
    [emailTargetItem]
  );

  // Permissions based on currentUser
  const canDelete = currentUser ? authService.hasPermission(currentUser.role, 'canDeleteRFO') : false;

  const addToastRef = useRef(addToast);
  addToastRef.current = addToast;
  const hasLoadedOnceRef = useRef(false);
  const loadInflightRef = useRef<Promise<void> | null>(null);

  const loadAllDocuments = useCallback(
    async (opts?: { silent?: boolean; manual?: boolean }) => {
      if (loadInflightRef.current) {
        return loadInflightRef.current;
      }

      const showInitialSpinner = !opts?.silent && !hasLoadedOnceRef.current;
      if (showInitialSpinner) {
        setLoading(true);
      }
      if (opts?.manual) {
        setRefreshing(true);
      }

      const run = async () => {
        try {
          const [rfoDocs, stDocs, baDocs, pmDocs, bpvDocs, kasDocs, splDocs] =
            await Promise.all([
              storageService.getAllRFOs().catch(() => []),
              suratTugasStorage.getAllSuratTugas().catch(() => []),
              beritaAcaraStorage.getAllBeritaAcara().catch(() => []),
              permitBarangStorage.getAllPermitBarang().catch(() => []),
              bankPaymentVoucherStorage.getAllVouchers().catch(() => []),
              kasFinanceStorage.getAllKas().catch(() => []),
              suratPerintahLemburStorage.getAllSpl().catch(() => []),
            ]);
          setDocsIfChanged(setRfos, rfoDocs);
          setDocsIfChanged(setSuratTugasList, stDocs);
          setDocsIfChanged(setBeritaAcaraList, baDocs);
          setDocsIfChanged(setPermitBarangList, pmDocs);
          setDocsIfChanged(setBankVoucherList, bpvDocs);
          setDocsIfChanged(setKasFinanceList, kasDocs);
          setDocsIfChanged(setSuratLemburList, splDocs);
          hasLoadedOnceRef.current = true;
        } catch (e) {
          console.error('Failed to load documents:', e);
          if (!opts?.silent) {
            addToastRef.current?.(
              'error',
              'Gagal Memuat Data',
              'Tidak dapat mengambil arsip dokumen.'
            );
          }
        } finally {
          setLoading(false);
          if (opts?.manual) {
            setRefreshing(false);
          }
          loadInflightRef.current = null;
        }
      };

      const promise = run();
      loadInflightRef.current = promise;
      return promise;
    },
    []
  );

  useEffect(() => {
    loadAllDocuments();
  }, [loadAllDocuments]);

  useSharedDocumentSync(SHARED_DOCUMENT_KEYS, () => {
    loadAllDocuments({ silent: true });
  });

  // Convert all items into UnifiedDocumentItem format
  const unifiedItems: UnifiedDocumentItem[] = useMemo(() => {
    const list: UnifiedDocumentItem[] = [];

    // 1. Process RFO
    rfos.forEach((r) => {
      list.push({
        id: r.id,
        type: 'rfo',
        typeLabel: 'Reason For Outage',
        number: r.ticketNo ? `#${r.ticketNo}` : `#${r.id}`,
        title: r.rootCause || 'Insiden Gangguan Jaringan',
        subtitle: r.customerName
          ? `Pelanggan: ${r.customerName} • Tindakan: ${r.actionTaken}`
          : `Tindakan: ${r.actionTaken || '-'}`,
        date: formatIndonesianDateOnly(r.rfoDate),
        createdDate: r.rfoDate || (r.createdAt ? r.createdAt.slice(0, 10) : ''),
        createdAt: r.createdAt || r.rfoDate || new Date().toISOString(),
        creator: r.createdByName || 'Staff NOC',
        creatorRole: r.createdByRole || 'engineer',
        ...normalizeDocEditMeta(r),
        rawRFO: r,
      });
    });

    // 2. Process Surat Tugas
    suratTugasList.forEach((st) => {
      const execDate = formatSuratTugasExecutionDate(st.startDate, st.endDate);
      const teamNames = st.personnel.map((p) => p.name).filter(Boolean).join(', ');
      list.push({
        id: st.id,
        type: 'surat-tugas',
        typeLabel: 'Surat Tugas',
        number: st.letterNumber,
        title: st.visitLocation || 'Visit Teknis Data Center',
        subtitle: `Petugas: ${teamNames || 'Personil teknis'} • Periode: ${execDate}`,
        date: execDate,
        createdDate: st.createdDate || (st.createdAt ? st.createdAt.slice(0, 10) : ''),
        createdAt: st.createdAt || st.createdDate || new Date().toISOString(),
        creator: st.createdByName || 'Staff NOC',
        creatorRole: st.createdByRole || 'engineer',
        ...normalizeDocEditMeta(st),
        rawSuratTugas: st,
      });
    });

    // 3. Process Berita Acara
    beritaAcaraList.forEach((ba) => {
      const execDate = formatBeritaAcaraExecutionDate(ba.startDate, ba.endDate);
      const teamNames = ba.personnel.map((p) => p.name).filter(Boolean).join(', ');
      const photosCount = ba.attachments?.length || 0;
      list.push({
        id: ba.id,
        type: 'berita-acara',
        typeLabel: 'Berita Acara',
        number: ba.letterNumber,
        title: `${ba.visitLocation || 'Visit Data Center'} — ${ba.purpose || 'Kegiatan Teknis'}`,
        subtitle: `Tim: ${teamNames || 'Petugas'} • ${photosCount} Foto Dokumentasi`,
        date: execDate,
        createdDate: ba.createdDate || (ba.createdAt ? ba.createdAt.slice(0, 10) : ''),
        createdAt: ba.createdAt || ba.createdDate || new Date().toISOString(),
        creator: ba.createdByName || 'Staff NOC',
        creatorRole: ba.createdByRole || 'engineer',
        ...normalizeDocEditMeta(ba),
        rawBeritaAcara: ba,
      });
    });

    // 4. Process Permit Barang
    permitBarangList.forEach((pm) => {
      const deviceSummary =
        pm.devices && pm.devices.length > 0
          ? pm.devices.map((d) => d.name).join(', ')
          : 'Perangkat';
      list.push({
        id: pm.id,
        type: 'permit-barang',
        typeLabel: 'Permit Barang',
        number: pm.letterNumber || pm.subject,
        title: `${pm.subject} — ${pm.location}`,
        subtitle: `Pemohon: ${pm.applicantName} (${pm.applicantPosition}) • ${pm.devices?.length || 0} Perangkat: ${deviceSummary}`,
        date: formatPermitBarangDate(pm.permitDate || pm.createdDate),
        createdDate: pm.createdDate || (pm.createdAt ? pm.createdAt.slice(0, 10) : ''),
        createdAt: pm.createdAt || pm.createdDate || new Date().toISOString(),
        creator: pm.createdByName || 'Staff NOC',
        creatorRole: pm.createdByRole || 'engineer',
        ...normalizeDocEditMeta(pm),
        rawPermitBarang: pm,
      });
    });

    // 5. Process Bank Payment Voucher
    bankVoucherList.forEach((bpv) => {
      list.push({
        id: bpv.id,
        type: 'bank-voucher',
        typeLabel: 'Payment Voucher',
        number: bpv.voucherNumber,
        title: `Payment Voucher — ${bpv.payTo}`,
        subtitle: `Total: ${formatRupiahFull(bpv.totalAmount)} • ${bpv.items?.length || 0} Transaksi • Bank: ${bpv.bankName} (${bpv.bankAccount})`,
        date: formatIndonesianDateOnly(bpv.voucherDate),
        createdDate: bpv.voucherDate || (bpv.createdAt ? bpv.createdAt.slice(0, 10) : ''),
        createdAt: bpv.createdAt || bpv.voucherDate || new Date().toISOString(),
        creator: bpv.createdByName || bpv.preparedByName || 'Super Admin',
        creatorRole: bpv.createdByRole || 'admin',
        ...normalizeDocEditMeta(bpv),
        rawBankPaymentVoucher: bpv,
      });
    });

    // 6. Process Kas Finance (Pengeluaran Kas / Cash)
    kasFinanceList.forEach((kas) => {
      list.push({
        id: kas.id,
        type: 'kas-finance',
        typeLabel: 'Kas Finance',
        number: kas.voucherNumber,
        title: `Pengeluaran Kas — ${kas.payTo}`,
        subtitle: `Total: ${formatRupiahFull(kas.totalAmount)} • ${kas.items?.length || 0} Transaksi • Cash (Tunai)`,
        date: formatIndonesianDateOnly(kas.voucherDate),
        createdDate: kas.voucherDate || (kas.createdAt ? kas.createdAt.slice(0, 10) : ''),
        createdAt: kas.createdAt || kas.voucherDate || new Date().toISOString(),
        creator: kas.createdByName || kas.preparedByName || 'Super Admin',
        creatorRole: kas.createdByRole || 'admin',
        ...normalizeDocEditMeta(kas),
        rawKasFinance: kas,
      });
    });

    // 7. Process Surat Perintah Lembur (SPL)
    suratLemburList.forEach((spl) => {
      const names = (spl.items || []).map((i) => i.namaKaryawan).filter(Boolean).join(', ');
      list.push({
        id: spl.id,
        type: 'surat-lembur',
        typeLabel: 'Surat Lembur',
        number: spl.letterNumber || spl.id,
        title: `SPL ${spl.divisi || 'Operasional'} — ${spl.lemburLokasi || '-'}`,
        subtitle: `Karyawan: ${names || '-'} • Jenis: ${spl.jenisLembur || '-'}${
          spl.keterangan ? ` • ${spl.keterangan}` : ''
        }`,
        date: formatSplHeaderDate(spl.tanggalLembur || spl.tanggalSpl),
        createdDate: spl.tanggalSpl || (spl.createdAt ? spl.createdAt.slice(0, 10) : ''),
        createdAt: spl.createdAt || spl.tanggalSpl || new Date().toISOString(),
        creator: spl.createdByName || spl.dibuatOlehName || 'Staff NOC',
        creatorRole: spl.createdByRole || 'noc_engineer',
        ...normalizeDocEditMeta(spl),
        rawSuratLembur: spl,
      });
    });

    // Sort
    return list.sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime() || 0;
      const timeB = new Date(b.createdAt).getTime() || 0;
      return sortBy === 'newest' ? timeB - timeA : timeA - timeB;
    });
  }, [rfos, suratTugasList, beritaAcaraList, permitBarangList, bankVoucherList, kasFinanceList, suratLemburList, sortBy]);

  // Active Edit History Modal item (keeps synced live with unifiedItems)
  const activeEditHistoryItem = useMemo(() => {
    if (!editHistoryModalTarget) return null;
    return (
      unifiedItems.find(
        (u) => u.id === editHistoryModalTarget.id && u.type === editHistoryModalTarget.type
      ) || null
    );
  }, [editHistoryModalTarget, unifiedItems]);

  // Distinct Creator Options
  const creatorOptions = useMemo(() => {
    const set = new Set<string>();
    unifiedItems.forEach((item) => {
      if (item.creator) set.add(item.creator);
    });
    return Array.from(set);
  }, [unifiedItems]);

  // Filtered List
  const filteredList = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    return unifiedItems.filter((item) => {
      // 1. Type Filter
      if (typeFilter !== 'all' && item.type !== typeFilter) {
        return false;
      }

      // 2. Search Query
      if (q) {
        const matchesNumber = item.number.toLowerCase().includes(q);
        const matchesTitle = item.title.toLowerCase().includes(q);
        const matchesSubtitle = item.subtitle ? item.subtitle.toLowerCase().includes(q) : false;
        const matchesCreator = item.creator ? item.creator.toLowerCase().includes(q) : false;
        const matchesType = item.typeLabel.toLowerCase().includes(q);
        const matchesEditor =
          (item.lastEditedByName ? item.lastEditedByName.toLowerCase().includes(q) : false) ||
          item.editHistory.some((e) => e.editedByName.toLowerCase().includes(q));

        if (!matchesNumber && !matchesTitle && !matchesSubtitle && !matchesCreator && !matchesType && !matchesEditor) {
          return false;
        }
      }

      // 3. Date Filter: Filter khusus berdasarkan Tanggal Pembuatan Surat
      if (filterDate) {
        const candidates = new Set<string>();

        if (item.createdDate) {
          candidates.add(item.createdDate.slice(0, 10));
        }

        if (item.type === 'rfo' && item.rawRFO?.rfoDate) {
          candidates.add(item.rawRFO.rfoDate.slice(0, 10));
        }
        if (item.type === 'surat-tugas' && item.rawSuratTugas?.createdDate) {
          candidates.add(item.rawSuratTugas.createdDate.slice(0, 10));
        }
        if (item.type === 'berita-acara' && item.rawBeritaAcara?.createdDate) {
          candidates.add(item.rawBeritaAcara.createdDate.slice(0, 10));
        }
        if (item.type === 'permit-barang' && item.rawPermitBarang?.createdDate) {
          candidates.add(item.rawPermitBarang.createdDate.slice(0, 10));
        }
        if (item.type === 'bank-voucher' && item.rawBankPaymentVoucher?.voucherDate) {
          candidates.add(item.rawBankPaymentVoucher.voucherDate.slice(0, 10));
        }
        if (item.type === 'kas-finance' && item.rawKasFinance?.voucherDate) {
          candidates.add(item.rawKasFinance.voucherDate.slice(0, 10));
        }
        if (item.type === 'surat-lembur' && item.rawSuratLembur?.tanggalSpl) {
          candidates.add(item.rawSuratLembur.tanggalSpl.slice(0, 10));
          if (item.rawSuratLembur.tanggalLembur) {
            candidates.add(item.rawSuratLembur.tanggalLembur.slice(0, 10));
          }
        }

        if (item.createdAt) {
          candidates.add(item.createdAt.slice(0, 10));
          const d = new Date(item.createdAt);
          if (!isNaN(d.getTime())) {
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            candidates.add(`${y}-${m}-${day}`);
          }
        }

        if (!candidates.has(filterDate)) {
          return false;
        }
      }

      // 4. Creator Filter
      if (filterCreator) {
        if (!item.creator || item.creator.toLowerCase() !== filterCreator.toLowerCase()) {
          return false;
        }
      }

      return true;
    });
  }, [unifiedItems, typeFilter, searchQuery, filterDate, filterCreator]);

  // Reset to page 1 when filters or page size change
  useEffect(() => {
    setCurrentPage(1);
  }, [typeFilter, searchQuery, filterDate, filterCreator, sortBy, pageSize]);

  const { pageItems: paginatedList, totalPages, safeCurrentPage } = useMemo(
    () => paginateArchiveItems(filteredList, currentPage, pageSize),
    [filteredList, currentPage, pageSize]
  );

  // Multi-select state scoped cleanly to active items
  const selectedKeySet = useMemo(() => new Set(selectedDocKeys), [selectedDocKeys]);
  const selectedItems = useMemo(
    () => unifiedItems.filter((item) => selectedKeySet.has(getArchiveDocKey(item.type, item.id))),
    [unifiedItems, selectedKeySet]
  );

  const isAllCurrentPageSelected = useMemo(() => {
    if (paginatedList.length === 0) return false;
    return paginatedList.every((item) =>
      selectedKeySet.has(getArchiveDocKey(item.type, item.id))
    );
  }, [paginatedList, selectedKeySet]);

  const isSomeCurrentPageSelected = useMemo(() => {
    return paginatedList.some((item) =>
      selectedKeySet.has(getArchiveDocKey(item.type, item.id))
    );
  }, [paginatedList, selectedKeySet]);

  const handleToggleSelectDoc = (docKey: string) => {
    setSelectedDocKeys((prev) =>
      prev.includes(docKey) ? prev.filter((k) => k !== docKey) : [...prev, docKey]
    );
  };

  const handleToggleSelectAllCurrentPage = () => {
    const pageKeys = paginatedList.map((item) => getArchiveDocKey(item.type, item.id));
    if (isAllCurrentPageSelected) {
      const pageSet = new Set(pageKeys);
      setSelectedDocKeys((prev) => prev.filter((k) => !pageSet.has(k)));
    } else {
      setSelectedDocKeys((prev) => Array.from(new Set([...prev, ...pageKeys])));
    }
  };

  const handleSelectAllFiltered = () => {
    setSelectedDocKeys(filteredList.map((item) => getArchiveDocKey(item.type, item.id)));
  };

  const handleCopySelectedDocNumbers = async () => {
    if (selectedItems.length === 0) return;
    try {
      await navigator.clipboard.writeText(selectedItems.map((item) => item.number).join(', '));
      setCopiedDocNumbers(true);
      setTimeout(() => setCopiedDocNumbers(false), 2000);
      addToast('success', 'Nomor Dokumen Disalin', `${selectedItems.length} nomor dokumen berhasil disalin.`);
    } catch {
      addToast('error', 'Gagal', 'Izin clipboard browser ditolak.');
    }
  };

  // Document Counts
  const counts = useMemo(() => {
    return {
      all: unifiedItems.length,
      rfo: rfos.length,
      suratTugas: suratTugasList.length,
      beritaAcara: beritaAcaraList.length,
      permitBarang: permitBarangList.length,
      bankVoucher: bankVoucherList.length,
      kasFinance: kasFinanceList.length,
      suratLembur: suratLemburList.length,
    };
  }, [
    unifiedItems.length,
    rfos.length,
    suratTugasList.length,
    beritaAcaraList.length,
    permitBarangList.length,
    bankVoucherList.length,
    kasFinanceList.length,
    suratLemburList.length,
  ]);

  // Reset Filters
  const handleResetFilters = () => {
    setTypeFilter('all');
    setSearchQuery('');
    setFilterDate('');
    setFilterCreator('');
  };

  const hasActiveFilters =
    typeFilter !== 'all' || searchQuery !== '' || filterDate !== '' || filterCreator !== '';

  // ================= ACTION HANDLERS =================

  // 1. Preview Modal Open
  const handlePreview = (item: UnifiedDocumentItem) => {
    if (item.type === 'rfo' && item.rawRFO) {
      setSelectedRFO(item.rawRFO);
    } else if (item.type === 'surat-tugas' && item.rawSuratTugas) {
      setSelectedSuratTugas(item.rawSuratTugas);
    } else if (item.type === 'berita-acara' && item.rawBeritaAcara) {
      setSelectedBeritaAcara(item.rawBeritaAcara);
      setBaModalPageTab('all');
    } else if (item.type === 'permit-barang' && item.rawPermitBarang) {
      setSelectedPermitBarang(item.rawPermitBarang);
      setPmModalPageTab('all');
    } else if (item.type === 'bank-voucher' && item.rawBankPaymentVoucher) {
      setSelectedBankPaymentVoucher(item.rawBankPaymentVoucher);
    } else if (item.type === 'kas-finance' && item.rawKasFinance) {
      setSelectedKasFinance(item.rawKasFinance);
    } else if (item.type === 'surat-lembur' && item.rawSuratLembur) {
      setSelectedSuratLembur(item.rawSuratLembur);
    }
  };

  // 2. Download PDF (Direct download without opening overview modal)
  const handleDownloadPDF = async (item: UnifiedDocumentItem) => {
    if (downloadingId) return;
    setDownloadingId(item.id);

    try {
      if (item.type === 'rfo' && item.rawRFO) {
        addToast('info', 'Membuat PDF RFO...', 'Sedang merender layout dokumen.');
        const isModalOpen = selectedRFO?.id === item.id;
        if (!isModalOpen) {
          setExportingItem(item);
        }

        setTimeout(async () => {
          try {
            const targetId = isModalOpen
              ? 'history-rfo-preview-modal-doc'
              : 'direct-export-rfo-doc';
            const element = document.getElementById(targetId);
            if (!element) {
              addToast('error', 'Gagal', 'Elemen dokumen tidak ditemukan.');
              return;
            }

            const filename = await PDFService.exportToPDF({
              element,
              rfoDate: item.rawRFO!.rfoDate,
              rootCause: item.rawRFO!.rootCause,
            });
            addToast('success', 'PDF Berhasil Diunduh', filename);
          } catch (e) {
            console.error('PDF error:', e);
            addToast('error', 'Gagal', 'Terjadi kesalahan saat memproses PDF.');
          } finally {
            setDownloadingId(null);
            setExportingItem(null);
          }
        }, 250);
      } else if (item.type === 'surat-tugas' && item.rawSuratTugas) {
        addToast('info', 'Membuat PDF Surat Tugas...', 'Sedang merender layout dokumen.');
        const isModalOpen = selectedSuratTugas?.id === item.id;
        if (!isModalOpen) {
          setExportingItem(item);
        }

        setTimeout(async () => {
          try {
            const targetId = isModalOpen
              ? 'history-surat-tugas-modal-doc'
              : 'direct-export-st-doc';
            const element = document.getElementById(targetId);
            if (!element) {
              addToast('error', 'Gagal', 'Elemen dokumen tidak ditemukan.');
              return;
            }

            const filename = generateSuratTugasFileName(
              item.rawSuratTugas!.letterNumber,
              item.rawSuratTugas!.visitLocation
            );
            await PDFService.exportSinglePagePDF(element, filename);
            addToast('success', 'PDF Terunduh', filename);
          } catch (e) {
            console.error('ST PDF error:', e);
            addToast('error', 'Gagal', 'Terjadi kesalahan saat mengekspor PDF.');
          } finally {
            setDownloadingId(null);
            setExportingItem(null);
          }
        }, 250);
      } else if (item.type === 'berita-acara' && item.rawBeritaAcara) {
        addToast('info', 'Membuat PDF Berita Acara...', 'Sedang merender seluruh halaman dokumen.');
        const isModalOpen = selectedBeritaAcara?.id === item.id;
        if (!isModalOpen) {
          setExportingItem(item);
        } else {
          setBaModalPageTab('all');
        }

        setTimeout(async () => {
          try {
            const selector = isModalOpen
              ? '#history-berita-acara-modal-doc .berita-acara-page, #history-berita-acara-modal-doc .berita-acara-single-page'
              : '#direct-export-ba-doc .berita-acara-page, #direct-export-ba-doc .berita-acara-single-page';
            const pageElements = document.querySelectorAll<HTMLElement>(selector);
            if (pageElements.length === 0) {
              addToast('error', 'Gagal', 'Gagal merender dokumen untuk unduhan PDF.');
              return;
            }

            const filename = generateBeritaAcaraFileName(
              item.rawBeritaAcara!.letterNumber,
              item.rawBeritaAcara!.purpose,
              item.rawBeritaAcara!.visitLocation
            );
            await PDFService.exportMultiPagePDF(pageElements, filename);
            addToast('success', 'PDF Berhasil Diunduh', filename);
          } catch (e) {
            console.error('BA PDF error:', e);
            addToast('error', 'Gagal', 'Terjadi kesalahan saat memproses rendering.');
          } finally {
            setDownloadingId(null);
            setExportingItem(null);
          }
        }, 300);
      } else if (item.type === 'permit-barang' && item.rawPermitBarang) {
        addToast('info', 'Membuat PDF Permit Barang...', 'Sedang merender layout dokumen.');
        const isModalOpen = selectedPermitBarang?.id === item.id;
        if (!isModalOpen) {
          setExportingItem(item);
        } else {
          setPmModalPageTab('all');
        }

        setTimeout(async () => {
          try {
            const selector = isModalOpen
              ? '#history-permit-barang-modal-doc .permit-barang-page, #history-permit-barang-modal-doc .permit-barang-single-page'
              : '#direct-export-pm-doc .permit-barang-page, #direct-export-pm-doc .permit-barang-single-page';
            const pageElements = document.querySelectorAll<HTMLElement>(selector);

            const filename = generatePermitBarangFileName(
              item.rawPermitBarang!.subject,
              item.rawPermitBarang!.location,
              item.rawPermitBarang!.permitDate || item.rawPermitBarang!.createdDate
            );

            if (pageElements.length > 1) {
              await PDFService.exportMultiPagePDF(pageElements, filename);
            } else if (pageElements.length === 1) {
              await PDFService.exportSinglePagePDF(pageElements[0], filename);
            } else {
              const targetId = isModalOpen
                ? 'history-permit-barang-modal-doc'
                : 'direct-export-pm-doc';
              const element = document.getElementById(targetId);
              if (!element) {
                addToast('error', 'Gagal', 'Elemen dokumen tidak ditemukan.');
                return;
              }
              await PDFService.exportSinglePagePDF(element, filename);
            }

            addToast('success', 'PDF Terunduh', filename);
          } catch (e) {
            console.error('PM PDF error:', e);
            addToast('error', 'Gagal', 'Terjadi kesalahan saat mengekspor PDF.');
          } finally {
            setDownloadingId(null);
            setExportingItem(null);
          }
        }, 300);
      } else if (item.type === 'bank-voucher' && item.rawBankPaymentVoucher) {
        addToast('info', 'Membuat PDF Voucher...', 'Sedang merender layout dokumen.');
        const isModalOpen = selectedBankPaymentVoucher?.id === item.id;
        if (!isModalOpen) {
          setExportingItem(item);
        }

        setTimeout(async () => {
          try {
            const targetId = isModalOpen
              ? 'history-bpv-modal-doc'
              : 'direct-export-bpv-doc';
            const element = document.getElementById(targetId);
            if (!element) {
              addToast('error', 'Gagal', 'Elemen dokumen tidak ditemukan.');
              return;
            }

            const filename = generateBankPaymentVoucherFileName(item.rawBankPaymentVoucher!);
            await PDFService.exportSinglePagePDF(element, filename);
            addToast('success', 'PDF Terunduh', filename);
          } catch (e) {
            console.error('BPV PDF error:', e);
            addToast('error', 'Gagal', 'Terjadi kesalahan saat mengekspor PDF.');
          } finally {
            setDownloadingId(null);
            setExportingItem(null);
          }
        }, 250);
      } else if (item.type === 'kas-finance' && item.rawKasFinance) {
        addToast('info', 'Membuat PDF Pengeluaran Kas...', 'Sedang merender layout dokumen.');
        const isModalOpen = selectedKasFinance?.id === item.id;
        if (!isModalOpen) {
          setExportingItem(item);
        }

        setTimeout(async () => {
          try {
            const targetId = isModalOpen
              ? 'history-kas-modal-doc'
              : 'direct-export-kas-doc';
            const element = document.getElementById(targetId);
            if (!element) {
              addToast('error', 'Gagal', 'Elemen dokumen tidak ditemukan.');
              return;
            }

            const filename = generateKasFinanceFileName(item.rawKasFinance!, 'pdf');
            await PDFService.exportSinglePagePDF(element, filename);
            addToast('success', 'PDF Terunduh', filename);
          } catch (e) {
            console.error('Kas Finance PDF error:', e);
            addToast('error', 'Gagal', 'Terjadi kesalahan saat mengekspor PDF.');
          } finally {
            setDownloadingId(null);
            setExportingItem(null);
          }
        }, 250);
      } else if (item.type === 'surat-lembur' && item.rawSuratLembur) {
        addToast('info', 'Membuat PDF Surat Perintah Lembur...', 'Sedang merender layout A4 Landscape.');
        const isModalOpen = selectedSuratLembur?.id === item.id;
        if (!isModalOpen) {
          setExportingItem(item);
        }

        setTimeout(async () => {
          try {
            const targetId = isModalOpen
              ? 'history-spl-modal-doc'
              : 'direct-export-spl-doc';
            const element = document.getElementById(targetId);
            if (!element) {
              addToast('error', 'Gagal', 'Elemen dokumen tidak ditemukan.');
              return;
            }

            const filename = generateSuratPerintahLemburFileName(item.rawSuratLembur!, 'pdf');
            await PDFService.exportSinglePagePDF(element, filename);
            addToast('success', 'PDF Terunduh', filename);
          } catch (e) {
            console.error('SPL PDF error:', e);
            addToast('error', 'Gagal', 'Terjadi kesalahan saat mengekspor PDF SPL.');
          } finally {
            setDownloadingId(null);
            setExportingItem(null);
          }
        }, 250);
      }
    } catch {
      setDownloadingId(null);
      setExportingItem(null);
    }
  };

  // Unduh Excel (.xlsx) untuk Bank Payment Voucher & Kas Finance
  const handleExportExcel = async (item: UnifiedDocumentItem) => {
    try {
      if (item.type === 'bank-voucher' && item.rawBankPaymentVoucher) {
        addToast('info', 'Membuat File Excel...', 'Sedang memproses berkas Excel...');
        await downloadBankPaymentVoucherExcel(item.rawBankPaymentVoucher);
        const filename = generateBankPaymentVoucherFileName(item.rawBankPaymentVoucher, 'xlsx');
        addToast('success', 'Excel Terunduh', `${filename} berhasil digenerate persis sesuai template asli.`);
      } else if (item.type === 'kas-finance' && item.rawKasFinance) {
        addToast('info', 'Membuat File Excel...', 'Sedang memproses berkas Excel Pengeluaran Kas...');
        await downloadKasFinanceExcel(item.rawKasFinance);
        const filename = generateKasFinanceFileName(item.rawKasFinance, 'xlsx');
        addToast('success', 'Excel Terunduh', `${filename} berhasil digenerate sesuai format Pengeluaran Kas.`);
      } else if (item.type === 'surat-lembur' && item.rawSuratLembur) {
        addToast('info', 'Membuat File Excel...', 'Sedang memproses berkas Excel Surat Perintah Lembur...');
        await downloadSuratPerintahLemburExcel(item.rawSuratLembur);
        const filename = generateSuratPerintahLemburFileName(item.rawSuratLembur, 'xlsx');
        addToast('success', 'Excel Terunduh', `${filename} berhasil digenerate.`);
      }
    } catch (e) {
      console.error('Excel download error:', e);
      addToast('error', 'Gagal', 'Terjadi kesalahan saat memproses unduhan Excel.');
    }
  };

  const buildItemWhatsAppText = (item: UnifiedDocumentItem): string => {
    if (item.type === 'rfo' && item.rawRFO) {
      return RFOService.generateWhatsAppText(item.rawRFO, template);
    }
    if (item.type === 'surat-tugas' && item.rawSuratTugas) {
      return generateSuratTugasWhatsAppText(
        item.rawSuratTugas,
        suratTugasTemplate?.companyName || template.companyName
      );
    }
    if (item.type === 'berita-acara' && item.rawBeritaAcara) {
      return generateBeritaAcaraWhatsAppText(
        item.rawBeritaAcara,
        beritaAcaraTemplate?.companyName || template.companyName
      );
    }
    if (item.type === 'permit-barang' && item.rawPermitBarang) {
      return generatePermitBarangWhatsAppText(
        item.rawPermitBarang,
        permitBarangTemplate?.companyName || template.companyName
      );
    }
    if (item.type === 'bank-voucher' && item.rawBankPaymentVoucher) {
      return generateBankPaymentVoucherWhatsAppText(item.rawBankPaymentVoucher);
    }
    if (item.type === 'kas-finance' && item.rawKasFinance) {
      return generateKasFinanceWhatsAppText(item.rawKasFinance);
    }
    if (item.type === 'surat-lembur' && item.rawSuratLembur) {
      return generateSuratPerintahLemburWhatsAppText(item.rawSuratLembur);
    }
    return '';
  };

  // 3. WhatsApp Copy
  const handleCopyWhatsApp = async (item: UnifiedDocumentItem) => {
    try {
      const text = buildItemWhatsAppText(item);
      await navigator.clipboard.writeText(text);
      addToast(
        'success',
        'Format WhatsApp Disalin',
        `Ringkasan pesan ${item.typeLabel} siap dikirimkan.`
      );
    } catch {
      addToast('error', 'Gagal', 'Izin clipboard browser ditolak.');
    }
  };

  const handleCopySelectedWhatsApp = async () => {
    if (selectedItems.length === 0) return;
    try {
      const combined = selectedItems
        .map((item) => buildItemWhatsAppText(item))
        .filter(Boolean)
        .join('\n\n────────────────────────\n\n');
      await navigator.clipboard.writeText(combined);
      addToast(
        'success',
        'Format WhatsApp Disalin',
        `${selectedItems.length} ringkasan dokumen siap dikirimkan.`
      );
    } catch {
      addToast('error', 'Gagal', 'Izin clipboard browser ditolak.');
    }
  };

  // 4. Edit Document
  const handleEdit = (item: UnifiedDocumentItem) => {
    if (item.type === 'rfo' && item.rawRFO) {
      onEditRFO(item.rawRFO);
    } else if (item.type === 'surat-tugas' && item.rawSuratTugas) {
      onEditSuratTugas(item.rawSuratTugas);
    } else if (item.type === 'berita-acara' && item.rawBeritaAcara) {
      onEditBeritaAcara(item.rawBeritaAcara);
    } else if (item.type === 'permit-barang' && item.rawPermitBarang) {
      onEditPermitBarang?.(item.rawPermitBarang);
    } else if (item.type === 'bank-voucher' && item.rawBankPaymentVoucher) {
      onEditBankPaymentVoucher?.(item.rawBankPaymentVoucher);
    } else if (item.type === 'kas-finance' && item.rawKasFinance) {
      onEditKasFinance?.(item.rawKasFinance);
    } else if (item.type === 'surat-lembur' && item.rawSuratLembur) {
      onEditSuratLembur?.(item.rawSuratLembur);
    }
  };

  // 5. Duplicate Document
  const handleDuplicate = (item: UnifiedDocumentItem) => {
    if (item.type === 'rfo' && item.rawRFO) {
      onDuplicateRFO(item.rawRFO);
    } else if (item.type === 'surat-tugas' && item.rawSuratTugas) {
      onDuplicateSuratTugas(item.rawSuratTugas);
    } else if (item.type === 'berita-acara' && item.rawBeritaAcara) {
      onDuplicateBeritaAcara(item.rawBeritaAcara);
    } else if (item.type === 'permit-barang' && item.rawPermitBarang) {
      onDuplicatePermitBarang?.(item.rawPermitBarang);
    } else if (item.type === 'bank-voucher' && item.rawBankPaymentVoucher) {
      onDuplicateBankPaymentVoucher?.(item.rawBankPaymentVoucher);
    } else if (item.type === 'kas-finance' && item.rawKasFinance) {
      onDuplicateKasFinance?.(item.rawKasFinance);
    } else if (item.type === 'surat-lembur' && item.rawSuratLembur) {
      onDuplicateSuratLembur?.(item.rawSuratLembur);
    }
  };

  // 6. Delete Confirmation & Execution
  const handleDeleteConfirm = async () => {
    if (!deleteConfirmItem) return;
    const { id, type, number } = deleteConfirmItem;

    try {
      let success = false;
      if (type === 'rfo') {
        success = await storageService.deleteRFO(id);
        if (success) setRfos((prev) => prev.filter((r) => r.id !== id));
      } else if (type === 'surat-tugas') {
        success = await suratTugasStorage.deleteSuratTugas(id);
        if (success) setSuratTugasList((prev) => prev.filter((st) => st.id !== id));
      } else if (type === 'berita-acara') {
        success = await beritaAcaraStorage.deleteBeritaAcara(id);
        if (success) setBeritaAcaraList((prev) => prev.filter((ba) => ba.id !== id));
      } else if (type === 'permit-barang') {
        await permitBarangStorage.deletePermitBarang(id);
        setPermitBarangList((prev) => prev.filter((pm) => pm.id !== id));
        success = true;
      } else if (type === 'bank-voucher') {
        await bankPaymentVoucherStorage.deleteVoucher(id);
        setBankVoucherList((prev) => prev.filter((v) => v.id !== id));
        success = true;
      } else if (type === 'kas-finance') {
        await kasFinanceStorage.deleteKas(id);
        setKasFinanceList((prev) => prev.filter((v) => v.id !== id));
        success = true;
      } else if (type === 'surat-lembur') {
        await suratPerintahLemburStorage.deleteSpl(id);
        setSuratLemburList((prev) => prev.filter((s) => s.id !== id));
        success = true;
      }

      if (success) {
        addToast('success', 'Dokumen Dihapus', `${number} berhasil dihapus dari arsip.`);
        if (selectedRFO?.id === id) setSelectedRFO(null);
        if (selectedSuratTugas?.id === id) setSelectedSuratTugas(null);
        if (selectedBeritaAcara?.id === id) setSelectedBeritaAcara(null);
        if (selectedPermitBarang?.id === id) setSelectedPermitBarang(null);
        if (selectedBankPaymentVoucher?.id === id) setSelectedBankPaymentVoucher(null);
        if (selectedKasFinance?.id === id) setSelectedKasFinance(null);
        if (selectedSuratLembur?.id === id) setSelectedSuratLembur(null);
      } else {
        addToast('error', 'Gagal', 'Dokumen tidak ditemukan.');
      }
    } catch (e) {
      console.error(e);
      addToast('error', 'Gagal Menghapus', 'Terjadi kesalahan saat menghapus dokumen.');
    } finally {
      setDeleteConfirmItem(null);
    }
  };

  // Helper for Type Badge Styling
  const renderTypeBadge = (type: UnifiedDocType) => {
    switch (type) {
      case 'rfo':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
            <AlertCircle className="w-3 h-3 text-amber-600" />
            RFO
          </span>
        );
      case 'surat-tugas':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
            <ClipboardList className="w-3 h-3 text-blue-600" />
            Surat Tugas
          </span>
        );
      case 'berita-acara':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <FileText className="w-3 h-3 text-emerald-600" />
            Berita Acara
          </span>
        );
      case 'permit-barang':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
            <PackageCheck className="w-3 h-3 text-purple-600" />
            Permit Barang
          </span>
        );
      case 'bank-voucher':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
            <CreditCard className="w-3 h-3 text-indigo-600" />
            Payment Voucher
          </span>
        );
      case 'kas-finance':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
            <Banknote className="w-3 h-3 text-teal-600" />
            Kas Finance
          </span>
        );
      case 'surat-lembur':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-300">
            <Clock className="w-3 h-3 text-amber-600" />
            Surat Lembur
          </span>
        );
    }
  };

  const renderDocumentActions = (item: UnifiedDocumentItem, compact = false) => {
    const btnPad = compact ? 'p-1.5' : 'p-2';
    const iconSize = compact ? 'w-3.5 h-3.5' : 'w-4 h-4';
    return (
      <>
        <button
          type="button"
          onClick={() => handlePreview(item)}
          className={`${btnPad} rounded-lg bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-xs transition-colors cursor-pointer`}
          title="Lihat / Pratinjau Dokumen"
        >
          <Eye className={`${iconSize} text-blue-600 dark:text-blue-400`} />
        </button>

        {item.type !== 'bank-voucher' && (
          <button
            type="button"
            onClick={() => handleDownloadPDF(item)}
            disabled={downloadingId === item.id}
            className={`${btnPad} rounded-lg bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-xs transition-colors cursor-pointer disabled:opacity-50`}
            title="Unduh PDF Langsung"
          >
            {downloadingId === item.id ? (
              <Loader2 className={`${iconSize} animate-spin text-blue-600`} />
            ) : (
              <FileDown className={`${iconSize} text-slate-700 dark:text-slate-200`} />
            )}
          </button>
        )}

        {(item.type === 'bank-voucher' || item.type === 'kas-finance' || item.type === 'surat-lembur') && (
          <button
            type="button"
            onClick={() => handleExportExcel(item)}
            className={`${btnPad} rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shadow-xs transition-colors cursor-pointer`}
            title="Unduh Excel (.xlsx) Template Asli"
          >
            <FileSpreadsheet className={`${iconSize} text-emerald-600 dark:text-emerald-400`} />
          </button>
        )}

        <button
          type="button"
          onClick={() => handleCopyWhatsApp(item)}
          className={`${btnPad} rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shadow-xs transition-colors cursor-pointer`}
          title="Salin Format WhatsApp"
        >
          <MessageSquare className={iconSize} />
        </button>

        <button
          type="button"
          onClick={() => setEmailTargetItem(item)}
          className={`${btnPad} rounded-lg bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 shadow-xs transition-colors cursor-pointer`}
          title="Kirim Dokumen via Email Gateway"
        >
          <Mail className={iconSize} />
        </button>

        <button
          type="button"
          onClick={() => handleEdit(item)}
          className={`${btnPad} rounded-lg bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 shadow-xs transition-colors cursor-pointer`}
          title="Edit Dokumen"
        >
          <Edit3 className={iconSize} />
        </button>

        <button
          type="button"
          onClick={() => handleDuplicate(item)}
          className={`${btnPad} rounded-lg bg-purple-50 dark:bg-purple-950/60 hover:bg-purple-100 dark:hover:bg-purple-900/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 shadow-xs transition-colors cursor-pointer`}
          title="Duplikasi Dokumen"
        >
          <Copy className={iconSize} />
        </button>

        {canDelete && (
          <button
            type="button"
            onClick={() =>
              setDeleteConfirmItem({
                id: item.id,
                type: item.type,
                number: item.number,
              })
            }
            className={`${btnPad} rounded-lg bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 shadow-xs transition-colors cursor-pointer`}
            title="Hapus Dokumen"
          >
            <Trash2 className={iconSize} />
          </button>
        )}
      </>
    );
  };

  return (
    <div className="flex-1 p-3 sm:p-4 lg:p-6 space-y-4 sm:space-y-6 overflow-y-auto bg-slate-50">
      {/* Main archive page content (hidden when printing modal) */}
      <div className="no-print space-y-4 sm:space-y-6">
        {/* 1. Header Banner */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                Pusat Arsip Dokumen
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Total {counts.all} dokumen
              </span>
            </div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
              Arsip & Riwayat Dokumen
            </h1>
            <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400">
              Akses riwayat terpusat untuk dokumen RFO, Surat Tugas, Berita Acara, Permit Barang, Payment Voucher, Kas Finance, dan Surat Perintah Lembur.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-start md:self-center">
            <button
              type="button"
              onClick={() => loadAllDocuments({ silent: true, manual: true })}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-60"
              title="Muat Ulang Data Arsip"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  refreshing ? 'animate-spin text-blue-600' : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* 2. Interactive Document Type Filter Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2 sm:gap-3">
          <button
            onClick={() => setTypeFilter('all')}
            className={`p-2.5 sm:p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
              typeFilter === 'all'
                ? 'bg-white border-blue-600 shadow-xs ring-2 ring-blue-500/20'
                : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60 shadow-xs'
            }`}
          >
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0">
                <Layers className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">Semua Dokumen</p>
                <p className="text-base sm:text-lg font-black text-slate-900">{counts.all}</p>
              </div>
            </div>
            {typeFilter === 'all' && (
              <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0"></span>
            )}
          </button>

          <button
            onClick={() => setTypeFilter('rfo')}
            className={`p-2.5 sm:p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
              typeFilter === 'rfo'
                ? 'bg-white border-amber-600 shadow-xs ring-2 ring-amber-500/20'
                : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60 shadow-xs'
            }`}
          >
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
                <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">RFO</p>
                <p className="text-base sm:text-lg font-black text-amber-700">{counts.rfo}</p>
              </div>
            </div>
            {typeFilter === 'rfo' && (
              <span className="w-2 h-2 rounded-full bg-amber-600 shrink-0"></span>
            )}
          </button>

          <button
            onClick={() => setTypeFilter('surat-tugas')}
            className={`p-2.5 sm:p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
              typeFilter === 'surat-tugas'
                ? 'bg-white border-blue-600 shadow-xs ring-2 ring-blue-500/20'
                : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60 shadow-xs'
            }`}
          >
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0">
                <ClipboardList className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">Surat Tugas</p>
                <p className="text-base sm:text-lg font-black text-blue-700">{counts.suratTugas}</p>
              </div>
            </div>
            {typeFilter === 'surat-tugas' && (
              <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0"></span>
            )}
          </button>

          <button
            onClick={() => setTypeFilter('berita-acara')}
            className={`p-2.5 sm:p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
              typeFilter === 'berita-acara'
                ? 'bg-white border-emerald-600 shadow-xs ring-2 ring-emerald-500/20'
                : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60 shadow-xs'
            }`}
          >
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0">
                <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">Berita Acara</p>
                <p className="text-base sm:text-lg font-black text-emerald-700">{counts.beritaAcara}</p>
              </div>
            </div>
            {typeFilter === 'berita-acara' && (
              <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0"></span>
            )}
          </button>

          <button
            onClick={() => setTypeFilter('permit-barang')}
            className={`p-2.5 sm:p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
              typeFilter === 'permit-barang'
                ? 'bg-white border-purple-600 shadow-xs ring-2 ring-purple-500/20'
                : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60 shadow-xs'
            }`}
          >
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-purple-50 border border-purple-200 flex items-center justify-center text-purple-600 shrink-0">
                <PackageCheck className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">Permit Barang</p>
                <p className="text-base sm:text-lg font-black text-purple-700">{counts.permitBarang}</p>
              </div>
            </div>
            {typeFilter === 'permit-barang' && (
              <span className="w-2 h-2 rounded-full bg-purple-600 shrink-0"></span>
            )}
          </button>

          <button
            onClick={() => setTypeFilter('bank-voucher')}
            className={`p-2.5 sm:p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
              typeFilter === 'bank-voucher'
                ? 'bg-white border-indigo-600 shadow-xs ring-2 ring-indigo-500/20'
                : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60 shadow-xs'
            }`}
          >
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600 shrink-0">
                <CreditCard className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">Payment Voucher</p>
                <p className="text-base sm:text-lg font-black text-indigo-700">{counts.bankVoucher}</p>
              </div>
            </div>
            {typeFilter === 'bank-voucher' && (
              <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0"></span>
            )}
          </button>

          <button
            onClick={() => setTypeFilter('kas-finance')}
            className={`p-2.5 sm:p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
              typeFilter === 'kas-finance'
                ? 'bg-white border-teal-600 shadow-xs ring-2 ring-teal-500/20'
                : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60 shadow-xs'
            }`}
          >
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-600 shrink-0">
                <Banknote className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">Kas Finance</p>
                <p className="text-base sm:text-lg font-black text-teal-700">{counts.kasFinance}</p>
              </div>
            </div>
            {typeFilter === 'kas-finance' && (
              <span className="w-2 h-2 rounded-full bg-teal-600 shrink-0"></span>
            )}
          </button>

          <button
            onClick={() => setTypeFilter('surat-lembur')}
            className={`p-2.5 sm:p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
              typeFilter === 'surat-lembur'
                ? 'bg-white border-amber-500 shadow-xs ring-2 ring-amber-500/20'
                : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60 shadow-xs'
            }`}
          >
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
                <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">Surat Lembur</p>
                <p className="text-base sm:text-lg font-black text-amber-800">{counts.suratLembur}</p>
              </div>
            </div>
            {typeFilter === 'surat-lembur' && (
              <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0"></span>
            )}
          </button>
        </div>

        {/* 3. Toolbar Filter, Page Length, View Switcher & Search Bar (List Antrean Style) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Sisi Kiri: Page Length, Filters & View Switcher */}
          <div className="flex flex-wrap items-center gap-2.5">
            <PageSizeSelector
              value={pageSize}
              onChange={(newSize) => {
                setPageSize(newSize);
                setCurrentPage(1);
              }}
              options={[10, 30, 50, 100]}
            />

            {/* Creator Filter */}
            <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-700 dark:text-slate-200 shadow-xs">
              <UserCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <select
                value={filterCreator}
                onChange={(e) => setFilterCreator(e.target.value)}
                className="bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none text-xs font-medium cursor-pointer max-w-[150px]"
              >
                <option value="" className="bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200">
                  Semua Pembuat
                </option>
                {creatorOptions.map((name) => (
                  <option key={name} value={name} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                    {name}
                  </option>
                ))}
              </select>
              {filterCreator && (
                <button
                  type="button"
                  onClick={() => setFilterCreator('')}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  title="Hapus Filter Pembuat"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Date Filter */}
            <div
              className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-700 dark:text-slate-200 shadow-xs hover:border-blue-400 transition-colors"
              title="Cari berdasarkan Tanggal Pembuatan Surat"
            >
              <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap hidden sm:inline">
                Tgl Surat:
              </span>
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                aria-label="Cari berdasarkan tanggal pembuatan surat"
                title="Cari berdasarkan tanggal pembuatan surat"
                className="bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none text-xs cursor-pointer"
              />
              {filterDate && (
                <button
                  type="button"
                  onClick={() => setFilterDate('')}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                  title="Hapus Filter Tanggal"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Sort Toggle */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest')}
              className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 shadow-xs focus:outline-none cursor-pointer"
            >
              <option value="newest" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                Terbaru Dulu
              </option>
              <option value="oldest" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                Terlama Dulu
              </option>
            </select>

            {/* View Mode Toggle: List Table / Kartu */}
            <div
              className="inline-flex items-center bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-0.5"
              role="group"
              aria-label="Pilih tampilan daftar arsip"
            >
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Tampilan Tabel (List Antrean)"
              >
                <List className="w-3.5 h-3.5" />
                <span>Tabel</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Tampilan Kartu"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Kartu</span>
              </button>
            </div>

            {/* Clear Filters Button */}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs text-slate-700 dark:text-slate-200 font-medium border border-slate-200 dark:border-slate-700 flex items-center gap-1 transition-colors shadow-xs cursor-pointer"
                title="Reset Semua Filter"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>

          {/* Sisi Kanan: Search Input */}
          <div className="relative w-full lg:w-80 xl:w-96 shrink-0">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 dark:text-slate-500">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nomor dokumen, judul, lokasi, petugas..."
              className="w-full pl-10 pr-9 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition shadow-xs outline-none bg-slate-50/60 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                title="Hapus pencarian"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* 4. Document List / Table */}
        {loading ? (
          <div className="p-16 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3 shadow-xs">
            <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p className="text-sm text-slate-500 dark:text-slate-400">Memuat seluruh arsip dokumen...</p>
          </div>
        ) : filteredList.length === 0 ? (
          <div className="p-12 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3 shadow-xs">
            <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
              <Search className="w-6 h-6" />
            </div>
            <p className="text-base font-semibold text-slate-900 dark:text-slate-100">Tidak ada dokumen yang ditemukan</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {hasActiveFilters
                ? 'Tidak ada dokumen yang cocok dengan filter atau kata kunci pencarian Anda. Coba ubah kata kunci atau reset filter.'
                : 'Belum ada dokumen yang dibuat atau tersimpan di sistem.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer shadow-xs"
              >
                Reset Filter
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
            {/* Multi-Select Action Toolbar (identik dengan List Antrean) */}
            {selectedItems.length > 0 && (
              <div className="bg-blue-50/90 dark:bg-blue-950/80 border-b border-blue-200 dark:border-blue-900 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-blue-950 dark:text-blue-100 animate-fadeIn">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-bold flex items-center text-blue-900 dark:text-blue-200">
                    <CheckSquare className="w-4 h-4 mr-1.5 text-blue-600 dark:text-blue-400" />
                    {selectedItems.length} dokumen dipilih
                  </span>
                  <span className="text-blue-300 dark:text-blue-700">&bull;</span>
                  <button
                    type="button"
                    onClick={handleToggleSelectAllCurrentPage}
                    className="text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-blue-100 font-semibold underline underline-offset-2 transition cursor-pointer"
                  >
                    {isAllCurrentPageSelected
                      ? 'Batal Pilih Halaman Ini'
                      : `Pilih Semua di Halaman (${paginatedList.length})`}
                  </button>
                  {filteredList.length > paginatedList.length && (
                    <>
                      <span className="text-blue-300 dark:text-blue-700">&bull;</span>
                      <button
                        type="button"
                        onClick={handleSelectAllFiltered}
                        className="text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-blue-100 font-semibold underline underline-offset-2 transition cursor-pointer"
                      >
                        Pilih Semua Hasil Filter ({filteredList.length})
                      </button>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopySelectedWhatsApp}
                    className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition shadow-2xs cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5 mr-1" />
                    Salin WA ({selectedItems.length})
                  </button>

                  <button
                    type="button"
                    onClick={handleCopySelectedDocNumbers}
                    className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition shadow-2xs cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 mr-1 text-slate-500 dark:text-slate-400" />
                    {copiedDocNumbers ? 'Tersalin!' : 'Salin No. Dokumen'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedDocKeys([])}
                    className="inline-flex items-center px-2 py-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-blue-100/60 dark:hover:bg-blue-900/40 transition cursor-pointer"
                    title="Batal pilih semua"
                  >
                    <X className="w-4 h-4 mr-0.5" />
                    Batal Pilih
                  </button>
                </div>
              </div>
            )}

            {viewMode === 'table' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-900 dark:bg-slate-950 text-white font-semibold uppercase tracking-wider text-[11px]">
                      <th className="py-3.5 pl-4 pr-2 w-10 text-center">
                        <div className="flex items-center justify-center">
                          <input
                            type="checkbox"
                            checked={isAllCurrentPageSelected}
                            ref={(el) => {
                              if (el) {
                                el.indeterminate =
                                  isSomeCurrentPageSelected && !isAllCurrentPageSelected;
                              }
                            }}
                            onChange={handleToggleSelectAllCurrentPage}
                            title="Pilih semua di halaman ini"
                            className="w-4 h-4 rounded border-slate-400 dark:border-slate-600 text-blue-600 focus:ring-blue-500 dark:focus:ring-blue-400 focus:ring-2 cursor-pointer transition-colors accent-blue-600"
                          />
                        </div>
                      </th>
                      <th className="py-3.5 px-4 whitespace-nowrap">No. Dokumen</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Jenis</th>
                      <th className="py-3.5 px-4 min-w-[240px]">Judul & Rincian</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Tgl Surat</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Pembuat & Riwayat</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium text-slate-700 dark:text-slate-300">
                    {paginatedList.map((item) => {
                      const docKey = getArchiveDocKey(item.type, item.id);
                      const isSelected = selectedKeySet.has(docKey);
                      return (
                        <tr
                          key={docKey}
                          className={`transition-colors ${
                            isSelected
                              ? 'bg-blue-50/80 dark:bg-blue-950/40 hover:bg-blue-100/70 dark:hover:bg-blue-900/50'
                              : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <td className="py-3.5 pl-4 pr-2 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleToggleSelectDoc(docKey)}
                                title={`Pilih ${item.number}`}
                                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 dark:focus:ring-blue-400 focus:ring-2 cursor-pointer transition-colors accent-blue-600"
                              />
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-mono font-bold whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handlePreview(item)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800 transition group/doc cursor-pointer"
                              title="Pratinjau Dokumen"
                            >
                              <span>{item.number}</span>
                              <ExternalLink className="w-3 h-3 text-blue-500 opacity-60 group-hover/doc:opacity-100" />
                            </button>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {renderTypeBadge(item.type)}
                          </td>
                          <td className="py-3.5 px-4 min-w-[240px] max-w-[420px]">
                            <button
                              type="button"
                              onClick={() => handlePreview(item)}
                              className="font-bold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-400 block text-left transition text-xs sm:text-sm leading-snug line-clamp-1 cursor-pointer"
                              title={item.title}
                            >
                              {item.title}
                            </button>
                            {item.subtitle && (
                              <p
                                className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5 font-normal"
                                title={item.subtitle}
                              >
                                {item.subtitle}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              {formatIndonesianDateOnly(item.createdDate)}
                            </div>
                            {item.type !== 'rfo' && (
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                                Pelaksanaan: {item.date}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                              <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span>{item.creator}</span>
                              {item.creatorRole && (
                                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                  ({item.creatorRole})
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                              <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{formatCreationTimestamp(item.createdAt)}</span>
                            </div>
                            {(item.editHistory.length > 0 || item.lastEditedByName) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditHistoryModalTarget({ id: item.id, type: item.type })
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 mt-1 rounded-md text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 transition-colors cursor-pointer"
                                title="Lihat riwayat pengeditan"
                              >
                                <History className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                                <span>
                                  Diedit{' '}
                                  {item.editHistory.length > 0
                                    ? `${item.editHistory.length}x`
                                    : '1x'}{' '}
                                  &bull; {item.lastEditedByName || '-'}
                                </span>
                              </button>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1 justify-end">
                              {renderDocumentActions(item, true)}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {paginatedList.map((item) => (
                  <div
                    key={getArchiveDocKey(item.type, item.id)}
                    className="p-4 lg:p-5 hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    {/* Left Info */}
                    <div className="flex-1 space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {renderTypeBadge(item.type)}
                        <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100 tracking-wide">
                          {item.number}
                        </span>
                        <span className="text-slate-300">•</span>
                        <span
                          className="text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-2 py-0.5 rounded-md font-medium flex items-center gap-1"
                          title="Tanggal Pembuatan Surat"
                        >
                          <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span>
                            Tgl Surat:{' '}
                            <strong className="font-semibold text-slate-900 dark:text-slate-100">
                              {formatIndonesianDateOnly(item.createdDate)}
                            </strong>
                          </span>
                        </span>
                        {item.type !== 'rfo' && (
                          <>
                            <span className="text-slate-300">•</span>
                            <span
                              className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1"
                              title="Periode Pelaksanaan Visit"
                            >
                              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>Pelaksanaan: {item.date}</span>
                            </span>
                          </>
                        )}
                      </div>

                      <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100 line-clamp-1">
                        {item.title}
                      </h3>

                      {item.subtitle && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                          {item.subtitle}
                        </p>
                      )}

                      {/* Creation Metadata: Tanggal & Waktu Pembuatan, Pembuat & Riwayat Edit */}
                      <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 mt-1">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span>Dibuat: <strong className="font-semibold text-slate-900 dark:text-slate-100">{formatCreationTimestamp(item.createdAt)}</strong></span>
                        </span>

                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>Oleh: <strong className="font-semibold text-slate-900 dark:text-slate-100">{item.creator}</strong> {item.creatorRole ? `(${item.creatorRole})` : ''}</span>
                        </span>

                        {(item.editHistory.length > 0 || item.lastEditedByName) && (
                          <button
                            type="button"
                            onClick={() => setEditHistoryModalTarget({ id: item.id, type: item.type })}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition-colors cursor-pointer"
                            title="Klik untuk melihat seluruh riwayat pengeditan dokumen"
                          >
                            <History className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>
                              Diedit:{' '}
                              <strong className="font-semibold text-amber-950">
                                {item.lastEditedByName || '-'}
                              </strong>
                              {item.lastEditedByRole ? ` (${item.lastEditedByRole})` : ''}
                              {(item.lastEditedAt || item.updatedAt)
                                ? ` • ${formatCreationTimestamp(item.lastEditedAt || item.updatedAt)}`
                                : ''}
                            </span>
                            <span className="px-1.5 py-0.2 rounded-full bg-amber-200/80 text-amber-950 text-[10px] font-bold">
                              {item.editHistory.length > 0 ? `${item.editHistory.length}x` : '1x'} &bull; Riwayat
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Right Actions */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 justify-end pt-2 border-t border-slate-100 dark:border-slate-800 md:border-0 md:pt-0">
                      {renderDocumentActions(item, false)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Bottom Pagination Control (identik dengan List Antrean) */}
            <div className="p-3 bg-slate-50/70 dark:bg-slate-900/80 border-t border-slate-200/90 dark:border-slate-800">
              <PaginationNavigator
                currentPage={safeCurrentPage}
                totalPages={totalPages}
                totalItems={filteredList.length}
                pageSize={pageSize}
                onPageChange={(p) => setCurrentPage(p)}
              />
            </div>
          </div>
        )}
      </div>

      {/* ================= MODAL PREVIEW RFO ================= */}
      {selectedRFO && (
        <div className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="print-modal-container relative bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[96vh] sm:max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            {/* Modal Header */}
            <div className="no-print px-3.5 py-2.5 sm:px-5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-white shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                  RFO Preview
                </span>
                <span className="font-mono text-xs sm:text-sm text-slate-900 font-bold truncate">
                  {selectedRFO.ticketNo || selectedRFO.id}
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  onClick={() => window.print()}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-xs text-slate-700 border border-slate-200 font-medium shadow-xs flex items-center gap-1.5 cursor-pointer"
                  title="Cetak Dokumen"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Cetak</span>
                </button>
                <button
                  onClick={() => {
                    const item = unifiedItems.find((u) => u.id === selectedRFO.id && u.type === 'rfo');
                    if (item) setEmailTargetItem(item);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-xs text-sky-700 border border-sky-200 font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Kirim Dokumen via Email Gateway"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Kirim Email</span>
                </button>
                <button
                  onClick={() => {
                    const item = unifiedItems.find((u) => u.id === selectedRFO.id && u.type === 'rfo');
                    if (item) handleDownloadPDF(item);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs text-white font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Unduh PDF Resmi"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Ekspor PDF</span>
                  <span className="sm:hidden font-semibold">PDF</span>
                </button>
                <button
                  onClick={() => setSelectedRFO(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer ml-0.5 sm:ml-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Subheader: Metadata Waktu Pembuatan, Pembuat & Riwayat Edit */}
            <div className="no-print px-3.5 py-2 sm:px-5 sm:py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-x-4 sm:gap-x-5 gap-y-1 text-[11px] sm:text-xs text-slate-600 shrink-0">
              <span className="flex items-center gap-1.5 text-blue-700 font-medium">
                <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>Waktu: <strong className="text-slate-900 font-semibold">{formatCreationTimestamp(selectedRFO.createdAt)}</strong></span>
              </span>
              <span className="text-slate-300 hidden sm:inline">•</span>
              <span className="flex items-center gap-1.5 text-slate-600">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Oleh: <strong className="text-slate-900 font-semibold">{selectedRFO.createdByName || 'Staff NOC'}</strong> {selectedRFO.createdByRole ? `(${selectedRFO.createdByRole})` : ''}</span>
              </span>
              {((selectedRFO.editHistory && selectedRFO.editHistory.length > 0) || selectedRFO.lastEditedByName) && (
                <>
                  <span className="text-slate-300 hidden sm:inline">•</span>
                  <button
                    type="button"
                    onClick={() => setEditHistoryModalTarget({ id: selectedRFO.id, type: 'rfo' })}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-medium cursor-pointer transition-colors"
                  >
                    <History className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      Terakhir diedit: <strong>{selectedRFO.lastEditedByName || selectedRFO.editHistory?.[0]?.editedByName || '-'}</strong>
                      {' '}({formatCreationTimestamp(selectedRFO.lastEditedAt || selectedRFO.editHistory?.[0]?.editedAt || selectedRFO.updatedAt)})
                    </span>
                    <span className="font-bold text-amber-900">
                      Lihat Riwayat ({selectedRFO.editHistory?.length || 1})
                    </span>
                  </button>
                </>
              )}
            </div>

            {/* Modal Body: A4 Paper Document */}
            <div className="print-modal-body p-2 sm:p-4 lg:p-8 overflow-auto bg-slate-100/70 flex justify-start sm:justify-center">
              <div id="history-rfo-preview-modal-doc" className="print-modal-doc-wrapper w-full max-w-[210mm] min-w-[210mm] sm:min-w-0 shadow-lg shadow-slate-300/60 rounded-sm">
                <RFOPaperDocument
                  rfo={selectedRFO}
                  template={template}
                  id="rfo-paper-doc"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL PREVIEW SURAT TUGAS ================= */}
      {selectedSuratTugas && (
        <div className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="print-modal-container relative bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[96vh] sm:max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            {/* Modal Header */}
            <div className="no-print px-3.5 py-2.5 sm:px-5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-white shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                  Surat Tugas
                </span>
                <span className="font-mono text-xs sm:text-sm text-slate-900 font-bold truncate">
                  {selectedSuratTugas.letterNumber}
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  onClick={() => window.print()}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-xs text-slate-700 border border-slate-200 font-medium shadow-xs flex items-center gap-1.5 cursor-pointer"
                  title="Cetak Dokumen"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Cetak</span>
                </button>
                <button
                  onClick={() => {
                    const item = unifiedItems.find((u) => u.id === selectedSuratTugas.id && u.type === 'surat-tugas');
                    if (item) setEmailTargetItem(item);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-xs text-sky-700 border border-sky-200 font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Kirim Dokumen via Email Gateway"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Kirim Email</span>
                </button>
                <button
                  onClick={() => {
                    const item = unifiedItems.find((u) => u.id === selectedSuratTugas.id && u.type === 'surat-tugas');
                    if (item) handleDownloadPDF(item);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs text-white font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Unduh PDF Resmi"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Ekspor PDF</span>
                  <span className="sm:hidden font-semibold">PDF</span>
                </button>
                <button
                  onClick={() => setSelectedSuratTugas(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer ml-0.5 sm:ml-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Subheader: Metadata Waktu Pembuatan, Pembuat & Riwayat Edit */}
            <div className="no-print px-3.5 py-2 sm:px-5 sm:py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-x-4 sm:gap-x-5 gap-y-1 text-[11px] sm:text-xs text-slate-600 shrink-0">
              <span className="flex items-center gap-1.5 text-blue-700 font-medium">
                <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>Waktu: <strong className="text-slate-900 font-semibold">{formatCreationTimestamp(selectedSuratTugas.createdAt)}</strong></span>
              </span>
              <span className="text-slate-300 hidden sm:inline">•</span>
              <span className="flex items-center gap-1.5 text-slate-600">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Oleh: <strong className="text-slate-900 font-semibold">{selectedSuratTugas.createdByName || 'Staff NOC'}</strong> {selectedSuratTugas.createdByRole ? `(${selectedSuratTugas.createdByRole})` : ''}</span>
              </span>
              {((selectedSuratTugas.editHistory && selectedSuratTugas.editHistory.length > 0) || selectedSuratTugas.lastEditedByName) && (
                <>
                  <span className="text-slate-300 hidden sm:inline">•</span>
                  <button
                    type="button"
                    onClick={() => setEditHistoryModalTarget({ id: selectedSuratTugas.id, type: 'surat-tugas' })}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-medium cursor-pointer transition-colors"
                  >
                    <History className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      Terakhir diedit: <strong>{selectedSuratTugas.lastEditedByName || selectedSuratTugas.editHistory?.[0]?.editedByName || '-'}</strong>
                      {' '}({formatCreationTimestamp(selectedSuratTugas.lastEditedAt || selectedSuratTugas.editHistory?.[0]?.editedAt || selectedSuratTugas.updatedAt)})
                    </span>
                    <span className="font-bold text-amber-900">
                      Lihat Riwayat ({selectedSuratTugas.editHistory?.length || 1})
                    </span>
                  </button>
                </>
              )}
            </div>

            {/* Modal Body: A4 Paper Document */}
            <div className="print-modal-body p-2 sm:p-4 lg:p-8 overflow-auto bg-slate-100/70 flex justify-start sm:justify-center">
              <div id="history-surat-tugas-modal-doc" className="print-modal-doc-wrapper w-full max-w-[210mm] min-w-[210mm] sm:min-w-0 shadow-lg shadow-slate-300/60 rounded-sm">
                <SuratTugasPaperDocument
                  doc={selectedSuratTugas}
                  template={suratTugasTemplate}
                  id="surat-tugas-paper-doc"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL PREVIEW BERITA ACARA ================= */}
      {selectedBeritaAcara && (
        <div className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="print-modal-container relative bg-white border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[96vh] sm:max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            {/* Modal Header */}
            <div className="no-print px-3.5 py-2.5 sm:px-5 sm:py-4 border-b border-slate-200 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 bg-white shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                  Berita Acara
                </span>
                <span className="font-mono text-xs sm:text-sm text-slate-900 font-bold truncate">
                  {selectedBeritaAcara.letterNumber}
                </span>
              </div>

              {/* Multi-page tabs */}
              <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-lg p-0.5 sm:p-1 text-[11px] sm:text-xs overflow-x-auto no-scrollbar order-3 sm:order-2 w-full sm:w-auto justify-center">
                <button
                  onClick={() => setBaModalPageTab('all')}
                  className={`px-2 sm:px-2.5 py-1 rounded cursor-pointer font-medium whitespace-nowrap ${
                    baModalPageTab === 'all'
                      ? 'bg-blue-600 text-white font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua
                </button>
                <button
                  onClick={() => setBaModalPageTab(1)}
                  className={`px-2 sm:px-2.5 py-1 rounded cursor-pointer font-medium whitespace-nowrap ${
                    baModalPageTab === 1
                      ? 'bg-blue-600 text-white font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Hal 1: Utama
                </button>
                {selectedBeritaAcara.attachments && selectedBeritaAcara.attachments.length > 0 && (
                  <button
                    onClick={() => setBaModalPageTab(2)}
                    className={`px-2 sm:px-2.5 py-1 rounded cursor-pointer font-medium whitespace-nowrap ${
                      baModalPageTab === 2
                        ? 'bg-blue-600 text-white font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Lampiran
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 order-2 sm:order-3">
                <button
                  onClick={() => {
                    setBaModalPageTab('all');
                    setTimeout(() => window.print(), 100);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-xs text-slate-700 border border-slate-200 font-medium shadow-xs flex items-center gap-1.5 cursor-pointer"
                  title="Cetak Dokumen"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Cetak</span>
                </button>
                <button
                  onClick={() => {
                    const item = unifiedItems.find((u) => u.id === selectedBeritaAcara.id && u.type === 'berita-acara');
                    if (item) setEmailTargetItem(item);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-xs text-sky-700 border border-sky-200 font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Kirim Dokumen via Email Gateway"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Kirim Email</span>
                </button>
                <button
                  onClick={() => {
                    const item = unifiedItems.find((u) => u.id === selectedBeritaAcara.id && u.type === 'berita-acara');
                    if (item) handleDownloadPDF(item);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs text-white font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Unduh PDF Resmi"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Ekspor PDF</span>
                  <span className="sm:hidden font-semibold">PDF</span>
                </button>
                <button
                  onClick={() => setSelectedBeritaAcara(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer ml-0.5 sm:ml-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Subheader: Metadata Waktu Pembuatan, Pembuat & Riwayat Edit */}
            <div className="no-print px-3.5 py-2 sm:px-5 sm:py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-x-4 sm:gap-x-5 gap-y-1 text-[11px] sm:text-xs text-slate-600 shrink-0">
              <span className="flex items-center gap-1.5 text-blue-700 font-medium">
                <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>Waktu: <strong className="text-slate-900 font-semibold">{formatCreationTimestamp(selectedBeritaAcara.createdAt)}</strong></span>
              </span>
              <span className="text-slate-300 hidden sm:inline">•</span>
              <span className="flex items-center gap-1.5 text-slate-600">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Oleh: <strong className="text-slate-900 font-semibold">{selectedBeritaAcara.createdByName || 'Staff NOC'}</strong> {selectedBeritaAcara.createdByRole ? `(${selectedBeritaAcara.createdByRole})` : ''}</span>
              </span>
              {((selectedBeritaAcara.editHistory && selectedBeritaAcara.editHistory.length > 0) || selectedBeritaAcara.lastEditedByName) && (
                <>
                  <span className="text-slate-300 hidden sm:inline">•</span>
                  <button
                    type="button"
                    onClick={() => setEditHistoryModalTarget({ id: selectedBeritaAcara.id, type: 'berita-acara' })}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-medium cursor-pointer transition-colors"
                  >
                    <History className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      Terakhir diedit: <strong>{selectedBeritaAcara.lastEditedByName || selectedBeritaAcara.editHistory?.[0]?.editedByName || '-'}</strong>
                      {' '}({formatCreationTimestamp(selectedBeritaAcara.lastEditedAt || selectedBeritaAcara.editHistory?.[0]?.editedAt || selectedBeritaAcara.updatedAt)})
                    </span>
                    <span className="font-bold text-amber-900">
                      Lihat Riwayat ({selectedBeritaAcara.editHistory?.length || 1})
                    </span>
                  </button>
                </>
              )}
            </div>

            {/* Modal Body: A4 Paper Document */}
            <div className="print-modal-body p-2 sm:p-4 lg:p-8 overflow-auto bg-slate-100/70 flex justify-start sm:justify-center">
              <div id="history-berita-acara-modal-doc" className="print-modal-doc-wrapper w-full max-w-[210mm] min-w-[210mm] sm:min-w-0 shadow-lg shadow-slate-300/60 rounded-sm">
                <BeritaAcaraPaperDocument
                  doc={selectedBeritaAcara}
                  template={beritaAcaraTemplate || template}
                  id="berita-acara-paper-doc"
                  previewPageFilter={baModalPageTab}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL PREVIEW PERMIT BARANG ================= */}
      {selectedPermitBarang && (
        <div className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="print-modal-container relative bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[96vh] sm:max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            {/* Modal Header */}
            <div className="no-print px-3.5 py-2.5 sm:px-5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-white shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200 shrink-0">
                  Permit Barang
                </span>
                <span className="font-mono text-xs sm:text-sm text-slate-900 font-bold truncate">
                  {selectedPermitBarang.subject}
                </span>
              </div>

              {/* Page Tabs for Multi-Page Permit Barang */}
              {isPermitBarangMultiPage(selectedPermitBarang) && (
                <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-lg p-0.5 ml-1 sm:ml-2">
                  <button
                    type="button"
                    onClick={() => setPmModalPageTab('all')}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                      pmModalPageTab === 'all'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Semua
                  </button>
                  <button
                    type="button"
                    onClick={() => setPmModalPageTab(1)}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                      pmModalPageTab === 1
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Hal 1
                  </button>
                  <button
                    type="button"
                    onClick={() => setPmModalPageTab(2)}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                      pmModalPageTab === 2
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Hal 2
                  </button>
                </div>
              )}

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  onClick={() => {
                    setPmModalPageTab('all');
                    setTimeout(() => window.print(), 100);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-xs text-slate-700 border border-slate-200 font-medium shadow-xs flex items-center gap-1.5 cursor-pointer"
                  title="Cetak Dokumen"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Cetak</span>
                </button>
                <button
                  onClick={() => {
                    const item = unifiedItems.find((u) => u.id === selectedPermitBarang.id && u.type === 'permit-barang');
                    if (item) setEmailTargetItem(item);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-xs text-sky-700 border border-sky-200 font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Kirim Dokumen via Email Gateway"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Kirim Email</span>
                </button>
                <button
                  onClick={() => {
                    const item = unifiedItems.find((u) => u.id === selectedPermitBarang.id && u.type === 'permit-barang');
                    if (item) handleDownloadPDF(item);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs text-white font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Unduh PDF Resmi"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Ekspor PDF</span>
                  <span className="sm:hidden font-semibold">PDF</span>
                </button>
                <button
                  onClick={() => setSelectedPermitBarang(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer ml-0.5 sm:ml-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Subheader: Metadata Waktu Pembuatan, Pembuat & Riwayat Edit */}
            <div className="no-print px-3.5 py-2 sm:px-5 sm:py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-x-4 sm:gap-x-5 gap-y-1 text-[11px] sm:text-xs text-slate-600 shrink-0">
              <span className="flex items-center gap-1.5 text-blue-700 font-medium">
                <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>Waktu: <strong className="text-slate-900 font-semibold">{formatCreationTimestamp(selectedPermitBarang.createdAt)}</strong></span>
              </span>
              <span className="text-slate-300 hidden sm:inline">•</span>
              <span className="flex items-center gap-1.5 text-slate-600">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Oleh: <strong className="text-slate-900 font-semibold">{selectedPermitBarang.createdByName || 'Staff NOC'}</strong> {selectedPermitBarang.createdByRole ? `(${selectedPermitBarang.createdByRole})` : ''}</span>
              </span>
              {((selectedPermitBarang.editHistory && selectedPermitBarang.editHistory.length > 0) || selectedPermitBarang.lastEditedByName) && (
                <>
                  <span className="text-slate-300 hidden sm:inline">•</span>
                  <button
                    type="button"
                    onClick={() => setEditHistoryModalTarget({ id: selectedPermitBarang.id, type: 'permit-barang' })}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-medium cursor-pointer transition-colors"
                  >
                    <History className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      Terakhir diedit: <strong>{selectedPermitBarang.lastEditedByName || selectedPermitBarang.editHistory?.[0]?.editedByName || '-'}</strong>
                      {' '}({formatCreationTimestamp(selectedPermitBarang.lastEditedAt || selectedPermitBarang.editHistory?.[0]?.editedAt || selectedPermitBarang.updatedAt)})
                    </span>
                    <span className="font-bold text-amber-900">
                      Lihat Riwayat ({selectedPermitBarang.editHistory?.length || 1})
                    </span>
                  </button>
                </>
              )}
            </div>

            {/* Modal Body: A4 Paper Document */}
            <div className="print-modal-body p-2 sm:p-4 lg:p-8 overflow-auto bg-slate-100/70 flex justify-start sm:justify-center">
              <div id="history-permit-barang-modal-doc" className="print-modal-doc-wrapper w-full max-w-[210mm] min-w-[210mm] sm:min-w-0 shadow-lg shadow-slate-300/60 rounded-sm">
                <PermitBarangPaperDocument
                  doc={selectedPermitBarang}
                  template={permitBarangTemplate}
                  id="permit-barang-paper-doc"
                  previewPageFilter={pmModalPageTab}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL PREVIEW BANK PAYMENT VOUCHER ================= */}
      {selectedBankPaymentVoucher && (
        <div className="print-modal fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 lg:p-6 bg-slate-900/80 backdrop-blur-xs overflow-y-auto">
          <div className="print-modal-container relative bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[96vh] sm:max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            {/* Modal Header */}
            <div className="no-print px-3.5 py-2.5 sm:px-5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-white shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                  Payment Voucher
                </span>
                <span className="font-mono text-xs sm:text-sm text-slate-900 font-bold truncate">
                  {selectedBankPaymentVoucher.voucherNumber}
                </span>
                <span className="text-slate-400 hidden sm:inline">•</span>
                <span className="text-xs text-slate-700 font-semibold truncate hidden sm:inline">
                  {selectedBankPaymentVoucher.payTo}
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  onClick={() => setTimeout(() => window.print(), 100)}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-xs text-slate-700 border border-slate-200 font-medium shadow-xs flex items-center gap-1.5 cursor-pointer"
                  title="Cetak Voucher"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Cetak</span>
                </button>
                <button
                  onClick={() => {
                    const item = unifiedItems.find((u) => u.id === selectedBankPaymentVoucher.id && u.type === 'bank-voucher');
                    if (item) setEmailTargetItem(item);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-xs text-sky-700 border border-sky-200 font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Kirim Dokumen via Email Gateway"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Kirim Email</span>
                </button>
                <button
                  onClick={async () => {
                    try {
                      addToast('info', 'Membuat Excel...', 'Sedang memproses berkas Excel...');
                      await downloadBankPaymentVoucherExcel(selectedBankPaymentVoucher);
                      const filename = generateBankPaymentVoucherFileName(selectedBankPaymentVoucher, 'xlsx');
                      addToast('success', 'Excel Terunduh', `${filename} berhasil diunduh.`);
                    } catch {
                      addToast('error', 'Gagal', 'Terjadi kesalahan saat memproses Excel.');
                    }
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs text-white font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Unduh Excel (.xlsx) Template Asli"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Ekspor Excel</span>
                  <span className="sm:hidden font-semibold">Excel</span>
                </button>
                <button
                  onClick={() => setSelectedBankPaymentVoucher(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer ml-0.5 sm:ml-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Subheader: Metadata Waktu Pembuatan, Riwayat Edit & Total */}
            <div className="no-print px-3.5 py-2 sm:px-5 sm:py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] sm:text-xs text-slate-600 shrink-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="flex items-center gap-1.5 text-indigo-700 font-medium">
                  <Clock className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>Dibuat: <strong className="text-slate-900 font-semibold">{formatCreationTimestamp(selectedBankPaymentVoucher.createdAt)}</strong></span>
                </span>
                <span className="text-slate-300 hidden sm:inline">•</span>
                <span className="flex items-center gap-1.5 text-slate-600">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Disiapkan: <strong className="text-slate-900 font-semibold">{selectedBankPaymentVoucher.preparedByName || selectedBankPaymentVoucher.payTo}</strong></span>
                </span>
                {((selectedBankPaymentVoucher.editHistory && selectedBankPaymentVoucher.editHistory.length > 0) || selectedBankPaymentVoucher.lastEditedByName) && (
                  <>
                    <span className="text-slate-300 hidden sm:inline">•</span>
                    <button
                      type="button"
                      onClick={() => setEditHistoryModalTarget({ id: selectedBankPaymentVoucher.id, type: 'bank-voucher' })}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-medium cursor-pointer transition-colors"
                    >
                      <History className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>
                        Terakhir diedit: <strong>{selectedBankPaymentVoucher.lastEditedByName || selectedBankPaymentVoucher.editHistory?.[0]?.editedByName || '-'}</strong>
                        {' '}({formatCreationTimestamp(selectedBankPaymentVoucher.lastEditedAt || selectedBankPaymentVoucher.editHistory?.[0]?.editedAt || selectedBankPaymentVoucher.updatedAt)})
                      </span>
                      <span className="font-bold text-amber-900">
                        Lihat Riwayat ({selectedBankPaymentVoucher.editHistory?.length || 1})
                      </span>
                    </button>
                  </>
                )}
              </div>
              <div className="font-mono font-bold text-indigo-900">
                Total: {formatRupiahFull(selectedBankPaymentVoucher.totalAmount)}
              </div>
            </div>

            {/* Modal Body: A4 Paper Document */}
            <div className="print-modal-body p-2 sm:p-4 lg:p-8 overflow-auto bg-slate-100/70 flex justify-start sm:justify-center">
              <div id="history-bpv-modal-doc" className="print-modal-doc-wrapper w-full max-w-[210mm] min-w-[210mm] sm:min-w-0 shadow-lg shadow-slate-300/60 rounded-sm">
                <BankPaymentVoucherPaperDocument
                  doc={selectedBankPaymentVoucher}
                  id="bank-payment-voucher-paper-doc"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL PREVIEW KAS FINANCE (CASH) ================= */}
      {selectedKasFinance && (
        <div className="print-modal fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 lg:p-6 bg-slate-900/80 backdrop-blur-xs overflow-y-auto">
          <div className="print-modal-container relative bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[96vh] sm:max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            {/* Modal Header */}
            <div className="no-print px-3.5 py-2.5 sm:px-5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-white shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-bold bg-teal-50 text-teal-700 border border-teal-200 shrink-0">
                  Kas Finance
                </span>
                <span className="font-mono text-xs sm:text-sm text-slate-900 font-bold truncate">
                  {selectedKasFinance.voucherNumber}
                </span>
                <span className="text-slate-400 hidden sm:inline">•</span>
                <span className="text-xs text-slate-700 font-semibold truncate hidden sm:inline">
                  {selectedKasFinance.payTo}
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  onClick={() => setTimeout(() => window.print(), 100)}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-xs text-slate-700 border border-slate-200 font-medium shadow-xs flex items-center gap-1.5 cursor-pointer"
                  title="Cetak Pengeluaran Kas"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Cetak</span>
                </button>
                <button
                  onClick={() => {
                    const item = unifiedItems.find((u) => u.id === selectedKasFinance.id && u.type === 'kas-finance');
                    if (item) handleDownloadPDF(item);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-xs text-rose-700 border border-rose-200 font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Unduh PDF"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">PDF</span>
                </button>
                <button
                  onClick={() => {
                    const item = unifiedItems.find((u) => u.id === selectedKasFinance.id && u.type === 'kas-finance');
                    if (item) setEmailTargetItem(item);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-xs text-sky-700 border border-sky-200 font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Kirim Dokumen via Email Gateway"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Kirim Email</span>
                </button>
                <button
                  onClick={async () => {
                    try {
                      addToast('info', 'Membuat Excel...', 'Sedang memproses berkas Excel...');
                      await downloadKasFinanceExcel(selectedKasFinance);
                      const filename = generateKasFinanceFileName(selectedKasFinance, 'xlsx');
                      addToast('success', 'Excel Terunduh', `${filename} berhasil diunduh.`);
                    } catch {
                      addToast('error', 'Gagal', 'Terjadi kesalahan saat memproses Excel.');
                    }
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs text-white font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Unduh Excel (.xlsx) Pengeluaran Kas"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Ekspor Excel</span>
                  <span className="sm:hidden font-semibold">Excel</span>
                </button>
                <button
                  onClick={() => setSelectedKasFinance(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer ml-0.5 sm:ml-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Subheader */}
            <div className="no-print px-3.5 py-2 sm:px-5 sm:py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] sm:text-xs text-slate-600 shrink-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="flex items-center gap-1.5 text-teal-700 font-medium">
                  <Clock className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  <span>Dibuat: <strong className="text-slate-900 font-semibold">{formatCreationTimestamp(selectedKasFinance.createdAt)}</strong></span>
                </span>
                <span className="text-slate-300 hidden sm:inline">•</span>
                <span className="flex items-center gap-1.5 text-slate-600">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Disiapkan: <strong className="text-slate-900 font-semibold">{selectedKasFinance.preparedByName || selectedKasFinance.payTo}</strong></span>
                </span>
                {((selectedKasFinance.editHistory && selectedKasFinance.editHistory.length > 0) || selectedKasFinance.lastEditedByName) && (
                  <>
                    <span className="text-slate-300 hidden sm:inline">•</span>
                    <button
                      type="button"
                      onClick={() => setEditHistoryModalTarget({ id: selectedKasFinance.id, type: 'kas-finance' })}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-medium cursor-pointer transition-colors"
                    >
                      <History className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>
                        Terakhir diedit: <strong>{selectedKasFinance.lastEditedByName || selectedKasFinance.editHistory?.[0]?.editedByName || '-'}</strong>
                        {' '}({formatCreationTimestamp(selectedKasFinance.lastEditedAt || selectedKasFinance.editHistory?.[0]?.editedAt || selectedKasFinance.updatedAt)})
                      </span>
                      <span className="font-bold text-amber-900">
                        Lihat Riwayat ({selectedKasFinance.editHistory?.length || 1})
                      </span>
                    </button>
                  </>
                )}
              </div>
              <div className="font-mono font-bold text-teal-900">
                Total: {formatRupiahFull(selectedKasFinance.totalAmount)}
              </div>
            </div>

            {/* Modal Body: A4 Paper Document */}
            <div className="print-modal-body p-2 sm:p-4 lg:p-8 overflow-auto bg-slate-100/70 flex justify-start sm:justify-center">
              <div id="history-kas-modal-doc" className="print-modal-doc-wrapper w-full max-w-[210mm] min-w-[210mm] sm:min-w-0 shadow-lg shadow-slate-300/60 rounded-sm">
                <KasFinancePaperDocument
                  doc={selectedKasFinance}
                  id="kas-finance-paper-doc"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL PREVIEW SURAT PERINTAH LEMBUR (SPL) ================= */}
      {selectedSuratLembur && (
        <div className="print-modal fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 lg:p-6 bg-slate-900/80 backdrop-blur-xs overflow-y-auto">
          <div className="print-modal-container relative bg-white border border-slate-200 rounded-2xl w-full max-w-6xl max-h-[96vh] sm:max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            <div className="no-print px-3.5 py-2.5 sm:px-5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-white shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-bold bg-amber-50 text-amber-800 border border-amber-300 shrink-0">
                  Surat Perintah Lembur
                </span>
                <span className="font-mono text-xs sm:text-sm text-slate-900 font-bold truncate">
                  {selectedSuratLembur.letterNumber || selectedSuratLembur.id}
                </span>
                <span className="text-slate-400 hidden sm:inline">•</span>
                <span className="text-xs text-slate-700 font-semibold truncate hidden sm:inline">
                  {selectedSuratLembur.lemburLokasi}
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  onClick={() => setTimeout(() => window.print(), 100)}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-xs text-slate-700 border border-slate-200 font-medium shadow-xs flex items-center gap-1.5 cursor-pointer"
                  title="Cetak SPL"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Cetak</span>
                </button>
                <button
                  onClick={() => {
                    const item = unifiedItems.find(
                      (u) => u.id === selectedSuratLembur.id && u.type === 'surat-lembur'
                    );
                    if (item) handleDownloadPDF(item);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-xs text-rose-700 border border-rose-200 font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Unduh PDF (A4 Landscape)"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">PDF</span>
                </button>
                <button
                  onClick={() => {
                    const item = unifiedItems.find(
                      (u) => u.id === selectedSuratLembur.id && u.type === 'surat-lembur'
                    );
                    if (item) setEmailTargetItem(item);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-xs text-sky-700 border border-sky-200 font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Kirim Dokumen via Email Gateway"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Kirim Email</span>
                </button>
                <button
                  onClick={async () => {
                    try {
                      addToast('info', 'Membuat Excel...', 'Sedang memproses Excel SPL...');
                      await downloadSuratPerintahLemburExcel(selectedSuratLembur);
                      const filename = generateSuratPerintahLemburFileName(
                        selectedSuratLembur,
                        'xlsx'
                      );
                      addToast('success', 'Excel Terunduh', `${filename} siap dibuka.`);
                    } catch {
                      addToast('error', 'Gagal', 'Terjadi kesalahan saat mengekspor Excel.');
                    }
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs text-white font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Unduh Excel (.xlsx) SPL"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Ekspor Excel</span>
                  <span className="sm:hidden font-semibold">Excel</span>
                </button>
                <button
                  onClick={() => setSelectedSuratLembur(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer ml-0.5 sm:ml-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="no-print px-3.5 py-2 sm:px-5 sm:py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] sm:text-xs text-slate-600 shrink-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="flex items-center gap-1.5 text-amber-800 font-medium">
                  <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>
                    Dibuat:{' '}
                    <strong className="text-slate-900 font-semibold">
                      {formatCreationTimestamp(selectedSuratLembur.createdAt)}
                    </strong>
                  </span>
                </span>
                <span className="text-slate-300 hidden sm:inline">•</span>
                <span className="flex items-center gap-1.5 text-slate-600">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>
                    Dibuat oleh:{' '}
                    <strong className="text-slate-900 font-semibold">
                      {selectedSuratLembur.dibuatOlehName || '-'}
                    </strong>
                  </span>
                </span>
                {((selectedSuratLembur.editHistory &&
                  selectedSuratLembur.editHistory.length > 0) ||
                  selectedSuratLembur.lastEditedByName) && (
                  <>
                    <span className="text-slate-300 hidden sm:inline">•</span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditHistoryModalTarget({
                          id: selectedSuratLembur.id,
                          type: 'surat-lembur',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-medium cursor-pointer transition-colors"
                    >
                      <History className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>
                        Terakhir diedit:{' '}
                        <strong>
                          {selectedSuratLembur.lastEditedByName ||
                            selectedSuratLembur.editHistory?.[0]?.editedByName ||
                            '-'}
                        </strong>{' '}
                        (
                        {formatCreationTimestamp(
                          selectedSuratLembur.lastEditedAt ||
                            selectedSuratLembur.editHistory?.[0]?.editedAt ||
                            selectedSuratLembur.updatedAt
                        )}
                        )
                      </span>
                    </button>
                  </>
                )}
              </div>
              <div className="font-mono font-bold text-amber-900">
                {selectedSuratLembur.items?.length || 0} Karyawan
              </div>
            </div>

            <div className="print-modal-body p-2 sm:p-4 lg:p-6 overflow-auto bg-slate-100/70 flex justify-start lg:justify-center">
              <div
                id="history-spl-modal-doc"
                className="print-modal-doc-wrapper w-[1123px] min-w-[1123px] shadow-lg shadow-slate-300/60 rounded-sm"
              >
                <SuratPerintahLemburPaperDocument
                  doc={selectedSuratLembur}
                  logoUrl={template?.logoUrl}
                  id="surat-perintah-lembur-paper-doc"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= EDIT HISTORY TIMELINE MODAL ================= */}
      {activeEditHistoryItem && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-white shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
                  <History className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    Riwayat Edit Dokumen
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                    {renderTypeBadge(activeEditHistoryItem.type)}
                    <span className="font-mono font-bold text-slate-800">
                      {activeEditHistoryItem.number}
                    </span>
                    <span className="text-slate-300">&bull;</span>
                    <span>Total {activeEditHistoryItem.editHistory.length}x edit</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditHistoryModalTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                aria-label="Tutup riwayat edit"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Timeline Body */}
            <div className="p-5 overflow-y-auto space-y-3 bg-slate-50/70 flex-1">
              {activeEditHistoryItem.editHistory.length === 0 ? (
                <div className="p-4 rounded-xl bg-white border border-slate-200 text-xs text-slate-600">
                  Terakhir diperbarui oleh{' '}
                  <strong>{activeEditHistoryItem.lastEditedByName || '-'}</strong>{' '}
                  pada{' '}
                  <strong>
                    {formatCreationTimestamp(
                      activeEditHistoryItem.lastEditedAt || activeEditHistoryItem.updatedAt
                    )}
                  </strong>.
                </div>
              ) : (
                activeEditHistoryItem.editHistory.map((entry, idx) => {
                  const editNum = activeEditHistoryItem.editHistory.length - idx;
                  return (
                    <div
                      key={`${entry.editedAt}-${idx}`}
                      className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                            Edit #{editNum}
                          </span>
                          {idx === 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                              Terbaru
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                          <Clock className="w-3 h-3 text-blue-600 shrink-0" />
                          {formatCreationTimestamp(entry.editedAt)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-800">
                        <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <strong className="font-bold text-slate-900">{entry.editedByName}</strong>
                        {entry.editedByUsername && (
                          <span className="text-[11px] font-mono text-slate-500">
                            @{entry.editedByUsername}
                          </span>
                        )}
                        {entry.editedByRole && (
                          <span className="px-2 py-0.2 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                            {entry.editedByRole}
                          </span>
                        )}
                      </div>

                      {entry.summary && (
                        <p className="text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200/80">
                          {entry.summary}
                        </p>
                      )}
                    </div>
                  );
                })
              )}

              {/* Original Creation Entry */}
              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                    Dokumen Pertama Kali Dibuat
                  </span>
                  <span className="text-[11px] font-medium text-emerald-800 flex items-center gap-1">
                    <Clock className="w-3 h-3 shrink-0" />
                    {formatCreationTimestamp(activeEditHistoryItem.createdAt)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-emerald-950">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <strong className="font-bold">{activeEditHistoryItem.creator || 'Staff NOC'}</strong>
                  {activeEditHistoryItem.creatorRole && (
                    <span className="px-2 py-0.2 rounded-full text-[10px] font-semibold bg-white text-emerald-800 border border-emerald-200">
                      {activeEditHistoryItem.creatorRole}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 flex justify-end bg-white shrink-0">
              <button
                type="button"
                onClick={() => setEditHistoryModalTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer transition"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= DELETE CONFIRMATION MODAL ================= */}
      {deleteConfirmItem && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-10 h-10 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center">
                <Trash2 className="w-5 h-5 text-rose-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Konfirmasi Hapus</h3>
                <p className="text-xs text-slate-500">Tindakan ini tidak dapat dibatalkan</p>
              </div>
            </div>

            <p className="text-xs text-slate-700 leading-relaxed">
              Apakah Anda yakin ingin menghapus arsip{' '}
              <strong className="text-slate-900 uppercase font-bold">{deleteConfirmItem.type}</strong> dengan nomor{' '}
              <code className="text-blue-700 font-mono font-bold bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                {deleteConfirmItem.number}
              </code>
              ? Dokumen ini akan dihapus secara permanen dari penyimpanan.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                onClick={() => setDeleteConfirmItem(null)}
                className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 border border-slate-300 shadow-xs transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={handleDeleteConfirm}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-semibold text-white shadow-xs transition-colors cursor-pointer"
              >
                Ya, Hapus Permanen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offscreen background rendering container for direct PDF download & Email attachment */}
      {(() => {
        const offscreenDoc = emailTargetItem || exportingItem;
        if (!offscreenDoc) return null;
        return (
          <div
            id="pdf-direct-export-hidden-container"
            aria-hidden="true"
            className="no-print"
            style={{
              position: 'fixed',
              left: '-14000px',
              top: 0,
              width: offscreenDoc.type === 'surat-lembur' ? '1123px' : '794px',
              opacity: 0,
              pointerEvents: 'none',
              zIndex: -1,
            }}
          >
            {offscreenDoc.type === 'rfo' && offscreenDoc.rawRFO && (
              <div id="direct-export-rfo-doc" className="w-[794px]">
                <RFOPaperDocument
                  rfo={offscreenDoc.rawRFO}
                  template={template}
                  id="direct-export-rfo-paper"
                />
              </div>
            )}

            {offscreenDoc.type === 'surat-tugas' && offscreenDoc.rawSuratTugas && (
              <div id="direct-export-st-doc" className="w-[794px]">
                <SuratTugasPaperDocument
                  doc={offscreenDoc.rawSuratTugas}
                  template={suratTugasTemplate}
                  id="direct-export-st-paper"
                />
              </div>
            )}

            {offscreenDoc.type === 'berita-acara' && offscreenDoc.rawBeritaAcara && (
              <div id="direct-export-ba-doc" className="w-[794px] flex flex-col gap-4">
                <BeritaAcaraPaperDocument
                  doc={offscreenDoc.rawBeritaAcara}
                  template={beritaAcaraTemplate}
                  id="direct-export-ba-paper"
                  previewPageFilter="all"
                />
              </div>
            )}

            {offscreenDoc.type === 'permit-barang' && offscreenDoc.rawPermitBarang && (
              <div id="direct-export-pm-doc" className="w-[794px] flex flex-col gap-4">
                <PermitBarangPaperDocument
                  doc={offscreenDoc.rawPermitBarang}
                  template={permitBarangTemplate}
                  id="direct-export-pm-paper"
                  previewPageFilter="all"
                />
              </div>
            )}

            {offscreenDoc.type === 'bank-voucher' && offscreenDoc.rawBankPaymentVoucher && (
              <div id="direct-export-bpv-doc" className="w-[794px]">
                <BankPaymentVoucherPaperDocument
                  doc={offscreenDoc.rawBankPaymentVoucher}
                  id="direct-export-bpv-paper"
                />
              </div>
            )}

            {offscreenDoc.type === 'kas-finance' && offscreenDoc.rawKasFinance && (
              <div id="direct-export-kas-doc" className="w-[794px]">
                <KasFinancePaperDocument
                  doc={offscreenDoc.rawKasFinance}
                  id="direct-export-kas-paper"
                />
              </div>
            )}

            {offscreenDoc.type === 'surat-lembur' && offscreenDoc.rawSuratLembur && (
              <div id="direct-export-spl-doc" className="w-[1123px]">
                <SuratPerintahLemburPaperDocument
                  doc={offscreenDoc.rawSuratLembur}
                  logoUrl={template?.logoUrl}
                  id="direct-export-spl-paper"
                />
              </div>
            )}
          </div>
        );
      })()}

      {emailDraftInput && (
        <SendDocumentEmailModal
          isOpen={Boolean(emailTargetItem)}
          onClose={() => setEmailTargetItem(null)}
          draftInput={emailDraftInput}
          onGenerateAttachment={handleGenerateEmailAttachment}
          addToast={addToast}
        />
      )}
    </div>
  );
};
