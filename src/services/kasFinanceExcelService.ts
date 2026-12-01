import JSZip from 'jszip';
import { BANK_PAYMENT_VOUCHER_TEMPLATE_BASE64 } from '../assets/bankPaymentVoucherTemplateBase64';
import {
  DEFAULT_KAS_FINANCE_APPROVALS,
  DEFAULT_KAS_FINANCE_COMPANY,
  type KasFinanceDocument,
} from '../types/kasFinance';
import { formatIndonesianDateOnly } from '../utils/dateFormatter';
import { generateKasFinanceFileName } from '../utils/kasFinanceUtils';
import { terbilangRupiah } from '../utils/terbilang';

function escapeXml(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function base64ToUint8Array(base64: string): Uint8Array {
  if (typeof atob === 'function') {
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  return Uint8Array.from(Buffer.from(base64, 'base64'));
}

function updateCell(xml: string, cellRef: string, innerContent: string, extraAttrs = ''): string {
  const regex = new RegExp(`(<c\\s+r="${cellRef}"(?:\\s+s="(\\d+)")?)[^>]*?(?:\\/>|>([\\s\\S]*?)<\\/c>)`);
  return xml.replace(regex, (_match, _prefix, sId) => {
    const sAttr = sId ? ` s="${sId}"` : '';
    const attrs = extraAttrs ? ` ${extraAttrs}` : '';
    if (!innerContent) {
      return `<c r="${cellRef}"${sAttr}${attrs}/>`;
    }
    return `<c r="${cellRef}"${sAttr}${attrs}>${innerContent}</c>`;
  });
}

function setCellText(xml: string, cellRef: string, text: string): string {
  return updateCell(
    xml,
    cellRef,
    text ? `<is><t>${escapeXml(text)}</t></is>` : '',
    text ? 't="inlineStr"' : ''
  );
}

function setCellNumber(xml: string, cellRef: string, num: number, formula?: string): string {
  const inner = formula ? `<f>${formula}</f><v>${num}</v>` : `<v>${num}</v>`;
  return updateCell(xml, cellRef, inner);
}

function shiftRowsFrom(xmlSegment: string, delta: number, minMergeRow: number): string {
  let out = xmlSegment.replace(/<row r="(\d+)"/g, (_m, rStr) => {
    const rNum = parseInt(rStr, 10);
    return `<row r="${rNum + delta}"`;
  });
  out = out.replace(/<c r="([A-Z]+)(\d+)"/g, (_m, col, rStr) => {
    const rNum = parseInt(rStr, 10);
    return `<c r="${col}${rNum + delta}"`;
  });
  out = out.replace(
    /<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g,
    (m, c1, r1Str, c2, r2Str) => {
      const r1 = parseInt(r1Str, 10);
      const r2 = parseInt(r2Str, 10);
      if (r1 >= minMergeRow) {
        return `<mergeCell ref="${c1}${r1 + delta}:${c2}${r2 + delta}"/>`;
      }
      return m;
    }
  );
  return out;
}

/**
 * Generates an Excel (.xlsx) file following the official PENGELUARAN KAS (Cash) layout:
 * Company header + address + "Kota Sukabumi, Jawa Barat 43131",
 * "PENGELUARAN KAS" title, Pay To / Date / Total Amount / No. Voucher / In Word,
 * dynamic item rows (no Bank/Account/Name section), and 5 approval signatures.
 */
export async function generateKasFinanceExcelBlob(
  doc: Partial<KasFinanceDocument>
): Promise<Blob> {
  const templateBytes = base64ToUint8Array(BANK_PAYMENT_VOUCHER_TEMPLATE_BASE64);
  const zip = await JSZip.loadAsync(templateBytes);
  let s1Xml = await zip.file('xl/worksheets/sheet1.xml')?.async('text');
  if (!s1Xml) throw new Error('Berkas template worksheet sheet1.xml tidak ditemukan.');

  const items = doc.items || [];
  const itemCount = items.length;
  const totalAmount = doc.totalAmount || 0;
  const inWord = doc.inWord || terbilangRupiah(totalAmount);
  const formattedDate = formatIndonesianDateOnly(doc.voucherDate || new Date());
  const voucherNumber = doc.voucherNumber || 'VO-           /XII/2026';

  // Step 0: Strip the Bank/Account/Name block (template rows 21..23) BEFORE row-delta adjustment
  // so that Pengeluaran Kas has clean spacing (row 20, row 21) -> Signature Header at row 22.
  for (let r = 21; r <= 23; r++) {
    const rowRegex = new RegExp(`<row\\s+r="${r}"[\\s\\S]*?<\\/row>\\r?\\n?`);
    s1Xml = s1Xml.replace(rowRegex, '');
    const mergeRegex = new RegExp(`<mergeCell\\s+ref="C${r}:D${r}"\\/>\\r?\\n?`);
    s1Xml = s1Xml.replace(mergeRegex, '');
  }

  const row20EndIdx = s1Xml.indexOf('</row>', s1Xml.indexOf('<row r="20"'));
  if (row20EndIdx !== -1) {
    const splitAt = row20EndIdx + 6;
    const preBankStrip = s1Xml.slice(0, splitAt);
    let postBankStrip = shiftRowsFrom(s1Xml.slice(splitAt), -3, 24);
    postBankStrip = postBankStrip.replace(/<mergeCells count="(\d+)">/, (_m, cStr) => {
      return `<mergeCells count="${parseInt(cStr, 10) - 3}">`;
    });
    s1Xml = preBankStrip + postBankStrip;
  }

  // 1. Kop Perusahaan (Rows 3 - 5) & Judul (Row 6)
  s1Xml = setCellText(
    s1Xml,
    'C3',
    doc.companyName || DEFAULT_KAS_FINANCE_COMPANY.companyName
  );
  s1Xml = setCellText(
    s1Xml,
    'C4',
    doc.companyAddress || DEFAULT_KAS_FINANCE_COMPANY.companyAddress
  );
  s1Xml = setCellText(
    s1Xml,
    'C5',
    doc.companyCountry || DEFAULT_KAS_FINANCE_COMPANY.companyCountry
  );
  s1Xml = setCellText(s1Xml, 'C6', 'PENGELUARAN KAS');

  // 2. Metadata (Rows 7 - 9)
  s1Xml = setCellText(s1Xml, 'E7', doc.payTo || '');
  s1Xml = setCellText(s1Xml, 'H7', `: ${formattedDate}`);
  s1Xml = setCellText(s1Xml, 'H8', `: ${voucherNumber}`);
  s1Xml = setCellText(s1Xml, 'E9', inWord);

  const effectiveCount = Math.max(itemCount, 1);
  const delta = effectiveCount - 8;
  const totalRowNum = 19 + delta;
  const sigHeaderRow = 22 + delta;
  const sigRowNames = 27 + delta;
  const finalSheetRow = 29 + delta;

  if (delta === 0) {
    for (let i = 0; i < 8; i++) {
      const r = 11 + i;
      const itm = items[i];
      s1Xml = setCellText(s1Xml, `C${r}`, `${i + 1}.`);
      s1Xml = setCellText(s1Xml, `D${r}`, itm?.accNo || '');
      s1Xml = setCellText(s1Xml, `E${r}`, itm?.description || '');
      s1Xml = setCellText(s1Xml, `G${r}`, itm?.accName || '');
      s1Xml = setCellNumber(s1Xml, `H${r}`, itm?.amount || 0);
    }
  } else if (delta < 0) {
    for (let i = 0; i < effectiveCount; i++) {
      const r = 11 + i;
      const itm = items[i];
      s1Xml = setCellText(s1Xml, `C${r}`, `${i + 1}.`);
      s1Xml = setCellText(s1Xml, `D${r}`, itm?.accNo || '');
      s1Xml = setCellText(s1Xml, `E${r}`, itm?.description || '');
      s1Xml = setCellText(s1Xml, `G${r}`, itm?.accName || '');
      s1Xml = setCellNumber(s1Xml, `H${r}`, itm?.amount || 0);
    }

    const removeStartRow = 11 + effectiveCount;
    for (let r = removeStartRow; r <= 18; r++) {
      const rowRegex = new RegExp(`<row\\s+r="${r}"[\\s\\S]*?<\\/row>\\r?\\n?`);
      s1Xml = s1Xml.replace(rowRegex, '');
      const mergeRegex = new RegExp(`<mergeCell\\s+ref="E${r}:F${r}"\\/>\\r?\\n?`);
      s1Xml = s1Xml.replace(mergeRegex, '');
    }

    const lastKeptRow = removeStartRow - 1;
    const splitPoint = s1Xml.indexOf('</row>', s1Xml.indexOf(`<row r="${lastKeptRow}"`)) + 6;
    const beforePart = s1Xml.slice(0, splitPoint);
    let afterPart = shiftRowsFrom(s1Xml.slice(splitPoint), delta, 19);

    afterPart = afterPart.replace(/<mergeCells count="(\d+)">/, (_m, cStr) => {
      return `<mergeCells count="${parseInt(cStr, 10) + delta}">`;
    });

    s1Xml = beforePart + afterPart;
  } else {
    for (let i = 0; i < 8; i++) {
      const r = 11 + i;
      const itm = items[i];
      s1Xml = setCellText(s1Xml, `C${r}`, `${i + 1}.`);
      s1Xml = setCellText(s1Xml, `D${r}`, itm?.accNo || '');
      s1Xml = setCellText(s1Xml, `E${r}`, itm?.description || '');
      s1Xml = setCellText(s1Xml, `G${r}`, itm?.accName || '');
      s1Xml = setCellNumber(s1Xml, `H${r}`, itm?.amount || 0);
    }

    const extraRowsXml: string[] = [];
    const extraMerges: string[] = [];
    for (let i = 8; i < effectiveCount; i++) {
      const r = 11 + i;
      const itm = items[i];
      extraRowsXml.push(
        `<row r="${r}" spans="2:9">` +
          `<c r="B${r}" s="24"/>` +
          `<c r="C${r}" s="25" t="inlineStr"><is><t>${i + 1}.</t></is></c>` +
          `<c r="D${r}" s="26"${itm?.accNo ? ` t="inlineStr"><is><t>${escapeXml(itm.accNo)}</t></is></c>` : '/>'}` +
          `<c r="E${r}" s="52" t="inlineStr"><is><t>${escapeXml(itm?.description || '')}</t></is></c>` +
          `<c r="F${r}" s="28"/>` +
          `<c r="G${r}" s="26"${itm?.accName ? ` t="inlineStr"><is><t>${escapeXml(itm.accName)}</t></is></c>` : '/>'}` +
          `<c r="H${r}" s="29"><v>${itm?.amount || 0}</v></c>` +
          `<c r="I${r}" s="8"/>` +
          `</row>`
      );
      extraMerges.push(`<mergeCell ref="E${r}:F${r}"/>`);
    }

    const splitPoint = s1Xml.indexOf('</row>', s1Xml.indexOf('<row r="18"')) + 6;
    const beforePart = s1Xml.slice(0, splitPoint);
    let afterPart = shiftRowsFrom(s1Xml.slice(splitPoint), delta, 19);

    if (extraMerges.length > 0) {
      afterPart = afterPart.replace(/<mergeCells count="(\d+)">/, (_m, cStr) => {
        const newCount = parseInt(cStr, 10) + extraMerges.length;
        return `<mergeCells count="${newCount}">\n${extraMerges.join('\n')}`;
      });
    }

    s1Xml = beforePart + '\n' + extraRowsXml.join('\n') + afterPart;
  }

  // Update sheet dimension safely
  s1Xml = s1Xml.replace(/<dimension ref="B1:I\d+"\/>/, `<dimension ref="B1:I${finalSheetRow}"/>`);

  // Set Total Amount in E8 and H{totalRowNum}
  const sumParts: string[] = [];
  for (let i = 0; i < effectiveCount; i++) {
    sumParts.push(`H${11 + i}`);
  }
  s1Xml = setCellNumber(s1Xml, 'E8', totalAmount, `H${totalRowNum}`);
  s1Xml = setCellNumber(s1Xml, `H${totalRowNum}`, totalAmount, sumParts.join('+'));

  // Approvals Header Row
  s1Xml = setCellText(s1Xml, `C${sigHeaderRow}`, 'Prepared by');
  s1Xml = setCellText(s1Xml, `E${sigHeaderRow}`, 'Approved by');
  s1Xml = setCellText(s1Xml, `F${sigHeaderRow}`, 'Processed');
  s1Xml = setCellText(s1Xml, `G${sigHeaderRow}`, 'Recorded by');
  s1Xml = setCellText(s1Xml, `H${sigHeaderRow}`, 'Acknowledged by');

  // Approvals Names Row
  s1Xml = setCellText(s1Xml, `C${sigRowNames}`, doc.preparedByName || '');
  s1Xml = setCellText(
    s1Xml,
    `E${sigRowNames}`,
    doc.approvedByName || DEFAULT_KAS_FINANCE_APPROVALS.approvedByName
  );
  s1Xml = setCellText(
    s1Xml,
    `F${sigRowNames}`,
    doc.processedName || DEFAULT_KAS_FINANCE_APPROVALS.processedName
  );
  s1Xml = setCellText(
    s1Xml,
    `G${sigRowNames}`,
    doc.recordedByName || DEFAULT_KAS_FINANCE_APPROVALS.recordedByName
  );
  s1Xml = setCellText(
    s1Xml,
    `H${sigRowNames}`,
    doc.acknowledgedByName || DEFAULT_KAS_FINANCE_APPROVALS.acknowledgedByName
  );

  zip.file('xl/worksheets/sheet1.xml', s1Xml);

  const arrayBuffer = await zip.generateAsync({
    type: 'arraybuffer',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });

  return new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function generateKasFinanceExcelBase64(
  doc: Partial<KasFinanceDocument>
): Promise<string> {
  const blob = await generateKasFinanceExcelBlob(doc);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function downloadKasFinanceExcel(
  doc: Partial<KasFinanceDocument>
): Promise<void> {
  const blob = await generateKasFinanceExcelBlob(doc);
  const fileName = generateKasFinanceFileName(doc, 'xlsx');

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
}
