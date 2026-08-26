import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser } from "@/lib/api-helpers";
import { embed, parseEmbedding, cosine, hybridScore } from "@/lib/engines/embeddings";

/** Global semantic + keyword search across the knowledge graph entities. */
export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
    if (q.length < 2) return NextResponse.json({ groups: {} });

    const lq = q.toLowerCase();
    const vec = embed(q);

    const [wells, formations, eventsRaw, documents, lessonsRaw, zones] = await Promise.all([
      db.well.findMany({
        where: { code: { contains: q.toUpperCase() } },
        select: { code: true, name: true, type: true, status: true, tdM: true, fieldId: true, latitude: true, longitude: true },
        take: 8,
      }),
      db.formation.findMany({ take: 30 }),
      db.drillingEvent.findMany({
        include: { well: { select: { code: true } }, formation: { select: { name: true } } },
        take: 400,
        orderBy: { dateOccurred: "desc" },
      }),
      db.documentMeta.findMany({ take: 120, orderBy: { createdAt: "desc" }, include: { well: { select: { code: true } } } }),
      db.lesson.findMany({ take: 60 }),
      db.riskZone.findMany({ take: 40 }),
    ]);

    // wider fallback when exact-code match returned nothing
    let wellsOut = wells.map((w) => ({ kind: "WELL" as const, title: `${w.code} — ${w.name}`, sub: `${w.type} · ${w.status} · TD ${Math.round(w.tdM)} m`, href: `#/app/well-intelligence?well=${w.code}` }));
    if (wellsOut.length === 0 && /^[a-z\s]{3,}$/i.test(q)) {
      const fuzzy = await db.well.findMany({ take: 5, where: {}, select: { code: true, name: true, type: true, status: true, tdM: true } });
      wellsOut = fuzzy.filter((w) => w.name.toLowerCase().includes(lq)).map((w) => ({ kind: "WELL" as const, title: `${w.code} — ${w.name}`, sub: `${w.type} · ${w.status} · TD ${Math.round(w.tdM)} m`, href: `#/app/well-intelligence?well=${w.code}` }));
    }

    const formationsOut = formations
      .filter((f) => f.name.toLowerCase().includes(lq) || f.lithology.toLowerCase().includes(lq))
      .slice(0, 5)
      .map((f) => ({ kind: "FORMATION" as const, title: f.name, sub: `${f.lithology} · ${f.typicalTopM}–${f.typicalBottomM} m`, href: `#/app/knowledge-base?formation=${encodeURIComponent(f.name)}` }));

    const eventsScored = eventsRaw
      .map((e) => ({
        e,
        score:
          hybridScore(q, `${e.eventType} ${e.description}`, vec) +
          (e.well.code.toLowerCase() === lq ? 0.5 : 0),
      }))
      .sort((a, b) => b.score - a.score)
      .filter((x) => x.score > 0.12 || x.e.well.code.toLowerCase().includes(lq))
      .slice(0, 8);

    const eventsOut = eventsScored.map(({ e }) => ({
      kind: "EVENT" as const,
      title: `${e.eventType.replace(/_/g, " ")} @ ${Math.round(e.depthMdM)} m`,
      sub: `${e.well.code} · ${e.severity} · ${e.dateOccurred.toISOString().slice(0, 10)}`,
      href: `#/app/well-intelligence?well=${e.well.code}&tab=events`,
      meta: { excerpt: e.description.slice(0, 140) },
    }));

    const documentsOut = documents
      .filter((d) => d.originalName.toLowerCase().includes(lq))
      .slice(0, 5)
      .map((d) => ({ kind: "DOCUMENT" as const, title: d.originalName, sub: `${d.docType.replace(/_/g, " ")} · ${d.status}${d.well?.code ? ` · ${d.well.code}` : ""}`, href: `#/app/data-management?doc=${d.id}` }));

    const lessonsOut = lessonsRaw
      .map((l) => ({ l, s: hybridScore(q, `${l.title} ${l.observation} ${l.lessonText}`, vec) }))
      .sort((a, b) => b.s - a.s)
      .filter((x) => x.s > 0.15)
      .slice(0, 4)
      .map(({ l }) => ({ kind: "LESSON" as const, title: l.title, sub: `${l.category} · confidence ${l.confidence}%`, href: `#/app/knowledge-base?tab=lessons` }));

    const zonesOut = zones
      .filter((z) => z.riskType.toLowerCase().includes(lq.replace(/\s/g, "_")) || z.description.toLowerCase().includes(lq))
      .slice(0, 4)
      .map((z) => ({ kind: "RISK_ZONE" as const, title: `${z.riskType.replace(/_/g, " ")} zone`, sub: `${z.depthFromM}–${z.depthToM} m · ${z.severity} · ${z.fieldCode.replace("FIELD_", "")}`, href: `#/app/risk-intelligence` }));

    return NextResponse.json({
      query: q,
      counts: { wells: wellsOut.length, formations: formationsOut.length, events: eventsOut.length, documents: documentsOut.length, lessons: lessonsOut.length, riskZones: zonesOut.length },
      groups: { wells: wellsOut, formations: formationsOut, events: eventsOut, documents: documentsOut, lessons: lessonsOut, riskZones: zonesOut },
    });
  } catch (err) {
    return handleError(err);
  }
}
