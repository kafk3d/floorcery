# Self-hosting

Use the Node version in `.nvmrc`, then run `npm ci` and `npm run build`. Serve the generated `dist/` directory with a static web server. Keep the `/assets/`, `/agents/`, `/agents.md`, `/docs/mcp.md`, `/llms.txt`, and `/llms-full.txt` paths available. The short file comes from `public/llms.txt`. The build assembles the full file from the agent guide and MCP reference.

The local MCP server requires a running development editor and an explicitly enabled browser tab. See [MCP setup](MCP.md).

This repository contains the open-source editor and local MCP only. Hosted account services, remote MCP, AI integrations, deployment configuration, and production credentials are maintained separately.
