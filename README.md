# Floorcery

Open-source floor planner, 3D home planner and renovation planner that runs in your browser.

[![CI](https://github.com/kafk3d/floorcery/actions/workflows/ci.yml/badge.svg)](https://github.com/kafk3d/floorcery/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![MCP](https://img.shields.io/badge/MCP-local%20%2B%20hosted-orange.svg)](docs/MCP.md)

[Open the app](https://app.floorcery.app) · [Website](https://floorcery.app) · [Features](#features) · [Quick start](#quick-start) · [AI agents](#connect-an-ai-agent-mcp) · [Docs](#documentation)

![A one-bedroom flat in Floorcery: a sofa dragged on the 2D plan moves in the 3D model beside it, sunlight crosses the rooms from morning to evening, then a walk through the flat opens the balcony door](docs/assets/floorcery-demo.gif)

Draw your home to scale, furnish it with real products, walk through it in 3D, and turn it into a measured renovation that contractors can quote on the same basis. Keep the measurements, manuals and connections you will need years later. Draw, furnish and plan your renovation for free, with projects saved in your browser by default.

## Why Floorcery

- **Measures, not just draws.** Every room and every wall face has its length, facing, doors and windows and net area. Paint litres, tiles, skirting, flooring packs and demolition come from the same numbers.
- **One plan from idea to handover.** Existing and proposed phases, a work plan, a contractor package and a line-by-line quote comparison, without spreadsheets.
- **Real sizes.** More than 750 IKEA, Samsung, MUJI, Article and Herman Miller products by article number, 240 planning sizes and real laminate and vinyl collections with pack counts.
- **Built for AI agents.** A local MCP server, readable object IDs such as `sofa-otter` and validated, undoable edits or proposals you approve. Use any agent or model; the editor contains none.
- **Yours to keep.** MIT licensed, local-first, exports to JSON or a ZIP home archive, and builds to static files you can host anywhere.

Comparing tools? See [six floor planners compared](https://floorcery.app/compare/).

## Features

**Draw**

- Walls, balcony railings, doors, sliding doors and windows in millimetres with live dimension chains, snapping and alignment. A door can have its own height and a glass pane.
- Rooms with net areas in m² or ft² that follow the walls you draw on a blank plan, a net total with and without balconies, plus a ceiling height for the plan and a height for any single wall.
- Several storeys in one project, with straight, L-shaped, U-shaped and spiral staircases that link levels and open the floor above.
- Import a photo, scan or PDF using **File → Trace a floor plan**. Set the scale from one known distance, review straight wall detections, and add editable walls in one undoable step. You can also trace by hand.
- Start with a furnished template in **New plan**. Try the **1960s flat** with its walk-through living room or the **Polish M4** with two bedrooms and a separate kitchen. Both are illustrative layouts. Check the dimensions against your own flat.
- Edit a floor outline directly after removing a wall or changing a room. Measure an irregular area by marking its corners on the plan.
- Several plans per browser, named design versions and a comparison between them.

**Furnish**

- About 1,190 objects: generic pieces, planning sizes, CC0 textured models and branded products with published dimensions. Search by name or article number, filter by room or brand, or find what **fits within** a gap.
- Flooring products from Quick-Step, EGGER, Arbiton, Pergo and COREtec, laid in a pattern and direction you choose, with waste and whole packs in the estimate.
- Wall and ceiling paint colours, custom GLB models and an optional **Furnished** plan style.

**See**

- A lit 3D model you can orbit or walk through, opening doors and turning lights on and off as you go, alone or side by side with the plan.
- The current level, the levels below it, or the whole house in 3D. Walk up a linked staircase.
- A sunlight study for any city and date, in 3D and on the 2D plan.
- Eye-level photo render input: `prepare_render` frames any room as an interior photographer would, or from a camera you place yourself, and returns a clean reference image with a brief of the finishes and furniture in view, ready for your own image model. The hosted app turns it into a realistic picture.
- In the hosted app, share a saved cloud revision as a revocable 2D and 3D walkthrough. Recipients can switch floors and walk through the plan from a link without an account.

**Check and renovate**

- Suggestions for overlaps, blocked door swings and doorways, beds reachable from one side, narrow walkways, kitchen layout, toilet clearance, windowless bathrooms and missing sockets, with one-click fixes you can undo.
- Check whether appliance doors, drawers and inward-opening windows have room to open.
- Default heights for sockets and switches, and optional checks against published wiring and accessibility guidance.
- Room facts: every wall face with its facing, neighbour, length, openings and net area, highlighted on the plan.
- Existing and proposed phases with demolition and new work drawings.
- Quantities for paint, wall tiles, skirting, demolition and new partitions, with priced estimates.
- A work plan with trade order, rough durations, dates and rooms out of use.
- Print to scale from 1:20 to 1:1000 on A4, A3, A2, Letter or Tabloid, or save as PDF or SVG.
- A contractor package: drawings, a bill of quantities, schedules and the work plan in one ZIP, without your prices or address. Compare the quotes that come back line by line.
- Electrical and plumbing points at mounting heights, on their own plan, linked to circuits, water branches and heating zones.

**Remember**

- A home record: notes, measurements, manuals, warranties, paint codes and photos attached to objects, rooms and walls. Pin dated pre-drywall photos to a wall face with their source and an optional measured reference.
- Replacement fit checks for appliances against measured openings. Open the editor with `?fit=example` to try it.
- A home archive with the plan, notes and files in one ZIP.

**Work your way**

- 20 interface languages with right-to-left layouts, on desktop, tablet and phone.
- Readable IDs you can copy from the properties panel and mention as `@sofa-otter` or `@kitchen/s1`.
- Project JSON import and export, local saves and recovery backups.

<p>
  <img src="docs/assets/floorcery-2d.png" width="49%" alt="The kitchen selected in the plan, with each of its four wall faces listed by facing, length and net area">
  <img src="docs/assets/floorcery-3d.png" width="49%" alt="The two-storey townhouse in 3D with both storeys shown">
</p>

## Quick start

Requires Node 22.18 or newer, which runs TypeScript files directly. `.nvmrc` selects Node 24.

```sh
git clone https://github.com/kafk3d/floorcery.git
cd floorcery
nvm install
npm ci
npm run dev
```

Open the local URL printed by Vite. To build for production, run `npm run build` and serve `dist/` from any static web server. See [self-hosting](docs/SELF_HOSTING.md).

## Connect an AI agent (MCP)

**The editor on your machine.** Floorcery ships a local stdio MCP server, so Claude Code, Codex, Cursor or a client running a local model can work on the plans open in your browser. The browser stays in charge of the project, history and saving.

1. Run `npm run dev` and choose **Connect agents** to enable access for one tab.
2. For Codex, run `npm run mcp:setup`. For other clients, register `mcp/server.mjs` by its absolute path.
3. Ask about the plan. The agent reads rooms, wall faces, suggestions, the estimate and the work plan, searches the catalog and flooring, and edits or queues proposals for you to approve. Every change is one undo step. Ask it to show a room, and `prepare_render` gives it an eye-level reference image and a brief for its image model.

**Hosted cloud projects.** A free Floorcery account adds cloud saves, the built-in assistant with a daily allowance, walkthrough links, and connections to remote AI clients. Search for **Floorcery** in Claude’s Connectors Directory, or add `https://app.floorcery.app/mcp` to ChatGPT, Cursor, VS Code or Gemini CLI, and choose which cloud projects the client may read or edit. [Setup by client](https://floorcery.app/agents/)

**Claude Code plugin.** Adds the hosted connector and a floor-planning skill:

```text
/plugin install floorcery --marketplace kafk3d/floorcery
```

The open-source editor contains no model code or API keys. See [MCP setup and tools](docs/MCP.md) and the [agent guide](docs/AGENT_GUIDE.md).

## Development

```sh
npm run format        # format with Oxfmt, including Tailwind class order
npm test              # source and type checks, unit tests and translation checks
npm run build
npx playwright install chromium
npm run test:e2e      # browser and MCP tests, for UI, persistence or MCP changes
npm run benchmark:walk # frame times of the 3D walk on this machine
```

CI runs `npm run format:check`, `npm test`, `npm run build` and `npm run test:e2e`. With a dev server on port 5276, `node scripts/refresh-previews.ts` regenerates the screenshots in this README.

## Documentation

- [Architecture](docs/ARCHITECTURE.md): editing boundary, agent bridge, room facts, readable IDs, suggestions, phases and work plan
- [MCP](docs/MCP.md): tools, coordinates, batches, revisions, levels and proposals
- [Agent guide](docs/AGENT_GUIDE.md): the recommended agent workflow
- [AI and agents](docs/AI.md): bring your own model and the host contract
- [Catalog and quotes](docs/CATALOG.md): library, asset rights, quantities and prices
- [Product references](docs/PRODUCT_REFERENCES.md): manufacturer article data
- [Roadmap](docs/ROADMAP.md)
- [Self-hosting](docs/SELF_HOSTING.md)
- [Accessibility](ACCESSIBILITY.md): what works by keyboard and as text, known limitations and how to report a barrier
- [Security policy](SECURITY.md): report vulnerabilities privately

## Contributing

Contributions are welcome. [Report a bug](https://github.com/kafk3d/floorcery/issues/new?template=bug_report.yml), [suggest a feature](https://github.com/kafk3d/floorcery/issues/new?template=feature_request.yml) or read [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md) for conventions: English source, no source comments, inline Tailwind utilities, and compatibility with existing project files and saved designs. Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE). Floorcery is a fork of [wy51ai/floorplan-3d](https://github.com/wy51ai/floorplan-3d). The original MIT license and copyright notice are preserved. Third-party assets retain their own licenses; see [asset credits](public/catalog/ATTRIBUTION.md). Product names and marks belong to their owners, and Floorcery is not affiliated with them.
