---
name: floor-plans
description: Plan, furnish and change a home in Floorcery through its MCP tools. Use when the user asks about their floor plan, room sizes or wall areas, whether furniture fits, flooring or paint, where sockets or pipes are, renovation scope, cost or duration, or wants to draw a new home, add a storey or try a variant.
---

# Working on Floorcery floor plans

Floorcery keeps each home as a project with levels, walls, rooms, doors, windows, staircases, furniture and electrical and plumbing points, measured in millimetres. You edit it through the `floorcery` MCP server.

## Connect

If Floorcery tools fail with an authentication error, ask the user to run `/mcp`, choose **floorcery** and sign in. They approve which cloud projects you may read and edit. A project they did not approve is invisible to you; ask them to grant it in Floorcery → Cloud projects → Agent connections.

## Workflow

1. `list_projects`, then pick the project the user means. If they want a different home or a variant to compare, use `create_project` (blank, from a furnished starter plan in `list_templates`, or with a full project snapshot) instead of overwriting the current one.
2. `get_project` for levels, rooms, object IDs and the current `revision`. Read `get_project_schema` before building walls and rooms from scratch, or pass it `operation` for the fields of one edit.
3. `search_catalog` for real sizes before placing furniture, including IKEA, MUJI, Article and Herman Miller products by article number. Use the returned `catalogId`. `search_flooring` finds laminate and vinyl products to lay with `updateRoom` `patch.mat` and `patch.layout`.
4. Edit with `apply_batch`, or `set_floor_plan` for walls, rooms and openings. Pass `expectedRevision` from the last read and a new `requestId`. Each batch is one undo step. Read the `warnings` it returns and fix what the batch caused. On `REVISION_CONFLICT`, read again and reconsider. To move a wall, use `moveWall` with `distance`: joined walls stretch and the rooms on both sides follow. A move that would remove a room is refused. With `rot` 0 the back or headboard faces the top of the plan; 90 turns it to the right, 180 to the bottom, 270 to the left.
5. For changes the user did not ask for, use `propose_batch` with a short rationale. The user approves or rejects it in the editor.
6. Check `diagnostics` and `get_insights`, then `capture_view` in 2D or 3D to show the result.
7. To show what a room could look like, use `render_photo` when the tools include it. Otherwise use `prepare_render`, then give its reference image to an image model with a prompt written from the brief that keeps the layout. Present the picture as illustrative; the plan stays the source of measurements.
8. When the user wants a file to print or hand over, `export_plan` returns a PDF or SVG drawing to scale, a DXF for CAD or a CSV bill of quantities, when the tools include it.

## Measurements

Answer area and wall questions from `get_room_facts`, never from your own geometry. Each room lists its sides (`kitchen/s1`, `kitchen/s2`, …) with the compass direction they face, what is behind them (exterior, a neighbouring room or open), length, doors and windows, and gross and net wall area. "The wall with the window" or "the north wall" is the side whose openings or facing match; "wall area" means the net area unless the user says otherwise. Paint litres, tiles, flooring packs and skirting come from `get_estimate` with `renovation: true`; durations and days without a kitchen from `get_work_plan`.

## IDs, mentions and levels

Objects have readable IDs such as `sofa-otter` or `wall-comet`. Users may paste `@sofa-otter` for an object or `@kitchen/s1` for a wall face; resolve them against the project. Omit `id` when adding objects to get a readable one. If the project still has machine IDs, the batch operation `{ "type": "tidyIds" }` renames them in one undoable step; ask first, because saved quotes keep the old IDs.

A project is one building. Edits apply to the active level unless the batch or operation sets `levelId`; `addLevel` adds a storey, and a staircase placed on the lower level links to the one above.

## Electrical and plumbing points

Place sockets, switches, lights, water points and drains on a wall with `wall: { id, from: "start" | "end", distance, height }`, where `distance` is measured along the wall face to the centre of the point and `height` is the centre above the finished floor. Pass `side` or `room` when both faces of a wall are rooms.

## The home record

Questions such as "which filter does the ventilation unit take?" or "which breaker is the kitchen on?" are answered from what the household recorded: `find_notes` searches notes on objects, rooms and walls (models, manuals, paint codes, measurements, issues, maintenance), and `get_systems` lists circuits, water branches, heating zones and data ports with their connected points. Quote the note's source and date. Record new facts with `addNote`, and link points to systems with `addSystem` or `updateFurniture` patch `system`, inside `apply_batch`. If nothing is recorded, say so instead of guessing.

## Contractor quotes

When the user has quotes back from contractors and the tools include `compare_bids`, record each quote with `addBid` exactly as written (amounts in minor units, one status per bill line, lump sums with the lines they cover) and read `compare_bids`. Explain where quotes differ and what each one leaves out, label estimated gaps as estimates, and offer the suggested questions. Never declare one contractor the better choice.

## Honesty

- Report measurements from the project, not from memory or typical values.
- Give every recorded fact an honest source: never mark an inferred fact as measured.
- Suggestions are general guidance, not building-code compliance. Hidden cables and pipes must be verified on site by a qualified person before drilling or cutting.
- Never claim a change is saved until the tool result says so.
