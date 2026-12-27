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

| Tool                    | Purpose                                                                    |
| ----------------------- | -------------------------------------------------------------------------- |
| `list_sessions`         | Discover tabs that enabled agent access                                    |
| `get_project`           | Read the project, current revision, units, room/object IDs, and materials  |
| `search_catalog`        | Find furniture by type, name, category, brand, or article number           |
| `apply_batch`           | Atomically edit walls, openings, room polygons, measurements and furniture |
| `get_project_schema`    | Discover the complete floor-plan, native project and operation schemas     |
| `set_floor_plan`        | Build or replace walls, doors, windows, room polygons and ceiling height   |
| `replace_project`       | Import or replace a complete native project snapshot                       |
| `diagnostics`           | Inspect advisory collision, clearance, and walkway findings                |
| `get_insights`          | Read suggestions with ready fixes, room types and proposal status          |
| `propose_batch`         | Queue a validated batch for the user to approve or reject                  |
| `get_work_plan`         | Read ordered trade packages, durations, dates and rooms out of use         |
| `get_room_facts`        | Read room areas and each wall face: facing, length, openings, net area     |
| `search_flooring`       | Find real laminate and vinyl products with plank sizes and pack contents   |
| `find_notes`            | Search the home record: notes, their objects and attachment metadata       |
| `check_replacement_fit` | Compare installation dimensions and look up recorded room services         |
| `get_systems`           | Read circuits, water, drainage, heating and data systems and their points  |
| `compare_bids`          | Compare contractor quotes line by line, with gaps and questions to ask     |
| `set_view`              | Switch the open editor to `2d` or `3d`                                     |
| `capture_view`          | Read the current canvas as a PNG image                                     |
| `prepare_render`        | Frame a room at eye level and return a reference image and room brief      |
| `undo_agent_batch`      | Undo the latest agent batch if the project has not changed since it        |
| `list_plans`            | List saved plans, the open plan and the templates for new plans            |
| `create_plan`           | Create a plan from a template or a project snapshot, and open it           |
| `open_plan`             | Save the open plan and open another one                                    |
| `rename_plan`           | Rename a saved plan                                                        |
| `duplicate_plan`        | Copy a saved plan to try a variant                                         |
| `delete_plan`           | Delete a saved plan after confirming its exact name                        |

## Photo render capture

`prepare_render` prepares input for an image model. It frames a room from eye level, or from a `camera: "custom"` pose you give in plan millimetres (`view: { x, y, yawDeg, pitchDeg, eyeMm, hfovDeg }`), renders a clean 512 × 384 PNG of the 3D model and returns it as image content, followed by a text block with `brief`, `request`, `view`, `angles` and `revision`. Every result reports its `view` in the same form, so you can adjust it and ask again. It changes nothing in the project, and the user's own 3D view stays where it was.

```json
{ "sessionId": "...", "roomId": "living" }
```

- `roomId` defaults to the selected room, then the largest room on the active level. Pass `levelId` to switch to another level first; that changes the revision like `set_view`.
- `angle` picks an alternative viewpoint, up to 6 clearly different good views (0 is the best ranked; `angles` reports how many exist, and a room always has at least one). `camera: "current"` keeps the 3D view the user is looking at, for example after positioning themselves in walk mode, and falls back to auto framing when the 3D view is closed.
- `brief` lists the room (name, use, size, ceiling height), finishes (floor product and pattern, paint names with hex codes), the furniture the camera can see by name, brand, colour and size, and the camera height and field of view.

To make a picture, give the image to an image model that accepts a reference image and write a prompt from the brief that keeps the camera, walls, doors, windows and every piece of furniture exactly as they are; ask for a 4:3 output. A render is illustrative: when you show it, say that the plan remains the source of measurements. Errors are `NO_ROOM`, `NO_VIEW` (a room too small or full to frame; use `camera: "current"`), `NOT_FOUND`, `BUSY` and `UNAVAILABLE`.

## Plans

A browser can hold several plans, such as two homes or variants of one flat. All editing tools act on the open plan. `open_plan` and `create_plan` save the open plan first, then open the other one with a fresh undo history and a new revision, so read `get_project` again before the next edit. Switching is refused with `BUSY` while the user is dragging or drawing. `create_plan` takes a template ID from `list_plans` (`layout:empty` for a blank plan) or a complete native project snapshot, and `open: false` keeps the current plan open. `delete_plan` requires the plan's exact name as `confirmName` and cannot be undone; ask the user first. Plans are stored in the browser, so the hosted app manages its cloud projects separately.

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

Furniture updates support `name`, `cx`, `cy`, `w`, `d`, `rot`, `color`, and `frameColor`, plus the detailed properties below. Additions require a catalog ID; an omitted object ID is generated and returned. Removal uses `{ "type": "removeFurniture", "id": "OBJECT_ID" }`.

Detailed fields depend on the object type. `search_catalog` returns its supported properties, current defaults, and numeric limits; `get_project.propertyDefinitions` describes types already in the design. Supported fields include `h`, `elev`, window `sillHeight`, `windowHeight`, `sections`, `sillProjection`, `sillThickness`, and `sillExtend`; pipe `count` and `vertical`; refrigerator `integrated`; shower `enclosure`; stove `hood`; and counter `uppers`, `fixtures`, `handles`, and `topColor`. Numeric dimensions use millimetres. Unsupported fields and invalid ranges reject the whole batch. Changing a window's sill preserves its opening height, and changing its opening height preserves its sill.

All operations are validated against a draft before committing. An invalid operation leaves the project and history untouched. An accepted batch creates one undo step. Coordinates, dimensions, colors, and material IDs are constrained; collisions are advisory so users can deliberately overlap objects such as rugs and tables.

## Complete floor plans

Call `get_project_schema` before creating geometry. `set_floor_plan` takes the session ID, current `expectedRevision`, a unique `requestId`, and a `floorPlan` with `ceilingHeight`, `walls`, `rooms`, and `openings`. All dimensions are millimetres. Each wall has an `id`, centerline `start` and `end` points (`{x,y}`), `thickness`, `height`, and `type` (`partition`, `exterior`, `structural`, `low`, or `railing`). `low` is a solid parapet; `railing` is a balcony railing with vertical bars. A railing encloses rooms like a wall, is 1100 mm high unless its `height` is 1500 mm or less, and does not host doors or windows. Angled walls are supported.

Each room has `id`, `name`, `poly` (`[[x,y], ...]`), and a material `mat` from `get_project.materials`. Room polygons follow the inner faces of the walls, not their centre lines, so the polygon is the clear floor. Walls are centre lines with a thickness centred on them. Polygons close implicitly; do not repeat the first vertex. An optional `at` pair positions its label. Each opening has `id`, `wallId`, `offset` (center distance from the wall's start), `width`, and a supported door/window `type`. Window sill, height, pane and sill geometry options are available. Openings must fit within the host wall. Walls remain continuous; the renderer cuts their openings in both views. Existing doors in `architecture.doors` accept an optional `height` (2100 mm by default); the ceiling height makes a full-height door without a lintel. Existing doors and the opening types `dooropen`, `doorentry` and `doorglazed` normally start open in 3D; set `startsClosed: true` to start one closed, for example a cupboard door. A `doorglazed` opening is a hinged door with one centred pane of glass; an existing door gets the same pane with `glazed: true`. `glassWidth`, `glassHeight` and `glassSill` (the bottom of the pane above the floor) set its visible size, 500 × 1400 mm at 400 mm by default.

`preserveFurniture` defaults to true: existing furniture stays, while old doors/windows and architecture are replaced. Set it to false to build a fresh design. Existing measurements and demolition markers are cleared when replacing the floor plan. One call creates one undo step. See [the complete two-room example](../tests/fixtures/agent-floor-plan.json).

For incremental changes, `apply_batch` supports `addWall`, `updateWall`, `moveWall`, `removeWall`, `addRoom`, `updateRoom` (including `poly` and `at`), `removeRoom`, `addOpening`, `updateOpening`, `removeOpening`, `updateArchitecture` (ceiling height), `setMeasurements`, `setAreaMeasurements`, and `setFloorPlan`, alongside furniture operations. Read the returned JSON schema for exact arguments. Moving a host wall moves its bound openings. Removing it requires removing its openings first or explicitly setting `removeOpenings: true`. Removing a room removes its floor region and settings; its furniture stays.

`moveWall` moves one wall as a whole by `distance` in millimetres along its left normal (or to a point with `to`) in one operation. A straight run of collinear walls joined end to end moves together, so a wall drawn in pieces stays straight. The result lists `movedWalls` (the walls that moved as a whole) and `stretchedWalls` (joined walls whose end moved with them), each omitted when empty. Walls joined to its ends stretch with it, its openings keep their place on it and on the stretched walls (a batch fails with `INVALID_OPENING` naming the opening that would sit outside its wall), and rooms whose edges lie on the moved faces follow them edge by edge, so both sides update together and rooms the move does not touch keep their outline. A move that would remove a room fails with `ROOM_WOULD_BE_LOST`, and one that would leave a room out of step with its walls fails with `ROOM_OUT_OF_STEP`; nothing is applied. `updateWall` still sets the centre line endpoints only and does not touch rooms or neighbouring walls. Every successful batch result carries `warnings`: up to ten short sentences about problems the batch itself caused, such as a room that no longer matches its walls, an object that now overlaps a wall or another object, or a door that is now blocked. Problems that existed before the batch are not repeated. An empty list means nothing new was caused.

`setAreaMeasurements` replaces the full list of area annotations. Read `project.areaMeasurements` first and include existing polygons you intend to keep. Each polygon is a list of `[x, y]` points in millimetres. The closing edge is implicit.

`replace_project` accepts a complete native `project` snapshot, current revision, request ID, and optional label. It covers architecture, built-in doors/sliding doors, furniture, room settings, measurements and other supported native project data. Use this for importing a whole plan without browser export/import. Read `get_project` first and preserve unrelated data when editing an existing design. Replacement is validated, atomic, retry-safe, and undoable, with the same 5 MB document limit as editor import. Local custom models still require their assets to exist in that browser; MCP cannot upload arbitrary files or evaluate code.

## Revisions, retries, and saving

`REVISION_CONFLICT` means another edit happened. Read the project again, reconsider the change, and use a new request ID with the current revision. `BUSY` means a pointer interaction, transform, or view transition is underway; wait for it to finish.

Use a unique `requestId` for each batch. If a response is lost, retry the identical batch with the same ID. The browser remembers applied requests for its current page lifetime and returns the original result. Reusing an ID with different arguments is rejected. After a reload, inspect state before retrying; request history is not durable across page lifetimes.

The response reports `persistence: saved`, `unchanged`, or `failed`. A save failure does not roll back an otherwise successful edit. Inspect or export the design if saving fails.

`undo_agent_batch` requires the revision returned by the latest agent batch. It refuses to erase intervening manual edits. The normal editor undo controls remain available for the full history.

Diagnostics identify possible overlaps, insufficient clearances, and narrow passages. They do not prove route connectivity or compliance with building regulations.

## Suggestions and proposals

`get_insights` returns the current revision, the rule pack, each room's detected `use` and its `source` (`explicit`, `name` or `fixtures`), active suggestions, a summary and your proposals. Each suggestion has a stable `id`, `rule`, `severity` (`warning`, `advice` or `info`), English `summary`, affected `furnitureIds` and `roomId`, and an optional `fix` whose `operations` can be sent to `apply_batch` or `propose_batch` unchanged. Suggestions are general planning guidance and do not certify building-code, accessibility or safety compliance.

Pass `objectId` to `get_insights` for opening clearance on a dishwasher, fridge, base cabinet with drawer fronts, or side-hung window. The result gives the checked zone, its blockers, and any missing dimensions or settings. Set an appliance's required depth or a drawer's extension with `updateFurniture` patch `frontClearance` in millimetres. You can also pass a depth for a one-off check. Set a window's `sashHinge` (`left` or `right`) and measured `sashWidth` in millimetres. Its `sashSide` can be `auto` for the detected room side, or `front` or `back` relative to the window's rotation. The check uses the drawn sill height and a 90° swing. Older calls with `applianceId` keep their existing response.

Use `propose_batch` for anything the user did not explicitly ask for. It takes the `apply_batch` arguments plus a `rationale` of up to 600 characters that the user reads before deciding. The batch is validated immediately, so invalid operations are rejected at once, but the project does not change until the user approves it in the editor. Approval creates one undo step and returns a revision usable with `undo_agent_batch`. Statuses are `pending`, `approved`, `rejected` and `stale`; a proposal becomes stale only if an object it changes (furniture, room, wall, opening, or the architecture, finishes or estimate settings it replaces) is edited before approval. Approval re-validates the batch against the current project. At most five proposals can be pending (`PROPOSAL_LIMIT`). Agents cannot approve proposals.

### Electrical and plumbing points

Service points are catalog furniture: search for `socket`, `switch`, `dimmer`, `data`, `wall light`, `downlight`, `pendant`, `extractor fan`, `water` or `drain` and add them with `addFurniture`. `elev` is the bottom of the item above the finished floor, as for all furniture; `mountingHeight` is the centre height installers measure. Both default to typical heights (socket centre 300 mm, switch 1050 mm, wall light 1800 mm, water point 500 mm; ceiling points hang from the ceiling). Points do not collide with furniture, appear in `get_estimate` as `services:<type>[:options]` lines and count toward the work plan's services package.

Pass detailed options in `addFurniture.properties` or `updateFurniture.patch`: `finish` (`white`, `black`, `anthracite`, `steel`, `chrome`, `brass`, `custom` using `color`), `standard` (`eu` Schuko, `uk` BS 1363, `us` NEMA 5-15) and `gangs` (1–4 for sockets, 1–3 for switches), `socketLayout` (`horizontal`, `vertical`, or `grid` with two columns) and `usb` for sockets, `switchKind` (`oneWay`, `twoWay`, `dimmer`), `outletKind` (`data`, `tv`, `combo`), `lightKind` (`surface`, `downlight`, `pendant`), `mount` (`ceiling`, `wall`) for extractor fans, `water` (`cold`, `hot`), `drainKind` (`floor`, `wall`) and `diameter` (mm) for wall wastes, and `mountingHeight`. Changing the standard, module count or arrangement resizes the generic plate and keeps its centre height. `search_catalog` and `get_project.propertyDefinitions` list the allowed values.

Set the plan's own default heights and the standards to check with `setInstallation`:

```json
{
  "type": "setInstallation",
  "patch": {
    "heights": { "socket": 190, "switch": 1100 },
    "socketStandard": "eu",
    "standards": ["fr-nf-c-15-100", "fr-accessibility-2015"]
  },
  "moveExisting": true
}
```

Heights are centre heights for `socket`, `dataoutlet`, `switch` and `sconce`; `null` restores the built-in one. `moveExisting` updates only the points still at the previous default. Available standards are `fr-nf-c-15-100`, `fr-accessibility-2015`, `gb-approved-document-m`, `gb-bs-7671-701`, `us-nfpa-70` and `us-fair-housing-act`. Tick only those the user says apply. `get_insights` then returns `standards` with the number of gaps for each and marks each finding with its `standard`. Report these as gaps found in the drawing, never as proof of compliance.

Mount wall points exactly with `wall` instead of `cx`/`cy`:

```json
{
  "type": "addFurniture",
  "catalogId": "floorcery:variant:00319",
  "id": "kitchen-socket-1",
  "wall": { "id": "WALL_ID", "from": "start", "distance": 150, "height": 600 },
  "properties": { "finish": "anthracite" }
}
```

Wall IDs are in `get_project.project.architecture.wallSegments` (`start`, `end`, `thickness`). `distance` is millimetres along the wall face from the inner corner at `from` (where the face meets the adjoining wall, or the bare wall end) to the centre of the point; `height` is the centre above the finished floor. The point is placed flush on the face inside the room, rotated to face into it, and keeps `wallId` so `updateWall` moves it with the wall. `side` (`left` or `right`, seen walking from wall start to end) or `room` (a room ID) chooses the face; a wall with rooms on both faces needs one of them, and `room` also picks the right stretch of a face that a partition splits. `updateFurniture` accepts the same `wall` object; omitted fields keep the current wall, face, distance from the given corner and height, so `{ "type": "updateFurniture", "id": "kitchen-socket-1", "wall": { "height": 1100 } }` only raises the point. Placement errors are `INVALID_PLACEMENT` with the allowed range, for example when the plate would run past a corner, leave the wall height or sit inside a door or window opening. Only wall-mounted types accept `wall`; use `cx`/`cy` for ceiling lights, ceiling fans and floor drains.

Use the intended room ID when mounting a point on a shared wall. A room and explicit side must refer to the same face at the chosen position. For a socket and switch directly above each other, use the same wall, room, and distance, and give each its own centre height. They remain separate objects. The editor groups them at one position and the electrical sheet lists each device and height from the finished floor. A multi-module socket plate is one object with its own centre height.

## Room facts

`get_room_facts({ roomId?, levelId? })` returns measured facts per room: floor area, perimeter, ceiling height, `sizeMm` for rectangular rooms, the floor finish or flooring product, door and window counts, gross, opening and net wall area, ceiling area, skirting length and the objects inside. `sides` lists each interior wall face with a `ref` such as `kitchen/s1`, `lengthMm`, `facing` (the compass direction it looks out to, from the plan north), `planSide` (`top`, `right` and so on, on the drawing), `kind` (`exterior`, `shared` with `neighbours`, or `open` where no wall stands), the `wallIds` behind it, its doors and windows, and `grossM2`, `openingsM2` and `netM2`. Answer "the area of the kitchen wall with the window" from the side whose `openings` hold that window. The totals match `get_estimate` with `renovation: true`, which uses the same faces.

## Readable IDs

Objects added without an `id` get a short readable one: a type prefix and a word, such as `sofa-otter`, `window-heron` or `stair-comet`. Words are never reused while any object, note, system or dismissed suggestion in the project still names the ID. Choose your own IDs when you need to refer to objects later in the same batch. Older projects may still hold opaque IDs such as `fmjx3k2pq7` or `wall-<uuid>`; the `{ "type": "tidyIds" }` batch operation renames those across every level in one undoable step and updates every reference inside the project (openings on walls, notes, systems, demolition, the existing condition, other levels and dismissed suggestions). Saved quotes and contractor bids keep the IDs they were made with, so ask the owner before tidying a project that was already sent out for quotes. Read `get_project` again afterwards.

In the editor, objects placed, duplicated or drawn by the user get the same kind of ID, the properties panel shows the selected object's ID as a copyable `@id` chip, the status bar shows the ID of the object under the pointer. Mention an object as `@sofa-otter` or a wall face as `@kitchen/s1` (the room panel's **Walls** list copies face references).

## Flooring products

`search_flooring({ query, category, market })` returns real laminate and vinyl products: brand, collection, decor and code, plank length, width and thickness in mm, wear class when the maker publishes it, pack coverage in m² and boards per pack, waste per laying pattern, an approximate decor tone and the source pages. Lay one in a room with `updateRoom` `patch.mat` set to its `materialId` and `patch.layout: { pattern, angle }`, where `pattern` is `straight` (rows offset by a third, 7 % waste), `brick` (half offset, 8 %) or `random` (6 %) and `angle` is the board direction in degrees; diagonal directions add 5 %. `get_estimate` then reports `packs` and the `wasteRate` used for that flooring line.

## Levels

A plan is one building. `get_project` returns `levels` bottom to top, each with its `elevation`, `height` (the level's ceiling height), `slab` (structure below its floor, 250 mm by default) and wall, room and object counts, plus `activeLevelId`. The top-level `furniture`, `rooms`, `architecture`, `demolished`, `measures`, `areaMeasurements` and `baseline` hold the active level; the other levels keep theirs in `levels[].content`. `get_project({ levelId })` returns one level as a single-floor project.

Edits apply to the active level unless the batch or an operation sets `levelId`. Furniture, wall, room and opening IDs are unique across levels, so prefix them per level. Elevations derive from the heights and slabs: change a height with `updateArchitecture` and the `levelId`, and a slab with `updateLevel`. A three-storey shell in one batch:

```json
{
  "requestId": "storeys-1",
  "expectedRevision": 12,
  "operations": [
    { "type": "updateLevel", "id": "level-1", "patch": { "name": "Ground floor" } },
    { "type": "addLevel", "level": { "id": "l1", "name": "First floor" }, "copy": "exterior" },
    {
      "type": "addLevel",
      "level": { "id": "l2", "name": "Attic", "slab": 300 },
      "relativeTo": "l1",
      "copy": "exterior"
    },
    { "type": "updateArchitecture", "levelId": "l2", "patch": { "ceilingHeight": 2400 } },
    {
      "type": "addFurniture",
      "catalogId": "floorcery:variant:00335",
      "id": "g-stair",
      "cx": 1900,
      "cy": 7350
    },
    {
      "type": "addFurniture",
      "levelId": "l1",
      "catalogId": "floorcery:variant:00335",
      "id": "l1-stair",
      "cx": 1900,
      "cy": 7350
    }
  ]
}
```

`addLevel` copies `none` (empty, same ceiling height), `exterior` (outer and structural walls), `walls` or `all` (rooms and objects too) from `copyFrom` or `relativeTo`, giving the copies new IDs prefixed with the level ID. Adding a level above links that level's unlinked staircases to it. `removeLevel` needs `removeContent: true`. `set_view` also accepts `mode: "split"` for the plan and 3D side by side on wide screens; `capture_view` then captures the pane the user last used. `set_view({ levelId })` changes the active level, which also changes the revision; read `get_project` again afterwards. `get_estimate`, `get_insights`, `get_work_plan` and `diagnostics` cover every level, tag rows and findings with `levelId`, and `get_estimate`, `get_insights` and `diagnostics` accept a `levelId` filter. Insight fixes already carry the right `levelId`.

## Staircases

Search the `stairs` section, then place a staircase at an exact position and rotation. Dimensions are derived from the parameters, so pass parameters rather than `w` and `d`:

```json
{
  "type": "addFurniture",
  "catalogId": "floorcery:variant:00336",
  "cx": 3200,
  "cy": 2400,
  "rot": 90,
  "properties": { "rise": 2700, "width": 1000, "turn": "left", "handrail": "both" }
}
```

Limits: `rise` 1200 to 5000, `steps` 8 to 30 (computed from the rise until set; `stepsAuto: true` restores it), `going` 200 to 350, `width` 600 to 1500, `landing` 600 to 1500 (L and U only). `matchCeiling: true` sets the rise to the ceiling height plus 250 mm. Updating parameters keeps the bottom of the first flight in place unless `cx` and `cy` are given. `get_insights` reports `stairs.steep` with a ready `updateFurniture` fix, and `get_estimate` returns one `Stairs` row per staircase.

`stair-spiral` (`floorcery:variant:00338`) takes `diameter` (1200 to 2600) and `turn`; L and U staircases take `landingType: "winders"` for tapered corner treads instead of a flat landing. With levels, a new staircase links to the level above (`toLevel`); pass `properties.toLevel` to choose another level above, or `null` to unlink it. A linked rise follows the level elevations and cannot be set directly, and the level above gets a floor opening around the staircase with railings on every edge except the exit. Flooring quantities on that level leave the opening out.

## Service connections

`project.systems` records how the home's services are connected: which circuit feeds a socket, which water branch or manifold port serves a tap, which heating zone a radiator belongs to and which patch-panel port a data outlet ends at. Each system is `{ id, kind, name, label?, location?, notes? }` with `kind` one of `circuit`, `water`, `drainage`, `heating`, `data` or `ventilation`. `label` is the short reference written on the board or valve (`C12`, `W3`, `Z1`, `P14`) and `location` says where the system starts, for example "Consumer unit in hallway cupboard". Circuits may also carry `rating` (amperes) and `protection` (the RCD or RCBO, for example "RCD 1"). A point joins a system through its `system` field. Only compatible kinds connect, and `get_project_schema.systemConnections` lists them: sockets, switches, wall and ceiling lights and air conditioners to circuits; extractor fans to circuits or ventilation; data outlets to data; water points to water; drains to drainage; radiators to heating; water heaters to water or circuits.

```json
{
  "operations": [
    {
      "type": "addSystem",
      "system": {
        "id": "circuit-kitchen",
        "kind": "circuit",
        "name": "Kitchen sockets",
        "label": "C12",
        "rating": 20,
        "location": "Consumer unit in hallway cupboard"
      },
      "connect": ["kitchen-socket-1", "kitchen-socket-2"]
    },
    {
      "type": "updateFurniture",
      "id": "kitchen-socket-3",
      "patch": { "system": "circuit-kitchen" }
    }
  ]
}
```

Switches and light points on the same circuit work together in the 3D walk: using a switch turns the circuit's lights on or off. A light point without such a circuit can still be clicked there.

`updateSystem` changes `name`, `label`, `location`, `notes`, `rating` or `protection` (`null` clears an optional field), and `removeSystem` deletes a system and disconnects its points in the same undo step. `updateFurniture` `patch.system: null` disconnects one point; `addFurniture` accepts `properties.system`. Connecting a point to an incompatible or unknown system fails with `INVALID_SYSTEM` or `NOT_FOUND`. `get_systems` answers questions such as "which breaker do I switch off for the kitchen sockets?": it returns each system with `pointCount` and its points (object ID, type, name, room, wall ID, face and distances from both inner corners, centre height), points not yet connected grouped by the kind they need, and the connection rules. Systems store endpoints and membership only, never cable or pipe routes, so they are no substitute for isolating and testing before work.

`get_work_plan` returns the renovation as ordered packages with quantities, durations in working days, day ranges and dates when a start date is set, affected room IDs, status and known cost, plus the total, finish date and each room's out-of-use days. `updateWorkPlan` takes a `patch` with `startDate` (`YYYY-MM-DD` or `null`), `excluded` package IDs and a partial `status` map (`todo`, `doing`, `done`). Durations are rough single-crew estimates.

`captureBaseline` (optional `label`) stores the current walls and openings as the existing condition, and `clearBaseline` removes it. Later edits are then compared with it: `get_estimate` with `renovation: true` reports demolition from removed walls, a `renovation:partitions` line for new walls with `drywallSheets` and `studs`, and a `renovation.phases` summary. Capture the existing condition before planning a renovation, and do not recapture it after edits unless the user asks; recapturing makes the current design the new existing condition.

Set `updateRoom` `patch.use` to one of `living`, `bedroom`, `kitchen`, `bathroom`, `toilet`, `hallway`, `entry`, `dining`, `office`, `storage`, `laundry`, `balcony` or `other`, or `null` for automatic detection. `setDismissedInsights` replaces the list of dismissed suggestion IDs.

The `review_my_plan` prompt asks an agent to read the project and suggestions and propose at most three changes for approval.

## Home record

`get_project` returns `project.notes` and `project.attachments`. A note records one fact about a furniture item or service point, a room, a wall or the whole home:

```json
{
  "id": "note-vent-filter",
  "target": { "kind": "furniture", "id": "kitchen-extractor" },
  "kind": "maintenance",
  "text": "Filter replaced with G4 250x250.",
  "source": "installer",
  "date": "2026-09-01",
  "status": "installed",
  "attachments": ["att-…"],
  "createdAt": "2026-09-02T08:00:00.000Z",
  "updatedAt": "2026-09-02T08:00:00.000Z"
}
```

`target.kind` is `furniture`, `room`, `wall` (an ID from `architecture.wallSegments`) or `project` (no `id`). `kind` is `note`, `model` (make, model, serial), `manual`, `warranty`, `finish` (paint colour or code, tile), `measurement`, `photo`, `wallphoto`, `issue`, `keep` (keep or salvage before demolition) or `maintenance` (part fitted and when). `source` is required and says how the fact was obtained: `measured` on site, `document` (a plan, manual or invoice), `installer`, `occupant` or `inferred`. `status` is optional: `recorded`, `proposed`, `installed` or `outdated`. Text is limited to 4000 characters, a project to 2000 notes and a note to 20 attachments.

`apply_batch` and `propose_batch` accept three note operations:

- `{ "type": "addNote", "id"?, "target", "kind"?, "text", "source", "date"?, "status"?, "attachments"? }` adds a note; the target must exist and the generated ID is returned in `created`.
- `{ "type": "updateNote", "id", "patch": { … } }` changes any of `target`, `kind`, `text`, `source`, `date`, `status` and `attachments`; pass `null` to clear `date` or `status`.
- `{ "type": "removeNote", "id" }` removes a note.

A note needs text or an attachment. Notes stay in the project when their object is removed, and `find_notes` reports them with `object.exists: false`. Attachments are photos and PDFs the user added in the editor; their bytes stay in the browser. Agents can link an existing attachment ID from `project.attachments` to another note, but cannot upload files: the editor-only `addAttachment` operation is not part of the agent batch schema.

To find pre-drywall evidence, call `find_notes` with `kind: "wallphoto"` and the wall ID or recorded room ID. It returns the photo date and source, the recorded wall face, the original geometry, the optional reference measured from the wall start and floor, and attachment metadata. `object.wallPhotoState` is `matched`, `changed` or `detached`. A match describes the drawn wall geometry. Treat the record as evidence of what was documented on its date.

To pin an existing image, add a `wallphoto` note with a wall target, the photo date, its source, an image attachment ID and `wallPhoto: { "face": "left" }`. Left and right follow the wall from start to end on the plan. Add `offsetMm` and `heightMm` together if both were measured. The command records the wall geometry. Editing the wall or the note text preserves that reference.

Pass `mode: "current"` for questions about what is installed today. This excludes historical wall photos and proposed, outdated and detached notes and prefers non-inferred and installed records when relevance ties. Cite the source and date and show conflicting evidence when it matters. The default `"all"` also searches planned work and history.

`check_replacement_fit` compares `opening: {width, height, depth, front}` with one or two `options` using the same dimensions in millimetres. Each option can include a model name and manual reference. Omit unknown values. The response gives signed margins, identifies missing measurements and requirements, and lists recorded services when a valid `roomId` is supplied. The tool is read-only. Save results as proposed notes through the existing note operations.

`find_notes` takes `query` (words), `kind` (one kind or a list), `source`, `status`, `targetKind`, `targetId`, `roomId` (notes on the room or on objects and walls in or along it), `detached` and `limit` (default 20, at most 100). It ranks by how many rare query words appear in the note text and, with less weight, in the object name and type, room names, kind and file names. Each result has the `note`, its `object` (`kind`, `id`, `exists`, `type`, `name`, `room`, `position` in millimetres, and for walls `rooms`, `wallType` and `lengthMm`) and `attachments` metadata (`name`, `type`, `size`, `sha256`; `missing: true` when only the ID is known). To answer "which filter does the ventilation unit take?", call `find_notes` with `query: "ventilation filter"` and report the note with its source and date.

Record facts honestly. Use the source that matches how the fact was learned, keep `inferred` for anything deduced from a photo, a catalog item or general knowledge, and never mark an inferred fact as `measured`. Leave unknown facts out instead of guessing a model number or a date, and prefer `propose_batch` when recording something the user did not state.

## Contractor quotes

`project.bids` holds the quotes contractors returned for the contractor package. Each bill line in the package has a stable Ref such as `PT-WALL` (wall painting), `PT-CEIL`, `TL-WALL`, `CP-SKIRT`, `FL-<material>`, `SV-<type>` or `FN-<type>-<code>`; `compare_bids` lists the current ones in `rows`. A quote is recorded exactly as the contractor wrote it:

```json
{
  "type": "addBid",
  "id": "bid-krause",
  "bid": {
    "contractor": { "name": "Malerbetrieb Krause", "company": "Krause GmbH" },
    "receivedAt": "2026-12-04",
    "currency": "EUR",
    "validUntil": "2027-01-31",
    "packageId": "FC-261211-7K2Q",
    "lines": [
      { "ref": "PT-WALL", "status": "priced", "amountMinor": 436470 },
      { "ref": "TL-WALL", "status": "excluded", "note": "Tiling by others" },
      { "ref": "CP-SKIRT", "status": "included-elsewhere" }
    ],
    "lumpSums": [
      { "label": "Floors and skirting", "amountMinor": 240000, "covers": ["FL-WOOD", "CP-SKIRT"] }
    ],
    "extras": [{ "label": "Skip hire", "amountMinor": 35000 }],
    "totalMinor": 711470
  }
}
```

A line's `status` is `priced` (a firm price), `allowance` (a provisional sum), `included-elsewhere` (in a lump sum or another line), `excluded` (not offered) or `question` (unclear, or the contractor asked something). Only priced and allowance lines carry `amountMinor`, an integer in minor units of the quote's `currency`. A bill line the quote does not mention counts as missing. `quantity` records the quantity that was priced, and `item` the text as quoted. List in a lump sum's `covers` the refs it includes; leave it out when the quote does not say. `totalMinor` is the total as quoted; when omitted it is the sum of lines, lump sums and extras. For a contractor who sent one number, add one lump sum covering every ref and set every line to `included-elsewhere`. `updateBid` `{ id, patch }` replaces the given fields (lists whole; `null` clears `validUntil`, `packageId` or `notes`), and `removeBid` `{ id }` deletes a quote. A project holds at most 20 quotes.

`compare_bids` takes `fillGaps` (default true) and an optional `currency`. It returns `bids` (per contractor: counts by status, `gaps`, `planChanged`, `expired`, `oneTotal`, `comparable`, and `totals` with `quotedMinor`, `sumMinor`, `differenceMinor`, `removedMinor`, `estimatedMinor`, `unknownGaps` and `comparableMinor`), `rows` (per bill line: each contractor's `status`, `amountMinor`, `coveredBy`, `lowest`, `outlier` `high` or `low`, `gap`, `estimateMinor` and `quantityChange`, plus `medianMinor`), `groups` by trade with `unquoted` (lines nobody priced) and `removed` (priced lines no longer in the plan), and `questions` per contractor with structured items, English `text` and a ready `message`. A price is far from the others when it is more than 1.4 times, or less than 1 / 1.4 of, the median of the other quotes for that line. The comparable total is the quoted total minus priced lines no longer in the plan plus, with `fillGaps`, the median of the other quotes for each gap; those additions are estimates, not prices. Quotes in another currency are listed but never converted or compared.

Present the comparison as differences and gaps. Never call a contractor better or cheaper overall, point out where a low total leaves work out, and offer the suggested questions for the user to send.

## Catalog rights and estimates

`get_catalog_item` resolves canonical or historical IDs and returns the explicit representation and rights record. `get_estimate` reads the shared quantity/quote result without editing. Pass `renovation: true`, or set it in `setEstimateSettings`, for painting, tiling, skirting and demolition lines and a per-room `renovation` breakdown; see [catalog and quote contracts](CATALOG.md#quantities-and-prices). Missing prices remain null, not zero; known subtotal is partial while any line is unpriced. Language never changes the quote currency. Built-in furniture is generic, not a verified manufacturer SKU.

Use `setEstimateSettings` and `saveQuote` through `apply_batch` for revision-checked, undoable pricing changes. Read and preserve existing settings/rates. Quotes capture the final batch state and retain their original values after later edits. No live retailer feed is connected. See [catalog and quote contracts](https://github.com/kafk3d/floorcery/blob/main/docs/CATALOG.md) for examples, sourcing policy and expansion milestones.

## Expanded library and finishes

Use `search_catalog` with `representation: "mesh"` to discover the four bundled textured models, or filter by `category`, `maxWidth`, `maxDepth`, `maxHeight`, `offset` and `limit`. Dimensions and directional planning clearances are millimeters. Unspecified heights are excluded by maximum-height filters. New appliances and modular furniture have placement defaults for height, elevation and drawer fronts; adding an item applies those defaults automatically. Inspect `get_catalog_item` for provenance, rights, representation, defaults and suggested clearances. Generic models are digital assets, not branded SKUs, and have no inferred retail price. Brand products from IKEA, Samsung, MUJI, Article and Herman Miller have `identity: "manufacturer"`, the maker's article or model number, and dimensions from its public product page; their appearance is approximate. Search them with `brand` or a number such as `002.638.50` or `RB34C600DSA`. See [product references](https://github.com/kafk3d/floorcery/blob/main/docs/PRODUCT_REFERENCES.md).

Apply `{ "type": "setProjectFinishes", "finishes": { "wallColor": "#b5c1ac", "ceilingColor": "#f4f1eb" } }` inside a normal revision-checked batch to persist wall and ceiling paint. Set room `mat` to a material ID returned by `get_project.materials` for one of the 22 floor finishes. Finishes remain visible after reload and travel with native JSON; paint takeoff/pricing is not included in estimates yet. Do not invent model URLs or manufacturer product identities; use only article numbers returned by `search_catalog`.
