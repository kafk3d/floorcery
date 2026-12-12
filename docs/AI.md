# AI and agents

Floorcery contains no language-model code, provider SDKs or API keys. AI works through two open contracts that any host or agent can use, so a self-hosted editor gets the same capabilities as the hosted app without depending on it.

## What the open editor provides

- **Suggestions.** The deterministic engine in `src/insights/` finds layout, access, kitchen, bathroom and estimate issues and attaches validated fixes. It runs in the browser, works offline and costs nothing. See [architecture](ARCHITECTURE.md#suggestions-and-proposals).
- **Proposals.** Agents queue changes with `propose_batch`. Each batch is validated by the same command engine as manual edits, waits in the Suggestions panel, and changes nothing until the user approves it. Approval is one undo step.
- **Live MCP.** `get_project`, `get_insights`, `search_catalog`, `propose_batch` and the other tools in [MCP](MCP.md) give an agent everything it needs to review and improve a plan. The `review_my_plan` prompt packages the recommended workflow.

## Bring your own model

Use any MCP client with the local server: Claude Code, Codex, Cursor, VS Code, or a client that runs local models. The model choice, keys and costs stay with that client. Floorcery only sees validated tool calls, and changes the user did not ask for arrive as proposals.

## Plan and home record workflows

- For questions about the home today, query `find_notes` in current mode and read `get_systems` for recorded connections. Cite the source and date of relevant notes and surface unresolved facts.
- When comparing appliances, call `check_replacement_fit` with the available space and the installation requirements. The editor, local MCP, and hosted platform use the same calculation. Save a comparison as a planned note through the validated note operations.
- Renovation estimates and trade sequencing are available through `get_estimate` and `get_work_plan`. Changes to the plan, notes, or systems go through validated batches. Review unsolicited changes as proposals.

When adding another planning workflow, check which calculations an assistant can read, which inputs the homeowner needs to confirm, and how an edit can be reviewed and undone. Prefer a shared calculation used by the interface and the agent.

## Hosts

Trusted application code reaches the same contracts through `getEditorHost()`: `getInsights`, `proposeBatch(input, { author, review })`, `reviewProposal` and `withdrawProposal`. A `review(decision)` handler lets a host apply or reject a proposal outside the browser, for example in a server transaction, instead of committing it locally. The `author` label is set only by host code; MCP agents cannot set it or approve proposals. A host may replace `src/components/InsightsAssistant.vue`, the slot at the top of the Suggestions panel, with its own assistant interface at build time. In this repository the slot only points users to the agent guide.

The hosted service at floorcery.app keeps its assistant, model configuration, quotas and credentials in its private platform and uses only these public contracts. Nothing in this repository calls a model provider.
