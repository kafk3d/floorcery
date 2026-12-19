# Contributing to Floorcery

Report bugs, accessibility barriers and ideas through the [issue forms](https://github.com/kafk3d/floorcery/issues/new/choose), and security problems privately as described in [SECURITY.md](SECURITY.md). For a larger change, open an issue first so we can agree on the approach. Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

Use the Node version in `.nvmrc`, install with `npm ci`, and run `npm run dev`.

Keep application source in English. Put translations and backward-compatibility text in dedicated data files. Preserve existing project formats, saved designs, and upstream attribution. Keep source free of comments; explain architecture and tradeoffs in `docs/` and pull requests.

Style components with inline Tailwind utilities. Use responsive variants and arbitrary values where needed. Keep only theme tokens and document defaults in the global stylesheet. Use Lucide icons through `AppIcon`, and extend shared controls before duplicating them.

Give every control an accessible name, keep it usable by keyboard, and offer a typed or listed alternative to anything that needs dragging on the plan. See [ACCESSIBILITY.md](ACCESSIBILITY.md) for current limitations.

Use Oxfmt for formatting and Tailwind class order:

```sh
npm run format
npm run format:check
```

Before submitting changes, run `npm test` and `npm run build`. For editor or agent changes, also run `npm run test:e2e` after installing Chromium with `npx playwright install chromium`.

Keep `.floorcery/`, private designs, credentials, local editor configuration, and test output out of commits. Agent access must remain explicit per tab and local to the user's machine.
