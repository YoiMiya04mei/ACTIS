import type { SuratPerintahLemburDocument } from '../types/suratPerintahLembur';

function parseDateParts(raw: string | null | undefined): {
  yyyy: string;
  mm: string;
  dd: string;
} | null {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return { yyyy: match[1], mm: match[2], dd: match[3] };
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return {
    yyyy: String(d.getFullYear()),
    mm: String(d.getMonth() + 1).padStart(2, '0'),
    dd: String(d.getDate()).padStart(2, '0'),
  };
}

/**
 * Formats YYYY-MM-DD as "15 - 08 - 2026" matching the top SPL header fields.
 */
export function formatSplHeaderDate(raw: string | null | undefined): string {
  const parts = parseDateParts(raw);
  if (!parts) return '-';
  return `${parts.dd} - ${parts.mm} - ${parts.yyyy}`;
}

/**
 * Formats YYYY-MM-DD as "15/08/2026" matching the SPL table Tanggal column.
 */
export function formatSplTableDate(raw: string | null | undefined): string {
  const parts = parseDateParts(raw);
  if (!parts) return '-';
  return `${parts.dd}/${parts.mm}/${parts.yyyy}`;
}

/**
 * Computes overtime duration between HH:mm start & end times (supports overnight shifts e.g. 22:00 -> 06:00 = 8 jam).
 */
export function calculateOvertimeDurationLabel(
  jamMulai?: string | null,
  jamSelesai?: string | null
): string {
  if (!jamMulai || !jamSelesai) return '';
  const m1 = jamMulai.trim().match(/^(\d{1,2}):(\d{2})$/);
  const m2 = jamSelesai.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m1 || !m2) return '';

  const startMins = parseInt(m1[1], 10) * 60 + parseInt(m1[2], 10);
  let endMins = parseInt(m2[1], 10) * 60 + parseInt(m2[2], 10);
  if (endMins <= startMins) {
    endMins += 24 * 60;
  }
  const diff = endMins - startMins;
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  if (mins === 0) return `${hrs} jam`;
  return `${hrs} jam ${mins} mnt`;
}

/**
 * Builds automatic archive code e.g. SPL-20260815-001
 */
export function generateSplArchiveCode(
  tanggalSpl: string,
  seqNumber?: number | string
): string {
  const parts = parseDateParts(tanggalSpl);
  const dateCompact = parts
    ? `${parts.yyyy}${parts.mm}${parts.dd}`
    : new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const seq =
    typeof seqNumber === 'number'
      ? String(seqNumber).padStart(3, '0')
      : String(seqNumber || '001').trim() || '001';
  return `SPL-${dateCompact}-${seq}`;
}

export function generateSuratPerintahLemburWhatsAppText(
  doc: Partial<SuratPerintahLemburDocument>
): string {
  const itemsText = (doc.items || [])
    .map((item, idx) => {
      const tgl = formatSplTableDate(item.tanggal || doc.tanggalLembur);
      const jam = `${item.jamMulai || '--:--'} - ${item.jamSelesai || '--:--'}`;
      return `${idx + 1}. *${item.namaKaryawan || '-'}* (${item.jabatan || '-'})\n   Tgl: ${tgl} • Jam: ${jam}\n   Tugas: ${item.uraianTugas || '-'}`;
    })
    .join('\n');

  return `*SURAT PERINTAH LEMBUR (SPL)*
*${doc.companyName || 'PT JEMBATAN DATA PANGRANGO'}*

*No. Arsip:* ${doc.letterNumber || doc.id || '-'}
*Tanggal SPL:* ${formatSplHeaderDate(doc.tanggalSpl)}
*Tanggal Lembur:* ${formatSplHeaderDate(doc.tanggalLembur)}
*Divisi/Departemen:* ${doc.divisi || '-'}
*Jenis Lembur:* ${doc.jenisLembur || '-'}
*Lokasi Lembur:* ${doc.lemburLokasi || '-'}
*Keterangan:* ${doc.keterangan || '-'}

*Daftar Karyawan Lembur:*
${itemsText || '-'}

*Dibuat oleh:* ${doc.dibuatOlehName || '-'} (${doc.dibuatOlehJabatan || '-'})
*Mengetahui:* ${doc.mengetahui1Name || '-'} & ${doc.mengetahui2Name || '-'}`;
}

export function generateSuratPerintahLemburFileName(
  doc: Partial<SuratPerintahLemburDocument>,
  extension: 'pdf' | 'xlsx' = 'pdf'
): string {
  const datePart = (doc.tanggalSpl || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const cleanLoc = (doc.lemburLokasi || doc.divisi || 'lembur')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);

  return `Surat-Perintah-Lembur-${datePart}-${cleanLoc || 'jdp'}.${extension}`;
}
