# Floorcery architecture

The Vue application owns the interface, the project document owns design data, and the existing SVG/Three.js renderers display that document. Projects retain compatibility with the upstream JSON format and browser storage keys.

## Editing boundary

`src/editor/editorApi.js` validates declarative operations and prepares an entire batch against a plain draft. `src/editor/planEditor.js` connects that API to the existing command system, geometry working copies, history, rendering, and save queue. The API does not depend on Vue, DOM elements, or Three.js.

`createCommandSystem` remains the shared transaction boundary for UI edits, pointer drags, and agent batches. Agent changes are committed through it rather than by simulating clicks. Expected revisions prevent writes based on stale documents, and request IDs make identical retries safe during a page lifetime.

The first API supports furnishing and floor finishes. Architectural geometry continues through the established wall/opening tools. Extracting those tools into the same declarative interface is the next architectural step.

## Live bridge

```mermaid
flowchart LR
    Client[MCP client] <-->|stdio| MCP[Node MCP server]
    MCP <-->|Authenticated loopback HTTP| Bridge[Local bridge]
    Bridge <-->|Authenticated WebSocket| Browser[Enabled browser tab]
    Browser --> API[Validated editing API]
    API --> Commands[Command system and history]
    Commands --> State[Project document]
    State --> Views[SVG and Three.js views]
    State --> Storage[Local saves and backups]
```

The Vite plugin starts and cleans up its own bridge. Its port and credentials remain outside version control. Browser tabs opt in separately; server tools require their explicit IDs.

## Interface and styling

Vue templates and legacy generated markup use inline Tailwind utilities, including responsive variants and arbitrary values. `src/styles/floorcery.css` is restricted to Tailwind imports, theme tokens, and document defaults. Components have no custom style blocks or `@apply` rules.

`ToolButton` and `AppIcon` provide consistent toolbar controls and a curated Lucide icon set. Semantic classes and IDs retained in older markup are behavioral hooks rather than stylesheet selectors. Runtime geometry and user-selected colors still require dynamic SVG attributes or style values.

`CollapsiblePanel` keeps a narrow category or inspector rail when collapsed. Floating UI positions section flyouts beside each rail. Vue Teleport moves the original panel content into the flyout, preserving existing control bindings and unique IDs. Desktop collapse preferences retain the upstream storage key; mobile panels expand independently. Hover, keyboard focus, arrow keys, and touch all provide access to the same live controls.

Every surface declares a layer from `layer` in `src/components/ui.js` together with a matching `data-layer` attribute. The order is: canvas controls, floating canvas panels (Studio, Suggestions), sidebars, the toolbar, popovers, dialogs, the guided tour, tooltips and toasts. A surface may cover only surfaces on lower layers. The Studio, the Suggestions panel and its focus bar are rendered inside `#stage`, which is isolated, so a sidebar that slides over the canvas always covers them. Canvas controls respond to the width of the canvas rather than the window, through the `stage` container query, because the sidebars take a varying share of the window. On screens 1100 px wide or narrower, only one overlay is open at a time: opening a sidebar, the Studio or Suggestions closes the others (`claimSurface` in `sidebarState`). The Studio and Suggestions never share the canvas on any screen size.

The toolbar never wraps. After layout, a locale change or a resize, it measures itself and collapses in a fixed order until everything fits: the subtitle, then secondary utilities (moved into a More menu), the wordmark, the Connect agents label, the File label, the 2D/3D labels, Redo, and finally Connect agents itself. Collapsing happens through `data-collapse` tokens on the header, and controls opt in with the `collapse` prop of `ToolButton` and `MenuPopover`, so labels stay in the accessible name and appear in tooltips. Labels everywhere else truncate rather than wrap, and the shared tooltip shows the full text of any truncated button.

Focus rings appear only for keyboard focus: an inset accent outline on buttons and links, and a border with a soft ring on fields. Buttons in the toolbar, the canvas and the selection bar release focus after a pointer click, so keyboard shortcuts go to the plan. Popovers size themselves to the space left in the viewport. Touch screens get square controls of at least 40 px.

`scripts/layout-audit.mjs` loads the editor in every locale at six widths, from 360 to 1440 px, and in several states (idle, Studio, Suggestions, sidebar, menu, selection). It reports wrapped labels, overlapping or covered controls, off-screen panels, sideways scrolling, text spilling out of panels, and select boxes without room for their arrow. Run it against a dev server with `npm run audit:layout -- --url=http://localhost:5173/`. `tests/browser/layout.spec.js` runs a smaller version of the same checks in CI.

The source uses English labels, names, errors, and identifiers. Dedicated locale, compatibility, and multilingual test-fixture data retain other languages. Source comments are omitted; architectural context belongs in documentation.

## Loading and rendering

Only the active locale is loaded alongside the English catalog. Three.js, custom-model management, and furniture previews load when requested. The 3D loop avoids drawing an unchanged idle scene and respects reduced-motion preferences during view transitions.

Further renderer work should use measured fixtures: update only changed furniture, share appropriate GPU resources, and avoid rebuilding architecture during furniture-only changes.

## Plan annotations

`src/editor/planAnnotations.js` is a pure module (no DOM) that decides where plan text goes; `planEditor.js` only collects geometry and writes the markup. Text widths come from one cached canvas `measureText` per weight and string, with a character-width estimate in Node. Annotation sizes stay in millimetres, so the in-app view, the Print view and `buildPrintSheet` share the same markup and scale with the drawing.

- **Room labels.** The free floor of a room is its outline minus walls (rectangular, angled and wall furniture) and minus smaller rooms that overlap it, because presets draw rooms through wall thickness and nest bathrooms inside halls. The start point is the pole of inaccessibility of that free area (polylabel over a signed-distance function). Candidates are the pole plus a grid of points with enough clearance. Each layout variant (name and area, the name wrapped onto two balanced lines, smaller sizes from 250 to 120 mm, then the name without the area) is scored: the label box must lie inside the outline and touch no wall or smaller room; covering furniture footprints or door swings costs more than shrinking, and distance from the pole breaks ties. Rugs count a quarter. If nothing fits, the name is shortened with an ellipsis at the pole or left out. Results are cached by room, text and the obstacles within its bounds, so after an edit only the rooms that changed are placed again (about 5 to 10 ms for a full uncached preset).
- **Furniture labels.** Labels stay horizontal under any rotation. The fit test uses the rotated text box against the item's label zone: beds use the sheet between pillows and blanket, sofas the seat between the arms, tables the area below the centrepiece, and desks the strip in front of the laptop; other items use their inset footprint. Sizes step through 140, 120 and 100 mm. A label that still does not fit is shortened only if at least half of it and four characters remain; otherwise it is hidden. Self-explanatory fixtures (toilets, counters, chairs and similar) have no label.
- **Dimension chains.** Wall edges closer than 30 mm are merged, so slivers such as `10` disappear while the chain still adds up to the total. Text that fits its segment is drawn above the line at 180 mm, or at 130 mm. Text that does not fit, usually a wall thickness, moves to the other side of the line, and is skipped if it would overlap a neighbour there. Ticks are always drawn.
- **Zoom gates.** Furniture labels and offset dimension text carry `data-min-zoom`, the zoom at which they reach about 6.5 px (5.5 px for dimensions). `applyView` switches `data-zoom-hidden` without rebuilding layers, and the plan hides those elements through a Tailwind variant. The print sheet ignores the attribute, and the PNG export removes it.
- **Line weights.** Non-scaling strokes follow one order: walls are solid fills, openings 1.25 px, furniture outlines 1 px, inner details 0.7 px, faint details 0.6 px, dimension lines 0.75 px. Catalog symbols (everyday, leisure, textured) use the same non-scaling widths instead of millimetre strokes.
- Plan text that is already translated carries `translate="no"`, so the DOM locale pass does not translate a wrapped line such as "Room" a second time.

## Verification

Node tests cover geometry, history, backups, API transactions, revision conflicts, retries, and authenticated bridge routing. Playwright exercises editor loading, furniture search, panel sizing, locale changes, compact-rail placement and property edits, touch flyouts, mobile bounds, and a real stdio MCP client editing the live browser, capturing views, undoing, and reloading saved edits. Insight tests cover every rule, fix validity, stable IDs and room-type inference; Playwright applies and undoes a fix, persists a dismissal across reload, and approves a live MCP proposal.

## Suggestions and proposals

`src/insights/` is a pure engine with no Vue, DOM or Three.js dependency. `collectInsights` builds one context per call (room polygons, inferred room types, active walls, door swing sectors, windows and furniture footprints) and runs small rule modules over it: layout overlaps, door swings, bed access, kitchen work triangle and cooktop spacing, bathroom ventilation, and estimate coverage. Thresholds live in a rule pack (`rulePack.js`) so regional guidance can be added as data. Findings carry stable IDs derived from the rule and the entities involved, translation keys with parameters for the interface, and an English summary for agents.

The engine is deliberately quieter than `collectPlanIssues`. Intended combinations (counter and cooktop, table and chairs, vanity and shower) are not overlaps, footprints are inset by a 20 mm drawing tolerance, and clearance is judged by purpose (bed side access, door swing) instead of a fixed 600 mm gap around every object. The four presets produce no warnings on the default three-bedroom layout.

A fix is a list of ordinary `apply_batch` operations. Moves search outward in 25 mm steps up to 600 mm and accept the first position that stays in the same room without touching walls, non-companion furniture or door swings. Fixed fittings (counters, sanitaryware, radiators) never receive moves. Applying a fix, dismissing a finding, and approving a proposal all go through the command system, so each is one undo step.

Room type is optional `rooms[id].use`. Without it, `inferRoomUse` reads English name and ID keywords, then fixtures inside the polygon. Dismissed finding IDs are stored in `insights.dismissed` so they travel with project JSON.

Proactivity has two layers. The deterministic layer recomputes suggestions after edits and shows them in `InsightsPanel`; only warnings and pending proposals raise the toolbar badge, and nothing opens by itself. The agent layer uses `propose_batch`: the batch is validated against a draft immediately but committed only when the user approves it in the panel. At most five proposals wait at once, and a proposal records the objects it changes and becomes stale only if one of them is edited before approval, so approving one proposal leaves unrelated ones approvable. Approval re-validates the batch against the current project. `review_proposal` is available to trusted application code through `getEditorHost`, is withheld from the browser's agent connection, and is absent from the bridge allowlist, so an agent cannot approve its own proposal. Each proposal card lists a summary generated from its validated operations (`summarizeOperations`), highlighting removals and whole-plan replacements, so the agent's label and rationale are never the only description. Proposal request IDs stay reserved for the page lifetime, and batches applied by the user through `getEditorHost().applyBatch` are recorded as user edits that `undo_agent_batch` cannot revert. Hosted assistants in the private platform use the same host contract: `proposeBatch(input, { author, review })` labels a proposal and may supply a `review(decision)` handler that applies or rejects it elsewhere (the hosted app applies connector proposals server-side), `withdrawProposal` closes a card without a decision, and a host build may replace `InsightsAssistant.vue`, the slot at the top of the panel. See [AI and agents](AI.md).

## Existing and proposed phases

`project.baseline` is a compact snapshot of active walls (centerline endpoints, thickness, height, type), doors and windows (centre, width, height and footprint) and the ceiling height, captured by the `captureBaseline` batch operation and removed by `clearBaseline`. It travels with project JSON and cloud sync, so a phase plan survives reloads and devices. `phaseChanges` in `src/architecture/core/phases.js` compares the snapshot with the current plan by geometry, not IDs, because legacy rectangle walls receive new IDs when read: walls match when both endpoints are within 25 mm in either direction and thickness within 25 mm, and openings match by kind, centre (60 mm) and width (60 mm). A moved or resized wall therefore counts as one removed and one new wall.

`phaseMarkup` renders the result as SVG for three uses: the **Changes from existing** layer (`#gPhase`, `removals` and `construction` modes), the demolition sheet (the existing walls solid with removed walls and openings dashed, replacing the current walls, openings and furniture), and the new work sheet (current plan with every existing wall solid and new walls hatched). Print layers come from plain geometry, so they are testable without a browser. `renovationScope` uses the same comparison: with a baseline, demolition is the removed walls and new walls become the `renovation:partitions` estimate line.

## Work plan

`createWorkPlan` in `src/estimates/workPlan.js` is pure. It reuses `renovationScope`, `phaseChanges` and the renovation quote (forcing renovation lines on, without changing project settings) and emits packages in a fixed trade order: demolition, partitions, services, tiling, painting, flooring, skirting and furnishing. Painting precedes flooring to keep new floors clean, and skirting follows flooring. Packages with no quantity are omitted. Durations divide quantities by the daily outputs in `workRates` and round up to half days; packages run sequentially, so the plan is a single-crew critical path. A room is affected by demolition or new walls when points sampled beside the wall fall inside it, so rooms touching only a wall end are excluded; other packages use the rooms where the scope has quantities. Room occupancy spans the first to the last package affecting the room. `project.workPlan` stores only user choices (start date, excluded packages, statuses) and is updated with the `updateWorkPlan` batch operation, so status changes are undoable and travel with the project. Calendar dates skip Saturdays and Sundays; holidays are not modelled.

## Services layer

Service points are ordinary furniture items whose types are listed in `src/furniture/models/serviceTypes.js` with a trade and default mounting height (ceiling items sit at the ceiling height minus their own height). They join the expanded procedural types, so the library, property fields, plan symbols (`servicesSymbols.js`, drawn at a readable minimum size rather than real size) and 3D models (`servicesFurniture.js`) follow the same paths as other generated furniture. `excludedFurniture` leaves them out of collision, clearance, door swing and walkway checks. The quote aggregates them into one `services:<type>` line per type instead of one line per instance. Service suggestions activate only when a plan already contains a service point, so plans that do not cover electrics stay quiet.

## Contractor package

`src/export/contractorPackage.js` is a pure builder: it takes a project, the catalog, prebuilt print sheets and a translator, and returns a list of files. `contractorDownload.js` gathers those inputs in the browser (A3 sheets from `buildPrintSheet`, translated room names, the current revision) and packs them with the store-only ZIP writer in `zip.js`. That writer sets the UTF-8 name flag and computes CRC-32 itself, so there is no compression dependency.

The package is built from an allowlist. The bill of quantities uses net quantities from `createProjectQuote` and never prices, and it groups identical items by name and size. `roomAt` returns the smallest room outline that contains a point, because some presets have overlapping outlines. The optional project file is an allowlist: top-level geometry fields; furniture numbers, booleans, colours and identifying strings; room names, materials and uses. Number fields whose names look like prices are dropped as well, and the baseline label is cleared. Room names and item labels are copied as written. The File menu entry therefore opens the Studio section that warns about this instead of downloading straight away.

Drawings are embedded in `quote-request.html` as `data:` images. This keeps each sheet's stylesheet and pattern IDs separate from the others and preserves its millimetre viewport. The standalone SVG files are written as XML: `&nbsp;` from HTML serialisation becomes `&#160;`, and markup built from strings (the services layer) passes through the DOM first so duplicate attributes are dropped. CSV cells start with an apostrophe when they could be read as a formula. Two limitations remain: Excel can drop that guard when a contractor saves and reopens the file, and Excel configured for semicolon separators splits the comma-separated files differently.

## Untrusted project data

Plan markup is built as SVG strings, so project strings that reach attributes are constrained at two layers. `validateProject`, used for agent batches, project replacement, host replacement and cloud storage, rejects furniture IDs and room keys containing markup characters, colours that are not CSS colour values, room materials that are not plain identifiers, and non-numeric measurement labels. `sanitizeProjectStrings` repairs the same fields instead of rejecting them, keeps repaired furniture IDs unique, coerces numeric fields and drops furniture without finite coordinates, so older files still open. JSON file imports are repaired and then validated; stored projects are repaired by `fixState`. `layoutType` is restricted to identifier characters because it reaches translated markup. Renderers also escape IDs where they appear in markup. A wall update or removal tracks the openings bound to that wall, so a proposal goes stale if a door is attached first, and an externally reviewed proposal cannot be approved and rejected at the same time.

## Host integrations

`prepareBatch` is the pure command preparation boundary shared by editor integrations. It validates every operation before returning a draft; it never mutates the original project. `validateProject` bounds imported snapshots while retaining legacy extensions. Catalog entries keep their compatible local IDs and also expose stable, versioned asset identities.

`getEditorHost` resolves when the editor is ready and provides trusted application code with project snapshots, validated replacements, interaction state, capture, view controls, suggestions, proposal review and plan focus. Replacements go through the editor command system and remain undoable. This module does not expose a network endpoint. Local MCP continues to require the authenticated loopback bridge and an explicitly selected browser session.
