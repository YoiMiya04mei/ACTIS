import JSZip from 'jszip';
import {
  DEFAULT_SPL_SIGNERS,
  type SuratPerintahLemburDocument,
} from '../types/suratPerintahLembur';
import {
  formatSplHeaderDate,
  formatSplTableDate,
  generateSuratPerintahLemburFileName,
} from '../utils/suratPerintahLemburUtils';

function escapeXml(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildInlineCell(ref: string, styleId: number, text: string): string {
  if (!text) return `<c r="${ref}" s="${styleId}"/>`;
  return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t>${escapeXml(text)}</t></is></c>`;
}

function buildNumberCell(ref: string, styleId: number, val: number): string {
  return `<c r="${ref}" s="${styleId}"><v>${val}</v></c>`;
}

/**
 * Generates an Excel (.xlsx) workbook formatted in A4 Landscape matching the official Surat Perintah Lembur layout.
 */
export async function generateSuratPerintahLemburExcelBlob(
  doc: Partial<SuratPerintahLemburDocument>
): Promise<Blob> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Surat Perintah Lembur" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  // Styles:
  // 0: Normal Calibri 11
  // 1: Bold Calibri 11 Left
  // 2: Bold Calibri 11 Italic Center
  // 3: Bold Calibri 11 Center
  // 4: Yellow Fill (#FFFF00) Bold Center (Banner)
  // 5: Yellow Fill (#FFFF00) Bold Center + Thin Border (Table Header)
  // 6: Center Thin Border (Data cell center)
  // 7: Left Thin Border (Data cell left)
  // 8: Italic Center No Border
  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="12"/><name val="Calibri"/></font>
    <font><i/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color indexed="64"/></left>
      <right style="thin"><color indexed="64"/></right>
      <top style="thin"><color indexed="64"/></top>
      <bottom style="thin"><color indexed="64"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="9">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center" horizontal="left"/></xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center" horizontal="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center" horizontal="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" horizontal="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="left" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" horizontal="center"/></xf>
  </cellXfs>
</styleSheet>`
  );

  const items = doc.items || [];
  const totalTableRows = Math.max(6, items.length);

  const tanggalSpl = formatSplHeaderDate(doc.tanggalSpl || new Date().toISOString().slice(0, 10));
  const tanggalLembur = formatSplHeaderDate(
    doc.tanggalLembur || doc.tanggalSpl || new Date().toISOString().slice(0, 10)
  );

  const rowsXml: string[] = [];

  // Row 1: JDP Company Banner text
  rowsXml.push(
    `<row r="1" ht="26" customHeight="1">${buildInlineCell(
      'A1',
      1,
      doc.companyName || 'PT JEMBATAN DATA PANGRANGO'
    )}</row>`
  );
  // Row 2: Yellow Surat Perintah Lembur banner
  rowsXml.push(
    `<row r="2" ht="22" customHeight="1">${[
      'A',
      'B',
      'C',
      'D',
      'E',
      'F',
      'G',
      'H',
    ]
      .map((col, idx) =>
        buildInlineCell(`${col}2`, 4, idx === 0 ? 'Surat Perintah Lembur' : '')
      )
      .join('')}</row>`
  );

  // Row 3-5: Metadata
  rowsXml.push(
    `<row r="3" ht="18" customHeight="1">${buildInlineCell('A3', 0, 'Tanggal SPL')}${buildInlineCell(
      'C3',
      0,
      `: ${tanggalSpl}`
    )}${buildInlineCell('E3', 0, 'Tanggal')}${buildInlineCell(
      'F3',
      0,
      `: ${tanggalLembur}`
    )}</row>`
  );
  rowsXml.push(
    `<row r="4" ht="18" customHeight="1">${buildInlineCell(
      'A4',
      0,
      'Divisi/Departemen'
    )}${buildInlineCell('C4', 0, `: ${doc.divisi || '-'}`)}${buildInlineCell(
      'E4',
      0,
      'Lembur Lokasi'
    )}${buildInlineCell('F4', 0, `: ${(doc.lemburLokasi || '-').toUpperCase()}`)}</row>`
  );
  rowsXml.push(
    `<row r="5" ht="18" customHeight="1">${buildInlineCell('A5', 0, 'Jenis Lembur')}${buildInlineCell(
      'C5',
      0,
      `: ${doc.jenisLembur || '-'}`
    )}${buildInlineCell('E5', 0, 'Keterangan')}${buildInlineCell(
      'F5',
      0,
      `: ${(doc.keterangan || '-').toUpperCase()}`
    )}</row>`
  );

  // Row 6: Blank
  rowsXml.push(`<row r="6" ht="10" customHeight="1"/>`);
  // Row 7: Intro sentence
  rowsXml.push(
    `<row r="7" ht="18" customHeight="1">${buildInlineCell(
      'A7',
      0,
      'Melalui surat ini memerintahkan kepada karyawan berikut untuk melakukan pekerjaan lembur :'
    )}</row>`
  );

  // Row 8-9: Yellow table header
  rowsXml.push(
    `<row r="8" ht="18" customHeight="1">${buildInlineCell('A8', 5, 'No')}${buildInlineCell(
      'B8',
      5,
      'Tanggal'
    )}${buildInlineCell('C8', 5, 'Nama Karyawan')}${buildInlineCell(
      'D8',
      5,
      'Jabatan'
    )}${buildInlineCell('E8', 5, 'Uraian Tugas')}${buildInlineCell(
      'F8',
      5,
      'Jam Lembur'
    )}${buildInlineCell('G8', 5, '')}${buildInlineCell('H8', 5, 'Paraf Karyawan')}</row>`
  );
  rowsXml.push(
    `<row r="9" ht="18" customHeight="1">${buildInlineCell('A9', 5, '')}${buildInlineCell(
      'B9',
      5,
      ''
    )}${buildInlineCell('C9', 5, '')}${buildInlineCell('D9', 5, '')}${buildInlineCell(
      'E9',
      5,
      ''
    )}${buildInlineCell('F9', 5, 'Mulai')}${buildInlineCell(
      'G9',
      5,
      'Selesai'
    )}${buildInlineCell('H9', 5, '')}</row>`
  );

  // Rows 10+: Overtime table items
  const tableStartRow = 10;
  for (let i = 0; i < totalTableRows; i++) {
    const r = tableStartRow + i;
    const item = items[i];
    if (item) {
      rowsXml.push(
        `<row r="${r}" ht="20" customHeight="1">${buildNumberCell(
          `A${r}`,
          6,
          i + 1
        )}${buildInlineCell(
          `B${r}`,
          6,
          formatSplTableDate(item.tanggal || doc.tanggalLembur)
        )}${buildInlineCell(`C${r}`, 7, item.namaKaryawan || '')}${buildInlineCell(
          `D${r}`,
          6,
          item.jabatan || ''
        )}${buildInlineCell(`E${r}`, 6, item.uraianTugas || '')}${buildInlineCell(
          `F${r}`,
          6,
          item.jamMulai || ''
        )}${buildInlineCell(`G${r}`, 6, item.jamSelesai || '')}${buildInlineCell(
          `H${r}`,
          6,
          item.paraf || ''
        )}</row>`
      );
    } else {
      rowsXml.push(
        `<row r="${r}" ht="20" customHeight="1">${['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
          .map((c) => buildInlineCell(`${c}${r}`, 6, ''))
          .join('')}</row>`
      );
    }
  }

  const afterTableRow = tableStartRow + totalTableRows;
  const sigLabelRow1 = afterTableRow + 1;
  const sigLabelRow2 = afterTableRow + 2;
  const sigNameRow = afterTableRow + 6;
  const sigTitleRow = afterTableRow + 7;

  rowsXml.push(`<row r="${afterTableRow}" ht="14" customHeight="1"/>`);
  rowsXml.push(
    `<row r="${sigLabelRow1}" ht="18" customHeight="1">${buildInlineCell(
      `E${sigLabelRow1}`,
      8,
      'Mengetahui,'
    )}</row>`
  );
  rowsXml.push(
    `<row r="${sigLabelRow2}" ht="18" customHeight="1">${buildInlineCell(
      `A${sigLabelRow2}`,
      0,
      'Dibuat oleh,'
    )}</row>`
  );
  rowsXml.push(
    `<row r="${sigNameRow}" ht="18" customHeight="1">${buildInlineCell(
      `A${sigNameRow}`,
      1,
      doc.dibuatOlehName || ''
    )}${buildInlineCell(
      `E${sigNameRow}`,
      3,
      doc.mengetahui1Name || DEFAULT_SPL_SIGNERS.mengetahui1Name
    )}${buildInlineCell(
      `F${sigNameRow}`,
      3,
      doc.mengetahui2Name || DEFAULT_SPL_SIGNERS.mengetahui2Name
    )}</row>`
  );
  rowsXml.push(
    `<row r="${sigTitleRow}" ht="18" customHeight="1">${buildInlineCell(
      `A${sigTitleRow}`,
      0,
      doc.dibuatOlehJabatan || ''
    )}${buildInlineCell(
      `E${sigTitleRow}`,
      2,
      doc.mengetahui1Position || DEFAULT_SPL_SIGNERS.mengetahui1Position
    )}${buildInlineCell(
      `F${sigTitleRow}`,
      2,
      doc.mengetahui2Position || DEFAULT_SPL_SIGNERS.mengetahui2Position
    )}</row>`
  );

  const merges = [
    'A2:H2',
    'A3:B3',
    'C3:D3',
    'F3:H3',
    'A4:B4',
    'C4:D4',
    'F4:H4',
    'A5:B5',
    'C5:D5',
    'F5:H5',
    'A7:H7',
    'A8:A9',
    'B8:B9',
    'C8:C9',
    'D8:D9',
    'E8:E9',
    'F8:G8',
    'H8:H9',
    `E${sigLabelRow1}:H${sigLabelRow1}`,
    `F${sigNameRow}:H${sigNameRow}`,
    `F${sigTitleRow}:H${sigTitleRow}`,
  ];

  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetProperties><pageSetUpPr fitToPage="1"/></sheetProperties>
  <cols>
    <col min="1" max="1" width="5" customWidth="1"/>
    <col min="2" max="2" width="13" customWidth="1"/>
    <col min="3" max="3" width="24" customWidth="1"/>
    <col min="4" max="4" width="14" customWidth="1"/>
    <col min="5" max="5" width="38" customWidth="1"/>
    <col min="6" max="6" width="10" customWidth="1"/>
    <col min="7" max="7" width="10" customWidth="1"/>
    <col min="8" max="8" width="18" customWidth="1"/>
  </cols>
  <sheetData>
    ${rowsXml.join('\n    ')}
  </sheetData>
  <mergeCells count="${merges.length}">
    ${merges.map((m) => `<mergeCell ref="${m}"/>`).join('\n    ')}
  </mergeCells>
  <pageMargins left="0.5" right="0.5" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>
  <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/>
</worksheet>`
  );

  return zip.generateAsync({
    type: 'blob',
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function generateSuratPerintahLemburExcelBase64(
  doc: Partial<SuratPerintahLemburDocument>
): Promise<string> {
  const blob = await generateSuratPerintahLemburExcelBlob(doc);
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function downloadSuratPerintahLemburExcel(
  doc: Partial<SuratPerintahLemburDocument>
): Promise<void> {
  const blob = await generateSuratPerintahLemburExcelBlob(doc);
  const fileName = generateSuratPerintahLemburFileName(doc, 'xlsx');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
