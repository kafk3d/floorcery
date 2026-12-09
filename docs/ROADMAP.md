# Renovation roadmap

Floorcery aims to take a homeowner from a plan to a priced, ordered renovation scope that contractors can quote against. Paid planners charge for takeoff, bills of materials and quotes; no open-source planner connects a design to a renovation scope and work plan. The suggestion engine and proposal inbox (see [architecture](ARCHITECTURE.md#suggestions-and-proposals)) are the foundation: each milestone below adds facts the engine can reason about and work the agent can propose.

## 1. Suggestions and proposals (shipped)

Room types, deterministic suggestions with one-click undoable fixes, dismissals stored with the project, and an approval inbox for agent proposals over MCP.

## 2. Renovation scope takeoff

Extend `createProjectQuote` beyond floors and furniture with quantities derived from geometry the editor already has:

- Net wall paint area per room, minus doors and windows, using `paintLiters` and project finishes.
- Ceiling area, skirting length, and wall tiling area in rooms typed `bathroom`, `toilet`, `kitchen` and `laundry`.
- Demolition from `demolished` walls: length, height, thickness and debris volume.
- New partitions: drywall sheets and studs from wall length and height.
- Door and window counts by type.

Each line keeps the existing rights, currency and missing-price rules and supports labour rates per unit. New suggestions: paint finishes without a rate, wet rooms without a tiling finish.

## 3. Existing and proposed phases

Mark a saved design version as the existing condition. The difference between it and the current design yields removal and new-construction drawings in the print sheet, using the standard dashed-removal and hatched-new conventions.

## 4. Work plan

Turn the scope into ordered trade packages (demolition, rough-in electrical and plumbing, partitions, screed and flooring, tiling, painting, fixtures, furniture) with quantities, dependencies, rough durations and the rooms each package makes unusable. Tasks live in project JSON so agents can propose new tasks and status changes through the same approval inbox.

## 5. Services layer

Sockets, switches, lights, extractor fans and plumbing points as typed catalog items with mounting heights, a schedule sheet for electricians and plumbers, and suggestions such as a bed side without a socket or a windowless bathroom without a fan.

## 6. Contractor package

One export with plans, phase drawings, scope CSV, schedules and tasks, so several contractors can quote the same scope.

## Out of scope here

Phone LiDAR capture needs native apps. Live retailer prices need a supplier feed and rights review; the offer contract in [the catalog guide](CATALOG.md) is ready for it. Hosted language models that watch projects and draft proposals belong in the private platform and use the `getEditorHost` contract.
