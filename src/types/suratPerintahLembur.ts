import type { DocumentEditAuditFields } from './documentAudit';

export type JenisLemburOption = 'Kerja' | 'Libur' | 'Kerja/Libur' | string;

export interface SuratPerintahLemburItem {
  id: string;
  tanggal: string; // YYYY-MM-DD (rendered DD/MM/YYYY in table)
  namaKaryawan: string;
  jabatan: string;
  uraianTugas: string;
  jamMulai: string; // HH:mm
  jamSelesai: string; // HH:mm
  paraf?: string;
}

export interface SuratPerintahLemburDocument extends DocumentEditAuditFields {
  id: string;
  letterNumber: string; // Archive identifier, e.g. SPL-20260815-001
  tanggalSpl: string; // YYYY-MM-DD
  tanggalLembur: string; // YYYY-MM-DD
  divisi: string; // e.g. "Operasional"
  jenisLembur: JenisLemburOption; // e.g. "Kerja/Libur"
  lemburLokasi: string; // e.g. "KANTOR SUKABUMI"
  keterangan: string; // e.g. "LEMBUR GANTI SHIFT PAK NANDAN"
  items: SuratPerintahLemburItem[];

  // Signatures & Approvals
  dibuatOlehName: string;
  dibuatOlehJabatan: string;
  dibuatOlehSignature?: string;
  mengetahui1Name: string; // Default: "Tommy Ardhi Fauzi"
  mengetahui1Position: string; // Default: "Dept. Head Operations"
  mengetahui2Name: string; // Default: "M. Ferizqo Abdul Matin Ginanjar"
  mengetahui2Position: string; // Default: "Dept. Head HR"

  // Metadata
  companyName?: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
  createdBy?: string;
  createdByName?: string;
  createdByRole?: string;
}

export const DEFAULT_SPL_SIGNERS = {
  mengetahui1Name: 'Tommy Ardhi Fauzi',
  mengetahui1Position: 'Dept. Head Operations',
  mengetahui2Name: 'M. Ferizqo Abdul Matin Ginanjar',
  mengetahui2Position: 'Dept. Head HR',
} as const;

export const DEFAULT_SPL_DIVISI_PRESETS = [
  'Operasional',
  'NOC / Engineering',
  'Teknisi Lapangan',
  'Customer Service',
  'Finance & Admin',
] as const;

export const DEFAULT_SPL_LOKASI_PRESETS = [
  'KANTOR SUKABUMI',
  'KANTOR JAKARTA',
  'DATA CENTER NEUCENTRIX KARET',
  'DATA CENTER NEUCENTRIX LEMBONG',
  'DATA CENTER NEUCENTRIX KALIASEM',
  'DATA CENTER NEUCENTRIX BATAM',
  'LAPANGAN / POP SITE',
] as const;

export const DEFAULT_SPL_JENIS_OPTIONS: readonly JenisLemburOption[] = [
  'Kerja/Libur',
  'Kerja',
  'Libur',
] as const;
