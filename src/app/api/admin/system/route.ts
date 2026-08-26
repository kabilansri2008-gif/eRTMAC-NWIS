import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, audit } from "@/lib/api-helpers";

export async function GET() {
  try {
    await requireUser("ADMIN");
    const [users, wells, events, nptEvents, documents, chunks, reports, alerts, scenarios, auditLogs] = await Promise.all([
      db.user.count(), db.well.count(), db.drillingEvent.count(), db.nptEvent.count(),
      db.documentMeta.count(), db.documentChunk.count(), db.reportDoc.count(), db.alertItem.count(), db.scenarioAnalysis.count(), db.auditLog.count(),
    ]);
    const config = await db.systemConfig.findUnique({ where: { id: "singleton" } });
    return NextResponse.json({
      counts: { users, wells, events, nptEvents, documents, chunks, reports, alerts, scenarios, auditLogs },
      config: config
        ? { orgName: config.orgName, defaultUnits: config.defaultUnits, features: JSON.parse(config.featuresJson), ai: JSON.parse(config.aiConfigJson), updatedAt: config.updatedAt }
        : null,
      database: { provider: "SQLite (demo)", vectorIndex: "Local hashed-BoW (dim 96)", path: "db/custom.db" },
      storageEstimateMb: Math.round((chunks * 0.9 + documents * 2400) / 1024),
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireUser("ADMIN");
    const body = await req.json();
    const current = await db.systemConfig.findUnique({ where: { id: "singleton" } });
    const updated = await db.systemConfig.upsert({
      where: { id: "singleton" },
      create: { id: "singleton", orgName: String(body.orgName ?? "eRTMAC Energy") },
      update: {
        ...(body.orgName ? { orgName: String(body.orgName) } : {}),
        ...(body.defaultUnits ? { defaultUnits: body.defaultUnits === "IMPERIAL" ? "IMPERIAL" : "METRIC" } : {}),
        ...(body.features ? { featuresJson: JSON.stringify(body.features) } : {}),
        ...(body.ai ? { aiConfigJson: JSON.stringify(body.ai) } : {}),
      },
    });
    await audit(admin, "SYSTEM_CONFIG_UPDATED", "system-config", JSON.stringify(Object.keys(body)), req);
    void current;
    return NextResponse.json({ ok: true, config: updated });
  } catch (err) {
    return handleError(err);
  }
}
