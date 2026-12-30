import crypto from "node:crypto";
import zlib from "node:zlib";
import JSZip from "jszip";
import {
  detectImageMimeFromMagicBytes,
  type ValidatedAiImage,
} from "@/lib/aiImageUtils";
import {
  MAX_AI_FILE_BYTES,
  MAX_AI_VISION_IMAGE_BYTES,
  getFileExtension,
  inferClientAttachmentCategory,
  type AiAttachmentCategory,
} from "@/lib/aiFileTypes";

export const MAX_EXTRACTED_CHARS_PER_FILE = 48_000;
export const MAX_EXTRACTED_CHARS_TOTAL = 120_000;
export const MAX_STORED_FILE_EXCERPT_CHARS = 32_000;

const MAX_ZIP_ENTRIES_LISTED = 500;
const MAX_ZIP_FILES_READ = 60;
const MAX_ZIP_ENTRY_READ_BYTES = 2 * 1024 * 1024; // 2 MB max uncompressed per entry
const MAX_ZIP_TOTAL_READ_BYTES = 12 * 1024 * 1024; // 12 MB max uncompressed read per archive
const MAX_PDF_PAGES = 80;
const MAX_XLSX_ROWS_PER_SHEET = 250;
const MAX_XLSX_COLS = 30;
const MAX_BINARY_STRINGS_CHARS = 4_500;

const ARCHIVE_IGNORE_RE =
  /(?:^|\/)(?:__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini)(?:\/|$)/i;
const ARCHIVE_LOW_PRIORITY_DIR_RE =
  /(?:^|\/)(?:node_modules|\.git|vendor|\.next|dist|build|coverage|__pycache__)(?:\/|$)/i;

const TEXT_EXTENSIONS = new Set([
  "txt", "md", "markdown", "log", "csv", "tsv", "json", "jsonl", "geojson", "xml",
  "svg", "yaml", "yml", "toml", "ini", "cfg", "conf", "config", "env", "properties",
  "rsc", "sql", "sh", "bash", "zsh", "fish", "bat", "cmd", "ps1", "psm1", "js",
  "mjs", "cjs", "ts", "mts", "cts", "tsx", "jsx", "py", "pyw", "php", "go", "rs",
  "java", "kt", "kts", "scala", "swift", "c", "h", "cpp", "cc", "cxx", "hpp", "cs",
  "rb", "pl", "pm", "lua", "r", "m", "html", "htm", "xhtml", "css", "scss", "sass",
  "less", "vue", "svelte", "astro", "prisma", "graphql", "gql", "dockerfile",
  "gitignore", "gitattributes", "editorconfig", "htaccess", "nginx", "tf", "hcl",
  "diff", "patch", "tex", "rst", "adoc", "makefile", "cmake", "gradle", "pom",
  "manifest", "lock", "reg", "inf", "vbs", "awk", "sed", "proto", "srt", "vtt",
  "ics", "eml", "mbox",
]);

const TEXT_BASENAMES = new Set([
  "dockerfile", "makefile", "jenkinsfile", "procfile", "rakefile", "gemfile",
  "vagrantfile", "readme", "license", "changelog", "notice", "authors", "todo",
  ".env", ".env.local", ".env.production", ".env.development", ".env.example",
  ".gitignore", ".dockerignore", ".editorconfig", ".htaccess", "hosts",
]);

export interface ParsedAiAttachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  category: AiAttachmentCategory;
  fileExt: string;
  sha256Short: string;
  summary: string;
  entryCount?: number;
  pageCount?: number;
  truncated?: boolean;
  extractedText: string;
  /** Non-null when this file itself is a vision-compatible PNG/JPG/WEBP/GIF */
  visionImage?: ValidatedAiImage;
  /** Small PNG/JPG/WEBP images found inside a ZIP archive (optional vision forwarding) */
  nestedImages?: ValidatedAiImage[];
}

export function sanitizeUploadFilename(raw: string, fallback = "lampiran"): string {
  const cleaned = String(raw || "")
    .replace(/\0/g, "")
    .replace(/[\r\n\t]/g, " ")
    .trim();
  const base = cleaned.split(/[/\\]/).pop() || cleaned;
  const safe = base.replace(/^\.+/, "").trim();
  return (safe || fallback).slice(0, 120);
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    })
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function truncateText(text: string, maxChars: number): { text: string; truncated: boolean } {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\0/g, "").trim();
  if (normalized.length <= maxChars) {
    return { text: normalized, truncated: false };
  }
  return {
    text:
      normalized.slice(0, maxChars).trimEnd() +
      `\n\n[... terpotong karena melebihi batas ${maxChars.toLocaleString("id-ID")} karakter; total asli ${normalized.length.toLocaleString("id-ID")} karakter ...]`,
    truncated: true,
  };
}

function looksLikeUtf8Text(buf: Buffer): boolean {
  if (buf.length === 0) return true;
  const sampleLen = Math.min(buf.length, 8192);
  let suspicious = 0;
  let nulls = 0;

  for (let i = 0; i < sampleLen; i++) {
    const b = buf[i];
    if (b === 0x00) {
      nulls++;
      continue;
    }
    // Control bytes excluding tab/LF/CR/FF/VT/ESC
    if (b < 0x09 || (b > 0x0d && b < 0x1b) || (b > 0x1b && b < 0x20)) {
      suspicious++;
    }
  }
  if (nulls > 0) return false;
  if (suspicious / sampleLen > 0.05) return false;

  // Verify UTF-8 decoding doesn't produce mostly replacement chars
  const decoded = buf.subarray(0, sampleLen).toString("utf8");
  const replacements = (decoded.match(/\uFFFD/g) || []).length;
  return replacements / Math.max(1, decoded.length) < 0.02;
}

function detectBinarySignature(buf: Buffer): string | null {
  if (buf.length < 4) return null;
  if (buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05)) return "ZIP / OOXML Archive";
  if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) return "PDF Document";
  if (buf[0] === 0x1f && buf[1] === 0x8b) return "GZIP Compressed Archive";
  if (buf.length >= 6 && buf.subarray(0, 6).equals(Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]))) return "7-Zip Archive";
  if (buf.length >= 7 && buf.subarray(0, 6).toString("ascii") === "Rar!\x1a\x07") return "RAR Archive";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) {
    return "Microsoft OLE2 Legacy Document (.doc/.xls/.ppt/.msg)";
  }
  if (buf.length >= 16 && buf.subarray(0, 15).toString("ascii") === "SQLite format 3") return "SQLite 3 Database";
  if (buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return "Linux ELF Executable/Library";
  if (buf[0] === 0x4d && buf[1] === 0x5a) return "Windows PE Executable/DLL (.exe/.dll)";
  if (buf[0] === 0xca && buf[1] === 0xfe && buf[2] === 0xba && buf[3] === 0xbe) return "Java Class / Mach-O Universal Binary";
  if (buf[0] === 0x00 && buf[1] === 0x61 && buf[2] === 0x73 && buf[3] === 0x6d) return "WebAssembly Module (.wasm)";
  if (buf[0] === 0x42 && buf[1] === 0x4d) return "BMP Bitmap Image";
  if (
    (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
    (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)
  ) {
    return "TIFF Image";
  }
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) return "ICO Icon Image";
  if (buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("ascii").replace(/[^\x20-\x7e]/g, "");
    return `MP4 / ISO Media Container (${brand || "media"})`;
  }
  if (buf.subarray(0, 3).toString("ascii") === "ID3" || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) {
    return "MP3 Audio Stream";
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WAVE") {
    return "WAV Audio File";
  }
  if (buf.subarray(0, 4).toString("ascii") === "fLaC") return "FLAC Audio File";
  if (buf.subarray(0, 4).toString("ascii") === "OggS") return "Ogg Media Container";
  if (
    (buf[0] === 0xd4 && buf[1] === 0xc3 && buf[2] === 0xb2 && buf[3] === 0xa1) ||
    (buf[0] === 0xa1 && buf[1] === 0xb2 && buf[2] === 0xc3 && buf[3] === 0xd4) ||
    (buf[0] === 0x0a && buf[1] === 0x0d && buf[2] === 0x0d && buf[3] === 0x0a)
  ) {
    return "Packet Capture (PCAP / PCAPNG)";
  }
  if (buf.length >= 262 && buf.subarray(257, 262).toString("ascii") === "ustar") {
    return "TAR Archive";
  }
  return null;
}

function isTarBuffer(buf: Buffer): boolean {
  return buf.length >= 512 && buf.subarray(257, 262).toString("ascii") === "ustar";
}

function isZipBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07)
  );
}

function isPdfBuffer(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
}

function isGzipBuffer(buf: Buffer): boolean {
  return buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
}

function extractReadableStrings(buf: Buffer, maxChars = MAX_BINARY_STRINGS_CHARS): string {
  // Scan up to first 512 KB so huge binaries stay fast
  const scanLen = Math.min(buf.length, 512 * 1024);
  const found: string[] = [];
  const seen = new Set<string>();
  let total = 0;
  let current = "";

  const pushCurrent = () => {
    const t = current.trim();
    if (t.length >= 6 && /[A-Za-z0-9]/.test(t) && !seen.has(t)) {
      seen.add(t);
      found.push(t.slice(0, 160));
      total += Math.min(t.length, 160) + 1;
    }
    current = "";
  };

  for (let i = 0; i < scanLen && total < maxChars; i++) {
    const b = buf[i];
    if (b >= 0x20 && b <= 0x7e) {
      current += String.fromCharCode(b);
      if (current.length > 200) pushCurrent();
    } else {
      if (current.length >= 6) pushCurrent();
      else current = "";
    }
  }
  if (current.length >= 6 && total < maxChars) pushCurrent();

  return found.slice(0, 140).join("\n");
}

function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function extractOoxmlParagraphText(xml: string): string {
  return decodeXmlEntities(
    xml
      .replace(/<w:tab\b[^>]*\/>/gi, "\t")
      .replace(/<w:br\b[^>]*\/>/gi, "\n")
      .replace(/<\/w:tc>/gi, " | ")
      .replace(/<\/w:tr>/gi, "\n")
      .replace(/<\/w:p>/gi, "\n")
      .replace(/<\/a:p>/gi, "\n")
      .replace(/<\/text:p>/gi, "\n")
      .replace(/<\/text:h>/gi, "\n")
      .replace(/<\/table:table-cell>/gi, " | ")
      .replace(/<\/table:table-row>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripRtfMarkup(raw: string): string {
  return raw
    .replace(/\\par[d]?\b/g, "\n")
    .replace(/\\tab\b/g, "\t")
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\{\\[^{}]*\}/g, "")
    .replace(/\\[a-zA-Z]+-?\d* ?/g, "")
    .replace(/[{}]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function parseDocxBuffer(buf: Buffer): Promise<{ text: string; summary: string }> {
  const zip = await JSZip.loadAsync(buf);
  const parts: string[] = [];

  const headerKeys = Object.keys(zip.files)
    .filter((k) => /^word\/header\d+\.xml$/i.test(k) && !zip.files[k].dir)
    .sort();
  for (const key of headerKeys.slice(0, 3)) {
    const t = extractOoxmlParagraphText(await zip.file(key)!.async("string"));
    if (t) parts.push(`[Header]\n${t}`);
  }

  const docFile = zip.file("word/document.xml");
  if (docFile) {
    const t = extractOoxmlParagraphText(await docFile.async("string"));
    if (t) parts.push(t);
  }

  const extraXml = ["word/footnotes.xml", "word/comments.xml"];
  for (const key of extraXml) {
    const f = zip.file(key);
    if (f) {
      const t = extractOoxmlParagraphText(await f.async("string"));
      if (t) parts.push(`[${key.replace("word/", "")}]\n${t}`);
    }
  }

  const footerKeys = Object.keys(zip.files)
    .filter((k) => /^word\/footer\d+\.xml$/i.test(k) && !zip.files[k].dir)
    .sort();
  for (const key of footerKeys.slice(0, 2)) {
    const t = extractOoxmlParagraphText(await zip.file(key)!.async("string"));
    if (t) parts.push(`[Footer]\n${t}`);
  }

  const mediaCount = Object.keys(zip.files).filter(
    (k) => k.startsWith("word/media/") && !zip.files[k].dir
  ).length;

  const combined = parts.join("\n\n").trim();
  const note =
    mediaCount > 0 ? `\n\n[Catatan: Dokumen Word berisi ${mediaCount} gambar tersemat]` : "";
  return {
    text: (combined || "(Dokumen Word kosong atau tidak memiliki teks terbaca)") + note,
    summary: `Dokumen Word (${combined.length.toLocaleString("id-ID")} karakter${
      mediaCount > 0 ? `, ${mediaCount} gambar` : ""
    })`,
  };
}

async function parsePptxBuffer(buf: Buffer): Promise<{
  text: string;
  summary: string;
  pageCount: number;
}> {
  const zip = await JSZip.loadAsync(buf);
  const slideKeys = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k) && !zip.files[k].dir)
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || "0", 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || "0", 10);
      return na - nb;
    });

  const sections: string[] = [];
  for (const key of slideKeys.slice(0, 120)) {
    const slideNum = key.match(/slide(\d+)\.xml/i)?.[1] || "?";
    const slideText = extractOoxmlParagraphText(await zip.file(key)!.async("string"));
    let block = `=== Slide ${slideNum} ===\n${slideText || "(tanpa teks)"}`;

    const noteFile = zip.file(`ppt/notesSlides/notesSlide${slideNum}.xml`);
    if (noteFile) {
      const noteText = extractOoxmlParagraphText(await noteFile.async("string"));
      if (noteText) block += `\n[Catatan Presenter]: ${noteText}`;
    }
    sections.push(block);
  }

  const mediaCount = Object.keys(zip.files).filter(
    (k) => k.startsWith("ppt/media/") && !zip.files[k].dir
  ).length;

  return {
    text: sections.join("\n\n") || "(Presentasi PPTX kosong)",
    summary: `Presentasi PPTX (${slideKeys.length} slide${
      mediaCount > 0 ? `, ${mediaCount} media` : ""
    })`,
    pageCount: slideKeys.length,
  };
}

function formatExcelCellValue(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return String(val).replace(/[\r\n]+/g, " ").trim();
  }
  if (val instanceof Date) {
    return val.toISOString().split("T")[0];
  }
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if ("result" in obj && obj.result !== undefined) return formatExcelCellValue(obj.result);
    if (Array.isArray(obj.richText)) {
      return obj.richText
        .map((rt: any) => String(rt?.text || ""))
        .join("")
        .replace(/[\r\n]+/g, " ")
        .trim();
    }
    if ("text" in obj && typeof obj.text === "string") return obj.text.replace(/[\r\n]+/g, " ").trim();
    if ("hyperlink" in obj && typeof obj.hyperlink === "string") return obj.hyperlink;
  }
  return String(val).slice(0, 120);
}

async function parseXlsxBuffer(buf: Buffer): Promise<{
  text: string;
  summary: string;
  sheetCount: number;
}> {
  try {
    const excelMod: any = await import("exceljs");
    const ExcelJS = excelMod?.default || excelMod;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as any);

    const sheetBlocks: string[] = [];
    let totalRowsCounted = 0;

    for (const ws of wb.worksheets) {
      const rowsText: string[] = [];
      let shownRows = 0;
      const actualRowCount = ws.rowCount;
      totalRowsCounted += actualRowCount;

      ws.eachRow({ includeEmpty: false }, (row: any, rowNumber: number) => {
        if (shownRows >= MAX_XLSX_ROWS_PER_SHEET) return;
        const values = Array.isArray(row.values) ? row.values.slice(1, MAX_XLSX_COLS + 1) : [];
        const formatted = values.map(formatExcelCellValue);
        while (formatted.length > 0 && formatted[formatted.length - 1] === "") {
          formatted.pop();
        }
        if (formatted.length > 0) {
          rowsText.push(`R${rowNumber}: ${formatted.join(" | ")}`);
          shownRows++;
        }
      });

      const truncatedNote =
        actualRowCount > MAX_XLSX_ROWS_PER_SHEET
          ? `\n[... ${actualRowCount - MAX_XLSX_ROWS_PER_SHEET} baris lainnya dipersingkat ...]`
          : "";
      sheetBlocks.push(
        `=== Sheet: ${ws.name} (${actualRowCount} baris) ===\n${
          rowsText.join("\n") || "(sheet kosong)"
        }${truncatedNote}`
      );
    }

    return {
      text: sheetBlocks.join("\n\n") || "(Workbook Excel kosong)",
      summary: `Excel (${wb.worksheets.length} sheet, ${totalRowsCounted} baris)`,
      sheetCount: wb.worksheets.length,
    };
  } catch {
    // Fallback raw XML extraction using JSZip for unusual OOXML Excel files
    const zip = await JSZip.loadAsync(buf);
    const sharedFile = zip.file("xl/sharedStrings.xml");
    const sharedText = sharedFile
      ? extractOoxmlParagraphText(await sharedFile.async("string"))
      : "";
    const sheetKeys = Object.keys(zip.files)
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort();
    return {
      text: sharedText || "(Gagal membaca tabel Excel secara penuh; struktur XML tidak standar)",
      summary: `Excel fallback (${sheetKeys.length} sheet)`,
      sheetCount: sheetKeys.length,
    };
  }
}

async function parseOpenDocumentBuffer(buf: Buffer, label: string): Promise<{
  text: string;
  summary: string;
}> {
  const zip = await JSZip.loadAsync(buf);
  const contentFile = zip.file("content.xml");
  if (!contentFile) {
    return {
      text: `(File ${label} tidak memiliki content.xml terbaca)`,
      summary: `${label} (tanpa teks)`,
    };
  }
  const text = extractOoxmlParagraphText(await contentFile.async("string"));
  return {
    text: text || `(File ${label} kosong)`,
    summary: `${label} (${text.length.toLocaleString("id-ID")} karakter)`,
  };
}

async function parsePdfBuffer(buf: Buffer): Promise<{
  text: string;
  summary: string;
  pageCount: number;
}> {
  try {
    const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjsLib.getDocument({
      data: new Uint8Array(buf),
      useSystemFonts: true,
      disableFontFace: true,
      verbosity: 0,
    });
    const pdf = await task.promise;
    const totalPages = pdf.numPages;
    const pagesToRead = Math.min(totalPages, MAX_PDF_PAGES);
    const chunks: string[] = [];
    let accLen = 0;

    for (let i = 1; i <= pagesToRead; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      const pageText = (tc.items as Array<Record<string, unknown>>)
        .map((item) => {
          const str = typeof item.str === "string" ? item.str : "";
          return item.hasEOL ? `${str}\n` : `${str} `;
        })
        .join("")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      if (pageText) {
        const section = `--- Halaman ${i}/${totalPages} ---\n${pageText}`;
        chunks.push(section);
        accLen += section.length;
      }
      if (accLen >= MAX_EXTRACTED_CHARS_PER_FILE * 1.2) {
        chunks.push(`[... berhenti membaca di halaman ${i}/${totalPages} karena batas karakter ...]`);
        break;
      }
    }

    await (pdf as any).destroy?.().catch?.(() => {});

    const combined = chunks.join("\n\n").trim();
    if (!combined) {
      return {
        text: `(PDF memiliki ${totalPages} halaman, tetapi tidak ada teks selectable yang ditemukan — kemungkinan berupa hasil scan/gambar.)`,
        summary: `PDF scan/gambar (${totalPages} hal)`,
        pageCount: totalPages,
      };
    }

    return {
      text: combined,
      summary: `PDF (${totalPages} hal, ${combined.length.toLocaleString("id-ID")} karakter)`,
      pageCount: totalPages,
    };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : "unknown error";
    return {
      text: `(Gagal mengekstrak teks PDF: ${errMsg}. Ukuran file: ${formatByteSize(buf.length)})`,
      summary: "PDF (gagal ekstraksi teks)",
      pageCount: 0,
    };
  }
}

interface TarEntry {
  name: string;
  size: number;
  isDir: boolean;
  data: Buffer;
}

function parseTarEntries(buf: Buffer): TarEntry[] {
  const entries: TarEntry[] = [];
  let offset = 0;

  while (offset + 512 <= buf.length && entries.length < MAX_ZIP_ENTRIES_LISTED) {
    const header = buf.subarray(offset, offset + 512);
    // Two zero blocks mark end of archive
    if (header.every((b) => b === 0)) break;

    const rawName = header.subarray(0, 100).toString("utf8").replace(/\0.*$/, "");
    const prefix = header.subarray(345, 500).toString("utf8").replace(/\0.*$/, "");
    const fullName = prefix ? `${prefix}/${rawName}` : rawName;
    const sizeOctal = header.subarray(124, 136).toString("ascii").replace(/\0.*$/, "").trim();
    const size = parseInt(sizeOctal || "0", 8);
    const typeFlag = header[156];
    const isDir = typeFlag === 53 || fullName.endsWith("/"); // '5'

    offset += 512;
    if (!Number.isFinite(size) || size < 0 || offset + size > buf.length) break;

    const data = isDir ? Buffer.alloc(0) : buf.subarray(offset, offset + size);
    if (fullName) {
      entries.push({ name: fullName, size, isDir, data });
    }
    offset += Math.ceil(size / 512) * 512;
  }

  return entries;
}

function shouldPrioritizeArchiveFile(entryPath: string): number {
  const lower = entryPath.toLowerCase();
  const base = lower.split("/").pop() || lower;
  if (ARCHIVE_LOW_PRIORITY_DIR_RE.test(entryPath)) return 100;
  if (/^readme(\.|$)|^package\.json$|^composer\.json$|^requirements\.txt$|^dockerfile$/.test(base)) return 1;
  if (/\.(md|txt|rsc|cfg|conf|ini|env|yaml|yml|toml|json|sql|prisma)$/i.test(base)) return 2;
  if (/\.(ts|tsx|js|jsx|py|php|go|rs|java|kt|cs|c|cpp|h|sh|bat|ps1|html|css|xml)$/i.test(base)) return 3;
  if (/\.(pdf|docx|xlsx|xlsm|pptx|csv|tsv|odt|ods|odp)$/i.test(base)) return 4;
  return 10;
}

async function parseZipBuffer(
  buf: Buffer,
  archiveName: string,
  depth: number
): Promise<{
  text: string;
  summary: string;
  entryCount: number;
  truncated: boolean;
  nestedImages: ValidatedAiImage[];
}> {
  const zip = await JSZip.loadAsync(buf);
  const allEntries = Object.values(zip.files).filter(
    (entry) => !ARCHIVE_IGNORE_RE.test(entry.name)
  );
  const fileEntries = allEntries.filter((e) => !e.dir);

  const treeLines: string[] = [];
  let ignoredLowPriority = 0;
  for (const entry of allEntries.slice(0, MAX_ZIP_ENTRIES_LISTED)) {
    const rawSize = (entry as any)?._data?.uncompressedSize;
    const sizeLabel =
      entry.dir
        ? "[DIR]"
        : typeof rawSize === "number" && rawSize >= 0
        ? `(${formatByteSize(rawSize)})`
        : "";
    treeLines.push(`- ${entry.name} ${sizeLabel}`.trimEnd());
    if (!entry.dir && ARCHIVE_LOW_PRIORITY_DIR_RE.test(entry.name)) {
      ignoredLowPriority++;
    }
  }
  if (allEntries.length > MAX_ZIP_ENTRIES_LISTED) {
    treeLines.push(
      `... (+${allEntries.length - MAX_ZIP_ENTRIES_LISTED} item lainnya tidak ditampilkan)`
    );
  }

  // Sort readable candidates by importance (README/configs/source first, node_modules last)
  const candidates = [...fileEntries]
    .filter((e) => !ARCHIVE_LOW_PRIORITY_DIR_RE.test(e.name))
    .sort((a, b) => {
      const pa = shouldPrioritizeArchiveFile(a.name);
      const pb = shouldPrioritizeArchiveFile(b.name);
      if (pa !== pb) return pa - pb;
      return a.name.localeCompare(b.name);
    });

  const sections: string[] = [
    `=== Struktur Arsip: ${archiveName} (${fileEntries.length} file, ${allEntries.length - fileEntries.length} folder${
      ignoredLowPriority > 0 ? `, ${ignoredLowPriority} file dependensi/build dilewati isinya` : ""
    }) ===\n${treeLines.join("\n") || "(arsip kosong)"}`,
  ];

  let totalReadBytes = 0;
  let totalChars = sections[0].length;
  let filesExtracted = 0;
  let skippedOversized = 0;
  let truncated = false;
  const nestedImages: ValidatedAiImage[] = [];

  for (const entry of candidates) {
    if (filesExtracted >= MAX_ZIP_FILES_READ) {
      truncated = true;
      break;
    }
    if (totalReadBytes >= MAX_ZIP_TOTAL_READ_BYTES || totalChars >= MAX_EXTRACTED_CHARS_PER_FILE) {
      truncated = true;
      break;
    }

    const declaredSize = Number((entry as any)?._data?.uncompressedSize ?? -1);
    if (declaredSize > MAX_ZIP_ENTRY_READ_BYTES) {
      skippedOversized++;
      continue;
    }

    const ext = getFileExtension(entry.name);
    // Avoid wasting byte budget on obvious large media/binaries inside ZIP
    if (
      ["mp4", "mkv", "avi", "mov", "mp3", "wav", "flac", "iso", "exe", "dll", "so", "dylib", "dmg", "woff", "woff2", "ttf", "otf"].includes(
        ext
      )
    ) {
      continue;
    }

    let entryBuf: Buffer;
    try {
      entryBuf = await entry.async("nodebuffer");
    } catch {
      continue;
    }

    if (entryBuf.length > MAX_ZIP_ENTRY_READ_BYTES) {
      skippedOversized++;
      continue;
    }
    totalReadBytes += entryBuf.length;

    // Small images inside ZIP (max 2, <= 1 MB each) can be forwarded to vision
    if (depth < 1) {
      const imgMime = detectImageMimeFromMagicBytes(entryBuf);
      if (imgMime && entryBuf.length <= 1024 * 1024 && nestedImages.length < 2) {
        nestedImages.push({
          name: sanitizeUploadFilename(entry.name),
          mimeType: imgMime,
          base64: entryBuf.toString("base64"),
          sizeBytes: entryBuf.length,
        });
        filesExtracted++;
        sections.push(
          `--- [${entry.name}] (Gambar ${imgMime}, ${formatByteSize(entryBuf.length)} — diteruskan ke analisis visual) ---`
        );
        continue;
      }
    }

    // Parse nested documents / text / code inside ZIP (depth cap 1 prevents zip-bomb recursion)
    const isNestedZipOrDoc =
      ["docx", "pptx", "xlsx", "xlsm", "odt", "ods", "odp", "pdf"].includes(ext) ||
      (depth < 1 && ["zip", "gz", "tgz", "tar"].includes(ext));

    if (isNestedZipOrDoc && depth < 1) {
      const nested = await parseAiUploadedFile({
        name: entry.name,
        mimeType: "",
        buffer: entryBuf,
        depth: depth + 1,
      });
      const remainBudget = Math.max(800, Math.min(8_000, MAX_EXTRACTED_CHARS_PER_FILE - totalChars));
      const clip = truncateText(nested.extractedText, remainBudget);
      const block = `--- [${entry.name}] (${nested.summary}) ---\n${clip.text}`;
      sections.push(block);
      totalChars += block.length;
      if (clip.truncated) truncated = true;
      filesExtracted++;
      continue;
    }

    if (looksLikeUtf8Text(entryBuf)) {
      const rawText = entryBuf.toString("utf8");
      const remainBudget = Math.max(600, Math.min(6_500, MAX_EXTRACTED_CHARS_PER_FILE - totalChars));
      const clip = truncateText(rawText, remainBudget);
      const block = `--- [${entry.name}] (${formatByteSize(entryBuf.length)}) ---\n${clip.text}`;
      sections.push(block);
      totalChars += block.length;
      if (clip.truncated) truncated = true;
      filesExtracted++;
    }
  }

  if (truncated || skippedOversized > 0) {
    sections.push(
      `[Catatan arsip: ${filesExtracted} dari ${fileEntries.length} file dibaca isinya${
        skippedOversized > 0 ? `, ${skippedOversized} file >2 MB dilewati isinya` : ""
      }${truncated ? ", sebagian file lain dipersingkat karena batas konteks" : ""}.]`
    );
  }

  return {
    text: sections.join("\n\n"),
    summary: `Arsip ZIP (${fileEntries.length} file, ${filesExtracted} terbaca)`,
    entryCount: fileEntries.length,
    truncated,
    nestedImages,
  };
}

async function parseTarArchiveBuffer(
  buf: Buffer,
  archiveName: string,
  depth: number
): Promise<{
  text: string;
  summary: string;
  entryCount: number;
  truncated: boolean;
}> {
  const entries = parseTarEntries(buf).filter((e) => !ARCHIVE_IGNORE_RE.test(e.name));
  const files = entries.filter((e) => !e.isDir);
  const treeLines = entries
    .slice(0, MAX_ZIP_ENTRIES_LISTED)
    .map((e) => `- ${e.name} ${e.isDir ? "[DIR]" : `(${formatByteSize(e.size)})`}`);
  const sections = [
    `=== Struktur Arsip TAR: ${archiveName} (${files.length} file) ===\n${treeLines.join("\n") || "(kosong)"}`,
  ];

  let totalChars = sections[0].length;
  let readCount = 0;
  let truncated = false;

  const sorted = [...files]
    .filter((f) => !ARCHIVE_LOW_PRIORITY_DIR_RE.test(f.name))
    .sort((a, b) => shouldPrioritizeArchiveFile(a.name) - shouldPrioritizeArchiveFile(b.name));

  for (const f of sorted) {
    if (readCount >= MAX_ZIP_FILES_READ || totalChars >= MAX_EXTRACTED_CHARS_PER_FILE) {
      truncated = true;
      break;
    }
    if (f.data.length > MAX_ZIP_ENTRY_READ_BYTES) continue;
    const ext = getFileExtension(f.name);
    if (depth < 1 && ["pdf", "docx", "xlsx", "pptx"].includes(ext)) {
      const nested = await parseAiUploadedFile({
        name: f.name,
        mimeType: "",
        buffer: f.data,
        depth: depth + 1,
      });
      const clip = truncateText(nested.extractedText, Math.min(6_500, MAX_EXTRACTED_CHARS_PER_FILE - totalChars));
      const block = `--- [${f.name}] (${nested.summary}) ---\n${clip.text}`;
      sections.push(block);
      totalChars += block.length;
      readCount++;
    } else if (looksLikeUtf8Text(f.data)) {
      const clip = truncateText(
        f.data.toString("utf8"),
        Math.min(6_000, MAX_EXTRACTED_CHARS_PER_FILE - totalChars)
      );
      const block = `--- [${f.name}] (${formatByteSize(f.data.length)}) ---\n${clip.text}`;
      sections.push(block);
      totalChars += block.length;
      readCount++;
    }
  }

  return {
    text: sections.join("\n\n"),
    summary: `Arsip TAR (${files.length} file, ${readCount} terbaca)`,
    entryCount: files.length,
    truncated,
  };
}

export async function parseAiUploadedFile(params: {
  name: string;
  mimeType?: string;
  buffer: Buffer;
  depth?: number;
  index?: number;
}): Promise<ParsedAiAttachment> {
  const depth = params.depth ?? 0;
  const idx = params.index ?? 1;
  const safeName = sanitizeUploadFilename(params.name, `file-${idx}`);
  const fileExt = getFileExtension(safeName);
  const baseLower = safeName.toLowerCase();
  const mimeType = String(params.mimeType || "application/octet-stream").toLowerCase().trim();
  const buf = params.buffer;

  if (buf.length > MAX_AI_FILE_BYTES) {
    throw new Error(
      `Ukuran '${safeName}' (${formatByteSize(buf.length)}) melebihi batas maksimum ${formatByteSize(MAX_AI_FILE_BYTES)}.`
    );
  }

  const sha256Short = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 12);
  const id = `att-${Date.now()}-${idx}-${crypto.randomBytes(3).toString("hex")}`;

  // 1. Vision-supported raster images (PNG/JPG/WEBP/GIF) via magic bytes
  const magicImgMime = detectImageMimeFromMagicBytes(buf);
  if (magicImgMime && fileExt !== "svg") {
    if (buf.length <= MAX_AI_VISION_IMAGE_BYTES) {
      return {
        id,
        name: safeName,
        mimeType: magicImgMime,
        sizeBytes: buf.length,
        category: "image",
        fileExt: fileExt || (magicImgMime === "image/jpeg" ? "jpg" : magicImgMime.split("/")[1]),
        sha256Short,
        summary: `Gambar ${magicImgMime.replace("image/", "").toUpperCase()} (${formatByteSize(buf.length)})`,
        extractedText: "",
        visionImage: {
          name: safeName,
          mimeType: magicImgMime,
          base64: buf.toString("base64"),
          sizeBytes: buf.length,
        },
      };
    }
    return {
      id,
      name: safeName,
      mimeType: magicImgMime,
      sizeBytes: buf.length,
      category: "image",
      fileExt: fileExt || "img",
      sha256Short,
      summary: `Gambar besar (${formatByteSize(buf.length)} — >5 MB, hanya metadata)`,
      extractedText: `File gambar '${safeName}' bertipe ${magicImgMime} berukuran ${formatByteSize(buf.length)} (SHA-256: ${sha256Short}). Ukuran gambar melebihi batas 5 MB untuk dikirim langsung sebagai payload visual model.`,
    };
  }

  // 2. Office Open XML & OpenDocument (must check before generic ZIP because they are ZIP containers!)
  if (isZipBuffer(buf)) {
    if (fileExt === "docx") {
      try {
        const doc = await parseDocxBuffer(buf);
        const clip = truncateText(doc.text, MAX_EXTRACTED_CHARS_PER_FILE);
        return {
          id,
          name: safeName,
          mimeType: mimeType || "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          sizeBytes: buf.length,
          category: "document",
          fileExt,
          sha256Short,
          summary: doc.summary,
          truncated: clip.truncated,
          extractedText: clip.text,
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "struktur tidak valid";
        return {
          id,
          name: safeName,
          mimeType: mimeType || "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          sizeBytes: buf.length,
          category: "document",
          fileExt,
          sha256Short,
          summary: "DOCX gagal dibaca",
          extractedText: `File Word '${safeName}' (${formatByteSize(buf.length)}, SHA-256: ${sha256Short}) tidak dapat diekstrak: ${msg}.`,
        };
      }
    }
    if (fileExt === "pptx") {
      try {
        const ppt = await parsePptxBuffer(buf);
        const clip = truncateText(ppt.text, MAX_EXTRACTED_CHARS_PER_FILE);
        return {
          id,
          name: safeName,
          mimeType: mimeType || "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          sizeBytes: buf.length,
          category: "presentation",
          fileExt,
          sha256Short,
          summary: ppt.summary,
          pageCount: ppt.pageCount,
          truncated: clip.truncated,
          extractedText: clip.text,
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "struktur tidak valid";
        return {
          id,
          name: safeName,
          mimeType: mimeType || "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          sizeBytes: buf.length,
          category: "presentation",
          fileExt,
          sha256Short,
          summary: "PPTX gagal dibaca",
          extractedText: `File PowerPoint '${safeName}' (${formatByteSize(buf.length)}, SHA-256: ${sha256Short}) tidak dapat diekstrak: ${msg}.`,
        };
      }
    }
    if (fileExt === "xlsx" || fileExt === "xlsm") {
      try {
        const xls = await parseXlsxBuffer(buf);
        const clip = truncateText(xls.text, MAX_EXTRACTED_CHARS_PER_FILE);
        return {
          id,
          name: safeName,
          mimeType: mimeType || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          sizeBytes: buf.length,
          category: "spreadsheet",
          fileExt,
          sha256Short,
          summary: xls.summary,
          pageCount: xls.sheetCount,
          truncated: clip.truncated,
          extractedText: clip.text,
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "struktur tidak valid";
        return {
          id,
          name: safeName,
          mimeType: mimeType || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          sizeBytes: buf.length,
          category: "spreadsheet",
          fileExt,
          sha256Short,
          summary: "Excel gagal dibaca",
          extractedText: `File Excel '${safeName}' (${formatByteSize(buf.length)}, SHA-256: ${sha256Short}) tidak dapat diekstrak: ${msg}.`,
        };
      }
    }
    if (fileExt === "odt" || fileExt === "ods" || fileExt === "odp") {
      const label =
        fileExt === "odt" ? "OpenDocument Text" : fileExt === "ods" ? "OpenDocument Sheet" : "OpenDocument Slides";
      try {
        const od = await parseOpenDocumentBuffer(buf, label);
        const clip = truncateText(od.text, MAX_EXTRACTED_CHARS_PER_FILE);
        return {
          id,
          name: safeName,
          mimeType: mimeType || "application/octet-stream",
          sizeBytes: buf.length,
          category: fileExt === "ods" ? "spreadsheet" : fileExt === "odp" ? "presentation" : "document",
          fileExt,
          sha256Short,
          summary: od.summary,
          truncated: clip.truncated,
          extractedText: clip.text,
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "struktur tidak valid";
        return {
          id,
          name: safeName,
          mimeType: mimeType || "application/octet-stream",
          sizeBytes: buf.length,
          category: fileExt === "ods" ? "spreadsheet" : fileExt === "odp" ? "presentation" : "document",
          fileExt,
          sha256Short,
          summary: `${label} gagal dibaca`,
          extractedText: `File '${safeName}' (${formatByteSize(buf.length)}, SHA-256: ${sha256Short}) tidak dapat diekstrak: ${msg}.`,
        };
      }
    }

    // Generic ZIP archive (.zip, .jar, .apk, .whl, .xpi, .crx, etc.)
    try {
      const zipRes = await parseZipBuffer(buf, safeName, depth);
      const clip = truncateText(zipRes.text, MAX_EXTRACTED_CHARS_PER_FILE);
      return {
        id,
        name: safeName,
        mimeType: mimeType || "application/zip",
        sizeBytes: buf.length,
        category: "archive",
        fileExt: fileExt || "zip",
        sha256Short,
        summary: zipRes.summary,
        entryCount: zipRes.entryCount,
        truncated: clip.truncated || zipRes.truncated,
        extractedText: clip.text,
        nestedImages: zipRes.nestedImages,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Arsip ZIP tidak valid atau terenkripsi";
      return {
        id,
        name: safeName,
        mimeType: mimeType || "application/zip",
        sizeBytes: buf.length,
        category: "archive",
        fileExt: fileExt || "zip",
        sha256Short,
        summary: "Arsip ZIP gagal diekstrak",
        extractedText: `File '${safeName}' terdeteksi sebagai arsip ZIP (${formatByteSize(buf.length)}, SHA-256: ${sha256Short}), namun tidak dapat diekstrak: ${msg}.`,
      };
    }
  }

  // 3. PDF documents
  if (isPdfBuffer(buf) || fileExt === "pdf") {
    const pdfRes = await parsePdfBuffer(buf);
    const clip = truncateText(pdfRes.text, MAX_EXTRACTED_CHARS_PER_FILE);
    return {
      id,
      name: safeName,
      mimeType: "application/pdf",
      sizeBytes: buf.length,
      category: "pdf",
      fileExt: fileExt || "pdf",
      sha256Short,
      summary: pdfRes.summary,
      pageCount: pdfRes.pageCount,
      truncated: clip.truncated,
      extractedText: clip.text,
    };
  }

  // 4. GZIP / TAR.GZ / TGZ archives
  if (isGzipBuffer(buf) || fileExt === "gz" || fileExt === "tgz") {
    try {
      const unzipped = zlib.gunzipSync(buf, { maxOutputLength: MAX_ZIP_TOTAL_READ_BYTES });
      if (isTarBuffer(unzipped) || fileExt === "tgz" || baseLower.endsWith(".tar.gz")) {
        const tarRes = await parseTarArchiveBuffer(unzipped, safeName, depth);
        const clip = truncateText(tarRes.text, MAX_EXTRACTED_CHARS_PER_FILE);
        return {
          id,
          name: safeName,
          mimeType: "application/gzip",
          sizeBytes: buf.length,
          category: "archive",
          fileExt: baseLower.endsWith(".tar.gz") ? "tar.gz" : fileExt || "gz",
          sha256Short,
          summary: tarRes.summary,
          entryCount: tarRes.entryCount,
          truncated: clip.truncated || tarRes.truncated,
          extractedText: clip.text,
        };
      }
      if (looksLikeUtf8Text(unzipped)) {
        const clip = truncateText(unzipped.toString("utf8"), MAX_EXTRACTED_CHARS_PER_FILE);
        return {
          id,
          name: safeName,
          mimeType: "application/gzip",
          sizeBytes: buf.length,
          category: "archive",
          fileExt: fileExt || "gz",
          sha256Short,
          summary: `File GZIP teks (${formatByteSize(unzipped.length)} setelah ekstrak)`,
          truncated: clip.truncated,
          extractedText: clip.text,
        };
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "unknown";
      return {
        id,
        name: safeName,
        mimeType: "application/gzip",
        sizeBytes: buf.length,
        category: "archive",
        fileExt: fileExt || "gz",
        sha256Short,
        summary: `Arsip GZIP (${formatByteSize(buf.length)})`,
        extractedText: `File '${safeName}' adalah arsip GZIP (${formatByteSize(buf.length)}, SHA-256: ${sha256Short}), namun tidak dapat diekstrak: ${msg}.`,
      };
    }
  }

  // 5. Plain TAR archive
  if (isTarBuffer(buf) || fileExt === "tar") {
    const tarRes = await parseTarArchiveBuffer(buf, safeName, depth);
    const clip = truncateText(tarRes.text, MAX_EXTRACTED_CHARS_PER_FILE);
    return {
      id,
      name: safeName,
      mimeType: "application/x-tar",
      sizeBytes: buf.length,
      category: "archive",
      fileExt: fileExt || "tar",
      sha256Short,
      summary: tarRes.summary,
      entryCount: tarRes.entryCount,
      truncated: clip.truncated || tarRes.truncated,
      extractedText: clip.text,
    };
  }

  // 6. RTF light text extraction
  if (fileExt === "rtf" && buf.subarray(0, 6).toString("ascii").startsWith("{\\rtf")) {
    const cleaned = stripRtfMarkup(buf.toString("latin1"));
    const clip = truncateText(cleaned, MAX_EXTRACTED_CHARS_PER_FILE);
    return {
      id,
      name: safeName,
      mimeType: "application/rtf",
      sizeBytes: buf.length,
      category: "document",
      fileExt: "rtf",
      sha256Short,
      summary: `Dokumen RTF (${cleaned.length.toLocaleString("id-ID")} karakter)`,
      truncated: clip.truncated,
      extractedText: clip.text,
    };
  }

  // 7. Any text / code / config / log / CSV / JSON / XML / RSC / extensionless text file
  const isKnownText =
    TEXT_EXTENSIONS.has(fileExt) ||
    TEXT_BASENAMES.has(baseLower) ||
    mimeType.startsWith("text/") ||
    mimeType.includes("json") ||
    mimeType.includes("xml") ||
    mimeType.includes("yaml") ||
    mimeType.includes("javascript");

  if (isKnownText || looksLikeUtf8Text(buf)) {
    let textContent = buf.toString("utf8");
    // Pretty-format compact JSON for easier AI readability when reasonably sized
    if (fileExt === "json" && buf.length <= 200 * 1024) {
      try {
        textContent = JSON.stringify(JSON.parse(textContent), null, 2);
      } catch {
        // leave original JSON/JSONC as-is
      }
    }
    const lineCount = textContent.split(/\r?\n/).length;
    const category = inferClientAttachmentCategory(safeName, mimeType);
    const finalCat: AiAttachmentCategory = category === "binary" ? "text" : category;
    const clip = truncateText(textContent, MAX_EXTRACTED_CHARS_PER_FILE);
    return {
      id,
      name: safeName,
      mimeType: mimeType === "application/octet-stream" ? "text/plain" : mimeType,
      sizeBytes: buf.length,
      category: finalCat,
      fileExt: fileExt || "txt",
      sha256Short,
      summary: `${finalCat === "code" ? "Kode" : finalCat === "config" ? "Config" : finalCat === "spreadsheet" ? "Tabel" : "Teks"} (${lineCount} baris)`,
      truncated: clip.truncated,
      extractedText: clip.text,
    };
  }

  // 8. Universal Binary Fallback (never reject any file!)
  const signature = detectBinarySignature(buf) || "Binary / Format Khusus";
  const strings = extractReadableStrings(buf);
  const category = inferClientAttachmentCategory(safeName, mimeType);
  const detailLines = [
    `Tipe Terdeteksi: ${signature}`,
    `Nama File: ${safeName}`,
    `Ukuran: ${formatByteSize(buf.length)} (${buf.length.toLocaleString("id-ID")} bytes)`,
    `MIME: ${mimeType}`,
    `SHA-256 (12 hex): ${sha256Short}`,
    `Header Hex (32 byte awal): ${buf.subarray(0, 32).toString("hex")}`,
  ];
  if (strings) {
    detailLines.push(
      `\nCuplikan string teks terbaca di dalam file:\n${strings}`
    );
  } else {
    detailLines.push(
      "\nTidak ditemukan string ASCII terbaca di 512 KB pertama file ini (kemungkinan terkompresi, terenkripsi, atau media biner)."
    );
  }
  const clip = truncateText(detailLines.join("\n"), MAX_EXTRACTED_CHARS_PER_FILE);
  return {
    id,
    name: safeName,
    mimeType,
    sizeBytes: buf.length,
    category,
    fileExt: fileExt || "bin",
    sha256Short,
    summary: signature.slice(0, 48),
    truncated: clip.truncated,
    extractedText: clip.text,
  };
}

export function formatAttachmentsForPrompt(attachments: ParsedAiAttachment[]): string {
  const docItems = attachments.filter((a) => !a.visionImage);
  if (docItems.length === 0) return "";

  const blocks: string[] = [];
  let usedChars = 0;

  for (let i = 0; i < docItems.length; i++) {
    const att = docItems[i];
    const remaining = MAX_EXTRACTED_CHARS_TOTAL - usedChars;
    if (remaining <= 500) {
      blocks.push(
        `<LAMPIRAN_FILE index="${i + 1}" name="${att.name}" size="${formatByteSize(att.sizeBytes)}" summary="${att.summary}">\n[Isi dilewati karena batas total karakter konteks per pesan tercapai.]\n</LAMPIRAN_FILE>`
      );
      continue;
    }

    const clip = truncateText(att.extractedText, remaining);
    const meta = [
      `index="${i + 1}"`,
      `name="${att.name}"`,
      `category="${att.category}"`,
      `size="${formatByteSize(att.sizeBytes)}"`,
      `sha256="${att.sha256Short}"`,
      att.entryCount !== undefined ? `entries="${att.entryCount}"` : "",
      att.pageCount !== undefined ? `pages="${att.pageCount}"` : "",
      clip.truncated || att.truncated ? `truncated="true"` : "",
    ]
      .filter(Boolean)
      .join(" ");

    const block = `<LAMPIRAN_FILE ${meta}>\nRingkasan: ${att.summary}\n\n${clip.text}\n</LAMPIRAN_FILE>`;
    blocks.push(block);
    usedChars += block.length;
  }

  return `Berikut adalah lampiran file yang diunggah Administrator (${docItems.length} file). Analisis isi file secara akurat sesuai data yang diekstrak; jika ada bagian yang terpotong atau berupa biner terkompresi/terenkripsi, sampaikan dengan jujur:\n\n${blocks.join("\n\n")}`;
}
