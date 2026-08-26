import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser } from "@/lib/api-helpers";

/** Context-aware suggested questions for the assistant landing state. */
export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const wellCode = req.nextUrl.searchParams.get("contextWell")?.toUpperCase();

    const suggestions = [
      { icon: "target", text: "Which offset wells are most relevant to W-501?" },
      { icon: "alert-triangle", text: "What problems occurred in similar wells?" },
      { icon: "layers", text: "Which formation has the highest historical risk?" },
      { icon: "gauge", text: "Show me all lost-circulation events." },
    ];
    if (wellCode) suggestions.unshift({ icon: "info", text: `Why is ${wellCode} relevant? Summarize its key risks.` });
    suggestions.push({ icon: "file-text", text: "Generate an offset-well report summary." });

    return NextResponse.json({ suggestions });
  } catch (err) {
    return handleError(err);
  }
}
