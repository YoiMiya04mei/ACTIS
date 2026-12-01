import {
  DEFAULT_KAS_FINANCE_COMPANY,
  type KasFinanceDocument,
} from '../types/kasFinance';
import { terbilangRupiah } from './terbilang';
import { formatIndonesianDateOnly } from './dateFormatter';
import {
  calculateTotalAmount,
  formatCurrencyNumber,
  formatRupiahFull,
  generateVoucherNumber,
  getMonthRoman,
  getVoucherDateSuffix,
} from './bankPaymentVoucherUtils';

export {
  calculateTotalAmount,
  formatCurrencyNumber,
  formatRupiahFull,
  generateVoucherNumber,
  getMonthRoman,
  getVoucherDateSuffix,
};

/**
 * Menghasilkan teks WhatsApp siap kirim untuk Pengeluaran Kas (Kas Finance)
 */
export function generateKasFinanceWhatsAppText(
  doc: Partial<KasFinanceDocument>
): string {
  const total = doc.totalAmount || 0;
  const inWord = doc.inWord || terbilangRupiah(total);
  const formattedDate = formatIndonesianDateOnly(doc.voucherDate || new Date());

  const itemsList = (doc.items || [])
    .map((item, idx) => {
      const desc = item.description || '-';
      return `${idx + 1}. ${desc} (${formatRupiahFull(item.amount || 0)})`;
    })
    .join('\n');

  return `*PENGELUARAN KAS (CASH)*
*${doc.companyName || DEFAULT_KAS_FINANCE_COMPANY.companyName}*

*No. Voucher:* ${doc.voucherNumber || '-'}
*Date:* ${formattedDate}
*Pay To:* ${doc.payTo || '-'}
*Total Amount:* ${formatRupiahFull(total)}
*In Word:* _${inWord}_

*Rincian Pengeluaran Kas:*
${itemsList || '-'}

*Disiapkan Oleh (Prepared by):*
${doc.preparedByName || '-'}
`;
}

/**
 * Menghasilkan nama file dokumen Pengeluaran Kas (PDF atau Excel .xlsx)
 */
export function generateKasFinanceFileName(
  doc: Partial<KasFinanceDocument>,
  extension: 'pdf' | 'xlsx' = 'pdf'
): string {
  const cleanVoucher = (doc.voucherNumber || 'VO')
    .replace(/[^a-zA-Z0-9]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const cleanPayTo = (doc.payTo || 'document')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  return `Pengeluaran-Kas-${cleanVoucher}-${cleanPayTo}.${extension}`;
}
