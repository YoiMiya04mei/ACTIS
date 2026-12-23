export const ALLOWED_AI_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export const MAX_AI_IMAGES_PER_MESSAGE = 4;
export const MAX_AI_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface AiImageAttachmentInput {
  name?: string;
  mimeType: string;
  dataBase64: string; // Raw base64 without data: prefix (prefix stripped cleanly if provided)
}

export interface ValidatedAiImage {
  name: string;
  mimeType: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
  base64: string;
  sizeBytes: number;
}

export function stripDataUrlPrefix(raw: string): { mimeFromPrefix?: string; base64: string } {
  const trimmed = String(raw || "").trim();
  const match = trimmed.match(/^data:([^;]+);base64,([\s\S]+)$/i);
  if (match) {
    return {
      mimeFromPrefix: match[1].toLowerCase().trim(),
      base64: match[2].replace(/\s+/g, ""),
    };
  }
  return { base64: trimmed.replace(/\s+/g, "") };
}

export function detectImageMimeFromMagicBytes(
  buf: Buffer
): "image/png" | "image/jpeg" | "image/webp" | "image/gif" | null {
  if (buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // GIF: GIF87a or GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return "image/gif";
  }

  // WEBP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

export function validateAiImageAttachment(
  input: unknown,
  fallbackIndex = 1
): { ok: true; image: ValidatedAiImage } | { ok: false; error: string } {
  if (!input || typeof input !== "object") {
    return { ok: false, error: `Lampiran gambar #${fallbackIndex} tidak valid.` };
  }

  const obj = input as Partial<AiImageAttachmentInput>;
  const rawBase64 = typeof obj.dataBase64 === "string" ? obj.dataBase64 : "";
  if (!rawBase64.trim()) {
    return { ok: false, error: `Data gambar #${fallbackIndex} kosong.` };
  }

  const { mimeFromPrefix, base64 } = stripDataUrlPrefix(rawBase64);
  const declaredMime = String(obj.mimeType || mimeFromPrefix || "").toLowerCase().trim();
  if (!ALLOWED_AI_IMAGE_MIMES.has(declaredMime)) {
    return {
      ok: false,
      error: `Format gambar '${declaredMime || "unknown"}' tidak didukung. Gunakan PNG, JPG, WEBP, atau GIF.`,
    };
  }

  const approxBytes = Math.floor((base64.length * 3) / 4);
  if (approxBytes > MAX_AI_IMAGE_BYTES + 1024) {
    return {
      ok: false,
      error: `Ukuran gambar #${fallbackIndex} melebihi batas maksimum 5 MB.`,
    };
  }

  let buf: Buffer;
  try {
    buf = Buffer.from(base64, "base64");
  } catch {
    return { ok: false, error: `Encoding base64 gambar #${fallbackIndex} tidak valid.` };
  }

  if (buf.length === 0 || buf.length > MAX_AI_IMAGE_BYTES) {
    return {
      ok: false,
      error: `Ukuran gambar #${fallbackIndex} tidak valid atau melebihi 5 MB.`,
    };
  }

  const detectedMime = detectImageMimeFromMagicBytes(buf);
  if (!detectedMime) {
    return {
      ok: false,
      error: `File #${fallbackIndex} bukan gambar PNG/JPG/WEBP/GIF yang valid.`,
    };
  }

  const safeName =
    typeof obj.name === "string" && obj.name.trim()
      ? obj.name.trim().slice(0, 80)
      : `image-${fallbackIndex}.${detectedMime === "image/jpeg" ? "jpg" : detectedMime.split("/")[1]}`;

  return {
    ok: true,
    image: {
      name: safeName,
      mimeType: detectedMime,
      base64: buf.toString("base64"),
      sizeBytes: buf.length,
    },
  };
}
