import React from 'react';
import {
  DEFAULT_KAS_FINANCE_APPROVALS,
  DEFAULT_KAS_FINANCE_COMPANY,
  type KasFinanceDocument,
} from '@/types/kasFinance';
import { formatCurrencyNumber } from '@/utils/kasFinanceUtils';
import { formatIndonesianDateOnly } from '@/utils/dateFormatter';
import { terbilangRupiah } from '@/utils/terbilang';

export interface KasFinancePaperDocumentProps {
  doc: Partial<KasFinanceDocument>;
  id?: string;
}

export const KasFinancePaperDocument: React.FC<KasFinancePaperDocumentProps> = ({
  doc,
  id = 'kas-finance-paper-doc',
}) => {
  const companyName = doc.companyName || DEFAULT_KAS_FINANCE_COMPANY.companyName;
  const companyAddress = doc.companyAddress || DEFAULT_KAS_FINANCE_COMPANY.companyAddress;
  const companyCountry = doc.companyCountry || DEFAULT_KAS_FINANCE_COMPANY.companyCountry;

  const voucherDateFormatted = formatIndonesianDateOnly(doc.voucherDate || new Date());
  const voucherNumber = doc.voucherNumber || 'VO-           /XII/2026';
  const payTo = doc.payTo || '';
  const totalAmount = doc.totalAmount || 0;
  const inWord = doc.inWord || terbilangRupiah(totalAmount);

  const items = doc.items || [];
  const displayRows = items.length > 0 ? items : [null];

  return (
    <div
      id={id}
      className="kas-finance-container kas-finance-page w-[794px] min-h-[1123px] bg-white text-black p-8 sm:px-12 sm:py-10 shadow-lg mx-auto print:shadow-none print:m-0 print:p-6 print:w-full print:min-h-0 relative flex flex-col justify-between"
      style={{
        boxSizing: 'border-box',
        fontFamily: "Calibri, 'Segoe UI', Arial, sans-serif",
      }}
    >
      <div>
        <table className="w-full border-collapse table-fixed text-[11pt] text-black">
          <colgroup>
            <col style={{ width: '4.5%' }} />  {/* C: No */}
            <col style={{ width: '12.5%' }} /> {/* D: Acc No */}
            <col style={{ width: '20.0%' }} /> {/* E: Desc pt1 / Amount Box / Approved by */}
            <col style={{ width: '29.0%' }} /> {/* F: Desc pt2 / Processed */}
            <col style={{ width: '14.0%' }} /> {/* G: Acc Name / Date / No. Voucher / Recorded by */}
            <col style={{ width: '20.0%' }} /> {/* H: Amount / Date Val / No. Voucher Val / Acknowledged by */}
          </colgroup>
          <tbody>
            {/* Kop Surat */}
            <tr className="h-6">
              <td colSpan={6} className="text-center font-bold text-[14pt] leading-tight">
                {companyName}
              </td>
            </tr>
            <tr className="h-6">
              <td colSpan={6} className="text-center font-bold text-[13pt] leading-tight">
                {companyAddress}
              </td>
            </tr>
            <tr className="h-6">
              <td colSpan={6} className="text-center font-bold text-[13pt] leading-tight">
                {companyCountry}
              </td>
            </tr>

            {/* Spacing Antara Kop dan Judul */}
            <tr className="h-4">
              <td colSpan={6}></td>
            </tr>

            {/* Judul Dokumen */}
            <tr className="h-7">
              <td colSpan={6} className="text-center font-bold uppercase text-[13pt] tracking-wider border-b border-black">
                PENGELUARAN KAS
              </td>
            </tr>

            {/* Spacing */}
            <tr className="h-3">
              <td colSpan={6}></td>
            </tr>

            {/* Row: Pay To & Date */}
            <tr className="h-7">
              <td colSpan={2} className="align-middle font-normal pl-1 pr-2">
                <div className="flex justify-between items-center w-full">
                  <span>Pay To</span>
                  <span>:</span>
                </div>
              </td>
              <td colSpan={2} className="align-middle font-bold uppercase pl-2">
                {payTo}
              </td>
              <td className="align-middle text-left pl-2 font-normal whitespace-nowrap">
                Date
              </td>
              <td className="align-middle text-left pl-1 font-normal font-mono whitespace-nowrap">
                : {voucherDateFormatted}
              </td>
            </tr>

            {/* Row: Total Amount & No. Voucher */}
            <tr className="h-7">
              <td colSpan={2} className="align-middle font-normal pl-1 pr-2">
                <div className="flex justify-between items-center w-full">
                  <span>Total Amount</span>
                  <span>:</span>
                </div>
              </td>
              <td className="align-middle text-left pl-2 font-bold font-mono">
                {formatCurrencyNumber(totalAmount)}
              </td>
              <td className="align-middle"></td>
              <td className="align-middle text-left pl-2 font-normal whitespace-nowrap">
                No. Voucher
              </td>
              <td className="align-middle text-left pl-1 font-normal font-mono whitespace-nowrap">
                : {voucherNumber}
              </td>
            </tr>

            {/* Row: In Word */}
            <tr className="h-7">
              <td colSpan={2} className="align-middle font-bold pl-1 pr-2">
                <div className="flex justify-between items-center w-full">
                  <span>In Word</span>
                  <span>:</span>
                </div>
              </td>
              <td colSpan={4} className="align-middle font-bold pl-2 border-t border-b border-black">
                {inWord}
              </td>
            </tr>

            {/* Spacing */}
            <tr className="h-2">
              <td colSpan={6}></td>
            </tr>

            {/* Header Tabel Item */}
            <tr className="h-7 border-t border-b border-black">
              <th scope="col" className="font-semibold text-center py-1">No</th>
              <th scope="col" className="font-semibold text-center py-1">Acc No</th>
              <th scope="col" colSpan={2} className="font-semibold text-center py-1">Description</th>
              <th scope="col" className="font-semibold text-center py-1">Acc Name</th>
              <th scope="col" className="font-semibold text-center py-1">Amount</th>
            </tr>

            {/* Baris Rincian Transaksi */}
            {displayRows.map((item, idx) => (
              <tr key={item?.id || `empty-kas-row-${idx}`} className="h-7">
                <td className="text-center align-middle border-r border-black py-0.5">
                  {item ? `${idx + 1}.` : ''}
                </td>
                <td className="text-center align-middle py-0.5 px-1 font-mono text-xs">
                  {item?.accNo || ''}
                </td>
                <td colSpan={2} className="text-left align-middle py-0.5 px-2">
                  {item?.description || ''}
                </td>
                <td className="text-center align-middle py-0.5 px-1 text-xs">
                  {item?.accName || ''}
                </td>
                <td className="text-right align-middle border-l border-b border-black py-0.5 pr-2 font-mono">
                  {item ? formatCurrencyNumber(item.amount) : ''}
                </td>
              </tr>
            ))}

            {/* Row Total */}
            <tr className="h-8">
              <td colSpan={5} className="align-middle text-left font-normal pl-2">
                Total
              </td>
              <td className="align-middle text-right font-bold border-b border-black pr-2 font-mono">
                {formatCurrencyNumber(totalAmount)}
              </td>
            </tr>

            {/* Spacing Antara Total & Kotak Persetujuan (Tanpa Data Bank karena Kas Tunai/Cash) */}
            <tr className="h-6">
              <td colSpan={6}></td>
            </tr>

            {/* Header Kolom Persetujuan */}
            <tr className="h-7 border-t border-b border-black">
              <th scope="col" colSpan={2} className="font-normal text-center border-l border-r border-black py-1">
                Prepared by
              </th>
              <th scope="col" className="font-normal text-center border-r border-black py-1">
                Approved by
              </th>
              <th scope="col" className="font-normal text-center border-r border-black py-1">
                Processed
              </th>
              <th scope="col" className="font-normal text-center border-r border-black py-1">
                Recorded by
              </th>
              <th scope="col" className="font-normal text-center border-r border-black py-1">
                Acknowledged by
              </th>
            </tr>

            {/* Ruang Tanda Tangan */}
            <tr className="h-20">
              <td colSpan={2} className="border-l border-r border-black align-middle p-1 relative text-center">
                {doc.preparedBySignature ? (
                  <div className="h-16 flex items-center justify-center">
                    <img
                      src={doc.preparedBySignature}
                      alt="TTD Prepared by"
                      crossOrigin="anonymous"
                      className="max-h-16 max-w-[120px] object-contain pointer-events-none select-none mix-blend-multiply"
                    />
                  </div>
                ) : (
                  <div className="h-16" />
                )}
              </td>
              <td className="border-r border-black align-middle p-1">
                <div className="h-16" />
              </td>
              <td className="border-r border-black align-middle p-1">
                <div className="h-16" />
              </td>
              <td className="border-r border-black align-middle p-1">
                <div className="h-16" />
              </td>
              <td className="border-r border-black align-middle p-1">
                <div className="h-16" />
              </td>
            </tr>

            {/* Nama Penandatangan */}
            <tr className="h-7 border-t border-b border-black font-normal text-[10.5pt] leading-tight">
              <td colSpan={2} className="border-l border-r border-black py-1 px-1 text-center align-middle break-words">
                {doc.preparedByName || ''}
              </td>
              <td className="border-r border-black py-1 px-1 text-center align-middle break-words">
                {doc.approvedByName || DEFAULT_KAS_FINANCE_APPROVALS.approvedByName}
              </td>
              <td className="border-r border-black py-1 px-1 text-center align-middle break-words">
                {doc.processedName || DEFAULT_KAS_FINANCE_APPROVALS.processedName}
              </td>
              <td className="border-r border-black py-1 px-1 text-center align-middle break-words">
                {doc.recordedByName || DEFAULT_KAS_FINANCE_APPROVALS.recordedByName}
              </td>
              <td className="border-r border-black py-1 px-1 text-center align-middle break-words">
                {doc.acknowledgedByName || DEFAULT_KAS_FINANCE_APPROVALS.acknowledgedByName}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default KasFinancePaperDocument;
