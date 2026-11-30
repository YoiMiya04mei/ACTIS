import { NextRequest, NextResponse } from "next/server";
import { requireAuth, type AuthenticatedUser } from "@/lib/security";
import { getAllowedMenusForRole, getStoredAccessLevels } from "@/lib/accessLevelsStore";

export async function requireEmailInboxAuth(
  request: NextRequest,
  options?: { requireAdmin?: boolean }
): Promise<
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: NextResponse }
> {
  const auth = await requireAuth(request, { requireAdmin: options?.requireAdmin });
  if (!auth.ok) return auth;

  if (auth.user.role === "admin" || options?.requireAdmin) {
    return auth;
  }

  const accessStore = await getStoredAccessLevels();
  const allowedMenus = getAllowedMenusForRole(accessStore.roles, auth.user.role);
  if (!allowedMenus.includes("email_inbox")) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          error:
            "Akses ditolak: Level akun Anda tidak memiliki izin membuka Kotak Masuk Email Terpusat.",
        },
        { status: 403 }
      ),
    };
  }

  return auth;
}

export function getInboxClientIp(request: NextRequest): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "127.0.0.1";
}
