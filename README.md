# Floorcery

An open-source interior design studio. Plan in 2D, explore in 3D, and let an agent work on your live design through MCP.

Built with Vue 3, Three.js, Tailwind CSS, and Lucide. Projects stay in your browser; no account or cloud backend is required.

[Open Floorcery](https://app.floorcery.app) · [Website](https://floorcery.app) · [Agent setup](https://floorcery.app/agents/)

| 2D floor planning                                    | 3D interior preview                                  |
| ---------------------------------------------------- | ---------------------------------------------------- |
| ![Floorcery 2D editor](docs/assets/floorcery-2d.png) | ![Floorcery 3D editor](docs/assets/floorcery-3d.png) |

<details>
<summary>Compact workspace, walkthrough, and mobile previews</summary>

![Floorcery compact rails with a category flyout](docs/assets/floorcery-compact.png)

![Floorcery walkthrough](docs/assets/floorcery-walk.png)

<img src="docs/assets/floorcery-mobile.png" width="320" alt="Floorcery mobile editor">

</details>

## Start

```sh
nvm install
npm ci
npm run dev
```

Open the Local URL printed by Vite. Node 24 is selected by `.nvmrc`; Node 22.12 or newer is required. For static hosting, run `npm run build` and serve `dist/`.

## Features

- 2D layouts, wall and opening tools, dimensions, and snapping.
- Searchable furniture, precise properties, grouping, and resizable panels with compact icon rails and section flyouts.
- 3D editing, walkthroughs, materials, lighting, and custom GLB models.
- Configurable windows and sills, project-aware wall heights, detailed furniture options, radiators, pipes, and access panels.
- Live MCP tools for furnishing, floor finishes, diagnostics, screenshots, and undo.
- Suggestions that catch overlaps, blocked door swings, cramped beds, kitchen layout issues and windowless bathrooms, with one-click undoable fixes. Agents can propose changes that you approve or reject. Bring any model through MCP; see [AI and agents](docs/AI.md).
- Local saves, recovery backups, design versions, and project/image exports.
- Black-and-white plan sheets printed to exact scale (1:20 to 1:1000) on A4, A3, A2, Letter, or Tabloid, with dimensions, a room schedule, a north arrow, and a title block. Save as PDF or SVG.
- Multilingual UI, accessible tooltips, and a quiet, canvas-focused workspace.

## Connect an agent

### Remote MCP, nothing to install

Save a plan as a cloud project at [app.floorcery.app](https://app.floorcery.app), then add `https://app.floorcery.app/mcp` as a remote MCP connector in Claude, ChatGPT, Cursor, VS Code, Gemini CLI, or any client that supports Streamable HTTP with OAuth. Step-by-step setup for each client is on the [agent guide](https://floorcery.app/agents/).

Claude Code can install it as a plugin:

```text
/plugin install floorcery --marketplace kafk3d/floorcery
```

Or add the server directly with `claude mcp add --transport http --scope user floorcery https://app.floorcery.app/mcp`, then run `/mcp` to sign in.

### Local MCP for a self-hosted editor

Start the local app, choose **Connect agents**, and enable access for the intended tab. For a trusted Codex project:

```sh
npm run mcp:setup
```

Reconnect MCP or open a new Codex session. Other MCP clients can launch `mcp/server.mjs` directly using its absolute path and a supported Node executable. Live agent access requires the local dev server.

See [MCP setup and tools](docs/MCP.md) for client configuration and examples. Floorcery is listed on Glama as a [local server](https://glama.ai/mcp/servers/kafk3d/floorcery) and a [hosted connector](https://glama.ai/mcp/connectors/io.github.kafk3d/floorcery), where you can browse its tools, check its quality score, and try it in the [MCP Inspector](https://glama.ai/mcp/inspector).

[![kafk3d/floorcery MCP server](https://glama.ai/mcp/servers/kafk3d/floorcery/badges/card.svg)](https://glama.ai/mcp/servers/kafk3d/floorcery)

The public app includes [agent instructions](https://app.floorcery.app/agents.md) and an [llms.txt index](https://app.floorcery.app/llms.txt). Live MCP edits require the local editor.

## Development

```sh
npm run format
npm run format:check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Oxfmt handles formatting and Tailwind class order. CI checks source conventions, translations, tests, and builds. See [contributing](CONTRIBUTING.md) and [architecture](docs/ARCHITECTURE.md).

Build a static app with `npm run build`. See [self-hosting](docs/SELF_HOSTING.md).

This repository contains the editor and the local MCP server, MIT licensed and free to use, change, and self-host. Accounts, cloud projects, and the remote MCP run as a separate hosted service, which is also free.

Floorcery is meant to stay free and to grow through contributions. The only paid option being considered is built-in AI features, priced just to cover the AI services they run on. Everything in this repository stays MIT licensed.

## Support

[![Support Floorcery on Ko-fi](https://anycrap.shop/kofi.gif)](https://ko-fi.com/kafk)

## Attribution

Floorcery is a fork of [ecy88214/FloorPlan-3D-OpenSource](https://github.com/ecy88214/FloorPlan-3D-OpenSource), originally inspired by [wy51ai/floorplan-3d](https://github.com/wy51ai/floorplan-3d). The original [MIT license](LICENSE) and copyright notice are preserved. Third-party assets retain their own licenses.

Catalog identities, asset rights and purchase estimates: [catalog and quote guide](docs/CATALOG.md).

The library includes **172 generic furniture variants**, including 22 textured CC0 models from Poly Haven, **278 real IKEA and Samsung products** listed by article number with their published sizes, **36 floor and wall finishes** and a paint palette. Search by dimensions through MCP, place kitchen and appliance modules with height/elevation defaults, and keep model references and finishes in the project. [Asset credits](public/catalog/ATTRIBUTION.md).

![Expanded library with textured models and scanned flooring](docs/assets/floorcery-library.png)
