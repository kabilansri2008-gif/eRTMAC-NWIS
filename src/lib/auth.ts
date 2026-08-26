import crypto from "crypto";
import { db } from "@/lib/db";

const SECRET = process.env.NWIS_JWT_SECRET || "ertmac-nwis-demo-secret-key-2024-do-not-use-in-prod";
export const SESSION_COOKIE = "nwis_token";
const TOKEN_TTL_S = 60 * 60 * 24 * 7; // 7 days

// ---------- Password hashing (scrypt) ----------
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [salt, hash] = stored.split(":");
    const check = crypto.scryptSync(password, salt, 64).toString("hex");
    return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(check, "hex"));
  } catch {
    return false;
  }
}

// ---------- Minimal HS256 JWT ----------
function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function b64urlDecode(input: string): Buffer {
  input = input.replace(/-/g, "+").replace(/_/g, "/");
  while (input.length % 4) input += "=";
  return Buffer.from(input, "base64");
}

export type JwtPayload = { sub: string; email: string; role: string; name: string; iat: number; exp: number };

export function signToken(payload: Omit<JwtPayload, "iat" | "exp">): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const now = Math.floor(Date.now() / 1000);
  const body = b64url(JSON.stringify({ ...payload, iat: now, exp: now + TOKEN_TTL_S }));
  const sig = b64url(crypto.createHmac("sha256", SECRET).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}

export function verifyToken(token: string): JwtPayload | null {
  try {
    const [header, body, sig] = token.split(".");
    if (!header || !body || !sig) return null;
    const expected = b64url(crypto.createHmac("sha256", SECRET).update(`${header}.${body}`).digest());
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const payload = JSON.parse(b64urlDecode(body).toString()) as JwtPayload;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

// ---------- Session helpers (Next.js route handlers) ----------
import { cookies } from "next/headers";

export async function getSessionUser(): Promise<{ id: string; email: string; name: string; role: string; organization: string } | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload) return null;
  const user = await db.user.findUnique({ where: { id: payload.sub } });
  if (!user || user.status !== "ACTIVE") return null;
  return { id: user.id, email: user.email, name: user.name, role: user.role, organization: user.organization };
}

export const ROLE_HIERARCHY: Record<string, number> = {
  ADMIN: 40,
  DRILLING_ENGINEER: 30,
  GEOLOGIST: 20,
  VIEWER: 10,
};

/** Check whether the current session user satisfies a minimum role. */
export async function hasMinRole(minRole: keyof typeof ROLE_HIERARCHY): Promise<boolean> {
  const user = await getSessionUser();
  if (!user) return false;
  return (ROLE_HIERARCHY[user.role] ?? 0) >= ROLE_HIERARCHY[minRole];
}

// ---------- Demo reset tokens ----------
export function makeResetToken(): string {
  return crypto.randomBytes(18).toString("hex");
}
