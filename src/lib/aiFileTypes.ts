export const MAX_AI_FILES_PER_MESSAGE = 6;
export const MAX_AI_FILE_BYTES = 20 * 1024 * 1024; // 20 MB per file
export const MAX_AI_TOTAL_UPLOAD_BYTES = 40 * 1024 * 1024; // 40 MB combined per message
export const MAX_AI_VISION_IMAGES = 4;
export const MAX_AI_VISION_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB direct image payload

export type AiAttachmentCategory =
  | "image"
  | "archive"
  | "pdf"
  | "document"
  | "spreadsheet"
  | "presentation"
  | "text"
  | "code"
  | "config"
  | "binary";

export interface AiAttachmentMeta {
  id: string;
  kind?: "image" | "file";
  name: string;
  mimeType: string;
  sizeBytes: number;
  category?: AiAttachmentCategory;
  fileExt?: string;
  summary?: string;
  entryCount?: number;
  pageCount?: number;
  truncated?: boolean;
  dataUrl?: string;
  omitted?: boolean;
}

export function getFileExtension(filename: string): string {
  const clean = String(filename || "").trim().toLowerCase();
  const base = clean.split(/[/\\]/).pop() || clean;
  const idx = base.lastIndexOf(".");
  if (idx <= 0 || idx === base.length - 1) return "";
  return base.slice(idx + 1).replace(/[^a-z0-9]/g, "");
}

export function inferClientAttachmentCategory(
  filename: string,
  mimeType: string
): AiAttachmentCategory {
  const ext = getFileExtension(filename);
  const mime = String(mimeType || "").toLowerCase();

  if (mime.startsWith("image/") && ext !== "svg") return "image";
  if (["png", "jpg", "jpeg", "webp", "gif", "bmp", "tiff", "tif", "ico", "avif", "heic"].includes(ext)) {
    return "image";
  }
  if (["zip", "tar", "gz", "tgz", "rar", "7z", "bz2", "xz", "jar", "apk", "whl", "xpi", "crx"].includes(ext)) {
    return "archive";
  }
  if (ext === "pdf" || mime === "application/pdf") return "pdf";
  if (["docx", "doc", "odt", "rtf"].includes(ext)) return "document";
  if (["xlsx", "xlsm", "xls", "ods", "csv", "tsv"].includes(ext)) return "spreadsheet";
  if (["pptx", "ppt", "odp"].includes(ext)) return "presentation";
  if (
    [
      "cfg", "conf", "config", "ini", "env", "rsc", "yaml", "yml", "toml",
      "properties", "nginx", "htaccess", "tf", "hcl",
    ].includes(ext)
  ) {
    return "config";
  }
  if (
    [
      "js", "mjs", "cjs", "ts", "mts", "cts", "tsx", "jsx", "py", "php", "go", "rs",
      "java", "kt", "c", "h", "cpp", "hpp", "cs", "rb", "pl", "lua", "sh", "bash",
      "zsh", "bat", "cmd", "ps1", "sql", "html", "htm", "css", "scss", "sass", "less",
      "vue", "svelte", "astro", "prisma", "graphql", "gql", "json", "jsonl", "xml",
      "svg", "dockerfile", "diff", "patch", "tex",
    ].includes(ext)
  ) {
    return "code";
  }
  if (mime.startsWith("text/") || ["txt", "md", "markdown", "log", "readme", "license"].includes(ext)) {
    return "text";
  }
  return "binary";
}

export function getAttachmentBadgeLabel(name: string, category?: AiAttachmentCategory): string {
  const ext = getFileExtension(name);
  if (ext && ext.length <= 6) return ext.toUpperCase();
  switch (category) {
    case "archive":
      return "ZIP";
    case "pdf":
      return "PDF";
    case "document":
      return "DOC";
    case "spreadsheet":
      return "XLS";
    case "presentation":
      return "PPT";
    case "config":
      return "CFG";
    case "code":
      return "CODE";
    case "text":
      return "TXT";
    case "image":
      return "IMG";
    default:
      return "FILE";
  }
}
