# Accessibility

Floorcery should be usable by everyone planning a home, including people who use a keyboard, a screen reader, magnification, high contrast or voice control. We aim for [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA in the interface around the plan. Floorcery has not had an independent audit, so we do not claim conformance.

This statement covers the open-source editor in this repository and the hosted app at [app.floorcery.app](https://app.floorcery.app). It was last reviewed in December 2026.

## What works today

- **Keyboard.** The toolbar, menus, panels, dialogs and library can be reached and used with the keyboard. A visible focus ring appears for keyboard focus, including in Windows high contrast. Dialogs keep focus inside and close with Escape.
- **Editing the plan without a pointer.** Press Enter or Space on a library item to place it. A selected object moves with the arrow keys (10 mm, or 100 mm with Shift), rotates with R and is deleted with Delete. Its size and rotation can be typed in the properties panel. Ctrl or Cmd+Z undoes any change. Other shortcuts: F fits the plan, + and − zoom, Page Up and Page Down change level, T switches between 2D and 3D, and Shift+T opens the split view.
- **The plan as text.** Room facts list every wall face of a room with its facing, length, openings and net area. Suggestions, the estimate, the work plan and the home record are lists, not pictures. Every object has a readable ID such as `sofa-otter`.
- **Working through an AI agent.** Through the [MCP server](docs/MCP.md), an AI client you already use can read rooms, walls and measurements and make validated edits as text. Each change can be undone.
- **3D.** You can walk through the model with the arrow keys or W, A, S and D. E opens doors and uses lamps and light switches, L turns all lights on or off, and + and − change how much you see in the dark. Camera transitions are skipped when your system asks for reduced motion.
- **Languages and devices.** The interface is available in 20 languages, with right-to-left layouts for Arabic and Persian. It works on desktop, tablet and phone, with controls at least 40 px square on touch screens.

## Known limitations

- Drawing walls, rooms and floor outlines, tracing an imported plan, and selecting an object on the plan need a pointer: a mouse, pen, touch or a voice control grid.
- Screen readers do not get a description of the 2D plan or the 3D view object by object. Use room facts, the lists in the side panels, or an agent to read the plan.
- The 3D view and the sunlight study are visual only.
- We have not yet tested systematically with screen readers or checked colour contrast throughout. Automated tests do not yet include accessibility checks.

We plan to work on these in this order: keyboard selection and drawing on the plan, a text outline of the plan for screen readers, and automated accessibility checks in CI.

## Supported environments

Floorcery targets current versions of Chrome, Edge, Firefox and Safari on desktop, and Safari and Chrome on phones and tablets. The 3D view needs WebGL. Automated browser tests run in Chromium.

## Report a barrier

[Open an accessibility issue](https://github.com/kafk3d/floorcery/issues/new?template=accessibility.yml), or email [studio@floorcery.app](mailto:studio@floorcery.app) if you would rather not post publicly. You do not need to know the cause or the guideline involved. Tell us what you were trying to do, the browser and assistive technology you use, and where you got stuck. We reply within 7 days.

Contributions that improve accessibility are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).
