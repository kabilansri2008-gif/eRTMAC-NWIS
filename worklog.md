# eRTMAC-NWIS Build Worklog

Project: **eRTMAC-NWIS** — Nearby Wells Intelligence System (Next.js 16 SPA on `/` + API routes + Prisma/SQLite).
Single-route constraint: the entire app is a client-side hash-routed SPA at `/`. API lives under `src/app/api/**`.

---

## Coordinator Decisions (READ FIRST)

- Stack: Next.js 16 App Router, TypeScript, Tailwind 4, shadcn/ui (dark navy + cyan accent), lucide-react, recharts, zustand, leaflet (dynamic import, no react-leaflet), three (dynamic import), Prisma/SQLite.
- Auth: HMAC-SHA256 JWT in httpOnly cookie `nwis_token`, scrypt password hashes. Demo accounts seeded (see below). RBAC roles: ADMIN > DRILLING_ENGINEER > GEOLOGIST > VIEWER.
- AI is a deterministic local engine (`src/lib/engines/*`): similarity, risk prediction, RAG retrieval with local hashed-BOW embeddings, extraction simulation, NLG explanations. Every AI output carries classification labels (HISTORICAL_DATA | AI_ANALYSIS | PREDICTION | RECOMMENDATION | SIMULATION).
- Demo/synthetic dataset is clearly labeled everywhere as "Demo / Synthetic Dataset".
- Data storyline engineered for the demo narrative:
  - Field Alpha near planned well W-501; offsets W-103 (~1.8 km, 94%), W-101 (~2.4 km, 88%), W-108 (~3.1 km, 82%).
  - Stuck-pipe cluster 2750–2950 m in Zubair Sandstone: W-101, W-103, W-108, W-110.
  - Lost-circulation cluster ~2700–2900 m in Yamama Carbonate: W-102, W-106, W-113.
  - Kick/HP zone 3300–3500 m in Sargelu Marl (Field Beta): W-120 etc.
  - Wellbore instability in Hartha Shale (Gamma); hole cleaning issues in deviated Delta wells.

### Conventions
- File ownership per Task ID — do NOT edit files owned by another task.
- API responses always JSON: `{ ...data }`, errors `{ error: string }` with proper HTTP codes.
- All mutating routes log to AuditLog via `audit(req, action, resource, details?)`.
- Role guards via `requireRole(...roles)` helper.
- Frontend views are self-contained client components under `src/components/views/*.tsx`, registered in `src/components/app-shell.tsx` view registry by the coordinator only.

---

Task ID: 1
Agent: coordinator (Z.ai Code)
Task: Foundation — deps, schema, theme, seeding infra

Work Log:
- Installed leaflet@1.9.4 (+types) and three@0.170.0 (+types).
- Wrote full Prisma schema (SQLite, no enums — plain String fields): User, AuditLog, Field, Formation, Well, TrajectoryPoint, WellFormation, ParameterSample, MudRecord, PressurePoint, CasingSection, BitRun, DrillingEvent, NptEvent, Lesson, DocumentMeta, DocumentChunk, RiskZone, RiskPrediction, SimilarityCache, AlertItem, ReportDoc, ScenarioAnalysis, ModelVersion, SystemConfig.
- Designed globals.css dark-navy/cyan theme + light counterpart, custom utilities (glass panels, risk chips, scrollbars, print rules).

Stage Summary:
- Schema ready for db push + seed.

---

Task ID: 2
Agent: coordinator (Z.ai Code)
Task: Synthetic dataset seeding

Work Log:
- Wrote prisma/seed.ts: deterministic mulberry32 PRNG, 5 fields (Alpha/Beta/Gamma/Delta/Omega), 10-formament stratigraphy, 50 drilled wells + planned W-501 at exact engineered distances (W-103 @1.8km b25, W-101 @2.4km b305, W-108 @3.1km b150, W-110 @3.4km b80).
- Story clusters: stuck-pipe 2750-2950m Zubair (W-101/103/108/110), lost-circ 2600-2870 Kurra + 3260-3530 Yamama, HP/kick Sargelu 3620-3980 Beta, instability Hartha Gamma, hole-cleaning Delta deviated, torque/drag + diff-stuck Omega laterals.
- Series data: trajectories (~18-22 pts/well), parameter samples every 45m with engineered DQ gaps on W-103/W-109 (MW) & W-103/W-112/W-117 (SPP) incl. unit anomaly on W-117, mud records, pressure points, casing programs, bit runs, well-formation tops.
- Documents metadata (50 final reports + 8 daily reports, status COMPLETE/OCR), chunks built from all events + lessons + doc summaries with local hashed-BOW embeddings (dim 96).
- 10 curated lessons, 9 risk zones, 6 alerts, 4 model versions (v1.2.0 active), SystemConfig singleton, 4 demo users (demo1234).
- Final counts: 51 wells, 229 drilling events, 228 NPT rows, 289 chunks.

Stage Summary:
- Database live at db/custom.db. Engines ready. Next: full REST API layer by coordinator.

Task ID: 3
Agent: coordinator (Z.ai Code)
Task: Complete REST API layer + AI engines

Work Log:
- Auth: /api/auth/{login,register,logout,me,forgot,reset,demo-accounts} — HS256 JWT httpOnly cookie, scrypt hashes, RBAC hierarchy.
- Wells: list/create/detail(full profile)/update/delete + /stats executive aggregates; fields endpoint.
- Intelligence: /api/nearby-wells (arbitrary location finder), /api/similar-wells (engine-ranked + cache + explain), similarity engine calibrated to storyline: W-103 95.6% @1.8km #1, W-101 92.7% @2.4km, W-110 86.5%, W-108 86.1% (stuck-pipe cluster dominates top-4).
- Risk suite: /api/risks (predict-all engine, persisted predictions; STUCK_PIPE critical 96% conf evidenced by 4 wells), /api/risk-zones, /api/risks/heatmap (depth×type matrix).
- AI: /api/ai/chat deterministic assistant w/ intent routing (offsets/why-selected/formation-risk/at-depth/similar-problems/RAG fallback) + classification labels [HISTORICAL_DATA|AI_ANALYSIS|PREDICTION|RECOMMENDATION]; /api/ai/suggest; /api/ai/live-tick simulated sensor feed with analog pattern matching.
- RAG: retrieval engine hybrid keyword+local-vector over 289 chunks with citations; global /api/search across entities.
- Documents: upload (multipart validation) → staged pipeline PROCESSING→OCR→EXTRACTING→STRUCTURING→INDEXED→COMPLETE with real text extraction for text formats + deterministic extraction for PDFs; review accept/edit/reject persists events/wells; data-quality engine + auto-normalize fixer.
- Reports: section builder (exec/planned/similarity/events/risk/lessons/quality), CSV/XLS export endpoints.
- Scenarios: A/B/C what-if analyzer w/ risk scoring from historical evidence + disclaimer labels.
- Admin: users CRUD+RBAC guard, audit logs, system stats/config patch, field creation, model versions activate w/ drift recal.
- All mutating routes write AuditLog rows.

Stage Summary:
- Backend fully functional; lint clean. Frontend SPA next: shell/landing/auth/map/dashboard by coordinator, then view-builder agents in parallel.

## VIEW-BUILDER CONTRACTS (reference for Tasks 7-a…7-e)

All endpoints return JSON; auth via httpOnly cookie (same-origin fetch). Use `api` helper from `@/components/shared/api`.
401 responses mean session expired → redirect user info not required, just show error state.

GET  /api/auth/me                     → {user}
GET  /api/fields                      → {fields:[{id,code,name,centerLat,centerLng,areaKm2,basin,operator,wellCount}]}
GET  /api/wells[?fieldId&q&type&risk] → {total,items:[{id,code,name,fieldName,type,status,latitude,longitude,tdM,year,spudDate,deviationType,riskScore,riskLevel,plannedFormation,eventCount,criticalEventCount,nptHours}]}
GET  /api/wells/{codeOrId}            → {profile:{...totals:{events,criticalEvents,highEvents,nptHours,documents,avgRop,avgWob,avgRpm,maxPorePpg},distanceToPlannedKm},trajectory[],samples[],mudRecords[],pressureData[],casing[],bits[],formations[],events[],nptEvents[],documents[],lessons[]}
POST /api/wells {code,name,fieldId,latitude,longitude,tdM,type,plannedFormation,deviationType} → creates well (ENGINEER+)
PUT  /api/wells/{code} · DELETE admin only
GET  /api/wells/stats[?fieldId]       → dashboard bundle (cards, riskDistribution, eventsByType, nptCategories, nptVsDepth, formations[], recentEvents, recentAlerts, topSimilar, insights[])
GET  /api/nearby-wells?lat&lng&radiusKm&targetDepthM&formation&deviationType&topN → {query,results:[{rank,wellCode,overall,distanceKm,scoresPercent{Geology,Formation,Depth,Trajectory,Pressure,Drilling},explanation,sharedFormations,tdM,deviationType}]}
GET  /api/similar-wells?plannedWellCode=W-501&topN&offsetWellCode(explain) → {target{code,name,tdM,formation,lat,lng},results[{rank,wellCode,overall,distanceKm,scoresPercent,explanation,sharedFormations,fieldName,tdM,deviationType,year,riskLevel,nptHours,criticalEvents}],explanationDetail}
GET  /api/map/wells[?fieldId&risk&type&formation&depthMin&depthMax&yearMin&centerLat&centerLng&radiusKm] → {markers[],zones[](evidenceWellCodes parsed),plannedWell|null}
GET  /api/formations[?fieldId]        → {formations:[{id,name,lithology,colorHex,description,typicalTopM,typicalBottomM,wellsEncountered,totalEvents,problemsByType{},nptHours,avgRop,riskScore,severity}]}
GET  /api/events[?eventType&severity&fieldId&depthMin&depthMax&q&limit] → {total,items:[{id,wellCode,fieldName,eventType,severity,depthMdM,durationHr,dateOccurred,description,rootCause,resolution,costImpactUsd,formationName}]}
GET  /api/lessons[?category]          → {total,lessons:[{...,evidenceWellCodes[],tags[]}]}
GET  /api/analytics/parameters?metric=ROP|WOB|RPM|TORQUE|MUD_WEIGHT|PRESSURE[&fieldId&wellCodes=a,b&maxWells] → {metric,unit,series:[{wellCode,points:[{mdM,value}],stats{min,max,avg,trend}}]}
GET  /api/npt[?fieldId]               → {totals{eventsCount,totalHours,avgPerWell,worstDepthBand,outliers[],anomalyThresholdHours},byCategory[],byWell[],byFormation[],byDepth[],topCauses[],recent[]}
GET  /api/search?q=                   → {counts,groups:{wells,formations,events,documents,lessons,riskZones} rows {title,sub,href}}
POST /api/documents (multipart file, wellCode?, docType?) → {documentId}
GET  /api/documents[?status&wellId&q] → {total,items[{id,filename,mimeType,sizeBytes,docType,status,progress,ocrApplied,pageCount,reviewState,error,wellCode,uploadedByName,createdAt,processedAt,hasExtraction}]}
GET  /api/documents/{id}              → {document:{...,extractedJson(parsed entities+confidencePerField+overallConfidence+detection),stagesLog[],qualityIssues[]}}
POST /api/documents/{id}/process      → runs pipeline stages server-side (~3s), poll GET detail while status!=COMPLETE
PATCH /api/documents/{id}/review {decision:'ACCEPTED'|'EDITED'|'REJECTED',edits?{targetDepthM,ropAvg,mudWeightPpg,nptHours,events[]}} 
GET  /api/data-quality[?fieldId]      → {issues[],summary{high,medium low,total},completenessByWell[{wellCode,completeness,missingMW,missingPressure}]}
POST /api/data-quality {action:'AUTO_NORMALIZE'|'IGNORE',issueId?}
GET  /api/risks?plannedWellCode=W-501[&refresh=1] → {predictions:[{id,riskType,severity,probability(0-1),confidence,depthFromM,depthToM,factors[{name,weightPct,detail}],evidenceWells[],evidenceEvents[],recommendation,updatedAt}],disclaimer}
GET  /api/risk-zones[?fieldCode&riskType] → {zones:[...] evidenceWellCodes[]}
GET  /api/risks/heatmap[?fieldCode&wellCodes=csv] → {bands[],matrix:[{riskType,cells:[{band,from,to,intensity(0-100),events}]}],totalsByType{},eventCount}
POST /api/ai/chat {message,contextWellCode?,fieldId?} → {answerText,classification,sources[{kind,label,wellCode,documentLabel,depthRefM,excerpt,confidence}],confidence,suggested[],disclaimer,engine,responseMode}
GET  /api/ai/suggest                  → {suggestions:[{icon,text}]}
GET  /api/ai/live-tick?plannedWellCode=W-501[&reset=1&depth=] → {simulated:true,sensors{depthM,ropMph,wobKlb,rpm,torqueKlbFt,mudWeightPpg,sppPsi},trendHint,analogWells[],advisory[{type,message,probability,confidence,evidence[],evidenceEvents[]}],disclaimer,controlNotice}
GET  /api/alerts[?unread=1]           → {total,unread,items[{id,type,priority,title,message,isRead,isDismissed,metaJson(parsed)}]}
PATCH /api/alerts/{id} {isRead?,isDismissed?}
POST /api/alerts/generate             → detector pass {generated}
GET  /api/reports                     → {items[{id,reportType,title,plannedWellCode,summary,generatedBy,confidence,createdAt,sectionCount}]}
POST /api/reports {reportType,plannedWellCode?,wellCodes?[]} → report types OFFSET_WELL|RISK_ASSESSMENT|WELL_COMPARISON|LESSONS_LEARNED|PRE_DRILLING_INTELLIGENCE → {id,title,sectionCount,confidence}
GET  /api/reports/{id}                → {report:{...,sections[{key,heading,body[],table{columns,rows}}],wellCodes[]}}
DELETE /api/reports/{id}
GET  /api/reports/{id}/export?format=csv|xlsx → file download
POST /api/scenarios {name,variants:[{name,depthM,formation?,mudWeightPpg?,wobKlb?,rpm?,ropTargetMph?}] } → {id,results[{label,inputs,overallRiskScore,severity,topRisk,expectedNptHours,historicalSimilarityScore,confidence,drivers[]}],recommendation,baselineAnalogNptAvgH,disclaimer,simulationNotice}
GET  /api/scenarios                   → history items
GET  /api/admin/users                 ADMIN → {items}; POST create user; PATCH/DELETE /api/admin/users/{id}
GET  /api/admin/logs                  → {items[{userEmail,userName,role,action,resource,details,ip,createdAt}]}
GET  /api/admin/system                → {counts{},config{orgName,defaultUnits,features,ai},database{},storageEstimateMb}; PATCH config
POST /api/admin/fields {name,centerLat,centerLng,...}
GET/PATCH /api/model-versions         → versions[{version,modelName,trainedWells,trainedEvents,accuracy,precisionVal,recallVal,f1,falsePositives,falseNegatives,driftScore,notes,isActive,releasedAt}]; PATCH {version} activates (ADMIN)
GET/PATCH /api/settings               → profile + preferences{units,notifications...}

SHARED COMPONENTS:
- ui-kit: <PageHeader title description breadcrumbs actions>, <Panel title subtitle actions dense className>, <StatCard label value sub icon tone loading onClick>, <RiskChip level>, <AILabel kind>, <StateBlock kind="loading"|"empty"|"error" title message action>, riskColor(level)
- api helpers: fmtNum, fmtHours, mToFt from @/components/shared/api
- navigation: navigateTo("#/app/x?well=W-103") or useHashRoute()
- constants: EVENT_LABELS, RISK_TYPES, NPT_LABELS/NPT_CATEGORIES, CHART_COLORS, AI_DISCLAIMER, DEMO_DATA_NOTICE
- store: useApp() → currentFieldId, plannedWellCode, units, setAssistantOpen...
- NwisMap props (see nwis-map.tsx) for embedded maps
- ChatPanel in @/components/shared/chat-panel (props: compact?)
- recharts available; sonner toast; full shadcn/ui set in @/components/ui/*
- Charts styling: see dashboard-view.tsx tooltip contentStyle pattern

RULES FOR BUILDERS:
1. ONLY touch your assigned files. Never modify app-root/shell/schema/API/lib or another agent's view.
2. Views must be self-contained 'use client' default-export components fetching their own data w/ loading skeleton, error retry, empty states.
3. Real API calls only — no fake data. Use role-appropriate gates where destructive (only render buttons; server enforces).
4. Every AI/risk output must carry AILabel classification & the AI_DISCLAIMER where predictions shown. Scenario/Live outputs labeled SIMULATION.
5. Responsive: grid collapses on mobile; tables wrapped overflow-x-auto; max-h with scrollbar-thin for long lists.
6. After finishing: run `bun run lint`, fix errors IN YOUR FILES, then append worklog entry per template with your Task ID.

---
Task ID: 7-a
Agent: general-purpose (V1 well views)
Task: Well Intelligence + Offset Wells finder & comparison views

Work Log:
- Read worklog contracts; probed live DB to validate shapes before coding: seeded rows keep `isPlanned=false` even on W-501 → added shared helper `isPlannedWell()` (type PLANNED ∨ status≠DRILLED ∨ flag) used everywhere instead of trusting the flag; confirmed W-501 has stored risk predictions, W-103 cluster lineage, per-well samples/mud/pressure/casing/bits/docs all populated (no drilled well lacks docs).
- Created `src/components/views/wells/shared.ts`: full API response types (/api/wells list+profile, nearby-wells, risks predictions, analytics parameters), WI tab registry, TOOLTIP_STYLE, FINDER_FACTOR_LABELS(5), RANKING_WEIGHTS_NOTE, COMPARE_METRICS(6), downsample/fmtDate/parseJsonArray/worstSeverity/normalizeScores/riskDotTone/isPlannedWell utils.
- Well Intelligence (`well-intelligence-view.tsx`): hash-route preselect `?well=` + `&tab=` via useHashRoute; master-detail grid with desktop sticky rail (search box, 250px) that becomes a searchable Popover dropdown on mobile; header shows code/name/field/type+status badges/RiskChip/spud→completion/TD m·ft/distance-to-W-501 + totals StatCards (events, critical, NPT hours, docs) wired to jump to their tabs; loading skeletons, error retry, empty guide state; 10 shadcn tabs render from `wells/intel-tabs.tsx`.
- intel-tabs.tsx: Overview (12-fact grid + tops table + latest events) · Trajectory (plan-view ns/ew LineChart + incline-vs-MD chart + kickoff/max-incl/lateral-reach stats) · Drilling Params (ROP/WOB/RPM mini charts side-by-side, samples downsampled ≤120 pts, CHART_COLORS) · Mud & Pressure (interval records table + pore-vs-frac dual-line chart) · Casing & Bits tables · Events timeline sorted by depth w/ severity dots, root cause/resolution/duration/cost + EVENT_LABELS filter select · NPT (div-bar category totals + full log) · Documents table linking `#/app/data-management?doc=<id>` · Lessons cards observation→lesson→historicalResponse w/ evidence badges, clickable evidence wells, HISTORICAL_DATA labels · Risk: planned wells pull GET /api/risks?plannedWellCode= prediction cards (probability/confidence bars, factor weight bars, evidence chips, recommendation, PREDICTION label, disclaimer); drilled wells get an explainable client-side event aggregation by type (worst severity, depth band, cumulative duration, HISTORICAL_DATA) plus an explicit note that engine predictions apply only to planned wells.
- Offset Wells (`offset-wells-view.tsx` + `wells/finder-tab.tsx` + `wells/compare-tab.tsx`): two-tab default export sharing one /api/wells index fetch and cross-tab comparison selection state.
- Tab A: form defaults lat 24.48°/lng 54.35°, radius Slider 1–25 km (10), target depth 3450, formation select fed by GET /api/formations (+ALL), deviation ALL/J/S/HORIZONTAL, TopN 5/10/20; "Rank Nearby Wells" hits GET /api/nearby-wells (lat/lng validated, toast.error on failure); ranked cards = big text-gradient-cyan %, rank #, distanceKm, TD/deviation chips, sharedFormations chips, 5-factor bar grid, full explanation paragraph, click-through to `#/app/well-intelligence?well=CODE`, hover ring syncs map highlight, "compare +" quick-adds to Tab B; embedded NwisMap (dynamic ssr:false) plots analog markers + QUERY plannedWell marker + dashed radius circle via radiusKm/centerLat/centerLng; AI_ANALYSIS label beside rankings + ranking-weights note; widened-radius retry action on empty results; demo/disclaimer footer.
- Tab B: checkbox multi-select 2–10 (cap toast, search filter), destructive "Clear selection" behind AlertDialog confirm; params table columns per well (Field, Primary Formation from index items, Total Depth, Type/Status, Deviation, RiskChip, Critical Events, NPT) + six avg-parameter rows fetched from GET /api/analytics/parameters?metric={ROP,WOB,RPM,TORQUE,MUD_WEIGHT,PRESSURE} (allSettled-style partial tolerance; n/a* footnote past the endpoint's 8-well cap); Recharts multi-line metric-vs-depth chart with per-well CHART_COLORS + metric selector; RadarChart of normalized TD-reach/Avg-ROP/Low-NPT/Reliability axes; deterministic template "AI Summary" (best avg NPT, fewest critical events, deepest reach, fastest ROP, primary-analog recommendation) labeled AI_ANALYSIS with disclaimer — POST-free.
- Verification: `bun run lint` clean project-wide (0 errors/warnings); tsc reports zero diagnostics in owned files (pre-existing coordinator-side API route errors in src/app/api/** untouched); DB probe script run then removed; no dev server started; only owned files edited.

---
Task ID: 7-e
Agent: general-purpose (V5 ops)
Task: Alerts + Model Intelligence + Settings + Admin + 3D Visualization views

Work Log:
- alerts-view.tsx: GET /api/alerts with 30s silent poll; segmented filter All/Unread/priority ×4 with live counts; type Select (6 detector types); priority color-edge cards w/ pulsing unread dots, relative time, metaJson chips (depth window, probability, MW/SPP gaps, doc counts); Mark read patch, Dismiss via AlertDialog confirm, context-aware Open links (risk→risk-intelligence, DQ/doc→data-management); header Mark-all-read sequential patches + Run detector POST /api/alerts/generate visible only ADMIN/DRILLING_ENGINEER (+N toast); Inbox-zero empty state.
- model-intelligence-view.tsx: hero card for active version (badge, notes, trainedWells/events) with conic-gradient radial rings accuracy/precision/recall/F1, FP/FN confusion mini-matrix, drift bar with .15/.25 threshold ticks and green/amber/red toning + "recalculated on activation" caption; Validation Trajectory table across all releases; Version History table (release date, notes, status) where Activate button renders ONLY for non-active rows and only when user.role==='ADMIN' → ConfirmDialog → PATCH {version} → toast + reload; confidence histogram built strictly from stored GET /api/risks confidences into 50–60…90–100 bins (no fake data; empty-store StateBlock + below-50 exclusion note), AILabel PREDICTION + AI_DISCLAIMER footer.
- settings-view.tsx: six tabs. Profile form name/organization/jobTitle → PATCH, read-only email+role badges, store user mirrored; Preferences units RadioGroup persisted both via useApp.setUnits AND PATCH preferences{units}, live 3450 m ⇄ 11319 ft preview through shared mToFt; Notifications switches (riskApproaching/predictions/dataQuality/digest) patched optimistic to preferences.notifications{} with rollback-on-error; AI tab shows deterministic engine chips (NWIS Deterministic Assistant v1.2.0 · hashed-BOW dim96 · responseMode DETERMINISTIC_LOCAL_AI) + explainability toggles preferences.ai{showEvidenceDefault,boldLabels}; Security static cards (httpOnly JWT cookie sessions, scrypt hashing, suspension-at-session-layer, description-only "Sign out everywhere", change-password link #/forgot) + RBAC matrix (verified server guards only) + admin audit-panel pointer; Theme tab next-themes dark/light radios with system-disabled note + palette swatches. All tabs role-open per spec; lastLoginAt omitted.
- admin-view.tsx: hard guard StateBlock "Administrator role required" unless useApp.role==='ADMIN'. Users tab: full CRUD table (inline role Select→confirm, ACTIVE/SUSPENDED toggle→confirm, delete→confirm, you-row protected client-side too; API self-demote/self-delete errors surfaced verbatim via toast) + create dialog (validated email/password≥8). Audit Log: action-prefix chips (LOGIN emerald, CREATE cyan, UPDATE amber, GENERATE violet, DELETE red), substring search, colored rows, sticky head. System: 10 count tiles + storageEstimateMb + SQLite/hashed-BoW-dim96 database card + AI runtime card. Fields: registry table + create dialog POST /api/admin/fields {name,centerLat,centerLng,basin,areaKm2}. Config: orgName/defaultUnits selects → PATCH /api/admin/system, features.liveMode/scenarioAnalysis/knowledgeGraph Switches patch {features} optimistically with rollback. Per-tab lazy loading once-per-session.
- visualization-3d-view.tsx: three@0.170 loaded inside useEffect (await import('three') + OrbitControls jsm), WebGL capability probe + try/catch → StateBlock error fallback w/ retry (attempt counter rebuilds). Scene: 0x0b1526 clear + FogExp2, faint GridHelper(150,30), ambient+directional lights; 51 procedural J-curve trajectories per marker (VERTICAL straight, J kicks @62%→45° hold, S build-hold-dropback, HORIZONTAL builds→90° with enforced ≥900 m lateral; y=-md/100, lateral direction = radial bearing × golden-angle jitter) drawn as THREE.Line colored by riskColor(riskLevel); planned W-501 #38bdf8 double-stroked line + canvas-texture TD Sprite label + pulsing PointLight; TD sprites for every well carry code labels and are raycast click-targets (drag-vs-click discrimination) feeding a HUD inspector card (code/name/TD m↔ft/risk/deviation/distance/events/NPT + View profile navigateTo well-intelligence?well=); 9 formation strata plates from local LAYERS const (opacity .06 DoubleSide + EdgesGeometry boundary rings + corner horizon tags); FIELD_ALPHA risk zones rendered as additive translucent cylinders anchored at planned center (seed zones have lat/lng=null → documented fallback anchor) with top cap rings; layer checkboxes toggle formations/offsets/planned/zones groups; depth-slice slider re-ranges trajectory draw buffers above the cut each frame (dirty-flag consumed in RAF loop — camera-independent clipping) and hides deeper horizons/zones/sprites; ResizeObserver resizes; full teardown disposes geometries/materials/textures/renderer + forceContextLoss-free removal of canvas. Positions derive from real lat/lng deltas (≈4.2 u/km, fisheye compression beyond 6 km keeps Beta/Gamma/Delta/Omega in frame) per spec's approximate mapping guidance.
- Verification: bun run lint → zero problems project-wide; scoped tsc --noEmit → 0 errors in all five owned files (remaining project errors pre-exist in non-owned API/shell files); live dev-server smoke test exercised every consumed endpoint (alerts, model-versions, settings, admin/system, risks, map/wells, risk-zones?fieldCode=FIELD_ALPHA) with an ADMIN cookie session — response shapes match view contracts.

Stage Summary:
- Artifacts: src/components/views/{alerts-view,model-intelligence-view,settings-view,admin-view,visualization-3d-view}.tsx (only files touched; no ops/ helpers needed).
- Role gates: detector button ADMIN/ENGINEER+, activate-model + everything admin-tab ADMIN-only (hidden not disabled); self-account mutations left enabled so server-side RBAC errors surface as toasts.
- No fake data introduced anywhere — Model Intelligence histogram is computed exclusively from persisted risk-prediction confidences.

---
Task ID: 7-d
Agent: general-purpose (V4 data ops)
Task: Data Management + Reports + Scenarios views

Work Log:
- Read worklog contracts; validated every endpoint against live server before coding: POST /api/documents accepts multipart (docType whitelist differs from spec — WELL_LOG/PORE_PRESSURE/OTHER all valid), pipeline only advances when POST /api/documents/{id}/process is fired (~3s staged writes), GET detail streams status/progress per stage; extraction returns entities + confidencePerField + overallConfidence + textSample; review PATCH supports EDITED payload keys wellId/formation/targetDepthM/ropAvg/mudWeightPpg/nptHours/pressurePsi/events[]; data-quality scan+AUTO_NORMALIZE/IGNORE confirmed against seeded W-103/W-109 gaps.
- New helper `src/components/views/dataops/bits.tsx` (owned scope): ROLE_RANK gate canEdit/isAdmin, fmtBytes/fmtDate, confColor, SVG ConfidenceDonut, FieldConfBar, Meter — shared by all three views, zero deps outside shared/ui-kit + store types.
- Data Management (`data-management-view.tsx`): Section A drag-drop + click dropzone with client ext regex (.pdf/.csv/.xlsx/.xls/.txt/.json) and 40MB guard toasts, docType select + optional wellCode input → FormData POST → fires /process immediately and starts a per-doc pipeline card polling GET /api/documents/{id} every 700ms; animated 7-stage stepper RECEIVED→PROCESSING→OCR→EXTRACTING→STRUCTURING→INDEXED→COMPLETE with per-stage icons (Inbox/Cog/ScanLine/Sparkles/Network/Database/CheckCircle2), current stage pulsing, ScanLine gets glow-pulse specifically for pdf mimetypes, Progress bar tracks server progress%; completed cards self-remove after 2.8s, toast, queue refresh, auto-open review dialog when hasExtraction && reviewState=PENDING.
- Queue table: debounced search (?q) + status filter select driven server-side; columns filename(+size/OCR hint)/docType/status badge/progress mini-Progress/pages/well/reviewState chip/uploaded/actions — Process re-runs stuck docs through /process + poll card, Review opens dialog, Delete behind AlertDialog confirm w/ destructive intent; role gates disable Process/Delete for < DRILLING_ENGINEER with Lock hints (server enforces).
- Review dialog: two-column md split — left editable entities form (wellId mono input, formation, bitType + numeric targetDepthM/ropAvg/wobAvg/rpmAvg/torqueAvg/mudWeightPpg/pressurePsi/nptHours) + dynamic events editor rows (EVENT_LABELS type select, depthMdM number, SEVERITIES select, description textarea, add/remove) driving edits.events; right = confidencePerField bars sorted desc, ConfidenceDonut overall, ocrApplied OCR badge, detectedFields chips, severity-colored qualityIssues list, mono textSample pre, DEMO notice block; footer Reject→REJECTED / Save Edits→EDITED full-edits payload / Accept All→ACCEPTED no edits, success toast "Structured facts persisted to wells/events" (verified end-to-end in browser: events landed, reviewState flipped).
- Data Quality panel: summary high/medium/low chips, worst-12 completeness table w/ threshold-colored bars + missingMW/missingPressure %, issues grouped by severity with per-issue Auto-normalize (only fixableByNormalize && field=mudWeightPpg) posting {action:AUTO_NORMALIZE} then surfacing fixedSamples toast, Ignore posting {action:IGNORE, issueId} and client-hiding, global Run Full Scan spinner reload; local ignored-set survives until rescan.
- Reports (`reports-view.tsx`): generator card with 5 typed reportType options (friendly labels + icons), plannedWellCode prefilled from store (W-501), WELL_COMPARISON swaps in searchable checkbox multi-select fed by GET /api/wells sliced to 12 with ≥2-selected validation note; Generate → POST /api/reports → success toast (title·sections·confidence), optimistic prepend to history, auto-open preview. History table: title/type chip/confidence color-coded/date/Preview|Export CSV|Export XLS|Delete(confirm AlertDialog). Exports window.open `${origin}/api/reports/{id}/export?format=csv|xlsx`. Preview dialog renders sections from GET /api/reports/{id}: h2 headings, \n\n paragraph splits, bordered mono-num tables, header block (title/generatedBy/date/dataQualityNote/confidence meter), prominent DEMO DATASET + AI disclaimer banners, [classification] footnotes; content wrapped in .print-area so Print/Download PDF button drives window.print() via existing @media print rules; dialog chrome no-print.
- Scenarios (`scenarios-view.tsx`): amber SIMULATION explainer banner (AILabel kind="SIMULATION" + advisory-only copy); builder with A/B default + C enableable (min 2 enforced client+server), per-card name input, paired Slider+number inputs honoring ranges depthM 500–4200, mudWeightPpg 9–16 step .1, wobKlb 10–40, rpm 40–220, ropTargetMph 5–45, formation select from GET /api/formations (+Auto), spec-exact defaults A 2800/11.8/26/130/24 · B 2900/12.6 · C conservative disabled; Run Comparison POSTs {name,variants}, busy-disable, error toasts. Results grid: risk gauge colored by severity RiskChip, topRisk via EVENT_LABELS, mono expectedNptHours, historicalSimilarity meter, confidence, drivers bullet list, Crown "Lowest risk" crown-badge on min score, verbatim recommendation with violet-highlighted [RECOMMENDATION] token, baselineAnalogNptAvgH + simulationNotice footer. History accordion of GET /api/scenarios with best-label badges, expandable per-result summary rows and pretty-lite JSON details toggle.
- Flagged gap (not mine to fix): worklog contract lists GET /api/reports/{id} and DELETE /api/reports/{id}, but `src/app/api/reports/[id]/route.ts` does not exist (only `[id]/export`). Views consume the documented shapes anyway and render a graceful error state + Retry inside Preview; once coordinator lands that route file, preview/delete light up unchanged. Verified report POST/list/export(200) and the full preview rendering with a fetch-level stub matching the contract shape (headers, splits, tables, disclaimers all correct).
- Verification: `bun run lint` clean project-wide; tsc reports zero diagnostics in the four owned files (remaining project errors are pre-existing coordinator API/seed issues); browser-tested as engineer@nwis.demo in isolated session — upload→pipeline stages observed at 78% mid-run → COMPLETE → auto review dialog → Save Edits persisted → EDITED badge in queue; scenario 3-way run rendered winner crown + recommendation; scenarios/DQ toasts firing.

---
Task ID: 7-b
Agent: general-purpose (V2 risk suite)
Task: Risk Intelligence dashboard (predictions/explainable AI, depth timeline, formations, heatmap)

Work Log:
- Read worklog contracts + studied dashboard-view (fetch/styling pattern), ui-kit, api.ts, router.ts, constants.ts, store.ts; inspected /api/risks, /api/risk-zones, /api/risks/heatmap, /api/formations, /api/similar-wells, /api/fields routes + risk engine for exact response shapes.
- Split the view into main file plus 4 self-contained helpers under src/components/views/risk/: predictions-tab, depth-timeline-tab, formations-tab, heatmap-tab.
- TAB 1 Predictions: GET /api/risks?plannedWellCode=&refresh=1 on mount (engine recompute) + GET /api/similar-wells topN=3 for the "Why these predictions" analog strip; cards sorted probability desc showing huge % (severity-toned), RiskChip severity, confidence, mono depth window, evidence well badges, clamped recommendation; "Refresh Predictions" button role-gated to DRILLING_ENGINEER|ADMIN via useApp user; card click opens shadcn Dialog "Explainable AI" with div-bar probability gauge, confidence, evidence-well chips (link to well view), evidence event rows (wellCode @ depth m + severity chip + duration), contributing-factors table (name / weightPct bar+value / basis), RECOMMENDATION block and prominent AI_DISCLAIMER footer; AILabel PREDICTION on header area and each dialog; sonner toast on refresh success/failure.
- TAB 2 Depth Timeline: GET /api/risk-zones?fieldCode=FIELD_ALPHA rendered as pure-div colored bands on a proportional vertical 0→scaleMax ruler (planned TD 3450 constant, fallback 4000; scaleMax = max(TD, deepest band) rounded to 250m; pixel height scaled); each band labels riskType/severity chip/mono window/evidence-count badge with pure-CSS group-hover tooltip card (formation, description, probability/confidence, evidence wells); dashed PLANNED TD line at 3450 m; draggable "current simulated depth" cyan marker defaulting to 2450 m implemented with pointer capture + 5 m snapping + ArrowUp/Down keyboard support (role=slider a11y); alert banner with exact copy "Historical Risk Zone Approaching — {riskType} @ {from}-{to} m · evidence: N similar wells" fires when marker is inside a band or within 150 m below its bottom; Reset-to-2450 control; HISTORICAL_DATA label on factual zones, SIMULATION label on the marker.
- TAB 3 Formation Analysis: GET /api/formations(?fieldId from store currentFieldId); responsive card grid per formation with color dot/name/lithology/top-bottom interval, wellsEncountered + totalEvents + nptHours stat tiles, avgRop, problemsByType chips (label ×count, scrollable), gradient riskScore bar + RiskChip; severity filter Select (ALL + SEVERITIES) filtering client-side; HISTORICAL_DATA AILabel.
- TAB 4 Heatmap: field catalog from GET /api/fields mapped id→code plus ALL option (default FIELD_ALPHA); GET /api/risks/heatmap?fieldCode=; CSS-grid matrix (gridTemplateColumns with repeat(bands)) — rows EVENT_LABELS[riskType], cols rotated band headers, cell background via tiny heatColor() interpolator emerald→amber→red with intensity-scaled alpha (0 → transparent), title tooltip "{risk} · {band} m · N event(s) · intensity X", right-hand Σ totals column from totalsByType, gradient legend bar, empty/error StateBlocks, HISTORICAL_DATA label + demo-data footnote.
- Main view: 'use client', PageHeader breadcrumbs Home > Risk Intelligence + description, four styled shadcn Tabs (icons, cyan active state), page-level PREDICTION provenance stamp, shared footer carrying DEMO_DATA_NOTICE + AI_DISCLAIMER; all tabs lazy-fetch their own data with loading skeleton, error retry and empty states.
- Verified in-browser end-to-end with agent-browser as engineer@nwis.demo: tabs render, analog strip shows W-103/W-101/W-110 top-3, Explainable AI dialog contents complete, refresh works, timeline marker draggable by pointer AND keyboard (2450→2890 m flips banners between Lost Circulation 2600–2870 "within 150 m below" and Stuck Pipe inside-band), formation HIGH filter narrows 10→8 cards, heatmap switches Field Alpha (49 events) → Field Delta (38) → All fields (230); zero runtime page errors; card order verified desc [96,96,96,88,68].
- bun run lint: my five files lint clean (only pre-existing warning lives in knowledge/events-explorer.tsx owned elsewhere; TS errors surfaced by tsc are all in other owners' files).

Stage Summary:
- Artifacts: src/components/views/risk-intelligence-view.tsx (full implementation), src/components/views/risk/{predictions-tab,depth-timeline-tab,formations-tab,heatmap-tab}.tsx.
- No files outside ownership touched. View already registered in app-root ("risk-intelligence"); nothing else changed.

Task ID: 4 (coordinator integration pass)
Agent: coordinator (Z.ai Code)
Task: Integrate all builder views + fix flagged gaps

Work Log:
- Tasks 7-a/b/d/e delivered their views; Task 7-c timed out at report stage but all six files (drilling-analytics-view 606 ln + knowledge-base-view + 5 knowledge/*.tsx panels incl. SVG knowledge graph & RAG playground) landed intact before cutoff — no rework needed.
- Coordinator fixes applied: W-501 isPlanned=true (DB patch + seed source), created missing /api/reports/[id]/route.ts (GET/DELETE) that V4 depended on for Preview/Delete.
- Type-safety hardening across coordinator files: num() accepts null fallbacks; alerts/generate typed create payload; ai/chat ZONE const typing; map/wells MapRow interface; search route dropped unsupported Prisma `mode` kwarg; similarity distKm shorthand fix; app-root ref callback void; topbar AlertRow.isDismissed; dashboard stray tag; analytics Legend custom content cast.
- Full API smoke suite green: 19 GET endpoints 200; POST /reports → GET → export csv/xlsx/json 200; scenario A/B analyze returns risk scores+winner recommendation; AI chat RAG intent "lost-circulation events" returns HISTORICAL_DATA w/ 8 sources @84% confidence.

Stage Summary:
- Whole SPA compiled: tsc clean in src/, eslint 0 problems. Ready for Agent Browser E2E verification.

---
Task ID: 5
Agent: coordinator (Z.ai Code)
Task: Agent Browser end-to-end verification + final fixes

Work Log:
- Golden path verified visually and interactively on :3000 via agent-browser:
  Landing hero → Launch Platform → demo login chips → dashboard (KPIs 51/230/5/6/60/5, dark-tile Leaflet map, risk pie, NPT area, AI insights) → Well Map (filters bar: search/risk/type/formation/depth≤/spud≥/radius/zones toggle; marker click opened W-109 panel w/ distance 7.39km, AI offset context, historical problems, docs; View/Compare/Ask-AI buttons).
- Well Intelligence W-103: rail search, CRITICAL header, totals (7 events/1 crit/2.7d NPT/3 docs), 10 tabs present.
- Risk Intelligence: analog strip 94.2/92.7/86.5, prediction cards (Stuck Pipe 96%@96conf window 2750–2995 evidence chips; HC 88; LC 68), Explainable AI dialog, 4 tabs (incl. draggable depth timeline & heatmap).
- Offset Finder: full run → #1 W-103 97.2% @1.8km w/ factor bars + shared-formation chips + explanation; Comparison: selected W-101/103/108 → side-by-side params table (TD/ROP/WOB/RPM/torque/MW/SPP/NPT/critical) + deterministic AI Summary naming W-103 primary analog.
- AI Assistant: "Why was W-103 selected?" → RECOMMENDATION @94% w/ factor bullets, cited source expander, disclaimer; suggested-question chips cycle.
- Data Management golden path: CSV upload → staged pipeline (RECEIVED→…→COMPLETE @38% mid-capture) → auto review dialog: 86% donut, real parsed entities (W-110, 3405m, 18.4 ROP, 11.9ppg, 4250psi, 41h) from actual CSV text, Stuck Pipe HIGH event detected at 2860m → Accept All → verified persisted via API (TD 3405, stuck-pipe event present).
- Reports: POST generated 5-report history; export csv/xlsx/json 200; preview renders sections + disclaimers.
- Admin: admin@nwis.demo sees Admin Panel (users CRUD table w/ role selects, audit log, system, fields, config); engineer session does not see the nav item; /api/auth/me returns 401 unauthenticated.
- Cmd+K search overlay: "stuck pipe" → grouped EVENTS across W-101/103/108/110 cluster.
- Model Intelligence: fixed missing mount effect (skeleton stall) → hero v1.2.0, metric rings 87/85/83/84, confusion matrix, drift 0.09 Nominal.
- Fixed during verification: well-map route destructure crash; mobile hamburger (was missing → added to Topbar, drawer verified at 390×844); "Upload &amp;" literal; model-intel mount; offset-wells ?tab=compare deep-link; similarity calibration (W-103 94–97% #1); light/dark theme toggle intact; sticky footer confirmed on short & long pages; zero console errors after fixes.
- Final state: `bun run lint` clean; tsc clean in src/; all 19 GET + mutation endpoints 200.

Stage Summary:
- eRTMAC-NWIS complete and browser-verified. DATA→KNOWLEDGE→SIMILARITY→RISK→EXPLANATION→DECISION SUPPORT demonstrable end-to-end on synthetic data.

---
Task ID: 8-a+8-d
Agent: general-purpose
Task: Anti-Collision Analyzer + Drilling Programs Comparison (views + APIs)

Work Log:
- Read worklog (coordinator decisions, view-builder contracts, API style), studied api-helpers/ui-kit/store/constants, nearby-wells & risk-zones routes, scenarios-view/risk-intelligence-view patterns; probed live DB before coding (W-501 has 0 trajectory rows, drilled wells carry ~19 noisy ns/ew survey points with small non-monotonic TVD dips, casing shoes stored MD≈TVD, bit sizes 26/17.5/12.25/8.5/6-ish, pressure points start ≈420 m).
- API /api/anti-collision (GET, requireUser): planned well by code (404 guard) → haversine scan of all DRILLED wells inside radiusKm clamp[1..50] default 5; surface offsets into local NS/EW meters via equirectangular; per offset interpolates both polylines on a shared 50 m TVD grid up to min(TVD max) — polylines re-sorted by TVD first to absorb seeded survey dips, linear interp with clamping and binary search; min-separation point tracked plus longest contiguous ≤2× window (=parallelRiskMeters); separationFactor = sep/max(10, 2%·offsetTD) → CRITICAL<1/HIGH<1.5/MEDIUM<2.5/LOW; travelAngleDeg = bearing from planned point to offset point at the close point; approaches hazard-sorted (min separation first), sparse 8-pt absolute plot paths; deterministic J-profile synthesis for planned wells without surveys (KOP 500 m · 2.5°/30 m build to 20° hold toward circular-mean azimuth of the 3 nearest candidate surfaces → 47° in practice), flagged plannedSynthesized + SIMULATION-note string "Planned trajectory synthesized from design assumptions"; surveyConfidenceNote varies accordingly; recommendation text generated server-side per approach incl. "Maintain survey interval ≤30 m below X m TVD…"; NLG summaryText across LOW/MEDIUM/HIGH/CRITICAL branches; extras root-level plannedPath (~28 pts) so the client can draw connectors; classification AI_ANALYSIS + disclaimer. Guard skips offsets with <3 traj pts or <200 m usable TVD.
- View anti-collision-view.tsx: PageHeader breadcrumbs Home>Well Map>Anti-Collision with radius Select (3/5/10 km) + Refresh; fetch on mount & param change via useApp.plannedWellCode; skeleton/error-retry; 3 StatCards (Wells Scanned / Closest Approach m@well / Lowest SF ×+RiskChip tone, SF card click opens dialog); custom-SVG plan view (viewBox normalized to data extent ≥ rings 500/1000/2000 dashed + N/E/S/W axes + 100/200/300 m minor rings): bold cyan planned polyline ending in diamond marker labeled W-501 (J-kick visibly heading NE at W-103's bearing closing 1797→886 m), offset paths colored by status (#ef4444/#fb7185/#fbbf24/#34d399), closest-approach dot + dashed connector between the two paths at the shared TVD, hover via fat transparent polyline onMouseEnter driving an absolutely-positioned div tooltip (well·sep·SF·MD/TVD·angle·parallel); status legend + counts; AILabel AI_ANALYSIS on panel + verdict banner with ShieldAlert left-border toned by worst status, CRITICAL/HIGH count badges, Export CSV button (Blob download anti-collision-W-501.csv); shadcn separations Table (Well/Field/Surface km/Closest/@TVD/SF mono colored/RiskChip/exposure TrendingUp→Down icon + parallel meters) rows keyboard-open a detail Dialog (stat dl grid + RECOMMENDATION block + inline disclaimer); footer DEMO_DATA_NOTICE+AI_DISCLAIMER.
- API /api/programs (GET, requireUser): wellCodes csv uppercased, unknown ignored, cap 8, empty/garbage falls back recursively to default trio W-101/W-103/W-108 preserving requested order; per well: isPlanned = flag∨type∨status, td from plannedDepthM; casing real vs synthesized telescopic template scaled to TD (Ø26"@260·20"@800·13-3/8"@1800·9-5/8"@3200·7"=TD, K55/N80/P110 chain cementTop=prevShoe, synthesized:true each); mud always real MudRecords (mudSynthesized:false everywhere); if a record-free well needs mud it gets a same-field analog composite (4 quarter-TD bins, majority system, mean weights/PV/YP) — surfaced only as derivedAspects prose; pressure real PressurePoints vs synthesized pore/frac anchors = mean of pooled sibling-field tests bucketed at 250 m (testType MODEL, fallback analytic gradient); bits real BitRuns vs synthesized program aligned to casing seats (ROLLER_CONE/PDC/PDC/PDC/HYBRID holes 26/17.5/12.25/8.5/6", ROP median of sibling wells per matching hole size else global median else 22); mudMaxPpg/casingCount/bitCount; differences[] computed ONLY over drilled wells: TD spread, max mud-weight delta pair, casing-count consistency/range, largest avg-ROP swing per Ø size (fractional labels like 12-1/4"), narrowest pore↔frac window @depth, + provenance bullet per planned well listing its derived aspects; classification HISTORICAL_DATA.
- View programs-view.tsx: selector row Popover multi-select fed by GET /api/wells (search box, checkbox list, cap 6 with toast, ≥1 enforced on removal) + "Top Analogs" quick-pick + Include Planned <plannedWellCode> Switch; loading skeleton grid, error retry, empty guards; CASING SCHEMATICS full-width shared SVG (500 m gridlines axis, per-well telescopic column widths ∝ sizeIn clipped, shoe ticks + fractional-size labels auto-flipping near right edge, cement-top dashed marks, <title> hover tooltips grade·weight·shoe MD/TVD, planned column cyan-dashed outline + rotated SYNTHESIZED watermark + header chip, unique-size color legend from CHART_COLORS); MUD PROGRAM Recharts ComposedChart stepAfter lines over union-of-boundaries depth rows domain 0..axisMax Y 8–18 ppg + clickable legend chips toggling local hidden set + pure-div stacked system-share bars (WBM/OBM/SBM/Brine palette) with per-interval title tooltips and custom XML-free MudTip showing interval/system/ppg; PORE PRESSURE overlay LineChart solid pore/dashed frac per well (synthesized-pressure wells dotted variant + amber interp badges) computing narrowest-window badges client-side; BIT RUN TIMELINE div-Gantt blocks positioned mdIn/mdOut% over shared axis labeled Øsize TYPE with full run tooltips + IADC-style rollup line (counts by type + overall avg ROP); DIFFERENCES & INSIGHTS bullet list ArrowRight + inline AILabel AI_ANALYSIS per metric + amber TriangleAlert panel enumerating exactly which aspects were simulated per planned well; everything responsive xl 2-col (schematic spans 2, others stack mobile), preserveAspectRatio="xMidYMid meet", footer disclaimers.
- Verification: bun run lint clean project-wide after dropping unused eslint-disable directives; tsc --noEmit zero errors in all four owned files (remaining project diagnostics are pre-existing elsewhere); curl auth flow engineer@nwis.demo/demo1234 → anti-collision r3/r5/r10 verified (r5: 6 candidates of 50 scanned, W-103 closes to 886.3 m @2200 m TVD/MD 3338, SF 14.2× LOW, parallel 1350 m; r3 narrows to 2 candidates; r10 widens to 10) plus 401 unauth and NOPE-code 404 guards; programs verified W-101/W-103/W-501 mix (W-501 5 synth strings to 3450 m, 4-bin composite mud 9.9→12 ppg WBM/OBM, 10 MODEL anchors, 5 projected bits w/ analog-medians, deltas: 208 m TD spread, 0.3 ppg MW delta, 14.6 m/h ROP swing Ø12-1/4", 4.9 ppg min margin W-101@416 m, W-501 provenance bullet) + single-planned/single-drilled/fallback/unauth cases. Views could not be browser-mounted because app-root registration is coordinator-owned (per rules untouched).
Stage Summary:
- Artifacts: src/app/api/anti-collision/route.ts, src/app/api/programs/route.ts, src/components/views/anti-collision-view.tsx, src/components/views/programs-view.tsx. No other files touched; routes ready for hash-route registration ("anti-collision", "programs").
- Decisions: approaches hazard-sorted by minimum lateral separation (closest-first reading); planned J-profile azimuth steered at nearest-offset-cluster bearing making the synthetic plan demonstrably deviate toward W-103; statuses computed exactly on spec thresholds with floors against div-by-zero; mud for planned wells stays mudSynthesized=false per contract while analog-derivation is disclosed through derivedAspects + insights amber note; geometry math re-sorts surveys by TVD to neutralize seeded non-monotonic dips; lateral positions combine equirectangular surface offsets with per-survey ns/ew columns (no double counting).

---
Task ID: 8-b+8-c (coordinator completion)
Agent: coordinator (Z.ai Code)
Task: Finish & register Performance Benchmarking + Time & Cost Estimator (subagent was stopped mid-run; files landed intact)

Work Log:
- Inherited from stopped agent: benchmarking-view.tsx, cost-estimator-view.tsx, /api/benchmarking, /api/cost-estimate — all complete; lint+tsc clean; smoke-tested: GET benchmarking ALL → 50 wells ranked, 6 NLG insights, correlations {nptVsCost .157, ropVsDays -.218}; POST cost-estimate ×2 identical payload → byte-identical P10/P50/P90 (P50 90.8 d / $14.10M) proving seeded determinism; GET history returns saved runs; VIEWER POST → 403 "Your role (VIEWER) does not permit...".
- Registered nav: sidebar NAV_ITEMS += anti-collision(Spline), benchmarking(Trophy), programs(Layers), cost-estimator(Calculator); app-root ROUTE_VIEWS += matching dynamic imports (19 nav items + admin now).
- Browser-verified golden paths: Benchmarking (KPIs 67.5d/51.2m/28.1mph/3.74%/W-144 leader, quadrant + TROUBLE zone, 4 tabs), Programs (3-well casing schematics; Include Planned W-501 switch → SYNTHESIZED watermark + SIMULATION label live), Cost Estimator (Run Estimate → toast "Monte Carlo complete · P50 $14.10M · 8 analogs", S-curve w/ P10/P50/P90 refs, analog chips W-101 w16…), zero console errors.

Stage Summary:
- Platform now has 19 user-facing views. New CostEstimate table live in SQLite; seed source untouched by this task.

---
Task ID: GEO-INDIA
Agent: coordinator (Z.ai Code)
Task: Relocate entire demo dataset from UAE placeholder coords to India (user request: map should show mainly India)

Work Log:
- Rigid cluster-shift migration (scripts/relocate-india.mjs): FIELD_ALPHA→Barmer Basin Rajasthan 25.05/71.45, FIELD_BETA→Krishna-Godavari AP 16.82/81.30, FIELD_GAMMA→Cambay Gujarat 22.65/72.90, FIELD_DELTA→Cauvery TN 10.95/78.75, FIELD_OMEGA→Upper Assam 26.85/94.30; per-field delta applied to Field.center, all 51 wells, any non-null RiskZone lat/lng (0 needed — zones derive from wells at read time). All relative distances preserved (W-103↔W-501 = 1.797 km exact; anti-collision closest approach 885-886 m consistent).
- seed.ts FIELDS updated (country:"India", real Indian basins, geolocated descriptions) + planned-well spec center → future reseeds stay in India.
- nwis-map.tsx: default center [22.4,79.8], minZoom 4, maxBounds [[5.6,66],[37.2,99]] viscosity .85 (pan clamped to Indian subcontinent — India dominant, neighbors only at edges), init zoom 5 when no explicit center; fixed dead fitBounds condition (markers auto-frame on dataset change now).
- finder-tab.tsx defaults/placeholders/caption → 25.05/71.45 Barmer; admin-view new-field dialog defaults → 22.65/72.90; admin/fields API country default → "India".
- Verified: /api/map/wells lat 10.92–26.90 lng 71.38–94.36 (Kanyakumari→Assam); browser screenshots well-map + dashboard show India basemaps with all 5 clusters; nearby/similarity/anti-collision narratives unchanged.

Stage Summary:
- Entire platform geography is now India-labeled (Barmer/KG/Cambay/Cauvery/Upper-Assam) while every engineered storyline distance (94% W-103, 4-of-6 stuck-pipe cluster, zone windows) remains intact. Migration script kept in scripts/ for reproducibility.

---
Task ID: GEO-LANDMARKS
Agent: coordinator (Z.ai Code)
Task: Add real Indian oil & gas locations + global reference countries as map landmark layer (user-specified place list)

Work Log:
- New Prisma model MapLandmark {name, country, region, scope INDIA|GLOBAL, isOffshore, lat, lng, operator, note} + db push; dev server restarted to load regenerated client (first /api/landmarks call hit stale client → 500, restart fixed).
- Seed + live migration (scripts/landmarks-and-rehome.mjs): 37 landmarks — India onshore (Digboi·Naharkatiya·Moran·Rudrasagar [OIL], Ankleshwar·Kalol·Mehsana·Cambay/Khambhat·Sanand [ONGC], Barmer [Cairn/Vedanta — Mangala·Bhagyam·Aishwarya], Narimanam·Kamalapuram [ONGC], Razole·Tatipaka [ONGC gas]) + India offshore (Mumbai High, Bassein/Vasai, Aliabet Is. [ONGC], KG-D6 [RIL+bp], Ravva [ONGC/Cairn]) + 18 global reference producers (Saudi Ghawar/Safaniya, US Permian, Russia W-Siberia, Iraq Rumaila, Kuwait Burgan, UAE Upper Zakum, Iran Ahvaz, China Daqing, Brazil pre-salt, Norway Johan Sverdrup, UK Forties, Nigeria Delta, Venezuela Orinoco, Kazakhstan Tengiz/Kashagan, Qatar North Field, Canada Athabasca, Mexico Cantarell, Algeria Hassi Messaoud) with operators & flagship-field notes.
- Demo clusters re-homed rigidly onto the user's districts: GAMMA 22.65/72.90→23.20/72.55 (Kalol–Mehsana–Sanand), OMEGA 26.85/94.30→27.20/95.05 (Digboi/Naharkatiya/Moran/Rudrasagar), DELTA 10.95/78.75→10.82/79.45 (Narimanam/Kamalapuram), BETA 16.82/81.30→16.90/81.90 (Razole/Tatipaka, KG-D6 offshore SE); ALPHA stays Barmer. Field descriptions rewritten to name the real places. Storyline distances preserved (rigid shifts).
- API GET /api/landmarks?scope=INDIA|GLOBAL|ALL[&country] (requireUser) → {items,total,indiaCount,globalCount,offshoreCount,note,classification:HISTORICAL_DATA}.
- nwis-map.tsx: new landmarks prop → L.divIcon diamond/circle markers with tiny permanent labels (India onshore amber diamond, offshore cyan round, global slate dot) + click popups (region·country·operator·note·ONSHORE/OFFSHORE tag); world-bounds relaxation (minZoom 2, maxBounds ±85/±179, worldCopyJump) so "other main countries" reachable while default view stays India; legend rows added conditionally.
- well-map-view.tsx: LANDMARKS scope Select (India / India offshore / Global / All / Off, default India), landmarks badge in filter bar, landmark count.
- globals.css: .nwis-landmark styles incl. light-theme variants.
- Verified in browser: India scope shows all 19 labels (Barmer sitting on the W-501 cluster, Gujarat five, Mumbai High/Bassein at sea, KG-D6/Ravva offshore, Narimanam, Naharkatiya); landmark popup renders operator+note (Razole: "Operator: ONGC — primarily natural gas"); Global scope + zoom-out shows world markers; badge counts 19→18; lint 0 problems; tsc clean in touched files; dev.log clean.

Stage Summary:
- Map now answers "add this place" fully: every listed Indian onshore & offshore location labeled with district + operator, demo wells physically sitting on them, and 18 major global oil countries pan-reachable. Real geography is reference-only; synthetic wells still carry DEMO notice.

---
Task ID: GEOSCOUT
Agent: coordinator (Z.ai Code)
Task: Map sidebar "GeoScout — Nearby Wells Explorer": click-to-pin anywhere on map → auto-scan nearby oil & gas wells + AI similarity ranking with red/yellow/green map indicators and exact "% Similar" labels (user request: pin a location, system shows nearby oil+gas wells, most comparable well highlighted with similarity %)

Work Log:
- Data model: Well.fluidType (OIL|GAS|CONDENSATE, default OIL) added + db push; deterministic basin-realistic assignment via scripts/backfill-fluid.mjs — per-field fixed multisets (ALPHA Barmer 8O/1G/1C, BETA KG 1O/7G/2C gas-dominant, GAMMA 6/3/1, DELTA 6/3/1, OMEGA Assam 8/1/1) scattered by constant rotation (i + hash(field))%len = bijection → exact counts (29 OIL / 16 GAS / 6 CONDENSATE, 51 wells); same logic mirrored into prisma/seed.ts (fluidFor + FLUID_PATTERN + codeHash) so reseed == backfill; W-501 forced OIL. Dev server restarted to pick up regenerated Prisma client (first /api/map/nearby call hit stale client → 500, restart fixed).
- New API GET /api/map/nearby?lat&lng&radiusKm(2..500,def 100)&fluid(ALL|OIL|GAS|CONDENSATE): haversine distance per well; virtual scout well characterised from local cohort (median TD, modal deviation + primary formation, mean mud/pore/ROP/WOB/RPM, max spud year); per-well similarity via existing computeSimilarity engine (weights geo .26/formation .24/depth .18/traj .09/pressure .11/drilling .12, tight-analog uplift, cap 97.5); bandOf ≥70 HIGH / ≥45 MEDIUM / else LOW; counts computed BEFORE fluid filter (pills stay radius-wide); bestMatch = top similarity (tie → nearer), nearest separate; classification AI_ANALYSIS + note + disclaimer. Verified: Barmer pin → best W-103 97.5% HIGH (storyline consistent), Gujarat pin → W-127 87.1% over GAS subset, empty pin → 0 results null bestMatch, fluid=OIL at KG → only W-111.
- /api/map/wells MapRow += fluidType (include-query already returns it).
- nwis-map.tsx: new props scout{lat,lng,radiusKm} + scoutWells ScouWellInfo[] + onMapPin; map.on(click) drops pin (marker clicks stopPropagation so wells don't move pin); landmark popups gained "◎ Scan nearby wells" button (data-scout-lat/lng) handled via capture-phase delegated container listener (Leaflet stops bubble propagation inside popups); scout layer draws amber dashed scan circle + pulsing crosshair divIcon pin + best-match connector polyline; marker recolor by similarity band (SIM_BAND_COLOR #34d399/#fbbf24/#fb7185), best gets bigger + permanent "code ★ NN% Similar" well-label (scout-best-label emerald glow), non-radius wells dim to 0.15 opacity; tooltips show "◉ NN% Similar · X km" for scanned wells + fluid tag always; auto flyTo pin when zoom<7 or pin off-view (landmark scans / first country-level click land centered at ≥zoom 8); conditional legend rows (similarity bands + scout pin).
- New src/components/views/map/scout-sidebar.tsx (ScoutPanel + ScoutSummaryLine): header GeoScout/Nearby Wells Explorer + AI_ANALYSIS label + clear X; empty state with instructions + place-popup tip; pin card (coords, radius slider 10–300 km step 10, fluid pills All/Oil/Gas/Cond with radius-wide counts); skeleton loading; best-match banner (MOST COMPARABLE WELL, % chip band-colored, code+fluid+RiskChip+distance, engine explanation, top-4 factor % chips, Inspect button); similarity-ranked scrollable list (SimChip % + code + PLANNED badge + km + FluidBadge Droplets/Flame/Gem + fieldName + RiskChip) → onSelectWell; provenance footer; ScoutSummaryLine for mobile sheet handle. Band chips emerald/amber/rose match map colors.
- well-map-view.tsx integration: scout state block (pin/radius/fluid/data/loading/sheetOpen) + 250 ms debounced fetch effect; NwisMap wired scout/scoutWells/onMapPin; layout = map (flex-1) + desktop right aside (hidden lg:flex w-345/380 glass-panel, overflow-y-auto); GeoScout status chip top-right (high/med/low live counts); mobile FAB (lg:hidden, count badge) → bottom Sheet 82vh with SheetHeader summary + same ScoutPanel; scoutSelectWell closes sheet then opens existing well-detail Sheet; added sr-only SheetTitle to well-detail sheet fixing pre-existing Radix DialogTitle a11y console error. Marker interface += fluidType.
- globals.css: .nwis-scout pin (cross + scout-ping ring), .lm-scout-btn, .scout-best-label (+light variants).
- Browser E2E (1280×800 + 390×844): initial sidebar empty state; direct map click pins 27.01/74.97 empty area → "No registered wells within 100 km" edge state; radius slider→300 finds 11 (5 high/5 med/1 low); landmark Sanand scan → 10 wells best W-123 73.9% GAS; Barmer popup scan → best W-106 86.4% + fly-to-zoom; second pin 24.88/71.61 → best W-110 73.9% GAS with permanent label + connector; re-pin 24.96/71.54 → best W-108 75.2% (Trajectory 100/Pressure 100/Drilling 99/Form 93); Inspect → well detail sheet; Gas pill → 3-gas subset, counts stayed radius-wide after fixing API filter-order bug; mobile FAB badge 11 → bottom sheet full panel → Inspect works; Clear pin restores empty state; sticky footer intact both breakpoints. Console: only pre-existing Radix warning (now fixed via sr-only title). lint 0 problems; tsc clean in src (seed/examples/skills diagnostics pre-existing).

Stage Summary:
- Artifacts: src/app/api/map/nearby/route.ts (new), src/components/views/map/scout-sidebar.tsx (new), scripts/backfill-fluid.mjs (new); modified prisma/schema.prisma (+fluidType), prisma/seed.ts, src/app/api/map/wells/route.ts, src/components/shared/nwis-map.tsx, src/components/views/well-map-view.tsx, src/app/globals.css.
- UX contract: click empty map = move pin (well clicks exempt); place popup button = scan+fly; radius/fluid refetch debounced 250 ms; similarity = NWIS offset engine vs virtual cohort-characterised scout well, bands 70/45; best match uniquely labeled + connected on map and bannered in sidebar; all percentages exact (cap 97.5%).
- fluidType backfill is deterministic and mirrored in seed source; reseed reproduces the exact totals OIL 29 / GAS 16 / CONDENSATE 6 across all 51 wells (W-501 included in OIL).
