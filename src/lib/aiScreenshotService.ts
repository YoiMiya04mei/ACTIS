import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import {
  sanitizeDownloadFilename,
  type AiGeneratedFileMeta,
} from "@/lib/aiFileGenerator";

export const ALLOWED_SCREENSHOT_VIEWPORT = {
  width: 1440,
  height: 900,
};

export interface ScreenshotCaptureResult {
  file: AiGeneratedFileMeta;
  route: string;
  caption: string;
  width: number;
  height: number;
}

/** Validates that a screenshot target is strictly an internal ACTIS relative path (zero SSRF). */
export function sanitizeInternalActisRoute(rawRoute: string): string {
  const trimmed = String(rawRoute || "").trim();
  if (!trimmed) {
    throw new Error("Path halaman ACTIS wajib diisi (contoh: /dashboard).");
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith("//")) {
    throw new Error(
      "Screenshot hanya diizinkan untuk halaman internal web-app ACTIS (path relatif diawali '/')."
    );
  }
  if (
    trimmed.includes("\\") ||
    trimmed.includes("..") ||
    trimmed.toLowerCase().includes("%2e") ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    throw new Error("Path halaman mengandung karakter tidak valid.");
  }

  const normalized = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  if (!/^\/[a-zA-Z0-9\-._/?=&%#]*$/.test(normalized)) {
    throw new Error("Format path halaman ACTIS tidak valid.");
  }
  if (normalized.startsWith("/api/")) {
    throw new Error("Screenshot tidak ditujukan untuk endpoint API JSON.");
  }
  return normalized;
}

/** Reads PNG width/height directly from IHDR header bytes without external dependencies. */
export function readPngDimensions(buf: Buffer): { width: number; height: number } {
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }
  return { width: 1440, height: 900 };
}

export function findChromiumExecutable(): string | null {
  const candidates = [
    process.env.CHROME_BIN,
    process.env.CHROMIUM_PATH,
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter((x): x is string => Boolean(x && x.trim()));

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // ignore permission errors
    }
  }
  return null;
}

async function waitForDevToolsPort(
  proc: ReturnType<typeof spawn>,
  userDataDir: string,
  timeoutMs = 12000
): Promise<number> {
  const started = Date.now();
  let stderrPort = 0;

  const onData = (chunk: Buffer) => {
    const text = chunk.toString("utf8");
    const m = text.match(/DevTools listening on ws:\/\/[^:]+:(\d+)\//i);
    if (m) stderrPort = parseInt(m[1], 10);
  };
  proc.stderr?.on("data", onData);

  const portFile = path.join(userDataDir, "DevToolsActivePort");
  try {
    while (Date.now() - started < timeoutMs) {
      if (stderrPort > 0) return stderrPort;
      if (fs.existsSync(portFile)) {
        const firstLine = fs.readFileSync(portFile, "utf8").split(/\r?\n/)[0]?.trim();
        const parsed = parseInt(firstLine || "", 10);
        if (parsed > 0) return parsed;
      }
      if (proc.exitCode !== null) {
        throw new Error(`Chromium berhenti lebih awal (exit code ${proc.exitCode}).`);
      }
      await new Promise((r) => setTimeout(r, 120));
    }
    throw new Error("Timeout menunggu port DevTools Chromium headless.");
  } finally {
    proc.stderr?.off("data", onData);
  }
}

class MinimalCdpClient {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (v: any) => void; reject: (e: Error) => void }
  >();
  private eventListeners = new Map<string, Array<(params: any) => void>>();

  constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener("message", (evt: MessageEvent) => {
      try {
        const msg = JSON.parse(String(evt.data));
        if (typeof msg.id === "number") {
          const entry = this.pending.get(msg.id);
          if (entry) {
            this.pending.delete(msg.id);
            if (msg.error) {
              entry.reject(new Error(msg.error.message || "CDP error"));
            } else {
              entry.resolve(msg.result);
            }
          }
        } else if (msg.method) {
          const listeners = this.eventListeners.get(msg.method);
          if (listeners) {
            for (const fn of [...listeners]) fn(msg.params);
          }
        }
      } catch {
        // ignore malformed frames
      }
    });
  }

  static async connect(url: string, timeoutMs = 8000): Promise<MinimalCdpClient> {
    const WS = globalThis.WebSocket;
    if (typeof WS !== "function") {
      throw new Error("Runtime Node tidak mendukung WebSocket bawaan.");
    }
    const ws = new WS(url);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Timeout koneksi WebSocket CDP Chromium.")),
        timeoutMs
      );
      ws.addEventListener("open", () => {
        clearTimeout(timer);
        resolve();
      });
      ws.addEventListener("error", () => {
        clearTimeout(timer);
        reject(new Error("Gagal membuka koneksi WebSocket CDP Chromium."));
      });
    });
    return new MinimalCdpClient(ws);
  }

  send<T = any>(method: string, params?: Record<string, unknown>, timeoutMs = 20000): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timeout CDP command '${method}'.`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  waitForEvent(eventName: string, timeoutMs = 15000): Promise<any> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        cleanup();
        resolve(null);
      }, timeoutMs);
      const handler = (params: any) => {
        clearTimeout(timer);
        cleanup();
        resolve(params);
      };
      const cleanup = () => {
        const list = this.eventListeners.get(eventName) || [];
        this.eventListeners.set(
          eventName,
          list.filter((fn) => fn !== handler)
        );
      };
      const existing = this.eventListeners.get(eventName) || [];
      existing.push(handler);
      this.eventListeners.set(eventName, existing);
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

export async function captureInternalRoutePngBuffer(params: {
  route: string;
  sessionCookie?: string | null;
  fullPage?: boolean;
  waitMs?: number;
  baseUrlOverride?: string;
}): Promise<{ buffer: Buffer; route: string; width: number; height: number }> {
  const safeRoute = sanitizeInternalActisRoute(params.route);
  const chromeBin = findChromiumExecutable();
  if (!chromeBin) {
    throw new Error(
      "Binary Chromium/Chrome headless tidak ditemukan di server. Pastikan container dibangun ulang dengan Dockerfile terbaru (apk add chromium)."
    );
  }

  const port = process.env.PORT || "3000";
  const baseUrl = params.baseUrlOverride || `http://127.0.0.1:${port}`;
  const targetUrl = `${baseUrl}${safeRoute}`;
  const waitMs = Math.min(4500, Math.max(800, Number(params.waitMs) || 2200));

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "actis-cdp-"));
  const args = [
    "--headless=new",
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    "--disable-extensions",
    "--disable-background-networking",
    "--no-first-run",
    "--no-default-browser-check",
    `--window-size=${ALLOWED_SCREENSHOT_VIEWPORT.width},${ALLOWED_SCREENSHOT_VIEWPORT.height}`,
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "about:blank",
  ];

  const proc = spawn(chromeBin, args, {
    stdio: ["ignore", "ignore", "pipe"],
    env: {
      ...process.env,
      HOME: os.tmpdir(),
    },
  });

  let client: MinimalCdpClient | null = null;
  try {
    const devToolsPort = await waitForDevToolsPort(proc, userDataDir, 12000);

    // Fetch first available page target WebSocket URL
    let pageWsUrl = "";
    for (let i = 0; i < 15; i++) {
      const listRes = await fetch(`http://127.0.0.1:${devToolsPort}/json/list`, {
        signal: AbortSignal.timeout(3000),
      }).catch(() => null);
      if (listRes?.ok) {
        const targets = (await listRes.json().catch(() => [])) as Array<{
          type?: string;
          webSocketDebuggerUrl?: string;
        }>;
        const page = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
        if (page?.webSocketDebuggerUrl) {
          pageWsUrl = page.webSocketDebuggerUrl;
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 150));
    }

    if (!pageWsUrl) {
      throw new Error("Tidak menemukan tab target Chromium CDP.");
    }

    client = await MinimalCdpClient.connect(pageWsUrl, 8000);
    await client.send("Network.enable");
    await client.send("Page.enable");
    await client.send("Emulation.setDeviceMetricsOverride", {
      width: ALLOWED_SCREENSHOT_VIEWPORT.width,
      height: ALLOWED_SCREENSHOT_VIEWPORT.height,
      deviceScaleFactor: 1,
      mobile: false,
    });

    if (params.sessionCookie && safeRoute !== "/login") {
      const host = new URL(baseUrl).hostname;
      await client.send("Network.setCookie", {
        name: "actis_session",
        value: params.sessionCookie,
        domain: host,
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      });
    }

    const loadDone = client.waitForEvent("Page.loadEventFired", 15000);
    await client.send("Page.navigate", { url: targetUrl });
    await loadDone;

    // Wait for client-side React fetches / charts / icons to finish rendering
    await new Promise((r) => setTimeout(r, waitMs));

    const captureRes = await client.send<{ data: string }>(
      "Page.captureScreenshot",
      {
        format: "png",
        captureBeyondViewport: Boolean(params.fullPage),
      },
      25000
    );

    if (!captureRes?.data) {
      throw new Error("Chromium mengembalikan data screenshot kosong.");
    }

    const buffer = Buffer.from(captureRes.data, "base64");
    const dims = readPngDimensions(buffer);
    return { buffer, route: safeRoute, width: dims.width, height: dims.height };
  } finally {
    client?.close();
    try {
      proc.kill("SIGKILL");
    } catch {
      // ignore
    }
    setTimeout(() => {
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch {
        // ignore busy temp lock on Windows
      }
    }, 300);
  }
}

export async function captureAndSaveActisScreenshot(params: {
  userId: string;
  sessionId?: string | null;
  route: string;
  sessionCookie?: string | null;
  caption?: string;
  filename?: string;
  fullPage?: boolean;
  waitMs?: number;
}): Promise<ScreenshotCaptureResult> {
  const captured = await captureInternalRoutePngBuffer({
    route: params.route,
    sessionCookie: params.sessionCookie,
    fullPage: params.fullPage,
    waitMs: params.waitMs,
  });

  const slug =
    params.filename?.trim() ||
    `screenshot-${captured.route.replace(/^\/+/, "").replace(/\//g, "-") || "home"}`;
  const finalName = sanitizeDownloadFilename(slug, "png" as any);
  const caption =
    params.caption?.trim() ||
    `Tampilan live halaman ${captured.route} ACTIS`;

  const created = await prisma.aiGeneratedFile.create({
    data: {
      user_id: params.userId,
      session_id: params.sessionId || null,
      filename: finalName,
      format: "png",
      mime_type: "image/png",
      size_bytes: captured.buffer.length,
      content_bytes: new Uint8Array(captured.buffer),
      description: `${caption} (${captured.width}x${captured.height}px)`,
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
    file: {
      id: created.id,
      filename: created.filename,
      format: "png",
      mimeType: "image/png",
      sizeBytes: created.size_bytes,
      downloadUrl: `/api/ai/files/${created.id}`,
      description: created.description || caption,
      createdAt: created.created_at.toISOString(),
    },
    route: captured.route,
    caption,
    width: captured.width,
    height: captured.height,
  };
}
