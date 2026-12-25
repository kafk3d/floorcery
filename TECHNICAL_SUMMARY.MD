# TECHNICAL_SUMMARY

## META

- name: floorcery
- version: 2.0.0 (package.json); mcp server 0.1.0; server.json 1.1.0
- type: browser SPA interior design editor (2D plan + 3D scene) + local stdio MCP server
- license: MIT; fork of ecy88214/FloorPlan-3D-OpenSource; upstream copyright in LICENSE must be preserved
- repo: github.com/kafk3d/floorcery
- hosted: app.floorcery.app (editor), app.floorcery.app/mcp (remote MCP, private repo, not here)
- scope: open-source editor + shared editor contracts + local MCP only. NO hosted auth, remote MCP, infra, AI services, billing, premium assets, credentials

## STACK

- runtime: Node >=22.18 (.nvmrc=24, runs .ts directly by stripping types), ESM ("type":"module"), strict TypeScript 6 checked with vue-tsc
- ui: Vue 3.5 (SFC, `<script setup>`), Tailwind CSS 4 (@tailwindcss/vite), @lucide/vue, @floating-ui/vue, Geist/Geist Mono fonts
- 3d: three r187 (OrbitControls, TransformControls, PointerLockControls, GLTFLoader, CSS2DRenderer, RoomEnvironment)
- validation: zod 4
- mcp: @modelcontextprotocol/sdk (McpServer, StdioServerTransport), ws (bridge WebSocket)
- build: Vite 8, @vitejs/plugin-vue 6; inputs: index.html, agents/index.html; target esnext
- test: node:test (tests/*.test.ts, 34 files), Playwright (tests/browser/*.spec.ts, chromium, port 5274, workers 1)
- format: oxfmt (.oxfmtrc.json), incl. Tailwind class order
- lang: plain JS (no TS)

## COMMANDS

- dev: `npm run dev` (prepare-public + vite; starts agent bridge via Vite plugin)
- build: `npm run build` -> dist/
- test: `npm test` = check:source + test:architecture (node --test) + test:i18n + test:i18n:english
- e2e: `npm run test:e2e` (required for UI/persistence/MCP changes)
- format: `npm run format`; CI: `npm run format:check`
- i18n rule: every new en.json key must exist and be translated (differ from English) in all 19 other locales; placeholders must match
- mcp: `npm run mcp` (mcp/server.mjs); `npm run agent:bridge` (standalone bridge); `npm run mcp:setup` (Codex config)
- misc: brand:icons, benchmark:catalog (50k synthetic variants)
- ci: .github/workflows/ci.yml -> npm ci, format:check, test, build, playwright install chromium, test:e2e

## HARD_RULES (AGENTS.md, CONTRIBUTING.md, enforced by scripts/check-source.ts)

- source text English only; non-English only in src/i18n/*.json, compatibility data, multilingual fixtures; CJK chars in source fail check
- NO source comments (AST check fails on any comment); architecture notes -> docs/
- translation keys passed to t/tr/T/$t must exist in src/i18n/en.json
- styling: inline Tailwind utilities only; responsive variants; arbitrary values ok; NO `<style>`, component CSS, `@apply`
- src/styles/floorcery.css: Tailwind imports + theme tokens + document defaults only
- icons: Lucide via src/components/AppIcon.vue; buttons via ToolButton.vue; shared class helpers src/components/ui.ts
- ui system: ui.ts `layer` tokens + `data-layer` (canvas < panel < sidebar < header < popover < guide < dialog < tooltip < toast); Studio/Suggestions/focus bar teleport into #stage (`@container/stage` queries); sidebarState.claimSurface = one overlay at a time (always for studio/insights, ≤1100px for sidebars/flyouts); toolbar self-measures and collapses via header `data-collapse` tokens (subtitle → secondary/More → brand → agents → file → view → redo → agentsMenu), ToolButton/MenuPopover `collapse` prop; inset keyboard-only focus ring; truncated buttons get tooltips; never wrap labels
- plans: services/planLibrary.ts (IDB docs plan:<id>, localStorage index floorcery:plans:v1 + floorcery:current-plan:v1), services/planSession.ts (migration, debounced save on floorplan:project-saved, open/create/rename/duplicate/delete), host.openProject (no undo, history cleared) + host.newProjectFromLayout; components PlanSwitcher (toolbar), NewPlanDialog (template gallery), PlanThumb; templates in src/templates/*.json ({template, project}; studio-flat, one-bed-open-plan, two-bed-family, three-bed-two-bath, townhouse-ground-floor, loft-office; checked by tests/templates.test.ts); hosted app aliases PlanSwitcher to cloud projects
- home record: src/homeRecord/notes.ts (schemas, addNote/updateNote/removeNote + editor-only addAttachment, findNotes, target resolver, badge anchors), archive.ts (README/CSV/zip build + readHomeArchive), attachmentStore.ts (IDB 'documents' key attachment:<id>, 2400px JPEG downscale, 15MB, sha256), homeArchive.ts (export/import as new plan), recordStore.ts; UI NotesSection (Properties), NoteCard, NoteEditor, AttachmentTile, HomeRecordPanel (toolbar #homeRecordToggle); stores/homeRecordState.ts {target, open, filter}; #gNotes badges (not printed); detached notes kept; MCP find_notes
- layout QA: scripts/layout-audit.ts (npm run audit:layout -- --url=…) runs tests/browser/layoutChecks.ts over 20 locales × 6 widths × 6 states; tests/browser/layout.spec.ts is the CI subset
- palette: charcoal + orange-red accent shared with the website (selection, focus, links, active); sage = second accent for positive states only; red = demolition/destructive; subtle gradients; preserve dotted plan canvas
- preserve: upstream MIT attribution, project JSON compat, legacy storage keys, undo behavior, user work
- agent writes: validated command boundary + explicit sessionId; never expose eval/file access/arbitrary model URLs via bridge
- never commit .floorcery/, .env*, credentials, test output

## THEME_TOKENS (src/styles/floorcery.css)

- accent-50 #fdf1ec, accent-100 #f8cfc4, accent-600 #e8492b, accent-700 #c23a1f; sage-50 #f0f5f2, sage-100 #dfeae3, sage-600 #476657, sage-700 #344e41
- canvas #f6f5f2, paper #fff, sheet #faf9f6, ink #18181b, graphite #3f3f46, line #e7e5e0, rule #d6d3cc, mute #6b6a64, faint #a19f97
- font-sans Geist Variable; font-mono Geist Mono Variable; shadow-float

## DIRECTORY_MAP

- index.html, src/main.ts: entry; initLocale -> mount App; window.floorplanTranslate=t
- src/App.vue: grid shell (toolbar 48px / main / statusbar 28px; library | canvas | inspector); mounts all panels
- src/views/: FloorPlannerView.vue (2D/3D host, sun study), Plan2DView.vue, Scene3DView.vue
- Read-only rendering: App accepts a `viewProject` snapshot, uses the same 2D and 3D scenes, and exposes view and level switching without registering editor writes or saving the snapshot. The hosted app supplies the sanitized snapshot and manages share links.
- src/furniture/models/serviceTypes.ts (+ servicesSymbols.ts IEC 60617 plan symbols, servicesFurniture.ts real-size 3D models, serviceWalls.ts wall placement): service points (socket, switch, dataoutlet, sconce, ceilinglight, extractorfan, waterpoint, drain); elev = bottom, mountingHeight = centre; optional props finish/standard/gangs/socketLayout/usb/switchKind/outletKind/lightKind/mount/water/drainKind/diameter resolved by serviceSpec with defaults; addFurniture/updateFurniture `wall: {id, from, distance, side|room, height}` sets cx/cy/rot/elev/wallId and validates that explicit room and side agree, updateWall carries attached points; excluded from collisions; quote rows services:<type>[:options] (rates fall back to services:<type>); print phase 'services' with +height labels and system tags, plus a shared callout for aligned wall devices; schedule grouped by system; src/editor/serviceEditing.ts = editor snapping/panel/selection helpers; service connections: src/furniture/models/serviceSystems.ts (kinds, systemConnections, schema, labels), src/editor/systemOperations.ts (batch ops, describeSystems → get_systems), src/editor/systemEditing.ts (Connected to field, #gSystemTags tags, captureWallServices/carryWallServices so wall drags carry wall points), components/SystemsPanel.vue (Studio → Systems); View → Circuit labels = ui.layers.circuitLabels (off by default); print schedules paginate (buildPrintSheet().pages)
- src/insights/proposalSummary.ts: summarizeOperations for proposal cards
- src/insights/: insightEngine.ts (collectInsights, summarizeInsights), context.ts (shared geometry context, findNudge, moveFix, finding ids), geometry.ts, roomUse.ts (inferRoomUse), roomUses.ts (enum leaf), rulePack.ts (thresholds, companion/fixed types), rules/{layout,access,kitchen,bathroom,bedroom,estimate}.js
- src/components/: Vue UI (EditorToolbar, FurnitureLibrary, PropertiesPanel, EditorStatusBar, CollapsiblePanel, PanelResize, MenuPopover, GuidedHelp, DesignStudio, UnderlayManager, PrintPreview, EstimatePanel, SunStudy, HouseSettings, PaintPalette, RoomLayoutPicker, RotateFurnitureDialog, AgentConnection, InsightsPanel (suggestions + proposal inbox, bottom sheet on narrow stages), InsightsFocusBar (Show → compact navigator; host.focus with inset + highlight ring), InsightsAssistant (host-replaceable slot; public = MCP hint), EditorTooltips, BrandLogo, AppIcon, ToolButton, ui.ts)
- src/editor/: planEditor.ts (5.5k LOC legacy core: state, tools, SVG plan, persistence wiring, exports globals), editorApi.ts (agent/declarative API + zod schemas), commandSystem.ts (transaction boundary), historyManager.ts (undo/redo), projectGeometry.ts (floor plan schema + geometry ops), planDiagnostics.ts, planMetrics.ts, planAnnotations.ts (pure label placement: polylabel room labels, furniture label fit, dimension text layout, cached measureText), pointerController.ts, selectionManager.ts, svgRendering.ts
- src/scenes/threeScene.ts: 5.1k LOC Three.js renderer, walkthrough, transforms, furniture meshes, preview models
- src/architecture/core/: geometry, wallEngine, cornerEngine, junctionEngine, openingPlacement, windowSpec, projectHeights; adapters/legacyLayoutAdapter.ts
- src/furniture/core/: alignmentEngine, collisionEngine, groupEngine, snapEngine
- src/furniture/models/: procedural furniture + plan symbols (everyday/leisure/expanded), bundledModels, modelLoader (GLB), modelStore (IndexedDB custom models), fitModel
- src/models/: furniture.ts, furnitureSpec.ts (per-type property fields), houseGeometry, roomZones, counterFixtures
- src/catalog/: contracts.ts (money/currency/rights/quote zod schemas), rights.ts, bundledAssets.json, bundledMaterials.json, currencies.json
- src/data/: catalog.ts (LIB), completeCatalog.ts, expanded*.json, openPackModels.json, productReferences.json (IKEA/Samsung article refs), paintPresets.json, cities.ts, balconyPresets.ts, brandLogos.ts
- src/estimates/quoteEngine.ts: quantities, purchase/waste, paint liters, createProjectQuote (opt-in renovation rows)
- src/architecture/core/phases.ts: baseline snapshot (captureBaseline), geometric diff (phaseChanges), SVG (phaseMarkup: removals|demolition|construction)
- src/architecture/core/openings.ts: door/window/slide extraction (legacy + furniture openings)
- src/estimates/workPlan.ts: createWorkPlan (trade packages, half-day durations, single-crew sequence, room occupancy, weekday dates), workPlanSettingsSchema
- src/export/: zip.ts (store-only ZIP, crc32, UTF-8 names), csv.ts (BOM, CRLF, formula guard), contractorPackage.ts (buildContractorPackage, shareableProject; prices/site never exported), contractorDownload.ts (browser glue: A3 sheets, ZIP download; File menu + Studio)
- src/estimates/contractorBill.ts: contractorBill (bill of quantities shared by package and comparison; language-free line keys; stable refs PT-WALL/PT-CEIL/TL-WALL/CP-SKIRT/DM-WALL/CN-PART, FL-<material>, SV-<type>[-hash], FN-<type>-<hash> via FNV-1a base32, collisions lengthen), newPackageId (FC-yymmdd-xxxx); scope.csv ends with Total, Package, Generated, Revision rows
- src/estimates/bids.ts (bid schema, addBid/updateBid/removeBid, sanitizeBids), bidImport.ts (importQuoteCsv: delimiter/decimal/currency detection, header aliases + included/excluded/unclear words in quoteCsvAliases.json, unmatched rows + suggestions, draftFromImport), bidComparison.ts (compareBids: medians, lowest, outliers 1.4x of others median, gaps only when excluded/unclear or missing while another quote priced it, comparable total = quoted - removed + median fill; questions, questionLetter, comparisonCsv, comparisonHtml, compareBidsSchema); UI: components/QuotesPanel.vue (Studio -> Quotes), BidEditor.vue (import review, line-by-line or one total), QuoteComparison.vue (table, summaries, questions, CSV, print via dialogSupport.printHtml)
- src/estimates/renovationScope.ts: per-room wall paint (openings deducted), ceiling, wet-room/backsplash tiles, skirting, demolition
- src/materials/: floorPatterns.ts (22 floor finishes), projectFinishes.ts (wall/ceiling paint schema)
- src/services/: agentConnection (browser WS client), editorHost (trusted in-app host API), projectStorage (IndexedDB + legacy localStorage), projectValidation (projectSchema, 5MB cap), catalogIndex (catalogSearchSchema, searchCatalog), librarySearch (shared search), designVersions, editorPreferences, underlayState, autoScaleEngine, autoTraceEngine, areaScaleEngine, capturePlan, solarPosition, sceneController (lazy 3D), modelManager (lazy), furniturePreview3d, exportAccess, quoteLabels, designStudio
- src/stores/: insightsState.ts (open, badge count), projectStore.ts, viewState.ts (mode 2d|3d, language, layoutType), sidebarState.ts, sunStudy.ts
- src/layouts/: preset plans (Empty, One/Two/Three/FourBedroom .js + .json), shared.ts, index.ts
- src/i18n/: index.ts (t, initLocale, lazy active locale), dom.ts, currency.ts, locales.json, en.json (source of keys), 19 non-English locales (ar de el es fa fr id it ja ko pl pt-BR ru th tr uk vi zh zh-TW), legacy-aliases.json, source-compatibility.json
- src/print/printSheet.ts: scaled plan sheets (1:20-1:1000; A4/A3/A2/Letter/Tabloid; PDF/SVG)
- mcp/: server.mjs (stdio MCP), bridge.ts (loopback HTTP + WS bridge), vitePlugin.ts (floorceryAgents)
- agents/index.html: agent setup page (second Vite input)
- public/: catalog/ (27MB models+materials, ATTRIBUTION.md), llms.txt, robots.txt, _headers; generated (gitignored): agents.md, docs/mcp.md, llms-full.txt
- scripts/: check-source, check-i18n, check-localized-content, check-english-regression, check-zh-tw, report-i18n-coverage, prepare-public, setup-mcp, build-icons, benchmark-catalog, catalog-asset-pipeline, rebuild-catalog-assets, refresh-previews, catalog-image.py
- docs/: ARCHITECTURE, MCP, AGENT_GUIDE, CATALOG, PRODUCT_REFERENCES, BRAND, PATCH_REVIEW, SELF_HOSTING, assets/
- plugins/floorcery/, .claude-plugin/marketplace.json: Claude Code plugin -> remote MCP (http app.floorcery.app/mcp)
- server.json (MCP registry, remote), glama.json
- tests/: node unit tests, fixtures/ (agent-floor-plan.json, ocr-labels.json), browser/ (editor.spec.ts, library-usability.spec.ts)

## ARCHITECTURE

- authority: browser tab owns project state, geometry, undo, persistence; renderers (SVG 2D, Three.js 3D) display project document
- edit flow: UI/pointer/agent -> createCommandSystem (snapshot/restore/record; no nesting; rollback on throw) -> historyManager -> state -> views + save queue
- agent flow: MCP client -stdio-> mcp/server.mjs -HTTP Bearer 127.0.0.1-> bridge /rpc -WS-> enabled tab -> createEditorApi -> prepareBatch (pure, draft, validates all ops) -> transact -> one undo step
- editorApi: no Vue/DOM/Three deps; prepareBatch never mutates input; validateProject bounds imports, keeps legacy extensions (passthrough)
- editorHost: getEditorHost() for trusted in-app code (snapshots, validated replace, capture, view); no network exposure
- lazy: active locale only; Three.js, model manager, furniture previews on demand; 3D loop skips idle frames; respects reduced motion
- plan annotations (docs/ARCHITECTURE.md "Plan annotations"): room labels at the pole of inaccessibility of room minus walls/smaller rooms, scored against furniture and door swings, shrink/wrap/drop area; furniture labels horizontal, fit to a per-type zone or hidden; dimension text merges <30 mm slivers, moves non-fitting text across the line or skips it; data-min-zoom gates toggled in applyView; mm sizes shared with Print view and buildPrintSheet; plan text uses translate="no"
- CollapsiblePanel: narrow rail when collapsed; Floating UI flyouts; Teleport preserves bindings/IDs
- legacy markup: semantic classes/IDs are behavior hooks, not style selectors
- suggestions: deterministic insight engine recomputed after edits (200ms debounce) -> InsightsPanel; fix = apply_batch ops; badge = warnings + pending proposals; nothing auto-opens
- security: validateProject rejects unsafe furniture IDs/room keys/colours/materials/measure labels (SVG string rendering); sanitizeProjectStrings repairs them in fixState for file imports and stored projects
- ai boundary: NO model/provider code or keys in this repo (docs/AI.md); hosted assistant lives in the private platform repository and replaces InsightsAssistant.vue via vite alias; self-hosters bring models via MCP
- proposals: propose_batch(input, meta{author, review}) validates via prepareBatch; author/review settable only by host code; withdraw_proposal host-only; proposal requestIds reserved; host applyBatch(origin user) not undoable by undo_agent_batch; stores in-memory (page lifetime, <=5 pending, <=20 kept); user approves in InsightsPanel -> review_proposal -> commitAgent (one undo step); stale only when an object it touches changes (proposalFootprint); approval re-validates on current revision; review_proposal withheld from agentConnection + bridge allowlist
- events: floorplan:project-change (also fired on undo/redo restore), floorplan:proposals-change, floorplan:panel-section-activated, floorplan:library-search, floorplan:library-search-result, floorplan:catalog-change

## DATA_MODEL

- units: mm; X right, Y down; furniture cx/cy = center; rot clockwise degrees; 3D converts to metres
- project (src/services/projectValidation.ts projectSchema, passthrough, max 5MB):
  - furniture[] (<=10000): id, type, name?, cx, cy, w, d, rot?, catalogItemId?, catalogVersion?, representationId?, + type props (h, elev, color, frameColor, sillHeight, windowHeight, sections, sillProjection, sillThickness, sillExtend, count, vertical, integrated, enclosure, hood, uppers, fixtures, handles, topColor)
  - rooms: record<id, {name?, mat?, use? (living|bedroom|kitchen|bathroom|toilet|hallway|entry|dining|office|storage|laundry|balcony|other), ...}>
  - architecture?: version, ceilingHeight (1000-10000), walls (rect tuples, type b|e|n|low), wallSegments, angledWalls, windows, doors {rect,h,c,o,len}, slides {rect,v}, rooms
  - demolished?, measures? [{a,b}], site?, finishes? {wallColor, ceilingColor}, estimateSettings? (+ renovation, paintCoats, paintCoverageM2PerLiter, wetWallTileHeight; rate units m2|m|item|pack), quoteSnapshots? (<=10), insights? {dismissed: string[] <=500}, baseline? (existing condition: walls, openings, ceilingHeight), workPlan? {startDate, excluded[], status{}}, systems? [{id, kind circuit|water|drainage|heating|data|ventilation, name, label?, location?, notes?, rating? (A, circuit), protection? (circuit)}], notes? (<=2000: id, target {kind furniture|room|wall|project, id?}, kind, text<=4000, source measured|document|installer|occupant|inferred, date?, status?, attachments[ids<=20], createdAt, updatedAt), attachments? (file metadata: id, name, type jpeg|png|webp|heic|heif|pdf, size<=15MB, createdAt, sha256?, width?, height?), bids? (<=20 contractor quotes: id, contractor{name,company?,contact?}, receivedAt, currency, validUntil?, packageId?, packageRevision?, packageGeneratedAt?, lines[{ref, status priced|allowance|included-elsewhere|excluded|question, amountMinor? (priced/allowance only), quantity?, item?, note?}], lumpSums[{label, amountMinor, covers?[refs]}], extras[{label, amountMinor}], notes?, totalMinor as quoted; src/estimates/bids.ts)
  - furniture.system?: system id; kind must match systemConnections (serviceSystems.ts); validateProject rejects unknown/incompatible/duplicate, sanitizeProjectStrings drops them on import
  - layoutType (preset id)
- floorPlan (projectGeometry.floorPlanSchema): ceilingHeight, walls [{id,start{x,y},end{x,y},thickness,height,type partition|exterior|structural|low}], rooms [{id,name,poly[[x,y]],mat,at?,use?}], openings [{id,wallId,offset,width,type,...window opts}]
- catalog: stable versioned asset identities; identity generic|manufacturer; representation procedural|mesh; rights records; missing price = null (never 0)
- money: minor units per currency exponent (contracts.ts); quote currency independent of language

## MCP_TOOLS (mcp/server.mjs; bridge allowlist in mcp/bridge.ts `methods`)

- list_sessions (no sessionId) | get_project | get_project_schema | search_catalog | get_catalog_item | get_estimate | diagnostics | capture_view (PNG image content): readOnly
- prepare_render(levelId?, roomId?, camera auto|current, angle 0-7): readOnly; content [image 512x384 PNG, text {revision, request, angles, brief{room, finishes, furniture[], camera}}]
- apply_batch (<=100 ops) | set_floor_plan (preserveFurniture default true) | replace_project: destructive, revision-checked, requestId idempotent
- get_insights: readOnly; {revision, rulePack, advisory, rooms[{id,name,use,source}], insights[{id,rule,category,severity warning|advice|info,title,detail,params,summary,furnitureIds,roomId,at,fix?{label,params,summary,operations}}], summary, proposals}
- propose_batch(apply_batch args + rationale<=600): queues, never commits; statuses pending|approved|rejected|stale
- get_work_plan: readOnly; packages, totalDays, finishDate, rooms out of use
- get_systems: readOnly; {revision, systems[{...system, pointCount, points[{id,type,name,room{id,name},wall{id,side,fromStart,fromEnd},height,kinds}]}], unconnected{kind: points[]}, unconnectedCount, connections}
- compare_bids(fillGaps? default true, currency?): readOnly; {revision, currency, bids[{counts, gaps, totals{quotedMinor,sumMinor,differenceMinor,removedMinor,estimatedMinor,unknownGaps,comparableMinor}, planChanged, expired, comparable}], rows[{ref,item,quantity,cells[{status,amountMinor,coveredBy,lowest,outlier high|low,gap,estimateMinor,quantityChange}],medianMinor}], groups (trade, unquoted, removed), questions[{bidId, questions[{kind,refs,items,text}], message}]}
- check_replacement_fit: readOnly; {opening, options[1–2], roomId?} with dimensions in mm; compares four available and required dimensions, reports margins and missing inputs, and returns recorded power, water and drainage points for the room
- find_notes(query?, kind?, source?, status?, targetKind?, targetId?, roomId?, detached?, mode? all|current, limit<=100): readOnly; {revision, total, notes[{note, object{kind,id,exists,type,name,room,position,...}, attachments[meta]}]}; current omits proposed, outdated and detached notes
- prompt: review_my_plan(focus?)
- undo_agent_batch(expectedRevision): only if no later edit (works for approved proposals)
- set_view(mode 2d|3d): display only
- batch ops: addFurniture, updateFurniture, removeFurniture, updateRoom, setProjectFinishes, setEstimateSettings, saveQuote (<=1/batch), setDismissedInsights, captureBaseline, clearBaseline, updateWorkPlan, updateRoom patch.use (enum|null), addSystem (connect[]?), updateSystem (null clears), removeSystem (disconnects points), updateFurniture patch.system (id|null), addWall, updateWall, removeWall (removeOpenings?), addRoom, removeRoom, addOpening, updateOpening, removeOpening, updateArchitecture, setMeasurements, setFloorPlan, addNote, updateNote, removeNote (addAttachment: editor origin only), addBid (totalMinor defaults to the sum), updateBid (null clears validUntil/packageId/notes), removeBid
- error codes (EditorApiError): BUSY, REVISION_CONFLICT, REQUEST_ID_REUSED, NOT_FOUND, DUPLICATE_ID, INVALID_MATERIAL, INVALID_PROPERTY, INVALID_SYSTEM, INVALID_QUOTE, UNDO_CONFLICT, PROPOSAL_LIMIT, PROPOSAL_CLOSED, INVALID_VIEW, INVALID_REQUEST
- result persistence: saved|unchanged|failed (save failure does not roll back)
- requestId cache: per page lifetime only

## BRIDGE_SECURITY (mcp/bridge.ts, mcp/vitePlugin.ts, src/services/agentConnection.ts)

- listen 127.0.0.1; port env FLOORCERY_BRIDGE_PORT (vite plugin default 0=free, standalone 8750)
- credentials: random 32-byte token -> .floorcery/bridge.json (dir 0700, file 0600); override path env FLOORCERY_BRIDGE_CONFIG (e2e: .floorcery/test-bridge.json)
- HTTP: Host must be localhost/127.0.0.1/[::1]; Origin (if set) local; Bearer timingSafeEqual; routes GET /sessions, POST /rpc only; body <=~5MB; <=100 pending; 30s editor timeout (MCP fetch 35s)
- WS: local Host+Origin required; first msg {type:register, token, sessionId /^[a-zA-Z0-9-]{1,120}$/, name}; 5s auth timeout; maxPayload 16MB; reconnect replaces prior socket
- browser: credentials via GET /__floorcery/bridge (Vite dev only, local, no cross-site); enabled only if import.meta.env.DEV && localhost; sessionId in sessionStorage 'floorcery:session'; opt-in per tab; api method must be own property of editor API

## PERSISTENCE (legacy keys must be preserved)

- IndexedDB 'floorplan-projects-v2' store 'documents': keys project:latest, project:backup ({version:2, updatedAt, value})
- IndexedDB 'floorplan-projects-v2' store 'documents' also holds plan:<id> documents and attachment:<id> files ({version:1, meta, bytes})
- IndexedDB 'floorplan-custom-models-v1': custom GLB models
- localStorage: huxing-design-v1 (legacy project), huxing-lang (legacy locale, zh-TW->'zht'), floorplan:locale, floorplan:render-style, floorplan:area-units, floorplan:design-versions-v3, floorplan-layer-prefs-v2, floorplan:library-favorites:v1, floorplan:library-recent:v1, floorcery:left-width, floorcery:right-width, sidebar/guided-help keys
- favorites/recent/prefs outside project JSON, revisions, undo

## TESTING

- unit (tests/*.test.ts): geometry, walls/junctions/corners, angled walls, openings, window spec, furniture align/collision/group/snap/spec, history, command drag transactions, editor API, agent bridge auth/routing, project validation, backups, catalog/quote, library search/expansion, open pack, product references, diagnostics, print sheet, plan annotations, solar position, auto/area scale, auto trace, layout switch regression, design studio
- e2e (tests/browser): editor load, furniture search, panel sizing, locales, compact rail flyouts, touch, mobile bounds, real stdio MCP client editing live tab + capture + undo + reload persistence
- insights: tests/insights.test.ts (rules, fixes resolve findings, companions, dismissals, room use, preset id stability, default preset 0 warnings); tests/editor-api.test.ts (proposal lifecycle, limit, stale, room use); tests/browser/insights.spec.ts (apply+undo fix, dismissal persists reload, MCP proposal approved in UI)
- quotes: tests/bids.test.ts (stable refs across locales/edits, package id rows, CSV import: delimiters, decimal commas, BOM, currency symbols, reordered/translated headers, split rows, legacy refs, one-total files; comparison math, outliers, gaps, lump sums, removed lines, currency mismatch, questions, CSV/HTML export, validation, batch ops, compare_bids); tests/browser/quotes.spec.ts (import two returned CSVs from tests/fixtures/quotes, enter a one-total quote, compare, copy questions, export CSV, undo, reload; phone fit; MCP addBid + compare_bids)
- i18n checks: key parity, localized content, English regression, zh-TW

## DOCS_INDEX

- docs/ARCHITECTURE.md: boundaries, bridge diagram, styling, loading
- docs/MCP.md: tool contracts, coordinates, batch examples, revisions/retries (copied to public/docs/mcp.md)
- docs/AGENT_GUIDE.md: local agent workflow (copied to public/agents.md, concatenated into public/llms-full.txt)
- docs/CATALOG.md: library rendering, search, rights, quotes
- docs/PRODUCT_REFERENCES.md: manufacturer article data policy
- docs/SELF_HOSTING.md: static dist/ hosting; keep /assets/, /agents/, /agents.md, /docs/mcp.md, /llms.txt
- docs/AI.md: AI boundary, bring-your-own-model via MCP, host contract
- docs/ROADMAP.md: milestones (scope takeoff, phase plans, work plan, services layer, contractor package, home record)
- docs/BRAND.md, docs/PATCH_REVIEW.md

## Levels

`src/architecture/core/levels.ts` holds the level model: the top-level floor fields hold the active level and the others live in `levels[].content`. It provides swapping, derived elevations, ID lookups across levels, linked stair rises and floor openings, and the `addLevel`, `updateLevel` and `removeLevel` operations used by `prepareBatch`. `src/stores/levelState.ts` mirrors the stack for `LevelSwitcher.vue` and the 3D level visibility buttons.

## Staircases

`src/furniture/models/stairSpec.ts` holds the pure parameter model, layout, limits, resize mapping and property descriptors for `stair-straight`, `stair-l` and `stair-u`. `stairSymbols.ts` draws the plan symbol and `stairFurniture.ts` the Three.js model from the same geometry. Stairs are catalog section `stairs`, priced as `Stairs` estimate rows, listed in the contractor bill with `ST-` references and in the work plan as the `stairs` package.

## Rooms from walls

`src/architecture/core/roomDetection.ts` derives rooms from the walls. It takes the active walls from `projectWalls`, skips demolished ones and adds door and window openings as closing segments, since an opening does not open a room. Wall centre lines are split at crossings and T junctions and their ends are joined within half a wall thickness. Dangling ends are pruned, minimal faces are traced, each edge is offset inward by half its own thickness, and miter joins longer than four half-thicknesses fall back to a bevel. Faces under 0.5 m2 are dropped. Faces with interior loops (a closed room inside a room) report those loops as `holes`, and their area is net of them. Detection is deterministic: segments are sorted by geometry, never by generated IDs.

`planRoomSync` matches detected faces to existing rooms by sampled overlap (50 mm grid), largest overlap first. A face keeps the ID, name, flooring and use of the room it mostly overlaps; a larger part keeps the identity of a split room and other parts become `Room 2`, `Room 3`. It refuses (returns null) when an existing room would be dropped or a face has holes.

Two paths use it. On plans with `layoutType` `empty`, the editor's `recordChange` rebuilds rooms after a wall edit only when the rooms before the edit already follow the walls (`roomsFollowWalls`: same count, each polygon within 30 mm of its detected face, which covers the 25 mm offset of a shipped template). It uses `followWallsSync`, so rooms keep following on later edits, and a merge keeps the largest merged room's identity. A room list the user reshaped by hand no longer follows and is left alone. Every other plan gets the `rooms.walls` warning from `src/insights/rules/rooms.ts` (it raises the toolbar badge) when the walls enclose a space without a room, a room straddles two walled spaces, or a blank plan's rooms differ from its walls. Its one-click fix is the `syncRoomsWithWalls` operation.

Tolerances were measured on all of `src/templates` and `src/layouts` (54 faces): the lowest face coverage by rooms is 0.964, so `COVERAGE_MIN` is 0.9. The shipped apartment layouts 1 to 4 have many rooms without enclosing walls and open plans have no wall between their rooms, so a room that extends past its walls is not flagged.
