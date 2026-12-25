# Floorcery development

- Keep TypeScript, Vue templates, errors, preset names, and test descriptions in English. Other languages belong only in dedicated translation, compatibility, or multilingual fixture data.
- Write strict TypeScript. Do not use `any` or type suppressions. Derive types from the zod schemas and share project shapes through `src/types`. Node runs the sources by stripping types, so use only erasable syntax (no `enum`, `namespace` or parameter properties) and import modules with their `.ts` extension. `npm run check:types` must pass.
- Do not add source comments. Record architecture and tradeoffs in documentation.
- Use inline Tailwind utilities for component styling, responsive variants for media behavior, and arbitrary values for unusual requirements. Do not add component CSS, style blocks, or `@apply`. Keep only theme tokens and document defaults in `src/styles/floorcery.css`.
- Use Lucide icons through `AppIcon`, and shared controls such as `ToolButton` for consistent interactions.
- Use the charcoal palette with the orange-red `accent` shared with the website for selection, focus and links, and `sage` only for positive states (synced, tips, approvals, new work). Keep gradients subtle and preserve the dotted plan canvas.
- Preserve upstream MIT attribution, project JSON compatibility, legacy browser storage keys, undo behavior, and current user work.
- Agent writes must use the validated command boundary and explicit browser session IDs. Never expose arbitrary evaluation or file access through the bridge.
- Run `npm run format`, `npm test`, and `npm run build`. Run `npm run test:e2e` for UI, persistence, or MCP changes. CI requires `npm run format:check`.
- Keep this public repository limited to the open-source editor, shared editor contracts, and local MCP. Hosted authentication, remote MCP services, infrastructure configuration, AI services, billing, and premium asset implementation belong in the separate private platform repository. Never commit production credentials or local environment files.
