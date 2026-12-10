# Live agent access

Floorcery exposes the open editor through a local stdio MCP server. The browser remains the authority for project state, geometry, undo, and persistence. No export/import round trip is needed.

## Connection

Run `npm run dev`, then enable agent access for the intended tab using the header control. Vite starts a bridge on a free loopback port and writes its credentials to the ignored `.floorcery/bridge.json` file with owner-only permissions. The MCP process discovers that file relative to its own checkout, so its working directory does not matter.

For Codex, run `npm run mcp:setup` from the checkout. This creates an ignored project configuration with absolute paths to the current Node executable and server, preserving existing project settings. Reconnect MCP or open a new session afterward.

Register an absolute path to `mcp/server.mjs` in your MCP client. Use a Node executable satisfying the package's engines requirement. Restart the client or refresh its MCP connections after registration.

`list_sessions` returns each enabled tab's ID, title, and connection time. Every other tool requires an explicit `sessionId`. Disconnecting in the browser immediately revokes that tab's connection. Reloading requires enabling it again.

This repository's MCP server controls local editor sessions. The hosted app's account services and remote MCP are maintained separately; see the [hosted agent guide](https://floorcery.app/agents/). Use [the local agent guide](AGENT_GUIDE.md) for the open-source workflow.

The bridge accepts authenticated loopback traffic, validates the host and browser origin, and exposes a fixed list of editor methods. It does not expose file access, JavaScript evaluation, or arbitrary model URLs. The credential endpoint is available only through the local Vite server.

## Tools

| Tool                 | Purpose                                                                    |
| -------------------- | -------------------------------------------------------------------------- |
| `list_sessions`      | Discover tabs that enabled agent access                                    |
| `get_project`        | Read the project, current revision, units, room/object IDs, and materials  |
| `search_catalog`     | Find furniture by type, name, category, brand, or article number           |
| `apply_batch`        | Atomically edit walls, openings, room polygons, measurements and furniture |
| `get_project_schema` | Discover the complete floor-plan, native project and operation schemas     |
| `set_floor_plan`     | Build or replace walls, doors, windows, room polygons and ceiling height   |
| `replace_project`    | Import or replace a complete native project snapshot                       |
| `diagnostics`        | Inspect advisory collision, clearance, and walkway findings                |
| `get_insights`       | Read suggestions with ready fixes, room types and proposal status          |
| `propose_batch`      | Queue a validated batch for the user to approve or reject                  |
| `get_work_plan`      | Read ordered trade packages, durations, dates and rooms out of use         |
| `set_view`           | Switch the open editor to `2d` or `3d`                                     |
| `capture_view`       | Read the current canvas as a PNG image                                     |
| `undo_agent_batch`   | Undo the latest agent batch if the project has not changed since it        |

## Coordinates and operations

Project coordinates use millimetres. X increases to the right, Y increases downward, furniture positions identify their centers, and rotation is clockwise in degrees. Read `architecture.rooms` for room polygons. The 3D renderer handles the conversion to metres and its own axes.

Read the current project revision and search the catalog before writing. Use the actual IDs returned by these tools. A batch can contain up to 100 operations:

```json
{
  "sessionId": "SESSION_FROM_LIST_SESSIONS",
  "requestId": "living-room-layout-001",
  "expectedRevision": 0,
  "label": "Furnish living room",
  "operations": [
    {
      "type": "addFurniture",
      "catalogId": "CATALOG_ID_FROM_SEARCH",
      "id": "living-sofa",
      "cx": 5000,
      "cy": 7000,
      "rot": 90
    },
    {
      "type": "updateFurniture",
      "id": "living-sofa",
      "patch": { "color": "#b8c3ab", "w": 2000 }
    },
    {
      "type": "updateRoom",
      "id": "ROOM_ID_FROM_PROJECT",
      "patch": { "mat": "wood" }
    }
  ]
}
```

Furniture updates support `name`, `cx`, `cy`, `w`, `d`, `rot`, `color`, and `frameColor`. Additions require a catalog ID; an omitted object ID is generated and returned. Removal uses `{ "type": "removeFurniture", "id": "OBJECT_ID" }`.

Detailed fields depend on the object type. `search_catalog` returns its supported properties, current defaults, and numeric limits; `get_project.propertyDefinitions` describes types already in the design. Supported fields include `h`, `elev`, window `sillHeight`, `windowHeight`, `sections`, `sillProjection`, `sillThickness`, and `sillExtend`; pipe `count` and `vertical`; refrigerator `integrated`; shower `enclosure`; stove `hood`; and counter `uppers`, `fixtures`, `handles`, and `topColor`. Numeric dimensions use millimetres. Unsupported fields and invalid ranges reject the whole batch. Changing a window's sill preserves its opening height, and changing its opening height preserves its sill.

All operations are validated against a draft before committing. An invalid operation leaves the project and history untouched. An accepted batch creates one undo step. Coordinates, dimensions, colors, and material IDs are constrained; collisions are advisory so users can deliberately overlap objects such as rugs and tables.

## Complete floor plans

Call `get_project_schema` before creating geometry. `set_floor_plan` takes the session ID, current `expectedRevision`, a unique `requestId`, and a `floorPlan` with `ceilingHeight`, `walls`, `rooms`, and `openings`. All dimensions are millimetres. Each wall has an `id`, centerline `start` and `end` points (`{x,y}`), `thickness`, `height`, and `type` (`partition`, `exterior`, `structural`, or `low`). Angled walls are supported.

Each room has `id`, `name`, `poly` (`[[x,y], ...]`), and a material `mat` from `get_project.materials`. Polygons close implicitly; do not repeat the first vertex. An optional `at` pair positions its label. Each opening has `id`, `wallId`, `offset` (center distance from the wall's start), `width`, and a supported door/window `type`. Window sill, height, pane and sill geometry options are available. Openings must fit within the host wall. Walls remain continuous; the renderer cuts their openings in both views.

`preserveFurniture` defaults to true: existing furniture stays, while old doors/windows and architecture are replaced. Set it to false to build a fresh design. Existing measurements and demolition markers are cleared when replacing the floor plan. One call creates one undo step. See [the complete two-room example](../tests/fixtures/agent-floor-plan.json).

For incremental changes, `apply_batch` supports `addWall`, `updateWall`, `removeWall`, `addRoom`, `updateRoom` (including `poly` and `at`), `removeRoom`, `addOpening`, `updateOpening`, `removeOpening`, `updateArchitecture` (ceiling height), `setMeasurements`, and `setFloorPlan`, alongside furniture operations. Read the returned JSON schema for exact arguments. Moving a host wall moves its bound openings. Removing it requires removing its openings first or explicitly setting `removeOpenings: true`. Removing a room removes its floor region and settings; its furniture stays.

`replace_project` accepts a complete native `project` snapshot, current revision, request ID, and optional label. It covers architecture, built-in doors/sliding doors, furniture, room settings, measurements and other supported native project data. Use this for importing a whole plan without browser export/import. Read `get_project` first and preserve unrelated data when editing an existing design. Replacement is validated, atomic, retry-safe, and undoable, with the same 5 MB document limit as editor import. Local custom models still require their assets to exist in that browser; MCP cannot upload arbitrary files or evaluate code.

## Revisions, retries, and saving

`REVISION_CONFLICT` means another edit happened. Read the project again, reconsider the change, and use a new request ID with the current revision. `BUSY` means a pointer interaction, transform, or view transition is underway; wait for it to finish.

Use a unique `requestId` for each batch. If a response is lost, retry the identical batch with the same ID. The browser remembers applied requests for its current page lifetime and returns the original result. Reusing an ID with different arguments is rejected. After a reload, inspect state before retrying; request history is not durable across page lifetimes.

The response reports `persistence: saved`, `unchanged`, or `failed`. A save failure does not roll back an otherwise successful edit. Inspect or export the design if saving fails.

`undo_agent_batch` requires the revision returned by the latest agent batch. It refuses to erase intervening manual edits. The normal editor undo controls remain available for the full history.

Diagnostics identify possible overlaps, insufficient clearances, and narrow passages. They do not prove route connectivity or compliance with building regulations.

## Suggestions and proposals

`get_insights` returns the current revision, the rule pack, each room's detected `use` and its `source` (`explicit`, `name` or `fixtures`), active suggestions, a summary and your proposals. Each suggestion has a stable `id`, `rule`, `severity` (`warning`, `advice` or `info`), English `summary`, affected `furnitureIds` and `roomId`, and an optional `fix` whose `operations` can be sent to `apply_batch` or `propose_batch` unchanged. Suggestions are general planning guidance and do not certify building-code, accessibility or safety compliance.

Use `propose_batch` for anything the user did not explicitly ask for. It takes the `apply_batch` arguments plus a `rationale` of up to 600 characters that the user reads before deciding. The batch is validated immediately, so invalid operations are rejected at once, but the project does not change until the user approves it in the editor. Approval creates one undo step and returns a revision usable with `undo_agent_batch`. Statuses are `pending`, `approved`, `rejected` and `stale`; a proposal becomes stale only if an object it changes (furniture, room, wall, opening, or the architecture, finishes or estimate settings it replaces) is edited before approval. Approval re-validates the batch against the current project. At most five proposals can be pending (`PROPOSAL_LIMIT`). Agents cannot approve proposals.

Service points are catalog furniture: search for `socket`, `switch`, `ceiling light`, `extractor fan`, `water supply` or `drain` and add them with `addFurniture`; `elev` and `h` default to typical mounting heights. They do not collide with furniture, appear in `get_estimate` as `services:<type>` lines and count toward the work plan's services package.

`get_work_plan` returns the renovation as ordered packages with quantities, durations in working days, day ranges and dates when a start date is set, affected room IDs, status and known cost, plus the total, finish date and each room's out-of-use days. `updateWorkPlan` takes a `patch` with `startDate` (`YYYY-MM-DD` or `null`), `excluded` package IDs and a partial `status` map (`todo`, `doing`, `done`). Durations are rough single-crew estimates.

`captureBaseline` (optional `label`) stores the current walls and openings as the existing condition, and `clearBaseline` removes it. Later edits are then compared with it: `get_estimate` with `renovation: true` reports demolition from removed walls, a `renovation:partitions` line for new walls with `drywallSheets` and `studs`, and a `renovation.phases` summary. Capture the existing condition before planning a renovation, and do not recapture it after edits unless the user asks; recapturing makes the current design the new existing condition.

Set `updateRoom` `patch.use` to one of `living`, `bedroom`, `kitchen`, `bathroom`, `toilet`, `hallway`, `entry`, `dining`, `office`, `storage`, `laundry`, `balcony` or `other`, or `null` for automatic detection. `setDismissedInsights` replaces the list of dismissed suggestion IDs.

The `review_my_plan` prompt asks an agent to read the project and suggestions and propose at most three changes for approval.

## Catalog rights and estimates

`get_catalog_item` resolves canonical or historical IDs and returns the explicit representation and rights record. `get_estimate` reads the shared quantity/quote result without editing. Pass `renovation: true`, or set it in `setEstimateSettings`, for painting, tiling, skirting and demolition lines and a per-room `renovation` breakdown; see [catalog and quote contracts](CATALOG.md#quantities-and-prices). Missing prices remain null, not zero; known subtotal is partial while any line is unpriced. Language never changes the quote currency. Built-in furniture is generic, not a verified manufacturer SKU.

Use `setEstimateSettings` and `saveQuote` through `apply_batch` for revision-checked, undoable pricing changes. Read and preserve existing settings/rates. Quotes capture the final batch state and retain their original values after later edits. No live retailer feed is connected. See [catalog and quote contracts](https://github.com/kafk3d/floorcery/blob/main/docs/CATALOG.md) for examples, sourcing policy and expansion milestones.

## Expanded library and finishes

Use `search_catalog` with `representation: "mesh"` to discover the four bundled textured models, or filter by `category`, `maxWidth`, `maxDepth`, `maxHeight`, `offset` and `limit`. Dimensions and directional planning clearances are millimeters. Unspecified heights are excluded by maximum-height filters. New appliances and modular furniture have placement defaults for height, elevation and drawer fronts; adding an item applies those defaults automatically. Inspect `get_catalog_item` for provenance, rights, representation, defaults and suggested clearances. Generic models are digital assets, not branded SKUs, and have no inferred retail price. Brand products such as IKEA articles and Samsung appliances have `identity: "manufacturer"`, the maker's article or model number, and dimensions from its public product page; their appearance is approximate. Search them with `brand` or a number such as `002.638.50` or `RB34C600DSA`. See [product references](https://github.com/kafk3d/floorcery/blob/main/docs/PRODUCT_REFERENCES.md).

Apply `{ "type": "setProjectFinishes", "finishes": { "wallColor": "#b5c1ac", "ceilingColor": "#f4f1eb" } }` inside a normal revision-checked batch to persist wall and ceiling paint. Set room `mat` to a material ID returned by `get_project.materials` for one of the 22 floor finishes. Finishes remain visible after reload and travel with native JSON; paint takeoff/pricing is not included in estimates yet. Do not invent model URLs or manufacturer product identities; use only article numbers returned by `search_catalog`.
