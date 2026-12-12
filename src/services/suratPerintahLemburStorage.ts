import {
  DEFAULT_SPL_SIGNERS,
  type SuratPerintahLemburDocument,
} from '../types/suratPerintahLembur';
import { indexedDbStorage } from './indexedDbStorage';

const STORAGE_KEYS = {
  DOCUMENTS: 'jdp_surat_perintah_lembur_documents_v1',
};

export const SAMPLE_SURAT_PERINTAH_LEMBUR: SuratPerintahLemburDocument = {
  id: 'SPL-20260815-001',
  letterNumber: 'SPL-20260815-001',
  tanggalSpl: '2026-08-15',
  tanggalLembur: '2026-08-15',
  divisi: 'Operasional',
  jenisLembur: 'Kerja/Libur',
  lemburLokasi: 'KANTOR SUKABUMI',
  keterangan: 'LEMBUR GANTI SHIFT PAK NANDAN',
  items: [
    {
      id: 'spl-item-1',
      tanggal: '2026-08-15',
      namaKaryawan: 'Fitra Maulana Fauzi',
      jabatan: 'NOCS',
      uraianTugas: 'Jaga shift malam',
      jamMulai: '22:00',
      jamSelesai: '06:00',
      paraf: '',
    },
  ],
  dibuatOlehName: 'Fitra Maulana Fauzi',
  dibuatOlehJabatan: 'NOCS',
  mengetahui1Name: DEFAULT_SPL_SIGNERS.mengetahui1Name,
  mengetahui1Position: DEFAULT_SPL_SIGNERS.mengetahui1Position,
  mengetahui2Name: DEFAULT_SPL_SIGNERS.mengetahui2Name,
  mengetahui2Position: DEFAULT_SPL_SIGNERS.mengetahui2Position,
  companyName: 'PT JEMBATAN DATA PANGRANGO',
  createdAt: '2026-08-15T10:00:00.000Z',
  updatedAt: '2026-08-15T10:00:00.000Z',
  createdByName: 'Fitra Maulana Fauzi',
  createdByRole: 'noc_engineer',
};

class SuratPerintahLemburStorageService {
  async getAllSpl(): Promise<SuratPerintahLemburDocument[]> {
    try {
      const data = await indexedDbStorage.ensureSharedDocuments<SuratPerintahLemburDocument>(
        STORAGE_KEYS.DOCUMENTS as 'jdp_surat_perintah_lembur_documents_v1',
        [SAMPLE_SURAT_PERINTAH_LEMBUR]
      );
      return [...data].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    } catch (e) {
      console.error('Error fetching Surat Perintah Lembur list:', e);
      return [];
    }
  }

  async getSplById(id: string): Promise<SuratPerintahLemburDocument | null> {
    const list = await this.getAllSpl();
    return list.find((item) => item.id === id) || null;
  }

  async saveSpl(doc: SuratPerintahLemburDocument): Promise<boolean> {
    try {
      const now = new Date().toISOString();
      const docToSave: SuratPerintahLemburDocument = {
        ...doc,
        letterNumber: doc.letterNumber?.trim() || doc.id,
        createdAt: doc.createdAt || now,
        updatedAt: now,
      };
      await indexedDbStorage.upsertSharedDocument<SuratPerintahLemburDocument>(
        STORAGE_KEYS.DOCUMENTS as 'jdp_surat_perintah_lembur_documents_v1',
        docToSave
      );
      return true;
    } catch (e) {
      console.error('Error saving Surat Perintah Lembur:', e);
      return false;
    }
  }

  async deleteSpl(id: string): Promise<boolean> {
    try {
      const res = await indexedDbStorage.deleteSharedDocument<SuratPerintahLemburDocument>(
        STORAGE_KEYS.DOCUMENTS as 'jdp_surat_perintah_lembur_documents_v1',
        id
      );
      return res.deleted;
    } catch (e) {
      console.error('Error deleting Surat Perintah Lembur:', e);
      return false;
    }
  }
}

export const suratPerintahLemburStorage = new SuratPerintahLemburStorageService();
