# Window and furniture patch review

The upstream-targeted `floorplan-windows-v06.patch` was adapted to Floorcery's current renderers, inline Tailwind controls, translation catalogs, and validated MCP boundary. The original patch file remains unchanged.

## Included

- Window sill/opening heights, section counts, and sill-board projection, thickness, and side extensions. Legacy defaults retain the previous appearance.
- Masonry below and above standard windows located in gaps between wall segments.
- Project-aware wall, ceiling, and light heights, preserving the legacy 2.8 m fallback.
- Supported furniture heights, counter fixtures and upper cabinets, shower enclosures, range hoods, and integrated refrigerators.
- Radiators, access panels, and horizontal or vertical pipe groups.
- Matching furniture options in the local MCP tools, with discoverable property limits.

## Corrections during integration

The original patch had no final newline, targeted pre-formatting source, and introduced untranslated labels. It also accepted furniture heights that could create inverted geometry, permitted zero-thickness sill boards at floor level, and could infer infill from only one adjacent jamb. These cases are now constrained and covered by tests. Short jamb stubs still support real gap windows.

Changing a sill preserves the opening height rather than implicitly changing both dimensions. Variable-height cabinets and refrigerators reposition their fronts and handles. Countertop fixtures are omitted in both plan styles when disabled. Pipe radii remain positive for narrow, multi-pipe groups. Existing angled-wall windows use the configured section count and sill board.

## Verification limits

The supplied notes include measurements for a particular interior: 1000 mm entry, 880 mm bathroom passage, 540 mm bed clearance, 1120 mm kitchen passage, and 300 mm in front of a radiator. The patch contains code and tests, not that saved project. Those dimensions and the stated clear door swing cannot be certified from the patch alone. They must be measured from the actual project. The editor's diagnostics remain advisory, rather than a construction or regulatory certification.
