# AI and agents

Floorcery contains no language-model code, provider SDKs or API keys. AI works through open contracts that any host or agent can use, so a self-hosted editor gets the same capabilities as the hosted app without depending on it.

## What the open editor provides

- **Suggestions.** The deterministic engine in `src/insights/` finds layout, access, kitchen, bathroom and estimate issues and attaches validated fixes. It runs in the browser, works offline and costs nothing. See [architecture](ARCHITECTURE.md#suggestions-and-proposals).
- **Proposals.** Agents queue changes with `propose_batch`. Each batch is validated by the same command engine as manual edits, waits in the Suggestions panel, and changes nothing until the user approves it. Approval is one undo step.
- **Live MCP.** `get_project`, `get_insights`, `search_catalog`, `propose_batch` and the other tools in [MCP](MCP.md) give an agent everything it needs to review and improve a plan. The `review_my_plan` prompt packages the recommended workflow.
- **Photo render input.** `prepare_render` and `getEditorHost().prepareRender` frame a room at eye level and return a clean reference image of the 3D model with a structured brief of what the camera sees. The editor stops there: prompts, styles and the image model belong to the host or the agent. See [photo render capture](#photo-render-capture).

## Bring your own model

Use any MCP client with the local server: Claude Code, Codex, Cursor, VS Code, or a client that runs local models. The model choice, keys and costs stay with that client. Floorcery only sees validated tool calls, and changes the user did not ask for arrive as proposals.

## Plan and home record workflows

- For questions about the home today, query `find_notes` in current mode and read `get_systems` for recorded connections. Cite the source and date of relevant notes and surface unresolved facts.
- When comparing appliances, call `check_replacement_fit` with the available space and the installation requirements. The editor, local MCP, and hosted platform use the same calculation. Save a comparison as a planned note through the validated note operations.
- Renovation estimates and trade sequencing are available through `get_estimate` and `get_work_plan`. Changes to the plan, notes, or systems go through validated batches. Review unsolicited changes as proposals.

When adding another planning workflow, check which calculations an assistant can read, which inputs the homeowner needs to confirm, and how an edit can be reviewed and undone. Prefer a shared calculation used by the interface and the agent.

## Photo render capture

A photo render turns a view of the 3D model into a realistic picture with an image model that accepts a reference image. The open editor only prepares the input that depends on the plan; it contains no prompts, styles or model calls.

1. **Framing.** `src/render/renderCamera.js` ranks viewpoints for a room the way an interior photographer would: from a convex corner or just inside a doorway, at 1.35 m with a level camera so verticals stay straight, with standing room clear of furniture. Views are scored on how far they see, how much of the room and its windows they show and whether the room's largest piece is in frame, and they lose points for furniture or a closed door filling the foreground. The lens widens from 70° to 96° horizontally as rooms get narrower.
2. **Reference image.** The scene renders that camera offscreen with ceilings and skirting shown, helpers, labels and edge lines hidden, doors closed and a neutral fill so finishes keep their colour. It returns a 1024 × 768 preview and a 512 × 384 PNG reference. The user's 3D view, cut height and door states are restored in the same frame.
3. **Brief.** `src/render/renderBrief.js` describes what the camera sees: the room type and size, ceiling height, floor product and laying pattern, paint names with hex codes, the furniture whose bounds the camera can see past the walls (name, brand, series, colour and size) and the camera height and field of view.

`getEditorHost().prepareRender(input)` takes `{ levelId?, roomId?, camera: 'auto' | 'current' | 'custom', angle, view? }` (validated by `renderRequestSchema`; `view` is required for `custom` and rejected otherwise) and resolves to `{ request, angles, view, reference, preview, brief }`, where `reference` and `preview` hold `dataUrl`, `width` and `height`. `view` is `{ x, y, yawDeg, pitchDeg, eyeMm, hfovDeg }` in plan millimetres and degrees for every camera, so a caller can take any shot and adjust it. Yaw 0 looks along +x and increases clockwise on the plan. Custom views ignore `roomId`; the room is the one the camera stands in, or the one it looks at when it stands outside every room.

Visibility is measured, not guessed: after the colour pass, the scene draws an object-ID pass of the same camera at 256 × 192 (each furniture group in its own flat colour, walls and other solids black, glass and transparent helpers not blocking). An object is listed when it covers at least 0.3% of the frame, or 0.1% if it is under 0.5 m² and not cut by the frame edge. Each listed object gets its share of the frame, its box, `partial: true` when the frame cuts it, and its colour sampled from the preview under its mask; the plan colour names it, and a hue clash with the sample is only flagged (`colorCheck`). The brief groups identical objects (`count`, `label` such as `4 Dining Chairs`), gives a frame position in words (`left | centre | right` and `foreground | middle | background`), and drops sizes in metres from `text`; `sizeMm` keeps height. Only the ceiling-height cut is raised when needed, so a capture does not rebuild the scene when the walls already reach the ceiling. Captures run one at a time. A host that renders pictures sets `hostActions.render` (`src/stores/hostActions.js`) to a function; while it is set, the 3D toolbar shows **Photo render**, which calls it. The open-source editor leaves it empty, so the button does not appear. Local agents use the same capture through `prepare_render` and write their own prompt from the brief.

## Hosts

Trusted application code reaches the same contracts through `getEditorHost()`: `getInsights`, `proposeBatch(input, { author, review })`, `reviewProposal` and `withdrawProposal`. A `review(decision)` handler lets a host apply or reject a proposal outside the browser, for example in a server transaction, instead of committing it locally. The `author` label is set only by host code; MCP agents cannot set it or approve proposals. A host may replace `src/components/InsightsAssistant.vue`, the slot at the top of the Suggestions panel, with its own assistant interface at build time. In this repository the slot only points users to the agent guide.

The hosted service at floorcery.app keeps its assistant, model configuration, quotas and credentials in its private platform and uses only these public contracts. Nothing in this repository calls a model provider.
