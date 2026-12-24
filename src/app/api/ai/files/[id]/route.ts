import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    // Centralized Administrator workspace: any authenticated Admin can download shared AI files
    const record = await prisma.aiGeneratedFile.findUnique({
      where: { id },
      select: {
        filename: true,
        mime_type: true,
        size_bytes: true,
        content_bytes: true,
      },
    });

    if (!record) {
      return NextResponse.json(
        { success: false, error: "File tidak ditemukan." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const safeAsciiName = record.filename.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
    const body = Buffer.from(record.content_bytes);
    const wantsInline =
      request.nextUrl.searchParams.get("inline") === "1" &&
      record.mime_type.startsWith("image/");

    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": record.mime_type,
        "Content-Disposition": `${wantsInline ? "inline" : "attachment"}; filename="${safeAsciiName}"; filename*=UTF-8''${encodeURIComponent(record.filename)}`,
        "Content-Length": String(body.length),
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err: unknown) {
    console.error("GET /api/ai/files/[id] error:", err);
    return NextResponse.json(
      { success: false, error: "Gagal mengunduh file." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
