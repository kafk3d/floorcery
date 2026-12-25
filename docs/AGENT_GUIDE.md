# Floorcery agent guide

Floorcery is an open-source floor planner, 3D home planner and renovation planner at https://app.floorcery.app. The editor runs entirely in the browser. This guide covers the local MCP server, which needs a local checkout, a running development server and an explicitly enabled browser tab. Cloud projects connect through the hosted endpoint `https://app.floorcery.app/mcp` with the same operations; see https://floorcery.app/agents.md.

## Set up the local editor

```sh
git clone https://github.com/kafk3d/floorcery.git
cd floorcery
nvm install
npm ci
npm run dev
```

Open the Local URL printed by Vite. Choose **Connect agents**, then **Enable for this tab**. Do not select or overwrite a visitor's existing design without their instruction.

For Codex, run `npm run mcp:setup`, then reconnect MCP or start a new session. For other MCP clients, configure a stdio server with a supported Node executable as `command` and the absolute path to `mcp/server.mjs` as its sole argument. The MCP server discovers its bridge relative to the checkout; no token should be pasted into a prompt or client config.

## Editing workflow

1. Call `list_sessions` and choose the intended browser tab by its returned ID.
2. Read `get_project`. Retain its revision and actual object/room IDs.
3. Use `search_catalog` to discover catalog IDs and supported property ranges, and `search_flooring` for laminate and vinyl products. Never invent IDs. Answer size and area questions with `get_room_facts`.
4. Plan against room polygons and furniture footprints in millimetres. X increases rightward; Y increases downward. Positions are object centers and rotations are clockwise degrees.
5. Apply a small `apply_batch` with the current `expectedRevision` and a unique `requestId`. Add furniture, then update its detailed properties in the same batch if needed. One accepted batch creates one undo step.
6. Read `diagnostics` and inspect `capture_view` in 2D and 3D. Explain overlaps that are intentional, such as a table on a rug.
7. Check the returned persistence status before reporting that a design is saved.

Furniture properties include supported heights, appliance options, radiator/access-panel elevations, pipe counts and orientation, and window sill/frame dimensions. `search_catalog` returns per-type property descriptors with values and limits. Fields unsupported by an object's type are rejected.

For a complete apartment, first read `get_project_schema`. Use `set_floor_plan` to define wall centerlines, thicknesses, heights, room polygons, and wall-bound doors/windows. Set `preserveFurniture: false` for a fresh plan. Then furnish it with catalog-backed batches. Incremental wall, room, opening and measurement operations are available in `apply_batch`. To move a wall, use `moveWall` with `distance` (or `to`) rather than `updateWall`: it stretches joined walls and rebuilds the rooms on both sides in one undo step. Read the `warnings` in each batch result and fix what the batch caused. `replace_project` imports a whole native snapshot when that is more practical. Each write requires a current revision and unique request ID and creates one undo step. Never overwrite an existing design without the user's instruction.

On `REVISION_CONFLICT`, reread and reconsider the edit. On `BUSY`, wait for the user interaction to finish. If a response is lost, retry an identical batch with the same request ID. Request deduplication lasts only for the current page lifetime. After a reload, inspect state before retrying.

Before building a new home or a variant, call `list_plans`. Create a separate plan with `create_plan` (or copy one with `duplicate_plan`) instead of overwriting the open plan, unless the user asked to change it. Plans are switched with `open_plan`, which starts a fresh revision. Delete a plan only when the user asks, passing its exact name as `confirmName`.

Use `undo_agent_batch` only for the latest unchanged agent batch. It refuses to erase intervening manual work. Disconnecting or reloading a tab revokes access until the user enables it again.

## Home record

Floorcery keeps a record of the home next to the plan: notes on furniture, service points, rooms, walls or the whole home, such as model and serial numbers, manuals, warranties, paint and tile codes, measurements, issues, items to keep before demolition and maintenance. Use `find_notes` to answer questions about the home, for example `query: "ventilation filter"` for "which filter does the ventilation unit take?". Quote the note, its `source` and its date in the answer so the user can judge it, and say so when no note answers the question.

For pre-drywall photos, search `find_notes` with `kind: "wallphoto"` and a wall or room ID. Cite the photo date, source, face and any measured reference, and report when the drawn wall has changed. A match with the drawing does not verify current concealed conditions. The user can open the photo in Home record.

Use `find_notes` with `mode: "current"` to look up installed facts. Use `check_replacement_fit` to compare measured opening and front clearance with the installation requirements for one or two appliances. Keep unknown measurements blank, report the signed margins and open questions, and treat recorded connections as context for the installer.

| Tool or operation | Use                                                                           |
| ----------------- | ----------------------------------------------------------------------------- |
| `find_notes`      | Search notes by words, kind, source, status, object, room or detached state   |
| `get_project`     | Read every note in `project.notes` and file metadata in `project.attachments` |
| `addNote`         | Record a fact on an object, room, wall or the whole home with a `source`      |
| `updateNote`      | Correct a note, mark it `outdated` or change its target                       |
| `removeNote`      | Delete a note the user asked to remove                                        |

Provenance rules:

- `source` is required. Use `measured` only for values measured on site, `document` for a plan, manual or invoice the user showed you, `installer` and `occupant` for what those people said, and `inferred` for anything you deduced, including from photos, catalog items or typical values.
- Never upgrade an inferred fact to `measured` or `document`. When a fact is confirmed later, update the note's `source` and `date`.
- Unknown stays unknown: do not invent model numbers, serials, dates or paint codes. Leave a field out rather than guess it.
- Mark superseded facts `status: "outdated"` instead of deleting them, so the history of the home stays readable.
- Prefer `propose_batch` for notes the user did not dictate.

Agents cannot upload or read files. Photos and PDFs stay in the user's browser; `find_notes` returns their names, types and sizes only. Notes whose object was removed remain as detached notes and are still found.

## Contractor quotes

After the user sends the contractor package, contractors return their prices. Record each quote with `addBid` inside `apply_batch` and read the comparison with `compare_bids`.

| Tool or operation | Use                                                                         |
| ----------------- | --------------------------------------------------------------------------- |
| `compare_bids`    | Read every quote against the current bill, with gaps, outliers and totals   |
| `addBid`          | Record a quote: contractor, date, currency, lines by Ref, lump sums, extras |
| `updateBid`       | Correct a quote or add a later revision of the prices                       |
| `removeBid`       | Delete a quote the user asked to remove                                     |

How to record a quote:

- Use the Refs from `compare_bids` `rows` (or the package's `scope.csv`); they stay the same when the package is generated again.
- Copy amounts exactly, as integers in minor units of the quote's currency (cents for EUR, yen for JPY). Never convert currencies or round a contractor's figures.
- Set a status per line: `priced`, `allowance` for provisional sums, `included-elsewhere` when the quote says a line is part of another price, `excluded` when the contractor left it out and `question` when it is unclear. Do not guess a price for a line the quote does not mention; leave the line out and it counts as missing.
- Put a price that covers several lines in `lumpSums` with the refs it `covers` only when the quote says so. Costs that are not on the bill go in `extras`.
- Record `totalMinor` exactly as quoted, even if the parts do not add up; the comparison asks about the difference.
- Prefer `propose_batch` when you read a quote from a document the user did not confirm.

How to present the comparison: describe differences and gaps line by line, say when a low total leaves out work (its `gaps` and `counts`), label comparable totals with estimated gaps as estimates, and never call one contractor better or cheaper overall. Quotes in different currencies are not compared. Offer each contractor's suggested `questions` and ready `message` for the user to send.

## Design review

Measure clearances from the actual project, not from example notes. Walkway widths, bed access, door swings, and radiator clearances depend on the layout and object placement. Diagnostics provide advisory collision and clearance findings; they do not certify room connectivity, building regulations, or construction readiness.

Use project wall heights when reviewing windows and ceilings. Window masonry infill is restricted to hosted windows or windows bounded by neighboring wall segments. Freestanding windows must not generate new walls.

Read `get_insights` after reading the project. Prefer its ready fixes over hand-computed moves, and send changes the user did not explicitly request through `propose_batch` with a one-sentence rationale. Keep proposals few and specific; the user approves or rejects each one in the editor. Check their status with `get_insights` and never retry a rejected proposal unchanged. Set a room's `use` when its name is ambiguous so kitchen, bathroom and bedroom guidance applies.

## Photo renders

When the user asks what a room will look like, call `prepare_render` with the room ID. It returns a clean eye-level reference image of the 3D model and a brief of the room, finishes and furniture in view. If your client can generate images from a reference image, write a prompt from the brief that keeps the camera, walls, openings and every piece of furniture, and ask for a 4:3 picture; otherwise show the reference image. Try `angle` 1, 2 and so on when the first view hides what the user cares about, or `camera: "current"` after they have walked to a spot in the 3D view. Say that a render is illustrative and that measurements come from the plan. It never changes the project.

## Public discovery

- `/llms.txt` links to the concise documentation index.
- `/llms-full.txt` contains the complete agent guide and MCP reference.
- `/agents/` is the setup page for people.
- `/agents.md` and `/docs/mcp.md` provide plain Markdown.

These are documentation resources, not tool endpoints. The MCP server in this repository edits local designs; hosted services are maintained separately.

## Catalog rights and estimates

`get_catalog_item` resolves canonical or historical IDs and returns the explicit representation and rights record. `get_estimate` reads the shared quantity/quote result without editing; add `renovation: true` to include painting, tiling, skirting and demolition quantities per room. `get_work_plan` orders the work into trade packages with rough durations and the days each room is out of use; propose status or date changes with `updateWorkPlan`. For renovations, ask the user before capturing the existing condition with `captureBaseline`; afterwards the estimate prices new partitions and demolition from the difference. Missing prices remain null, not zero; known subtotal is partial while any line is unpriced. Language never changes the quote currency. Built-in furniture is generic, not a verified manufacturer SKU.

Use `setEstimateSettings` and `saveQuote` through `apply_batch` for revision-checked, undoable pricing changes. Read and preserve existing settings/rates. Quotes capture the final batch state and retain their original values after later edits. No live retailer feed is connected. See [catalog and quote contracts](https://github.com/kafk3d/floorcery/blob/main/docs/CATALOG.md) for examples, sourcing policy and expansion milestones.

## Expanded library and finishes

Use `search_catalog` with `representation: "mesh"` to discover the four bundled textured models, or filter by `category`, `maxWidth`, `maxDepth`, `maxHeight`, `offset` and `limit`. Dimensions and directional planning clearances are millimeters. Unspecified heights are excluded by maximum-height filters. New appliances and modular furniture have placement defaults for height, elevation and drawer fronts; adding an item applies those defaults automatically. Inspect `get_catalog_item` for provenance, rights, representation, defaults and suggested clearances. Catalog models are generic digital assets, not verified branded SKUs, and have no inferred retail price.

Apply `{ "type": "setProjectFinishes", "finishes": { "wallColor": "#b5c1ac", "ceilingColor": "#f4f1eb" } }` inside a normal revision-checked batch to persist wall and ceiling paint. Set room `mat` to a material ID returned by `get_project.materials` for one of the 22 floor finishes. Finishes remain visible after reload and travel with native JSON; paint takeoff/pricing is not included in estimates yet. Do not invent model URLs or manufacturer product identities.

## Electrical and plumbing points

Sockets, switches, data outlets, wall lights, water points and wall wastes can be placed the way an electrician dimensions them. For "a double socket on this wall, 15 cm from the corner and 60 cm above the floor":

1. Read `get_project` and find the wall in `project.architecture.wallSegments`. Its `start` and `end` points tell you which corner is `from: "start"` and which is `from: "end"`.
2. Find the socket with `search_catalog` (`query: "double socket"`).
3. Apply:

```json
{
  "type": "addFurniture",
  "catalogId": "CATALOG_ID_FROM_SEARCH",
  "wall": { "id": "WALL_ID", "from": "start", "distance": 150, "height": 600 },
  "properties": { "standard": "eu", "finish": "white" }
}
```

`distance` is measured along the wall face from the inner corner to the centre of the socket, and `height` is the centre above the finished floor. The socket lands flush on the face inside the room, facing into it, and follows the wall if `updateWall` moves it. If rooms lie on both faces of the wall, add `"room": "ROOM_ID"` (or `"side": "left"`/`"right"`). Move it later with `updateFurniture` and a partial `wall`, such as `{ "height": 1100 }`. Options such as `gangs`, `usb`, `switchKind`, `lightKind`, `water` and `finish` are listed in `search_catalog` properties. Check the result with `set_view` 3D and `capture_view`; an `INVALID_PLACEMENT` error states the allowed distance or height.

## IDs and mentions

Objects get readable IDs such as `sofa-otter`, `window-heron` or `wall-comet` when added without an `id`. The editor shows them as copyable chips, so users may paste `@sofa-otter` for an object or `@kitchen/s1` for side `s1` of the kitchen from `get_room_facts`. Resolve a mention against the project before acting on it. Older projects may still hold machine IDs; `{ "type": "tidyIds" }` renames them in one undoable batch. Ask first, because saved quotes and contractor bids keep the IDs they were made with.

## Measurements

Read `get_room_facts` before answering a question about sizes: room areas, wall lengths and wall areas come from it, already measured, so do not add up coordinates yourself. Each room lists its wall faces in `sides` with the compass direction they face, the room or outside beyond them, their doors and windows and their net area. Find a wall described by what is on it or where it faces (the wall with the window, the north wall) in those sides.

## Staircases

Use `search_catalog` with `section: "stairs"` for `stair-straight`, `stair-l`, `stair-u` and `stair-spiral`. Place them with `addFurniture` and `properties` such as `{ "width": 1000, "turn": "right" }`; the footprint follows the parameters and the stair rises towards the top of the object at rotation 0. L and U stairs take `landingType: "winders"` for tapered corner treads, and spiral stairs a `diameter`. Keep 2R + G (two risers plus the going) near 600 to 640 mm and the riser at or below 200 mm; this is planning guidance, not a building-code check. Leave steps unset so they follow the rise. In a plan with levels, a staircase links to the level above, takes its rise from the level heights and opens that floor; in a single-level plan, set `rise` and `openingAbove: true` to draw the opening.

## Levels

Model a house with storeys as levels in one plan, not as separate plans. Add a storey with `addLevel` and `copy: "exterior"` to bring up the outer walls, then draw its partitions, rooms and openings with `levelId` on the batch. Prefix every ID with the level (`l1-bath`) because IDs are unique across levels. Place each staircase on the lower level: it links to the level above, takes its rise from the level heights and opens the floor above it. Read `get_project` again after `set_view({ levelId })`, since switching levels changes the revision.

## Service connections

Record which circuit, water branch, drainage run, heating zone, data port or ventilation run feeds each point in `project.systems`, so the household can answer "which breaker do I switch off for the kitchen sockets?" years later. Read `get_systems` first: it lists each system with its `label` (breaker, valve, zone or port reference), `location` (where it starts, such as the consumer unit), circuit `rating` and `protection`, and its points with room, wall face, corner distances and centre height, plus the points not yet connected grouped by the kind they need.

Use what the user tells you or what is written on the board; never guess breaker numbers or invent routes. To record a circuit and connect sockets in one undo step:

```json
{
  "type": "addSystem",
  "system": {
    "kind": "circuit",
    "name": "Kitchen sockets",
    "label": "C12",
    "rating": 20,
    "location": "Consumer unit in hallway cupboard"
  },
  "connect": ["SOCKET_ID_1", "SOCKET_ID_2"]
}
```

Connect or disconnect one point with `updateFurniture` `patch: { "system": "SYSTEM_ID" }` or `null`. Kinds must match: sockets, switches and lights connect to circuits, data outlets to data, water points to water, drains to drainage, radiators to heating, and extractor fans to a circuit or ventilation (`get_project_schema.systemConnections`). `updateSystem` edits the label, name, location, notes, rating or protection, and `removeSystem` deletes a system and leaves its points unconnected. Answer isolation questions with the label and location, and remind the user to isolate and test before working on services; the plan records endpoints, not cable or pipe routes.
