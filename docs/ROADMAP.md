# Renovation roadmap

Floorcery aims to take a homeowner from a plan to a priced, ordered renovation scope that contractors can quote against. Paid planners charge for takeoff, bills of materials and quotes; no open-source planner connects a design to a renovation scope and work plan. The suggestion engine and proposal inbox (see [architecture](ARCHITECTURE.md#suggestions-and-proposals)) are the foundation: each milestone below adds facts the engine can reason about and work the agent can propose.

## 1. Suggestions and proposals (shipped)

Room types, deterministic suggestions with one-click undoable fixes, dismissals stored with the project, and an approval inbox for agent proposals over MCP.

## 2. Renovation scope takeoff (shipped)

Opt-in estimate lines for wall and ceiling painting with paint litres, wet-room and backsplash tiling, skirting and wall demolition, priced per m², metre or pack with the existing currency and missing-price rules. The room inspector shows paintable, tiled and skirting quantities per room. See [catalog and quote contracts](CATALOG.md#quantities-and-prices).

Still open: door and window lines for architecture drawn with the legacy door tools.

## 3. Existing and proposed phases (shipped)

**Mark current plan as existing** in Plans / Versions stores the existing condition in the project. The editor compares later edits against it: the **Changes from existing** view layer shows removed walls and openings dashed red and new ones in sage, the estimate takes demolition from removed walls and prices new partitions with drywall sheet and stud counts, and Print offers demolition and new work sheets with dashed-removal and hatched-new conventions.

## 4. Work plan (shipped)

The **Work plan** studio tab turns the scope into ordered trade packages for one crew: demolition, new walls and drywall, services rough-in for wet rooms and kitchens, tiling, painting, flooring, skirting and furniture. Each package shows quantities, a rough duration from typical daily output, its rooms, cost from the estimate and a status; packages can be excluded. With a start date it schedules working weekdays and an estimated finish, and it lists the days each room is out of use. Agents read it with `get_work_plan` and update it with `updateWorkPlan`.

Still open: room-by-room sequencing to keep more rooms usable, multiple crews and drying times.

## 5. Services layer

Sockets, switches, lights, extractor fans and plumbing points as typed catalog items with mounting heights, a schedule sheet for electricians and plumbers, and suggestions such as a bed side without a socket or a windowless bathroom without a fan.

## 6. Contractor package

One export with plans, phase drawings, scope CSV, schedules and tasks, so several contractors can quote the same scope.

## Out of scope here

Phone LiDAR capture needs native apps. Live retailer prices need a supplier feed and rights review; the offer contract in [the catalog guide](CATALOG.md) is ready for it. Hosted language models that watch projects and draft proposals belong in the private platform and use the `getEditorHost` contract.
