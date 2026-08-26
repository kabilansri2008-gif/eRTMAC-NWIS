import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError } from "@/lib/api-helpers";

/** Demo accounts surfaced on the login screen (public by design — synthetic env). */
export async function GET() {
  try {
    const users = await db.user.findMany({
      select: { email: true, name: true, role: true, jobTitle: true, organization: true },
    });
    const order: Record<string, number> = { ADMIN: 0, DRILLING_ENGINEER: 1, GEOLOGIST: 2, VIEWER: 3 };
    users.sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9));
    return NextResponse.json({ accounts: users.map((u) => ({ ...u, password: "demo1234" })) });
  } catch (err) {
    return handleError(err);
  }
}
