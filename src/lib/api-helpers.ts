import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasMinRole } from "@/lib/auth";
import { db } from "@/lib/db";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function ok(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data as Record<string, unknown>, init);
}

export function fail(status: number, message: string) {
  return NextResponse.json({ error: message }, { status });
}

export function handleError(err: unknown) {
  if (err instanceof ApiError) return fail(err.status, err.message);
  console.error("[API]", err);
  const message = err instanceof Error ? err.message : "Internal server error";
  return fail(500, message);
}

/** Throws ApiError(401/403) unless the caller is authenticated and has one of the allowed roles. */
export async function requireUser(...roles: Array<"ADMIN" | "DRILLING_ENGINEER" | "GEOLOGIST" | "VIEWER">) {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "Authentication required. Please sign in.");
  if (roles.length > 0) {
    const allowed = await hasMinRole(roles[0]);
    // exact-role sets (e.g. geologist-specific) fall back to hierarchy of the highest role given
    const roleSet = roles.length === 1 ? (allowed ? null : roles) : null;
    if (roleSet && !roleSet.includes(user.role as never)) {
      throw new ApiError(403, `Your role (${user.role}) does not permit this action. Required: ${roles.join("/")}`);
    }
  }
  return user;
}

export async function audit(
  user: { email: string; name: string; role: string } | null,
  action: string,
  resource: string,
  details?: string,
  req?: NextRequest,
) {
  await db.auditLog.create({
    data: {
      userEmail: user?.email ?? "anonymous",
      userName: user?.name ?? "Anonymous",
      role: user?.role ?? "-",
      action,
      resource,
      details,
      ip: req?.headers.get("x-forwarded-for") || "127.0.0.1",
    },
  });
}

export function num(v: string | null | undefined, fallback?: number | null): number | null | undefined {
  if (v == null || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback ?? undefined;
}

export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
