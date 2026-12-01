import type { DocumentEditAuditFields } from './documentAudit';
import type { BankPaymentVoucherItem } from './bankPaymentVoucher';

export type KasFinanceItem = BankPaymentVoucherItem;

export interface KasFinanceDocument extends DocumentEditAuditFields {
  id: string;
  voucherNumber: string; // e.g. "VO-           /XII/2026" or "VO-001/XII/2026"
  voucherPrefix?: string; // e.g. "VO-"
  voucherSequence?: string; // e.g. "" or "001"
  voucherDate: string; // YYYY-MM-DD
  payTo: string;
  totalAmount: number;
  inWord: string;
  items: KasFinanceItem[];

  // Approvals & Signatures
  preparedByName: string;
  preparedBySignature?: string;
  approvedByName?: string; // Default: "Nandar Munandar"
  processedName?: string; // Default: "Putri Puspita"
  recordedByName?: string; // Default: "Putri Puspita"
  acknowledgedByName?: string; // Default: "Nandar Munandar"

  // Company Details (PENGELUARAN KAS Kop Surat)
  companyName?: string; // Default: "PT. Jembatan Data Pangrango"
  companyAddress?: string; // Default: "Jl. Pabuaran No.51, Nyomplong, Kec. Warudoyong"
  companyCountry?: string; // Default: "Kota Sukabumi, Jawa Barat 43131"

  // Metadata
  createdAt: string; // ISO
  updatedAt: string; // ISO
  createdBy?: string;
  createdByName?: string;
  createdByRole?: string;
}

export interface KasFinanceDraft {
  payTo: string;
  voucherDate: string;
  voucherPrefix?: string;
  voucherSequence?: string;
  items: KasFinanceItem[];
  preparedByName: string;
  preparedBySignature?: string;
  processedName?: string;
  recordedByName?: string;
  approvedByName?: string;
  acknowledgedByName?: string;
  savedAt: string;
}

export const DEFAULT_KAS_FINANCE_APPROVALS = {
  approvedByName: 'Nandar Munandar',
  processedName: 'Putri Puspita',
  recordedByName: 'Putri Puspita',
  acknowledgedByName: 'Nandar Munandar',
} as const;

export const DEFAULT_KAS_FINANCE_COMPANY = {
  companyName: 'PT. Jembatan Data Pangrango',
  companyAddress: 'Jl. Pabuaran No.51, Nyomplong, Kec. Warudoyong',
  companyCountry: 'Kota Sukabumi, Jawa Barat 43131',
} as const;
