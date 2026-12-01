import {
  DEFAULT_KAS_FINANCE_APPROVALS,
  DEFAULT_KAS_FINANCE_COMPANY,
  type KasFinanceDocument,
  type KasFinanceDraft,
} from '../types/kasFinance';
import { indexedDbStorage } from './indexedDbStorage';

const STORAGE_KEYS = {
  DOCUMENTS: 'jdp_kas_finance_documents_v1',
  DRAFT: 'jdp_kas_finance_active_draft_v1',
};

export const SAMPLE_KAS_FINANCE: KasFinanceDocument = {
  id: 'KAS-20261201-001',
  voucherNumber: 'VO-           /XII/2026',
  voucherPrefix: 'VO-',
  voucherSequence: '',
  voucherDate: '2026-12-01',
  payTo: 'PERMADI PRATAMA',
  totalAmount: 150000,
  inWord: 'Seratus Lima Puluh Ribu Rupiah',
  items: [
    {
      id: 'item-1',
      accNo: '',
      description: 'Pengeluaran Kas Operasional Lapangan / Uang Transportasi',
      accName: '',
      amount: 150000,
    },
  ],
  preparedByName: '',
  approvedByName: DEFAULT_KAS_FINANCE_APPROVALS.approvedByName,
  processedName: DEFAULT_KAS_FINANCE_APPROVALS.processedName,
  recordedByName: DEFAULT_KAS_FINANCE_APPROVALS.recordedByName,
  acknowledgedByName: DEFAULT_KAS_FINANCE_APPROVALS.acknowledgedByName,
  companyName: DEFAULT_KAS_FINANCE_COMPANY.companyName,
  companyAddress: DEFAULT_KAS_FINANCE_COMPANY.companyAddress,
  companyCountry: DEFAULT_KAS_FINANCE_COMPANY.companyCountry,
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
  createdByName: 'Permadi Pratama',
  createdByRole: 'admin',
};

class KasFinanceStorageService {
  async getAllKas(): Promise<KasFinanceDocument[]> {
    try {
      const data = await indexedDbStorage.ensureSharedDocuments<KasFinanceDocument>(
        STORAGE_KEYS.DOCUMENTS as 'jdp_kas_finance_documents_v1',
        [SAMPLE_KAS_FINANCE]
      );
      return [...data].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    } catch (e) {
      console.error('Error fetching Kas Finance list:', e);
      return [];
    }
  }

  async getKasById(id: string): Promise<KasFinanceDocument | null> {
    const list = await this.getAllKas();
    return list.find((item) => item.id === id) || null;
  }

  async saveKas(doc: KasFinanceDocument): Promise<boolean> {
    try {
      const now = new Date().toISOString();
      const docToSave: KasFinanceDocument = {
        ...doc,
        createdAt: doc.createdAt || now,
        updatedAt: now,
      };
      await indexedDbStorage.upsertSharedDocument<KasFinanceDocument>(
        STORAGE_KEYS.DOCUMENTS as 'jdp_kas_finance_documents_v1',
        docToSave
      );
      return true;
    } catch (e) {
      console.error('Error saving Kas Finance document:', e);
      return false;
    }
  }

  async deleteKas(id: string): Promise<boolean> {
    try {
      const res = await indexedDbStorage.deleteSharedDocument<KasFinanceDocument>(
        STORAGE_KEYS.DOCUMENTS as 'jdp_kas_finance_documents_v1',
        id
      );
      return res.deleted;
    } catch (e) {
      console.error('Error deleting Kas Finance document:', e);
      return false;
    }
  }

  async saveDraft(draft: KasFinanceDraft): Promise<void> {
    try {
      await indexedDbStorage.setLocalItem(STORAGE_KEYS.DRAFT, draft);
    } catch (e) {
      console.error('Error saving Kas Finance draft:', e);
    }
  }

  async getDraft(): Promise<KasFinanceDraft | null> {
    try {
      return await indexedDbStorage.getLocalItem<KasFinanceDraft>(STORAGE_KEYS.DRAFT);
    } catch (e) {
      console.error('Error loading Kas Finance draft:', e);
      return null;
    }
  }

  async clearDraft(): Promise<void> {
    try {
      await indexedDbStorage.removeLocalItem(STORAGE_KEYS.DRAFT);
    } catch (e) {
      console.error('Error clearing Kas Finance draft:', e);
    }
  }
}

export const kasFinanceStorage = new KasFinanceStorageService();
