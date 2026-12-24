import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import ExcelJS from "exceljs";
import PptxGenJS from "pptxgenjs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { prisma } from "@/lib/prisma";

export const SUPPORTED_AI_FILE_FORMATS = [
  "docx",
  "pptx",
  "xlsx",
  "pdf",
  "csv",
  "md",
  "txt",
  "json",
  "png",
] as const;

export type AiFileFormat = (typeof SUPPORTED_AI_FILE_FORMATS)[number];

export const MAX_GENERATED_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

export interface AiDocumentTable {
  headers: string[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
}

export interface AiEmbeddedImageInput {
  file_id?: string;
  fileId?: string;
  caption?: string;
  base64?: string;
  buffer?: Buffer;
  width?: number;
  height?: number;
}

export interface AiDocumentSection {
  heading?: string;
  paragraphs?: string[];
  bullets?: string[];
  code?: string;
  table?: AiDocumentTable;
  images?: AiEmbeddedImageInput[];
}

export interface AiPresentationSlide {
  title: string;
  subtitle?: string;
  bullets?: string[];
  table?: AiDocumentTable;
  images?: AiEmbeddedImageInput[];
  notes?: string;
}

export interface AiSpreadsheetSheet {
  name: string;
  title?: string;
  columns: string[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
}

export interface AiGeneratedFileSpec {
  format: AiFileFormat;
  filename?: string;
  title: string;
  subtitle?: string;
  author?: string;
  description?: string;
  sections?: AiDocumentSection[];
  slides?: AiPresentationSlide[];
  sheets?: AiSpreadsheetSheet[];
  rawContent?: string;
  jsonData?: unknown;
}

export interface AiGeneratedFileMeta {
  id: string;
  filename: string;
  format: AiFileFormat;
  mimeType: string;
  sizeBytes: number;
  downloadUrl: string;
  description?: string;
  createdAt: string;
}

export const AI_FILE_MIME_TYPES: Record<AiFileFormat, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
  csv: "text/csv; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  json: "application/json; charset=utf-8",
  png: "image/png",
};

function readPngHeaderDims(buf: Buffer): { width: number; height: number } {
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    if (w > 0 && h > 0) return { width: w, height: h };
  }
  return { width: 1440, height: 900 };
}

function fitDimensions(
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number
): { width: number; height: number } {
  const safeW = Math.max(1, srcW || 1440);
  const safeH = Math.max(1, srcH || 900);
  const scale = Math.min(maxW / safeW, maxH / safeH, 1);
  return {
    width: Math.max(1, Math.round(safeW * scale * 100) / 100),
    height: Math.max(1, Math.round(safeH * scale * 100) / 100),
  };
}

/** Resolves image file_id references from PostgreSQL AiGeneratedFile or inline base64 buffers. */
export async function resolveEmbeddedImagesForSpec(
  spec: AiGeneratedFileSpec
): Promise<AiGeneratedFileSpec> {
  const allIds = new Set<string>();
  for (const sec of spec.sections || []) {
    for (const img of sec.images || []) {
      const id = (img.fileId || img.file_id || "").trim();
      if (id && !img.buffer && !img.base64) allIds.add(id);
    }
  }
  for (const sl of spec.slides || []) {
    for (const img of sl.images || []) {
      const id = (img.fileId || img.file_id || "").trim();
      if (id && !img.buffer && !img.base64) allIds.add(id);
    }
  }

  const dbMap = new Map<string, { buffer: Buffer; caption?: string }>();
  if (allIds.size > 0) {
    const rows = await prisma.aiGeneratedFile.findMany({
      where: { id: { in: [...allIds] }, format: "png" },
      select: { id: true, content_bytes: true, description: true },
    });
    for (const row of rows) {
      dbMap.set(row.id, {
        buffer: Buffer.from(row.content_bytes),
        caption: row.description || undefined,
      });
    }
  }

  const hydrate = (imgs?: AiEmbeddedImageInput[]): AiEmbeddedImageInput[] | undefined => {
    if (!Array.isArray(imgs) || imgs.length === 0) return undefined;
    const out: AiEmbeddedImageInput[] = [];
    for (const img of imgs) {
      const id = (img.fileId || img.file_id || "").trim();
      let buf: Buffer | undefined = img.buffer;
      let fallbackCap: string | undefined;
      if (!buf && img.base64) {
        const clean = img.base64.replace(/^data:image\/[^;]+;base64,/i, "");
        try {
          buf = Buffer.from(clean, "base64");
        } catch {
          buf = undefined;
        }
      }
      if (!buf && id && dbMap.has(id)) {
        const found = dbMap.get(id)!;
        buf = found.buffer;
        fallbackCap = found.caption;
      }
      if (buf && buf.length >= 24) {
        const dims = readPngHeaderDims(buf);
        out.push({
          ...img,
          fileId: id || undefined,
          buffer: buf,
          width: dims.width,
          height: dims.height,
          caption: img.caption || fallbackCap,
        });
      }
    }
    return out.length > 0 ? out : undefined;
  };

  return {
    ...spec,
    sections: spec.sections?.map((sec) => ({
      ...sec,
      images: hydrate(sec.images),
    })),
    slides: spec.slides?.map((sl) => ({
      ...sl,
      images: hydrate(sl.images),
    })),
  };
}

export function normalizeAiFileFormat(raw: unknown): AiFileFormat {
  const clean = String(raw || "")
    .toLowerCase()
    .trim()
    .replace(/^\./, "");
  if (clean === "word" || clean === "doc") return "docx";
  if (clean === "powerpoint" || clean === "ppt") return "pptx";
  if (clean === "excel" || clean === "xls") return "xlsx";
  if (clean === "markdown") return "md";
  if (clean === "text") return "txt";
  if ((SUPPORTED_AI_FILE_FORMATS as readonly string[]).includes(clean)) {
    return clean as AiFileFormat;
  }
  return "docx";
}

export function sanitizeDownloadFilename(rawName: string, format: AiFileFormat): string {
  const fallbackBase = `actis-ai-dokumen-${new Date().toISOString().slice(0, 10)}`;
  let base = String(rawName || "").trim();

  // If input looks like a relative/absolute filesystem path, keep only the final segment
  if (/(^\.\.[/\\]|[/\\]\.\.[/\\]|^[a-zA-Z]:[/\\]|^[/\\])/.test(base)) {
    base = base.replace(/\\/g, "/").split("/").pop() || fallbackBase;
  }

  // Strip control chars, path traversal dots, Windows reserved chars
  base = base
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\.\.+/g, ".")
    .replace(/[<>:"/\\|?*]+/g, "-")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/-+/g, "-")
    .replace(/^[._-]+|[._-]+$/g, "");

  // Remove any trailing known extension to re-apply canonical one
  base = base.replace(/\.(docx?|pptx?|xlsx?|pdf|csv|md|txt|json)$/i, "");
  base = base.replace(/^[._-]+|[._-]+$/g, "");
  if (!base) base = fallbackBase;
  if (base.length > 80) base = base.slice(0, 80).replace(/[._-]+$/g, "");
  return `${base}.${format}`;
}

export function escapeCsvCell(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? String(raw) : "";
  }
  if (typeof raw === "boolean") {
    return raw ? "Ya" : "Tidak";
  }
  let text = String(raw).replace(/\r\n/g, " ").replace(/[\r\n]/g, " ");
  // Neutralize Excel/Sheets formula injection while preserving pure negative numbers
  const isPureNumeric = /^-?\d+(?:\.\d+)?$/.test(text.trim());
  if (!isPureNumeric && /^[=+\-@\t]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function cellToDisplayString(val: unknown): string {
  if (val === null || val === undefined) return "-";
  if (typeof val === "boolean") return val ? "Ya" : "Tidak";
  if (typeof val === "number") return Number.isFinite(val) ? String(val) : "-";
  return String(val);
}

function formatWibDateTime(): string {
  try {
    return (
      new Date().toLocaleString("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }) + " WIB"
    );
  } catch {
    return new Date().toISOString();
  }
}

function sanitizeSheetName(raw: string, index: number): string {
  const cleaned = String(raw || `Sheet ${index + 1}`)
    .replace(/[:\\/?*[\]]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const name = cleaned || `Sheet ${index + 1}`;
  return name.slice(0, 31);
}

/** Ensures every section array is converted into a readable list of sheets for xlsx/csv. */
function deriveSheetsFromSpec(spec: AiGeneratedFileSpec): AiSpreadsheetSheet[] {
  if (Array.isArray(spec.sheets) && spec.sheets.length > 0) {
    return spec.sheets.map((s, i) => ({
      name: sanitizeSheetName(s.name, i),
      title: s.title || spec.title,
      columns: Array.isArray(s.columns) ? s.columns.map(String) : ["Kolom"],
      rows: Array.isArray(s.rows) ? s.rows : [],
    }));
  }

  const fromSections: AiSpreadsheetSheet[] = [];
  if (Array.isArray(spec.sections)) {
    spec.sections.forEach((sec, idx) => {
      if (sec.table && sec.table.headers?.length) {
        fromSections.push({
          name: sanitizeSheetName(sec.heading || `Data ${idx + 1}`, idx),
          title: sec.heading || spec.title,
          columns: sec.table.headers.map(String),
          rows: sec.table.rows || [],
        });
      }
    });
  }
  if (fromSections.length > 0) return fromSections;

  // Fallback sheet containing sections/raw text as structured rows
  const rows: Array<Array<string>> = [];
  if (Array.isArray(spec.sections)) {
    for (const sec of spec.sections) {
      if (sec.heading) rows.push([sec.heading, ""]);
      for (const p of sec.paragraphs || []) rows.push(["Paragraf", p]);
      for (const b of sec.bullets || []) rows.push(["Poin", b]);
      if (sec.code) rows.push(["Kode", sec.code]);
    }
  } else if (spec.rawContent) {
    for (const line of spec.rawContent.split(/\r?\n/)) {
      if (line.trim()) rows.push(["Isi", line]);
    }
  }
  return [
    {
      name: "Ringkasan",
      title: spec.title,
      columns: ["Bagian", "Konten"],
      rows: rows.length > 0 ? rows : [["Judul", spec.title]],
    },
  ];
}

/** Converts sections/rawContent into clean slides if slides[] isn't provided explicitly. */
function deriveSlidesFromSpec(spec: AiGeneratedFileSpec): AiPresentationSlide[] {
  if (Array.isArray(spec.slides) && spec.slides.length > 0) {
    return spec.slides;
  }
  const derived: AiPresentationSlide[] = [];
  if (Array.isArray(spec.sections)) {
    for (const sec of spec.sections) {
      const bullets: string[] = [
        ...(sec.paragraphs || []).map((p) => p.trim()).filter(Boolean),
        ...(sec.bullets || []).map((b) => b.trim()).filter(Boolean),
      ];
      derived.push({
        title: sec.heading || spec.title,
        bullets: bullets.slice(0, 12),
        table: sec.table,
        notes: sec.code ? `Kode / Referensi:\n${sec.code}` : undefined,
      });
    }
  } else if (spec.rawContent) {
    const lines = spec.rawContent
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (let i = 0; i < lines.length; i += 8) {
      derived.push({
        title: i === 0 ? spec.title : `${spec.title} (${Math.floor(i / 8) + 1})`,
        bullets: lines.slice(i, i + 8),
      });
    }
  }
  if (derived.length === 0) {
    derived.push({
      title: spec.title,
      bullets: [spec.subtitle || "Dokumen dibuat oleh ACTIS AI Assistant."],
    });
  }
  return derived;
}

/** Converts sheets/rawContent into sections if sections[] isn't provided explicitly. */
function deriveSectionsFromSpec(spec: AiGeneratedFileSpec): AiDocumentSection[] {
  if (Array.isArray(spec.sections) && spec.sections.length > 0) {
    return spec.sections;
  }
  if (Array.isArray(spec.sheets) && spec.sheets.length > 0) {
    return spec.sheets.map((s) => ({
      heading: s.title || s.name,
      table: {
        headers: s.columns,
        rows: s.rows,
      },
    }));
  }
  if (Array.isArray(spec.slides) && spec.slides.length > 0) {
    return spec.slides.map((sl) => ({
      heading: sl.title,
      paragraphs: sl.subtitle ? [sl.subtitle] : undefined,
      bullets: sl.bullets,
      table: sl.table,
    }));
  }
  if (spec.rawContent) {
    return [
      {
        paragraphs: spec.rawContent
          .split(/\r?\n\r?\n/)
          .map((p) => p.trim())
          .filter(Boolean),
      },
    ];
  }
  return [
    {
      paragraphs: [spec.subtitle || "Dokumen dibuat secara otomatis oleh ACTIS AI Assistant."],
    },
  ];
}

function buildInlineRuns(text: string, sizeHalfPt = 21, baseColor = "1E293B"): TextRun[] {
  const runs: TextRun[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) {
      runs.push(
        new TextRun({
          text: text.slice(last, match.index),
          size: sizeHalfPt,
          color: baseColor,
          font: "Calibri",
        })
      );
    }
    const tok = match[0];
    if (tok.startsWith("**")) {
      runs.push(
        new TextRun({
          text: tok.slice(2, -2),
          bold: true,
          size: sizeHalfPt,
          color: baseColor,
          font: "Calibri",
        })
      );
    } else {
      runs.push(
        new TextRun({
          text: tok.slice(1, -1),
          font: "Consolas",
          size: Math.max(16, sizeHalfPt - 2),
          color: "3730A3",
          shading: { type: ShadingType.CLEAR, color: "auto", fill: "EEF2FF" },
        })
      );
    }
    last = match.index + tok.length;
  }
  if (last < text.length) {
    runs.push(
      new TextRun({
        text: text.slice(last),
        size: sizeHalfPt,
        color: baseColor,
        font: "Calibri",
      })
    );
  }
  return runs.length > 0
    ? runs
    : [new TextRun({ text, size: sizeHalfPt, color: baseColor, font: "Calibri" })];
}

async function generateDocxBuffer(spec: AiGeneratedFileSpec): Promise<Buffer> {
  const sections = deriveSectionsFromSpec(spec);
  const generatedAt = formatWibDateTime();
  const children: Array<Paragraph | Table> = [];

  // Branded Top Banner Table
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
        bottom: { style: BorderStyle.SINGLE, size: 18, color: "4F46E5" },
        left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
        right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
        insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
        insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: { type: ShadingType.CLEAR, color: "auto", fill: "1E293B" },
              margins: { top: 220, bottom: 220, left: 260, right: 260 },
              children: [
                new Paragraph({
                  spacing: { after: 60 },
                  children: [
                    new TextRun({
                      text: "ACTIS AI ASSISTANT  •  DOKUMEN RESMI",
                      bold: true,
                      size: 16,
                      color: "93C5FD",
                      font: "Calibri",
                    }),
                  ],
                }),
                new Paragraph({
                  spacing: { after: 80 },
                  children: [
                    new TextRun({
                      text: spec.title,
                      bold: true,
                      size: 34,
                      color: "FFFFFF",
                      font: "Calibri",
                    }),
                  ],
                }),
                ...(spec.subtitle
                  ? [
                      new Paragraph({
                        spacing: { after: 60 },
                        children: [
                          new TextRun({
                            text: spec.subtitle,
                            size: 20,
                            color: "CBD5E1",
                            font: "Calibri",
                          }),
                        ],
                      }),
                    ]
                  : []),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `Dibuat oleh: ${spec.author || "Administrator"}  |  Tanggal: ${generatedAt}`,
                      size: 16,
                      color: "94A3B8",
                      font: "Calibri",
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  children.push(new Paragraph({ spacing: { after: 200 }, text: "" }));

  for (const sec of sections) {
    if (sec.heading) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 200, after: 90 },
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 6, color: "CBD5E1" },
          },
          children: [
            new TextRun({
              text: sec.heading,
              bold: true,
              size: 26,
              color: "1E3A8A",
              font: "Calibri",
            }),
          ],
        })
      );
    }

    for (const p of sec.paragraphs || []) {
      children.push(
        new Paragraph({
          spacing: { after: 100, line: 276 },
          children: buildInlineRuns(p, 21, "1E293B"),
        })
      );
    }

    for (const b of sec.bullets || []) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 60, line: 264 },
          children: buildInlineRuns(b, 20, "1E293B"),
        })
      );
    }

    if (sec.code) {
      const codeLines = sec.code.split(/\r?\n/);
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
            top: { style: BorderStyle.SINGLE, size: 4, color: "334155" },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: "334155" },
            left: { style: BorderStyle.SINGLE, size: 14, color: "4F46E5" },
            right: { style: BorderStyle.SINGLE, size: 4, color: "334155" },
          },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  shading: { type: ShadingType.CLEAR, color: "auto", fill: "0F172A" },
                  margins: { top: 120, bottom: 120, left: 160, right: 160 },
                  children: codeLines.map(
                    (line) =>
                      new Paragraph({
                        spacing: { after: 20 },
                        children: [
                          new TextRun({
                            text: line || " ",
                            font: "Consolas",
                            size: 16,
                            color: "6EE7B7",
                          }),
                        ],
                      })
                  ),
                }),
              ],
            }),
          ],
        })
      );
      children.push(new Paragraph({ spacing: { after: 100 }, text: "" }));
    }

    if (sec.table && sec.table.headers?.length > 0) {
      const headers = sec.table.headers.map(String);
      const dataRows = (sec.table.rows || []).slice(0, 500);
      const colPct = Math.max(5, Math.floor(100 / headers.length));

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              tableHeader: true,
              children: headers.map(
                (h) =>
                  new TableCell({
                    width: { size: colPct, type: WidthType.PERCENTAGE },
                    shading: { type: ShadingType.CLEAR, color: "auto", fill: "1E3A8A" },
                    margins: { top: 90, bottom: 90, left: 110, right: 110 },
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: h,
                            bold: true,
                            size: 18,
                            color: "FFFFFF",
                            font: "Calibri",
                          }),
                        ],
                      }),
                    ],
                  })
              ),
            }),
            ...dataRows.map(
              (r, rIdx) =>
                new TableRow({
                  children: headers.map(
                    (_h, cIdx) =>
                      new TableCell({
                        width: { size: colPct, type: WidthType.PERCENTAGE },
                        shading: {
                          type: ShadingType.CLEAR,
                          color: "auto",
                          fill: rIdx % 2 === 1 ? "F1F5F9" : "FFFFFF",
                        },
                        margins: { top: 70, bottom: 70, left: 110, right: 110 },
                        children: [
                          new Paragraph({
                            children: [
                              new TextRun({
                                text: cellToDisplayString(r?.[cIdx]),
                                size: 17,
                                color: "1E293B",
                                font: "Calibri",
                              }),
                            ],
                          }),
                        ],
                      })
                  ),
                })
            ),
          ],
        })
      );
      children.push(new Paragraph({ spacing: { after: 120 }, text: "" }));
    }

    for (const img of sec.images || []) {
      const imgBuf = img.buffer
        ? img.buffer
        : img.base64
        ? Buffer.from(img.base64.replace(/^data:image\/[^;]+;base64,/i, ""), "base64")
        : null;
      if (!imgBuf || imgBuf.length < 24) continue;
      const dims = readPngHeaderDims(imgBuf);
      const fit = fitDimensions(dims.width, dims.height, 610, 390);
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 120, after: 40 },
          children: [
            new ImageRun({
              data: imgBuf,
              transformation: {
                width: Math.round(fit.width),
                height: Math.round(fit.height),
              },
              type: "png",
            }),
          ],
        })
      );
      if (img.caption) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 140 },
            children: [
              new TextRun({
                text: `Gambar: ${img.caption}`,
                italics: true,
                size: 17,
                color: "475569",
                font: "Calibri",
              }),
            ],
          })
        );
      }
    }
  }

  const doc = new Document({
    creator: spec.author || "ACTIS AI Assistant",
    title: spec.title,
    description: spec.description || spec.subtitle || spec.title,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `ACTIS AI Assistant • ${spec.title}  |  Halaman `,
                    size: 16,
                    color: "64748B",
                    font: "Calibri",
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    size: 16,
                    color: "64748B",
                    font: "Calibri",
                  }),
                  new TextRun({
                    text: " dari ",
                    size: 16,
                    color: "64748B",
                    font: "Calibri",
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    size: 16,
                    color: "64748B",
                    font: "Calibri",
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

async function generateXlsxBuffer(spec: AiGeneratedFileSpec): Promise<Buffer> {
  const sheets = deriveSheetsFromSpec(spec);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = spec.author || "ACTIS AI Assistant";
  workbook.created = new Date();
  const usedNames = new Set<string>();

  sheets.forEach((sheetSpec, idx) => {
    let sheetName = sanitizeSheetName(sheetSpec.name, idx);
    let suffix = 2;
    while (usedNames.has(sheetName.toLowerCase())) {
      sheetName = `${sanitizeSheetName(sheetSpec.name, idx).slice(0, 27)}_${suffix++}`;
    }
    usedNames.add(sheetName.toLowerCase());

    const ws = workbook.addWorksheet(sheetName, {
      views: [{ state: "frozen", ySplit: 4 }],
    });

    const cols = sheetSpec.columns.length > 0 ? sheetSpec.columns : ["Data"];
    const totalCols = cols.length;

    // Title Banner Row
    ws.mergeCells(1, 1, 1, totalCols);
    const titleCell = ws.getCell(1, 1);
    titleCell.value = sheetSpec.title || spec.title;
    titleCell.font = { bold: true, size: 14, color: { argb: "FFFFFFFF" }, name: "Calibri" };
    titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(1).height = 28;

    // Meta Row
    ws.mergeCells(2, 1, 2, totalCols);
    const metaCell = ws.getCell(2, 1);
    metaCell.value = `Diekspor oleh ACTIS AI Assistant (${spec.author || "Administrator"}) • ${formatWibDateTime()} • Total Baris: ${sheetSpec.rows.length}`;
    metaCell.font = { italic: true, size: 9, color: { argb: "FF475569" }, name: "Calibri" };
    metaCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
    metaCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(2).height = 18;

    ws.getRow(3).height = 8;

    // Header Row
    const headerRow = ws.getRow(4);
    cols.forEach((h, cIdx) => {
      const cell = headerRow.getCell(cIdx + 1);
      cell.value = String(h);
      cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" }, name: "Calibri" };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
      cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
      cell.border = {
        top: { style: "thin", color: { argb: "FF1E3A8A" } },
        bottom: { style: "thin", color: { argb: "FF1E3A8A" } },
        left: { style: "thin", color: { argb: "FF3B82F6" } },
        right: { style: "thin", color: { argb: "FF3B82F6" } },
      };
    });
    headerRow.height = 24;

    const maxWidths = cols.map((h) => Math.max(12, String(h).length + 4));

    sheetSpec.rows.forEach((rawRow, rIdx) => {
      const excelRow = ws.getRow(5 + rIdx);
      const isAlt = rIdx % 2 === 1;
      cols.forEach((_h, cIdx) => {
        const rawVal = rawRow?.[cIdx];
        const cell = excelRow.getCell(cIdx + 1);
        if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
          cell.value = rawVal;
        } else if (typeof rawVal === "boolean") {
          cell.value = rawVal ? "Ya" : "Tidak";
        } else {
          let str = rawVal === null || rawVal === undefined ? "" : String(rawVal);
          const isPureNum = /^-?\d+(?:\.\d+)?$/.test(str.trim());
          if (str && !isPureNum && /^[=+\-@\t]/.test(str)) {
            str = `'${str}`;
          }
          cell.value = str;
        }
        cell.font = { size: 10, color: { argb: "FF1E293B" }, name: "Calibri" };
        if (isAlt) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        }
        cell.alignment = { vertical: "top", wrapText: true };
        cell.border = {
          bottom: { style: "hair", color: { argb: "FFCBD5E1" } },
          left: { style: "hair", color: { argb: "FFE2E8F0" } },
          right: { style: "hair", color: { argb: "FFE2E8F0" } },
        };
        const len = String(cell.value ?? "").length;
        if (len + 3 > maxWidths[cIdx]) {
          maxWidths[cIdx] = Math.min(48, len + 3);
        }
      });
    });

    cols.forEach((_h, cIdx) => {
      ws.getColumn(cIdx + 1).width = maxWidths[cIdx];
    });

    ws.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: Math.max(4, 4 + sheetSpec.rows.length), column: totalCols },
    };
  });

  const out = await workbook.xlsx.writeBuffer();
  return Buffer.from(out);
}

async function generatePptxBuffer(spec: AiGeneratedFileSpec): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
  pptx.author = spec.author || "ACTIS AI Assistant";
  pptx.title = spec.title;
  pptx.subject = spec.subtitle || spec.description || spec.title;

  const generatedAt = formatWibDateTime();

  // Slide 1: Cover Slide
  const cover = pptx.addSlide();
  cover.background = { color: "0F172A" };
  cover.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 0.25,
    h: 7.5,
    fill: { color: "4F46E5" },
    line: { color: "4F46E5" },
  });
  cover.addShape(pptx.ShapeType.rect, {
    x: 0.9,
    y: 1.5,
    w: 2.8,
    h: 0.42,
    fill: { color: "1E293B" },
    line: { color: "4F46E5", width: 1 },
  });
  cover.addText("ACTIS AI ASSISTANT", {
    x: 0.9,
    y: 1.5,
    w: 2.8,
    h: 0.42,
    fontSize: 11,
    bold: true,
    color: "93C5FD",
    align: "center",
    valign: "middle",
    fontFace: "Calibri",
  });
  cover.addText(spec.title, {
    x: 0.9,
    y: 2.25,
    w: 11.4,
    h: 2.0,
    fontSize: 34,
    bold: true,
    color: "FFFFFF",
    valign: "top",
    fontFace: "Calibri",
  });
  if (spec.subtitle) {
    cover.addText(spec.subtitle, {
      x: 0.9,
      y: 4.35,
      w: 10.6,
      h: 1.1,
      fontSize: 17,
      color: "CBD5E1",
      valign: "top",
      fontFace: "Calibri",
    });
  }
  cover.addText(`Disiapkan untuk: ${spec.author || "Administrator"}  •  ${generatedAt}`, {
    x: 0.9,
    y: 6.6,
    w: 11.0,
    h: 0.4,
    fontSize: 11,
    color: "94A3B8",
    fontFace: "Calibri",
  });

  // Content Slides
  const slides = deriveSlidesFromSpec(spec);
  slides.slice(0, 40).forEach((s, idx) => {
    const slide = pptx.addSlide();
    slide.background = { color: "F8FAFC" };

    // Top Accent Bar
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 13.333,
      h: 0.14,
      fill: { color: "4F46E5" },
      line: { color: "4F46E5" },
    });

    slide.addText(s.title, {
      x: 0.65,
      y: 0.42,
      w: 12.0,
      h: 0.65,
      fontSize: 24,
      bold: true,
      color: "0F172A",
      fontFace: "Calibri",
    });

    let cursorY = 1.18;
    if (s.subtitle) {
      slide.addText(s.subtitle, {
        x: 0.65,
        y: cursorY,
        w: 12.0,
        h: 0.42,
        fontSize: 13,
        italic: true,
        color: "475569",
        fontFace: "Calibri",
      });
      cursorY += 0.5;
    }

    const hasTable = Boolean(s.table && s.table.headers?.length > 0);
    const validImages = (s.images || []).filter(
      (im) => (im.buffer && im.buffer.length >= 24) || Boolean(im.base64)
    );
    const hasImage = validImages.length > 0;
    const bulletsWidth = hasImage && !hasTable ? 4.9 : 11.8;

    if (s.bullets && s.bullets.length > 0) {
      const bulletHeight = hasTable ? 1.8 : hasImage ? 5.1 : 5.2;
      slide.addText(
        s.bullets.slice(0, 12).map((b) => ({
          text: b.replace(/\*\*/g, ""),
          options: { bullet: { indent: 18 }, breakLine: true, paraSpaceAfter: 8 },
        })),
        {
          x: 0.65,
          y: cursorY,
          w: bulletsWidth,
          h: bulletHeight,
          fontSize: hasTable ? 12.5 : hasImage ? 14 : 16,
          color: "1E293B",
          valign: "top",
          fontFace: "Calibri",
        }
      );
      if (!hasImage || hasTable) {
        cursorY += bulletHeight + 0.15;
      }
    }

    if (hasImage) {
      const firstImg = validImages[0];
      const imgBuf = firstImg.buffer
        ? firstImg.buffer
        : Buffer.from(
            String(firstImg.base64 || "").replace(/^data:image\/[^;]+;base64,/i, ""),
            "base64"
          );
      const imgBoxX = hasTable ? 0.65 : s.bullets?.length ? 5.8 : 1.05;
      const imgBoxY = hasTable ? Math.min(cursorY, 4.1) : cursorY;
      const imgBoxW = hasTable ? 12.0 : s.bullets?.length ? 6.9 : 11.2;
      const imgBoxH = hasTable ? 2.5 : 5.25;
      slide.addImage({
        data: `image/png;base64,${imgBuf.toString("base64")}`,
        x: imgBoxX,
        y: imgBoxY,
        w: imgBoxW,
        h: imgBoxH,
        sizing: { type: "contain", w: imgBoxW, h: imgBoxH },
      });
      if (firstImg.caption) {
        slide.addText(firstImg.caption, {
          x: imgBoxX,
          y: Math.min(6.65, imgBoxY + imgBoxH + 0.04),
          w: imgBoxW,
          h: 0.3,
          fontSize: 9.5,
          italic: true,
          color: "475569",
          align: "center",
          fontFace: "Calibri",
        });
      }
    }

    if (hasTable && s.table) {
      const headers = s.table.headers.map((h) => ({
        text: String(h),
        options: {
          bold: true,
          color: "FFFFFF",
          fill: { color: "1E3A8A" },
          fontSize: 10,
          align: "left" as const,
        },
      }));
      const rows = (s.table.rows || []).slice(0, 12).map((r, rIdx) =>
        s.table!.headers.map((_h, cIdx) => ({
          text: cellToDisplayString(r?.[cIdx]),
          options: {
            color: "1E293B",
            fill: { color: rIdx % 2 === 1 ? "E2E8F0" : "FFFFFF" },
            fontSize: 9.5,
            align: "left" as const,
          },
        }))
      );
      slide.addTable([headers, ...rows], {
        x: 0.65,
        y: Math.min(cursorY, 4.4),
        w: 12.0,
        border: { type: "solid", color: "CBD5E1", pt: 0.5 },
        autoPage: false,
      });
    }

    if (s.notes) {
      slide.addNotes(s.notes);
    }

    // Footer
    slide.addText(`ACTIS AI Assistant  •  ${spec.title}`, {
      x: 0.65,
      y: 7.02,
      w: 9.5,
      h: 0.32,
      fontSize: 9,
      color: "64748B",
      fontFace: "Calibri",
    });
    slide.addText(`Slide ${idx + 2}`, {
      x: 11.2,
      y: 7.02,
      w: 1.5,
      h: 0.32,
      fontSize: 9,
      bold: true,
      color: "4F46E5",
      align: "right",
      fontFace: "Calibri",
    });
  });

  const out = await pptx.write({ outputType: "nodebuffer" });
  return Buffer.from(out as Buffer);
}

function generatePdfBuffer(spec: AiGeneratedFileSpec): Buffer {
  const sections = deriveSectionsFromSpec(spec);
  const maxCols = sections.reduce(
    (max, s) => Math.max(max, s.table?.headers?.length || 0),
    0
  );
  const orientation = maxCols > 6 ? "landscape" : "portrait";

  const doc = new jsPDF({ orientation, unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, "F");
  doc.setFillColor(79, 70, 229);
  doc.rect(0, 28, pageWidth, 1.8, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(147, 197, 253);
  doc.text("ACTIS AI ASSISTANT  •  DOKUMEN LAPORAN", margin, 9);

  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text(doc.splitTextToSize(spec.title, contentWidth)[0] || spec.title, margin, 17);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  const subLine = [
    spec.subtitle ? spec.subtitle.slice(0, 80) : "",
    `${spec.author || "Administrator"} • ${formatWibDateTime()}`,
  ]
    .filter(Boolean)
    .join("  |  ");
  doc.text(subLine, margin, 23.5);

  let y = 36;
  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 18;
    }
  };

  for (const sec of sections) {
    if (sec.heading) {
      ensureSpace(12);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11.5);
      doc.setTextColor(30, 58, 138);
      doc.text(sec.heading, margin, y);
      y += 2;
      doc.setDrawColor(203, 213, 225);
      doc.line(margin, y, pageWidth - margin, y);
      y += 5;
    }

    for (const p of sec.paragraphs || []) {
      const clean = p.replace(/\*\*/g, "").replace(/`/g, "");
      const lines = doc.splitTextToSize(clean, contentWidth);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      for (const line of lines) {
        ensureSpace(5);
        doc.text(line, margin, y);
        y += 4.5;
      }
      y += 1.5;
    }

    for (const b of sec.bullets || []) {
      const clean = b.replace(/\*\*/g, "").replace(/`/g, "");
      const lines = doc.splitTextToSize(clean, contentWidth - 5);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.2);
      doc.setTextColor(30, 41, 59);
      lines.forEach((line: string, idx: number) => {
        ensureSpace(4.8);
        doc.text(idx === 0 ? `•  ${line}` : `    ${line}`, margin + 1, y);
        y += 4.4;
      });
      y += 0.8;
    }

    if (sec.code) {
      const codeLines = sec.code.split(/\r?\n/).slice(0, 60);
      const boxHeight = Math.min(pageHeight - 36, codeLines.length * 4 + 6);
      ensureSpace(boxHeight + 4);
      doc.setFillColor(15, 23, 42);
      doc.roundedRect(margin, y, contentWidth, boxHeight, 1.5, 1.5, "F");
      doc.setFont("courier", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(110, 231, 183);
      let cy = y + 5;
      for (const cl of codeLines) {
        if (cy > y + boxHeight - 2) break;
        doc.text(cl.slice(0, 120), margin + 3, cy);
        cy += 4;
      }
      y += boxHeight + 5;
    }

    if (sec.table && sec.table.headers?.length > 0) {
      ensureSpace(16);
      autoTable(doc, {
        startY: y,
        head: [sec.table.headers.map(String)],
        body: (sec.table.rows || [])
          .slice(0, 500)
          .map((r) => sec.table!.headers.map((_h, cIdx) => cellToDisplayString(r?.[cIdx]))),
        margin: { left: margin, right: margin },
        styles: {
          fontSize: maxCols > 8 ? 6.5 : 8,
          cellPadding: 2,
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.1,
        },
        headStyles: {
          fillColor: [30, 58, 138],
          textColor: [255, 255, 255],
          fontStyle: "bold",
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
      });
      y = ((doc as any).lastAutoTable?.finalY || y + 12) + 6;
    }

    for (const img of sec.images || []) {
      const imgBuf = img.buffer
        ? img.buffer
        : img.base64
        ? Buffer.from(img.base64.replace(/^data:image\/[^;]+;base64,/i, ""), "base64")
        : null;
      if (!imgBuf || imgBuf.length < 24) continue;
      const dims = readPngHeaderDims(imgBuf);
      const fit = fitDimensions(dims.width, dims.height, contentWidth, 118);
      const needed = fit.height + (img.caption ? 10 : 5);
      ensureSpace(needed);
      const imgX = margin + (contentWidth - fit.width) / 2;
      doc.setDrawColor(203, 213, 225);
      doc.rect(imgX - 0.5, y - 0.5, fit.width + 1, fit.height + 1);
      doc.addImage(
        `data:image/png;base64,${imgBuf.toString("base64")}`,
        "PNG",
        imgX,
        y,
        fit.width,
        fit.height,
        undefined,
        "FAST"
      );
      y += fit.height + 3.5;
      if (img.caption) {
        doc.setFont("helvetica", "italic");
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text(`Gambar: ${img.caption}`, pageWidth / 2, y, { align: "center" });
        y += 5;
      }
    }
  }

  // Page numbering footer
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `ACTIS AI Assistant • ${spec.title}`,
      margin,
      pageHeight - 8
    );
    doc.text(
      `Halaman ${i} dari ${totalPages}`,
      pageWidth - margin,
      pageHeight - 8,
      { align: "right" }
    );
  }

  return Buffer.from(doc.output("arraybuffer"));
}

function generateCsvBuffer(spec: AiGeneratedFileSpec): Buffer {
  const sheets = deriveSheetsFromSpec(spec);
  const first = sheets[0];
  const lines: string[] = [];
  lines.push(first.columns.map(escapeCsvCell).join(","));
  for (const row of first.rows) {
    lines.push(first.columns.map((_h, cIdx) => escapeCsvCell(row?.[cIdx])).join(","));
  }
  return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
}

function generateMarkdownBuffer(spec: AiGeneratedFileSpec): Buffer {
  const parts: string[] = [`# ${spec.title}`];
  if (spec.subtitle) parts.push(`\n_${spec.subtitle}_`);
  parts.push(`\n> Dibuat oleh ACTIS AI Assistant (${spec.author || "Administrator"}) • ${formatWibDateTime()}`);

  if (spec.rawContent && (!spec.sections || spec.sections.length === 0)) {
    parts.push("\n" + spec.rawContent);
  } else {
    for (const sec of deriveSectionsFromSpec(spec)) {
      if (sec.heading) parts.push(`\n## ${sec.heading}`);
      for (const p of sec.paragraphs || []) parts.push(`\n${p}`);
      for (const b of sec.bullets || []) parts.push(`- ${b}`);
      if (sec.code) parts.push(`\n\`\`\`\n${sec.code}\n\`\`\``);
      if (sec.table && sec.table.headers?.length > 0) {
        parts.push(
          `\n| ${sec.table.headers.join(" | ")} |\n| ${sec.table.headers.map(() => "---").join(" | ")} |`
        );
        for (const r of sec.table.rows || []) {
          parts.push(
            `| ${sec.table.headers.map((_h, idx) => cellToDisplayString(r?.[idx]).replace(/\|/g, "\\|")).join(" | ")} |`
          );
        }
      }
      for (const img of sec.images || []) {
        const fid = img.fileId || img.file_id;
        if (fid) {
          parts.push(`\n![${img.caption || "Screenshot ACTIS"}](/api/ai/files/${fid}?inline=1)`);
        }
      }
    }
  }
  return Buffer.from(parts.join("\n") + "\n", "utf8");
}

function generateTextBuffer(spec: AiGeneratedFileSpec): Buffer {
  const lines: string[] = [
    spec.title.toUpperCase(),
    spec.subtitle ? spec.subtitle : "",
    `Dibuat: ${formatWibDateTime()} (${spec.author || "Administrator"})`,
    "=".repeat(60),
  ].filter(Boolean);

  if (spec.rawContent && (!spec.sections || spec.sections.length === 0)) {
    lines.push("", spec.rawContent);
  } else {
    for (const sec of deriveSectionsFromSpec(spec)) {
      if (sec.heading) lines.push("", sec.heading, "-".repeat(sec.heading.length));
      for (const p of sec.paragraphs || []) lines.push(p);
      for (const b of sec.bullets || []) lines.push(`* ${b}`);
      if (sec.code) lines.push("", sec.code, "");
      if (sec.table && sec.table.headers?.length > 0) {
        lines.push(sec.table.headers.join(" | "));
        for (const r of sec.table.rows || []) {
          lines.push(sec.table.headers.map((_h, i) => cellToDisplayString(r?.[i])).join(" | "));
        }
      }
    }
  }
  return Buffer.from(lines.join("\r\n") + "\r\n", "utf8");
}

function generateJsonBuffer(spec: AiGeneratedFileSpec): Buffer {
  const payload =
    spec.jsonData !== undefined
      ? spec.jsonData
      : spec.sheets?.length
      ? {
          title: spec.title,
          generatedAt: new Date().toISOString(),
          sheets: spec.sheets,
        }
      : {
          title: spec.title,
          subtitle: spec.subtitle || null,
          generatedAt: new Date().toISOString(),
          sections: deriveSectionsFromSpec(spec),
        };
  return Buffer.from(JSON.stringify(payload, null, 2) + "\n", "utf8");
}

export async function generateAiDocumentBuffer(
  spec: AiGeneratedFileSpec
): Promise<{ buffer: Buffer; filename: string; format: AiFileFormat; mimeType: string }> {
  const format = normalizeAiFileFormat(spec.format);
  const filename = sanitizeDownloadFilename(spec.filename || spec.title, format);
  const mimeType = AI_FILE_MIME_TYPES[format];

  let buffer: Buffer;
  switch (format) {
    case "docx":
      buffer = await generateDocxBuffer(spec);
      break;
    case "xlsx":
      buffer = await generateXlsxBuffer(spec);
      break;
    case "pptx":
      buffer = await generatePptxBuffer(spec);
      break;
    case "pdf":
      buffer = generatePdfBuffer(spec);
      break;
    case "csv":
      buffer = generateCsvBuffer(spec);
      break;
    case "md":
      buffer = generateMarkdownBuffer(spec);
      break;
    case "json":
      buffer = generateJsonBuffer(spec);
      break;
    case "txt":
    default:
      buffer = generateTextBuffer(spec);
      break;
  }

  if (buffer.length > MAX_GENERATED_FILE_BYTES) {
    throw new Error(
      `Ukuran file hasil generasi (${Math.round(buffer.length / (1024 * 1024))} MB) melebihi batas maksimum 15 MB.`
    );
  }

  return { buffer, filename, format, mimeType };
}

export async function saveAiGeneratedFile(params: {
  userId: string;
  sessionId?: string | null;
  spec: AiGeneratedFileSpec;
}): Promise<AiGeneratedFileMeta> {
  const hydratedSpec = await resolveEmbeddedImagesForSpec(params.spec);
  const { buffer, filename, format, mimeType } = await generateAiDocumentBuffer(
    hydratedSpec
  );

  const created = await prisma.aiGeneratedFile.create({
    data: {
      user_id: params.userId,
      session_id: params.sessionId || null,
      filename,
      format,
      mime_type: mimeType,
      size_bytes: buffer.length,
      content_bytes: new Uint8Array(buffer),
      description: params.spec.description || params.spec.subtitle || params.spec.title,
    },
    select: {
      id: true,
      filename: true,
      format: true,
      mime_type: true,
      size_bytes: true,
      description: true,
      created_at: true,
    },
  });

  return {
    id: created.id,
    filename: created.filename,
    format: created.format as AiFileFormat,
    mimeType: created.mime_type,
    sizeBytes: created.size_bytes,
    downloadUrl: `/api/ai/files/${created.id}`,
    description: created.description || undefined,
    createdAt: created.created_at.toISOString(),
  };
}
