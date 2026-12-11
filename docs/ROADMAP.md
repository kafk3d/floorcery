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

## 5. Services layer (shipped)

The **Electrical and plumbing** library group adds sockets, double sockets, switches, data outlets, wall lights, ceiling light points, extractor fans, water supply points and drains with mounting heights. They never collide with furniture, are priced per point as `services:<type>` estimate lines, count toward the work plan's services package, and print on their own **Electrical and plumbing plan** with a points schedule. Once a plan contains service points, suggestions flag beds without a socket near the head and kitchens with too few sockets for their counter length; windowless bathrooms are fixed by adding an extractor fan.

## 6. Contractor package (shipped)

**File → Contractor package** opens Studio → Estimate / Export, where one ZIP is downloaded that several contractors can price on the same basis:

- `quote-request.html`: a printable request for quotation with quoting instructions, a bill of quantities with blank price columns, room and services schedules, the provisional work plan, notes, a contractor details form and the drawings.
- `scope.csv`, `rooms.csv`, `work-plan.csv` and `services.csv`: the same schedules for spreadsheets.
- `drawings/`: the proposed plan and, when available, the demolition, new work and electrical and plumbing plans as SVG.
- An optional `project.floorcery.json` that contractors can open in Floorcery.

Prices, rates, suppliers, saved quotes and the site location are never included.

## 7. Service connections (shipped)

Studio → **Systems** records how the home's services are connected: electrical circuits with their breaker label, rating and RCD/RCBO, water branches and manifold ports, drainage, heating zones, data ports and ventilation, each with where it starts. A point joins a system from **Connected to** in its properties, where a new circuit or zone can be created inline; only compatible kinds are offered. Selecting a system rings its points on the plan, **View → Circuit labels** writes the label beside each point, and the electrical and plumbing sheet groups its points schedule by system and continues on further sheets instead of cutting it off. The contractor package lists each point's system. Agents read everything with `get_systems` and edit it with `addSystem`, `updateSystem`, `removeSystem` and `updateFurniture` `patch.system`. Dragging a wall now carries its wall-mounted points with it.

Still open: cable and pipe routes, load calculations and per-circuit consumer unit schedules.

## Out of scope here

Phone LiDAR capture needs native apps. Live retailer prices need a supplier feed and rights review; the offer contract in [the catalog guide](CATALOG.md) is ready for it. Hosted language models that watch projects and draft proposals belong in the private platform and use the `getEditorHost` contract.
