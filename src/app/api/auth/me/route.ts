import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { handleError } from "@/lib/api-helpers";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    return NextResponse.json({ user });
  } catch (err) {
    return handleError(err);
  }
}
