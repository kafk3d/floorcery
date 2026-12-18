# Floorcery

Open-source floor planner and renovation planner that runs in your browser.

[![CI](https://github.com/kafk3d/floorcery/actions/workflows/ci.yml/badge.svg)](https://github.com/kafk3d/floorcery/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

[Open the app](https://app.floorcery.app) · [Website](https://floorcery.app) · [Documentation](#documentation) · [MCP](docs/MCP.md)

![Floorcery 2D plan editor](docs/assets/floorcery-2d.png)

Draw a plan, furnish it in 3D, and turn it into a priced renovation scope that contractors can quote against. Projects stay in your browser. No account or backend is required.

## Features

**Design**

- 2D plan editing with walls, doors, windows, dimensions and snapping.
- 3D view with walkthrough, materials, lighting and custom GLB models.
- Searchable library of generic furniture, 240 planning sizes, CC0 textured models, more than 750 IKEA, Samsung, MUJI, Article and Herman Miller products by article number, floor finishes and paint colours.
- An electrical and plumbing group: sockets, switches, light points, extractor fans, water points and drains at typical mounting heights.

**Review**

- Suggestions that flag overlaps, blocked door swings, cramped beds, kitchen layout, windowless bathrooms and missing sockets, each with a one-click fix you can undo.
- Replacement fit checks for two appliances against your measurements and their installation guides. Open the editor with `?fit=example` to try the dishwasher example, then save your own comparison to the Home record.

**Renovate**

- Takeoff for wall and ceiling paint, tiling, skirting, demolition and new partitions, with priced estimates.
- Existing and proposed phases: mark the current plan as existing, then print demolition and new work drawings.
- A work plan that orders trade packages, estimates durations and schedules working days.
- Scale print sheets from 1:20 to 1:1000 on A4, A3, A2, Letter or Tabloid, saved as PDF or SVG.
- A contractor package: one ZIP with a request for quotation, bill of quantities, CSV schedules and drawings. Prices are never included.

**Work your way**

- A local MCP server lets any agent read the plan and propose changes that you approve or reject.
- 20 interface languages.
- Project JSON import and export, local saves, recovery backups and design versions.
- Builds to static files you can host anywhere.

## Quick start

Requires Node 22.12 or newer. `.nvmrc` selects Node 24.

```sh
git clone https://github.com/kafk3d/floorcery.git
cd floorcery
nvm install
npm ci
npm run dev
```

Open the local URL printed by Vite. To build for production, run `npm run build` and serve `dist/` from any static web server. See [self-hosting](docs/SELF_HOSTING.md).

## Connect an AI agent (MCP)

**Claude.** Search for **Floorcery** in Claude’s Connectors Directory, select **Connect**, and approve the cloud projects Claude may read or edit. You can try a sample home during sign-in. [Claude setup and first prompt](https://floorcery.app/agents/#client-claude)

**Claude Code.** Install the Floorcery plugin from the project’s GitHub marketplace to add the connector and a floor-planning skill. Then run `/mcp` to sign in.

```text
/plugin install floorcery --marketplace kafk3d/floorcery
```

**ChatGPT, Cursor, and other MCP clients.** Use the hosted endpoint `https://app.floorcery.app/mcp` to connect your Floorcery cloud projects. [Setup by client](https://floorcery.app/agents/)

**The open-source editor on your machine.** Floorcery also ships a local stdio MCP server, so Claude Code, Codex, Cursor or a client running a local model can work on the plans open in your browser. The browser stays in charge of the project, history and saving.

1. Run `npm run dev` and choose **Connect agents** to enable access for one tab.
2. For Codex, run `npm run mcp:setup`. For other clients, register `mcp/server.mjs` by its absolute path.
3. The agent reads the plan, suggestions and estimate, creates or switches plans, and edits or queues proposals for you to approve. Every change is one undo step.

Floorcery contains no model code or API keys. See [MCP setup and tools](docs/MCP.md) and the [agent guide](docs/AGENT_GUIDE.md).

## Development

```sh
npm run format        # format with Oxfmt, including Tailwind class order
npm test              # source checks, unit tests and translation checks
npm run build
npx playwright install chromium
npm run test:e2e      # browser and MCP tests, for UI, persistence or MCP changes
```

CI runs `npm run format:check`, `npm test`, `npm run build` and `npm run test:e2e`.

## Documentation

- [Architecture](docs/ARCHITECTURE.md): editing boundary, agent bridge, suggestions, phases, work plan
- [MCP](docs/MCP.md): tools, coordinates, batches, revisions and proposals
- [Agent guide](docs/AGENT_GUIDE.md): the recommended agent workflow
- [AI and agents](docs/AI.md): bring your own model and the host contract
- [Catalog and quotes](docs/CATALOG.md): library, asset rights, quantities and prices
- [Product references](docs/PRODUCT_REFERENCES.md): manufacturer article data
- [Roadmap](docs/ROADMAP.md): renovation milestones
- [Self-hosting](docs/SELF_HOSTING.md)
- [Security policy](SECURITY.md): report vulnerabilities privately

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md) for conventions: English source, no source comments, inline Tailwind utilities, and compatibility with existing project files and saved designs.

## License

[MIT](LICENSE). Floorcery is a fork of [wy51ai/floorplan-3d](https://github.com/wy51ai/floorplan-3d). The original MIT license and copyright notice are preserved. Third-party assets retain their own licenses; see [asset credits](public/catalog/ATTRIBUTION.md).
