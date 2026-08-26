import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, ApiError } from "@/lib/api-helpers";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireUser();
    const { id } = await ctx.params;
    const format = (req.nextUrl.searchParams.get("format") ?? "json").toLowerCase();
    const report = await db.reportDoc.findUnique({ where: { id } });
    if (!report) throw new ApiError(404, "Report not found.");

    const sections = JSON.parse(report.sectionsJson) as Array<{ key: string; heading: string; body: string[]; table?: { columns: string[]; rows: string[][] } }>;

    if (format === "csv" || format === "xlsx") {
      // Spreadsheet-friendly export: one flattened CSV with all tables + narratives
      const rows: string[][] = [["Section", "Heading", "Type", "Content"]];
      for (const s of sections) {
        rows.push([s.key, s.heading, "NARRATIVE", s.body.join(" ").replace(/"/g, "'")]);
        if (s.table) {
          rows.push(["", "", "", s.table.columns.join(" | ")]);
          for (const r of s.table.rows) rows.push([s.key, s.heading, "TABLE_ROW", r.join(" | ")]);
        }
      }
      const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
      const ext = format === "xlsx" ? "xls" : "csv"; // xls via HTML-less simple CSV keeps zero-dep
      return new NextResponse(csv, {
        headers: {
          "Content-Type": format === "xlsx" ? "application/vnd.ms-excel" : "text/csv",
          "Content-Disposition": `attachment; filename="${report.title.replace(/[^\w\s-]/g, "")}.${ext}"`,
        },
      });
    }

    return NextResponse.json({
      report: { ...report, sections, wellCodes: JSON.parse(report.wellCodesJson) },
    });
  } catch (err) {
    return handleError(err);
  }
}
