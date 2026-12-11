---
name: floor-plans
description: Plan, furnish and change a home in Floorcery through its MCP tools. Use when the user asks about their floor plan, room sizes, whether furniture fits, where sockets or pipes are, renovation scope or cost, or wants to draw a new home or a variant of one.
---

# Working on Floorcery floor plans

Floorcery keeps each home as a project with walls, rooms, doors, windows, furniture and electrical and plumbing points, measured in millimetres. You edit it through the `floorcery` MCP server.

## Connect

If Floorcery tools fail with an authentication error, ask the user to run `/mcp`, choose **floorcery** and sign in. They approve which cloud projects you may read and edit. A project they did not approve is invisible to you; ask them to grant it in Floorcery → Cloud projects → Agent connections.

## Workflow

1. `list_projects`, then pick the project the user means. If they want a different home or a variant to compare, use `create_project` (blank, or with a full project snapshot) instead of overwriting the current one.
2. `get_project` for rooms, object IDs and the current `revision`. Read `get_project_schema` before building walls and rooms from scratch.
3. `search_catalog` for real sizes before placing furniture. Use the returned `catalogId`.
4. Edit with `apply_batch`, or `set_floor_plan` for walls, rooms and openings. Pass `expectedRevision` from the last read and a new `requestId`. Each batch is one undo step. On `REVISION_CONFLICT`, read again and reconsider.
5. For changes the user did not ask for, use `propose_batch` with a short rationale. The user approves or rejects it in the editor.
6. Check `diagnostics` and `get_insights`, then `capture_view` in 2D or 3D to show the result.

## Electrical and plumbing points

Place sockets, switches, lights, water points and drains on a wall with `wall: { id, from: "start" | "end", distance, height }`, where `distance` is measured along the wall face to the centre of the point and `height` is the centre above the finished floor. Pass `side` or `room` when both faces of a wall are rooms.

## Honesty

- Report measurements from the project, not from memory or typical values.
- Suggestions are general guidance, not building-code compliance. Hidden cables and pipes must be verified on site by a qualified person before drilling or cutting.
- Never claim a change is saved until the tool result says so.
