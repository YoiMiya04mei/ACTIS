import React from 'react';
import {
  DEFAULT_SPL_SIGNERS,
  type SuratPerintahLemburDocument,
  type SuratPerintahLemburItem,
} from '@/types/suratPerintahLembur';
import {
  formatSplHeaderDate,
  formatSplTableDate,
} from '@/utils/suratPerintahLemburUtils';

export interface SuratPerintahLemburPaperDocumentProps {
  doc: Partial<SuratPerintahLemburDocument>;
  logoUrl?: string;
  id?: string;
}

const MIN_TABLE_ROWS = 6;

export const SuratPerintahLemburPaperDocument: React.FC<
  SuratPerintahLemburPaperDocumentProps
> = ({ doc, logoUrl, id = 'surat-perintah-lembur-paper-doc' }) => {
  const items = doc.items || [];
  const paddedRows: Array<SuratPerintahLemburItem | null> = Array.from(
    { length: Math.max(MIN_TABLE_ROWS, items.length) },
    (_, idx) => items[idx] || null
  );

  const tanggalSplText = formatSplHeaderDate(doc.tanggalSpl || new Date().toISOString().slice(0, 10));
  const tanggalLemburText = formatSplHeaderDate(
    doc.tanggalLembur || doc.tanggalSpl || new Date().toISOString().slice(0, 10)
  );

  const dibuatOlehName = doc.dibuatOlehName || '';
  const dibuatOlehJabatan = doc.dibuatOlehJabatan || '';
  const mengetahui1Name = doc.mengetahui1Name || DEFAULT_SPL_SIGNERS.mengetahui1Name;
  const mengetahui1Position =
    doc.mengetahui1Position || DEFAULT_SPL_SIGNERS.mengetahui1Position;
  const mengetahui2Name = doc.mengetahui2Name || DEFAULT_SPL_SIGNERS.mengetahui2Name;
  const mengetahui2Position =
    doc.mengetahui2Position || DEFAULT_SPL_SIGNERS.mengetahui2Position;

  return (
    <div
      id={id}
      className="surat-perintah-lembur-container surat-perintah-lembur-page w-[1123px] min-h-[794px] bg-white text-black px-14 py-9 shadow-lg mx-auto print:shadow-none print:m-0 print:p-6 print:w-full print:min-h-0 relative flex flex-col justify-between"
      style={{
        boxSizing: 'border-box',
        fontFamily: "Calibri, 'Segoe UI', Arial, sans-serif",
      }}
    >
      <div>
        {/* 1. Top-left JDP Logo matching SPL template */}
        <div className="mb-1.5 flex items-center select-none">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt="Logo Perusahaan"
              crossOrigin="anonymous"
              className="h-14 max-w-[180px] object-contain"
            />
          ) : (
            <svg
              className="w-40 h-14"
              viewBox="0 0 185 68"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-label="Logo JDP"
            >
              <g>
                <path
                  d="M24 6L6 38L15 54L22 42L18 35L30 14L40 14L28 35L35 35L42 22L32 6H24Z"
                  fill="#38BDF8"
                />
                <path
                  d="M48 18L38 35L45 47L52 35L57 44L47 61L39 47L32 47L44 68H56L62 58L55 46L65 29L48 18Z"
                  fill="#0284C7"
                />
                <path
                  d="M17 56L24 68H42L35 56H25L32 44L25 44L17 56Z"
                  fill="#0EA5E9"
                />
              </g>
              <text
                x="68"
                y="51"
                fontFamily="Calibri, 'Segoe UI', Arial, sans-serif"
                fontWeight="800"
                fontSize="48"
                fill="#5A8BB5"
                letterSpacing="-0.5"
              >
                JDP
              </text>
            </svg>
          )}
        </div>

        {/* 2. Full-width Bright Yellow Banner Title */}
        <div
          className="w-full py-0.5 text-center font-bold text-[12pt] text-black tracking-wide"
          style={{ backgroundColor: '#FFFF00' }}
        >
          Surat Perintah Lembur
        </div>

        {/* 3. Two-Column Header Metadata Block */}
        <div className="mt-1.5 grid grid-cols-12 text-[10.5pt] leading-[1.45] text-black">
          {/* Left Column */}
          <div className="col-span-6 pr-4">
            <table className="w-full border-collapse">
              <tbody>
                <tr>
                  <td className="w-[145px] py-0.5 align-top font-normal">Tanggal SPL</td>
                  <td className="w-3 py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top font-normal">{tanggalSplText}</td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top font-normal">Divisi/Departemen</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top font-normal">{doc.divisi || ''}</td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top font-normal">Jenis Lembur</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top font-normal">{doc.jenisLembur || ''}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Right Column */}
          <div className="col-span-6 pl-2">
            <table className="w-full border-collapse">
              <tbody>
                <tr>
                  <td className="w-[140px] py-0.5 align-top font-normal">Tanggal</td>
                  <td className="w-3 py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top font-normal">{tanggalLemburText}</td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top font-normal">Lembur Lokasi</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top font-normal uppercase">
                    {doc.lemburLokasi || ''}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top font-normal">Keterangan</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top font-normal uppercase break-words">
                    {doc.keterangan || ''}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* 4. Intro Sentence */}
        <p className="mt-5 mb-2.5 text-[10.5pt] text-black">
          Melalui surat ini memerintahkan kepada karyawan berikut untuk melakukan pekerjaan lembur :
        </p>

        {/* 5. Overtime Assignment Table */}
        <table className="w-full border-collapse table-fixed text-[10.5pt] text-black">
          <colgroup>
            <col style={{ width: '4.5%' }} />  {/* No */}
            <col style={{ width: '10.5%' }} /> {/* Tanggal */}
            <col style={{ width: '18.5%' }} /> {/* Nama Karyawan */}
            <col style={{ width: '10%' }} />   {/* Jabatan */}
            <col style={{ width: '31.5%' }} /> {/* Uraian Tugas */}
            <col style={{ width: '6.5%' }} />  {/* Mulai */}
            <col style={{ width: '6.5%' }} />  {/* Selesai */}
            <col style={{ width: '12%' }} />   {/* Paraf Karyawan */}
          </colgroup>
          <thead>
            <tr style={{ backgroundColor: '#FFFF00' }}>
              <th
                scope="col"
                rowSpan={2}
                className="border border-black font-bold text-center py-1 px-1 align-middle"
              >
                No
              </th>
              <th
                scope="col"
                rowSpan={2}
                className="border border-black font-bold text-center py-1 px-1 align-middle"
              >
                Tanggal
              </th>
              <th
                scope="col"
                rowSpan={2}
                className="border border-black font-bold text-center py-1 px-2 align-middle"
              >
                Nama Karyawan
              </th>
              <th
                scope="col"
                rowSpan={2}
                className="border border-black font-bold text-center py-1 px-1 align-middle"
              >
                Jabatan
              </th>
              <th
                scope="col"
                rowSpan={2}
                className="border border-black font-bold text-center py-1 px-2 align-middle"
              >
                Uraian Tugas
              </th>
              <th
                scope="colgroup"
                colSpan={2}
                className="border border-black font-bold text-center py-0.5 px-1 align-middle"
              >
                Jam Lembur
              </th>
              <th
                scope="col"
                rowSpan={2}
                className="border border-black font-bold text-center py-1 px-2 align-middle leading-tight"
              >
                Paraf
                <br />
                Karyawan
              </th>
            </tr>
            <tr style={{ backgroundColor: '#FFFF00' }}>
              <th
                scope="col"
                className="border border-black font-bold text-center py-0.5 px-1 align-middle"
              >
                Mulai
              </th>
              <th
                scope="col"
                className="border border-black font-bold text-center py-0.5 px-1 align-middle"
              >
                Selesai
              </th>
            </tr>
          </thead>
          <tbody>
            {paddedRows.map((row, idx) => (
              <tr key={row?.id || `spl-empty-row-${idx}`} className="h-[26px]">
                <td className="border border-black text-center align-middle px-1 py-0.5">
                  {row ? idx + 1 : ''}
                </td>
                <td className="border border-black text-center align-middle px-1 py-0.5 whitespace-nowrap">
                  {row ? formatSplTableDate(row.tanggal || doc.tanggalLembur) : ''}
                </td>
                <td className="border border-black text-left align-middle px-2 py-0.5 break-words">
                  {row ? row.namaKaryawan : ''}
                </td>
                <td className="border border-black text-center align-middle px-1.5 py-0.5 break-words">
                  {row ? row.jabatan : ''}
                </td>
                <td className="border border-black text-center align-middle px-2 py-0.5 break-words">
                  {row ? row.uraianTugas : ''}
                </td>
                <td className="border border-black text-center align-middle px-1 py-0.5 whitespace-nowrap">
                  {row ? row.jamMulai : ''}
                </td>
                <td className="border border-black text-center align-middle px-1 py-0.5 whitespace-nowrap">
                  {row ? row.jamSelesai : ''}
                </td>
                <td className="border border-black text-center align-middle px-1.5 py-0.5 text-[9.5pt]">
                  {row?.paraf || ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* 6. Approval & Signature Footer */}
        <div className="mt-9 text-[10.5pt] text-black">
          {/* "Mengetahui," centered neatly above the middle & right Dept Head columns */}
          <div className="grid grid-cols-12">
            <div className="col-span-4" />
            <div className="col-span-8 text-center pr-8">Mengetahui,</div>
          </div>

          <div className="grid grid-cols-12 mt-1">
            {/* Left: Dibuat oleh */}
            <div className="col-span-4 flex flex-col justify-between min-h-[125px]">
              <div>Dibuat oleh,</div>
              <div className="h-16 flex items-center justify-start">
                {doc.dibuatOlehSignature && (
                  <img
                    src={doc.dibuatOlehSignature}
                    alt="TTD Pembuat SPL"
                    crossOrigin="anonymous"
                    className="max-h-16 max-w-[140px] object-contain pointer-events-none select-none mix-blend-multiply"
                  />
                )}
              </div>
              <div className="leading-snug">
                <p className="font-bold text-black">{dibuatOlehName || ' '}</p>
                <p className="text-black">{dibuatOlehJabatan || ' '}</p>
              </div>
            </div>

            {/* Center: Dept Head Operations */}
            <div className="col-span-4 flex flex-col justify-end items-center text-center min-h-[125px]">
              <div className="leading-snug">
                <p className="font-bold text-black">{mengetahui1Name}</p>
                <p className="italic text-black">{mengetahui1Position}</p>
              </div>
            </div>

            {/* Right: Dept Head HR */}
            <div className="col-span-4 flex flex-col justify-end items-center text-center min-h-[125px]">
              <div className="leading-snug">
                <p className="font-bold text-black">{mengetahui2Name}</p>
                <p className="italic text-black">{mengetahui2Position}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SuratPerintahLemburPaperDocument;
