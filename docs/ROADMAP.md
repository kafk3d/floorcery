# Renovation roadmap

Floorcery aims to take a homeowner from a plan to a priced, ordered renovation scope that contractors can quote against. Paid planners charge for takeoff, bills of materials and quotes; no open-source planner connects a design to a renovation scope and work plan. The suggestion engine and proposal inbox (see [architecture](ARCHITECTURE.md#suggestions-and-proposals)) are the foundation: each milestone below adds facts the engine can reason about and work the agent can propose.

## 1. Suggestions and proposals (shipped)

Room types, deterministic suggestions with one-click undoable fixes, dismissals stored with the project, and an approval inbox for agent proposals over MCP.

## 2. Renovation scope takeoff (shipped)

Opt-in estimate lines for wall and ceiling painting with paint litres, wet-room and backsplash tiling, skirting and wall demolition, priced per m², metre or pack with the existing currency and missing-price rules. The room inspector shows paintable, tiled and skirting quantities per room. See [catalog and quote contracts](CATALOG.md#quantities-and-prices).

Still open: door and window lines for architecture drawn with the legacy door tools.

## 3. Existing and proposed phases (shipped)

**Mark current plan as existing** in Plans / Versions stores the existing condition in the project. The editor compares later edits against it: the **Changes from existing** view layer shows removed walls and openings dashed red and new ones in sage, the estimate takes demolition from removed walls and prices new partitions with drywall sheet and stud counts, and Print offers demolition and new work sheets with dashed-removal and hatched-new conventions.

## 4. Work plan (shipped)

The **Work plan** studio tab turns the scope into ordered trade packages for one crew: demolition, new walls and drywall, services rough-in for wet rooms and kitchens, tiling, painting, flooring, skirting and furniture. Each package shows quantities, a rough duration from typical daily output, its rooms, cost from the estimate and a status; packages can be excluded. With a start date it schedules working weekdays and an estimated finish, and it lists the days each room is out of use. Agents read it with `get_work_plan` and update it with `updateWorkPlan`.

Still open: room-by-room sequencing to keep more rooms usable, multiple crews and drying times.

## 5. Services layer (shipped)

The **Electrical and plumbing** library group adds sockets, double sockets, switches, data outlets, wall lights, ceiling light points, extractor fans, water supply points and drains with mounting heights. They never collide with furniture, are priced per point as `services:<type>` estimate lines, count toward the work plan's services package, and print on their own **Electrical and plumbing plan** with a points schedule. Once a plan contains service points, suggestions flag beds without a socket near the head and kitchens with too few sockets for their counter length; windowless bathrooms are fixed by adding an extractor fan.

## 6. Contractor package (shipped)

**File → Contractor package** opens Studio → Estimate / Export, where one ZIP is downloaded that several contractors can price on the same basis:

- `quote-request.html`: a printable request for quotation with quoting instructions, a bill of quantities with blank price columns, room and services schedules, the provisional work plan, notes, a contractor details form and the drawings.
- `scope.csv`, `rooms.csv`, `work-plan.csv` and `services.csv`: the same schedules for spreadsheets.
- `drawings/`: the proposed plan and, when available, the demolition, new work and electrical and plumbing plans as SVG.
- An optional `project.floorcery.json` that contractors can open in Floorcery.

Prices, rates, suppliers, saved quotes and the site location are never included.

## 7. Service connections (shipped)

Studio → **Systems** records how the home's services are connected: electrical circuits with their breaker label, rating and RCD/RCBO, water branches and manifold ports, drainage, heating zones, data ports and ventilation, each with where it starts. A point joins a system from **Connected to** in its properties, where a new circuit or zone can be created inline; only compatible kinds are offered. Selecting a system rings its points on the plan, **View → Circuit labels** writes the label beside each point, and the electrical and plumbing sheet groups its points schedule by system and continues on further sheets instead of cutting it off. The contractor package lists each point's system. Agents read everything with `get_systems` and edit it with `addSystem`, `updateSystem`, `removeSystem` and `updateFurniture` `patch.system`. Dragging a wall now carries its wall-mounted points with it.

Still open: cable and pipe routes, load calculations and per-circuit consumer unit schedules.

## 8. Home record (shipped)

Notes and files attached to things in the plan, so Floorcery stays useful after the renovation: open it to find a replacement filter, or next year to plan the next job.

- **Notes & files** in Properties for any furniture item or service point, room or wall, and whole-home notes when nothing is selected. A note has a kind (model and serial, manual, warranty, finish, measurement, photo, issue, keep or salvage, maintenance), a source that shows how much to trust it (measured, document, installer, occupant, inferred), an optional date and status, and photos or PDFs.
- **Home record** panel with search and a kind filter; clicking a note shows its object on the plan. A small dot marks objects with notes in 2D, and amber marks open issues.
- Notes survive the removal of their object as detached notes, and edits are undoable.
- **File → Export home archive** writes a ZIP with the project, the files, a plain-language `README.md` and `notes.csv`; **Import home archive** (also in the plan switcher) opens it as a new plan.
- Agents search the record with `find_notes` and record facts with `addNote`, `updateNote` and `removeNote`, with honest provenance.

Still open: syncing files across devices (hosted), reminders for maintenance dates, and notes on legacy doors and windows drawn with the old door tools.

## 9. Replacement fit

Studio → **Replacement fit** compares measured width, height, depth and front clearance with the requirements in two installation guides. It calculates margins and flags missing inputs. Select a room to see its recorded power, water and drainage points, download the comparison, or save it as a planned note in the home record. Open the editor with `?fit=example` for the editable dishwasher example. The example uses fictional dimensions. Use an installer's site measurements and the actual installation guide when assessing equipment and delivery.

## 10. Quote comparison (shipped)

The step after the contractor package: two to four quotes come back, and the homeowner compares them line by line on the same basis.

- **Stable references.** Every bill line has a short code derived from what it is, such as `PT-WALL` for wall painting, `FL-WOOD` for a floor finish or `SV-SOCKET` for sockets, instead of its row number. A package issued again after the plan changes keeps the same codes, so a returned spreadsheet still maps. Each package also carries an ID such as `FC-261211-7K2Q`, its generation time and the plan revision, printed on the request and written at the end of `scope.csv`.
- **Getting quotes in.** Studio → **Quotes** imports a returned `scope.csv` even after a spreadsheet re-saved it: commas, semicolons or tabs, decimal commas, currency symbols, translated or reordered headers, extra columns, a byte order mark, unit prices without amounts, a line split over several rows, a total row and words such as "incl.", "excl." or "TBC". Rows that do not match by Ref are listed for the user to map to a line, an extra cost, a lump sum or the quoted total; rows from an older package are suggested by item name. A quote can also be typed in line by line, with lump sums and extra costs, or as one total only.
- **Comparing.** A comparison shows each contractor's amount and status per bill line, grouped by trade like the package: the lowest price in sage, prices far above or below the others, excluded, unclear and missing lines marked as gaps, lines whose quantity changed since the quote and lines no longer in the plan. Totals show the quote as quoted and a comparable total that removes lines no longer in the plan and, when switched on, adds the median of the other quotes for each gap, marked ≈ as an estimate. Quotes in another currency are shown but never converted or compared. Lines nobody priced, such as furniture the homeowner buys, are collected in their own collapsed group and left out of every total.
- **Questions to ask.** Each contractor gets plain questions generated from the gaps and differences (left-out lines, unclear prices, lump sums without a stated scope, prices far from the others, allowances, arithmetic that does not add up, plan changes since the quote, validity) and a ready message to copy.
- **Sharing.** Export the comparison as CSV or print it. The comparison never names a winner.
- **Agents** record quotes with `addBid`, `updateBid` and `removeBid` and read the comparison, gaps and suggested questions with `compare_bids`.

Still open: reading quotes from PDFs or photos, tracking a chosen contractor through to payments, and comparing quotes across currencies with a user-supplied rate.

## 11. Staircases (shipped)

Straight, L-shaped and U-shaped parametric staircases with a plan symbol, 3D model, comfort guidance, estimate lines, a stairs work package, contractor bill references, new-work printing and a steep-stairs suggestion. Levels link them: a staircase on one level leads to the level above, takes its rise from the level heights and opens the floor above it with railings. Spiral staircases, winders on L and U stairs, glass railings around openings, a warning for furniture over an opening and walking up and down stairs between levels in 3D. Still open: balustrade styles, custom opening shapes and headroom checks for partial openings.

## 13. Split view (shipped)

The plan and the 3D scene side by side with a draggable divider, live 3D updates while dragging on the plan, compact overlays, `Shift+T`, and `set_view({ mode: "split" })` for agents. Still open: two plan panes for two levels at once.

## 12. Levels (shipped)

Several storeys in one plan with a level switcher (PageUp and PageDown), the level below as a tracing underlay, linked staircases with floor openings, stacked levels in 3D, per-level printing and contractor drawings, and whole-house estimates, work plans and insights. Agents target levels with `levelId` and add them with `addLevel`.

## 14. Furniture library

- **Available**. Search and place over 750 dimensioned product references from IKEA, Samsung, MUJI, Article and Herman Miller. The library shows textured three-quarter previews for the bundled open models. **Settings → Furnished** shows those models from overhead on the plan, with shaded symbols for drawn furniture.
- **Available**. The furniture categories include 240 dimensioned planning options across 30 families. Use it to compare possible layouts before deciding on a specific product.
- **Next catalog batches**. Prioritize pieces people need to fit between walls or around each other: apartment-size sofas, beds with external frame dimensions, wardrobes with depth variants, compact desks and shallow entry storage. Add related sizes together, keep exact SKU and market, and verify each against the publisher's outer dimensions.
- **Next open asset batch**. Prioritize interchangeable sofa, bed and storage silhouettes before adding more decorative props. Require a clear reuse license, centered footprints and plan thumbnails alongside the 3D models. See the [catalog guide](CATALOG.md#furniture-illustrations).

## 15. Trace an existing plan

Start from an image or PDF in **New plan**, or open **File → Trace a floor plan** on the current level. Set the scale from one known distance, review the straight line detections and turn the lines you keep into editable walls in one undoable edit. You can also draw over the faded reference in 2D. The source stays in this browser.

Try this on scans, phone photos and clean PDFs from real projects. Measure how long it takes to get the first usable room and which detected lines people remove. Use those results to decide whether to prioritize joining corners, differentiating symbols and walls, or correcting photo perspective.

## 16. Opening clearance

Select a dishwasher or fridge and enter its required front clearance in Properties. On a base cabinet with drawer fronts, enter the measured drawer extension. For a side-hung window, set the hinge and sash width. The swing opens toward the room when one side is clear from the plan, with an explicit side setting for ambiguous layouts. The 2D plan shows intersections with walls, furniture and the modeled sink tap at the drawn sill height. Suggestions and the AI clients use the same check. Front zones are rectangular. The sash preview covers a 90° turn from the room face.

## 17. Read-only walkthroughs

The renderer can open a supplied snapshot in a read-only session with 2D navigation, floor switching and the 3D walkthrough. It keeps the snapshot separate from the editor's saved plans and exposes only view controls. Hosted sharing adds an owner preview and a revocable link to a saved cloud revision.

## 18. Dated wall photos

Select a wall and choose **Pin a wall photo** under Notes & files. Pick the face, enter the capture date and source, and attach photos. If you measured a reference point, enter its distance from the marked wall start and its height above the floor. Home record finds these photos by room, wall, description and file name. The plan retains the original geometry with the evidence and flags changes. The home archive carries the files, wall face and measurements. AI clients can read the record and attachment metadata.

## Next experiments

1. **Check whether things can actually open.** Try the appliance, drawer and window checks on real kitchens. Use measured drawer heights, tap dimensions and hinge offsets from those projects to refine the checks.
2. **Test a real walkthrough handoff.** Send a saved snapshot to a partner or contractor. See whether they can find the right floor and review the layout on a phone.
3. **Try a real pre-drywall handover.** Have a homeowner and installer document both faces of a wall. Check that they can retrieve the right photo and interpret its measured reference after closing the wall.
4. **Track changes against an accepted quote.** Tie a change to the original scope reference, its reason, the price and date impact, and the homeowner’s approval. Step through real change orders before designing paid or invoiced states.
5. **Find the evidence behind the answer.** Attach a manual to a fitted appliance, confirm its model, and save a relevant excerpt with the page number. Let local MCP and the hosted assistant cite that excerpt by note ID and open its source in the editor. Keep the excerpt in the portable home record and preserve uncertainty when sources disagree.
6. **Finish a replacement job on the plan.** Reopen a proposed fit check, show what the installer still needs to verify, then record the model and connections actually installed. Test the handoff on five real replacements. Track whether the comparison changes a decision and whether anyone returns to record the installation.
7. **Record evidence for each connection.** Start with a ventilation unit that has both a circuit and an air connection. Store the source and date for each relationship and preserve single-connection projects on import. Return the same connection details to the editor and MCP.
8. **Work without a connection.** Cache the editor with a service worker so a saved plan opens and reloads offline, while hosted sign-in, sync and API routes stay network-only.

## Out of scope here

Permit and construction documents, roof framing and structural design belong in CAD and BIM tools. Floorcery plans layouts, quantities and renovation scope for homeowners and the people they hire, and its suggestions are planning guidance, not code review. Phone LiDAR capture needs native apps. Live retailer prices need a supplier feed and rights review; the offer contract in [the catalog guide](CATALOG.md) is ready for it. Hosted language models that watch projects and draft proposals belong in the private platform and use the `getEditorHost` contract.
