# Catalog and quote foundation

Floorcery distinguishes generic planning objects from manufacturer products. The bundled procedural library and CC0 study models are generic; its names and dimensions do not certify a branded SKU. No manufacturer meshes, retailer feeds, licensed color systems or invented market prices are bundled.

## Library rendering

The editor builds category shells and a text index from `LIB`. Only open categories create cards, in pages of 48. A shared IntersectionObserver watches each unfinished grid's sentinel with a 400 px root margin and the viewport as its root, so observation follows the content when it moves into a collapsed-panel flyout. Rebuilds disconnect the old observer and retain category open states. Preview fitting receives only the new page's fragment; placement, dragging and 3D preview use delegated listeners on `#lib`.

`CollapsiblePanel` dispatches the bubbling `floorplan:panel-section-activated` event on the active section after opening it. The library fills the section synchronously so flyout keyboard navigation can focus its first card before the native details toggle event arrives.

`FurnitureLibrary` sends `floorplan:library-search` on window with `detail.query`, optional `maxWidth`/`maxDepth` in millimeters, and a `brand` or generic `identity` filter. The compact source selector derives its brands from `LIB`. The Fits within button reveals two independent maximum-length inputs; closing it keeps the limits active and highlights the button. The existing units preference controls area only, so these length inputs use mm throughout the interface.

The pure `src/services/librarySearch.ts` module supplies both library filtering and MCP `searchCatalog`. It searches names, types, categories, tags, translated library labels and product brand, series and article numbers, including digits-only and space/hyphen-separated numeric queries. Fit accepts either width/depth orientation, including when only one limit is supplied. Height remains vertical and requires a specified item height. Search and filters combine, update each category's count and hide empty categories. Text search alone opens the matching categories. Changing a room, source or fit filter closes the categories so each can be opened manually. Results use the same paging as unfiltered categories. Clearing all criteria discards filtered cards and restores the preceding open states. `floorplan:library-search-result` supplies the normalized query, an `active` flag and the unique catalog match count for the empty-result status. `floorplan:catalog-change` still fires once after each library rebuild, including model-manager and render-style changes.

Favorites and Recent appear before the normal categories only when they contain known stable catalog IDs. They use the same accordions, 48-card paging, delegated placement and preview controls, and collapsed-panel flyouts; their rail icons are a star and clock. Favorite buttons are native keyboard-accessible toggles with `aria-pressed`, visible on hover/focus or while selected. Personal groups do not inflate catalog result counts. The browser stores favorites under `floorplan:library-favorites:v1` and the twelve most recently placed unique IDs under `floorplan:library-recent:v1`, newest first. Click, Enter/Space placement and successful drag-drop update Recent. Invalid storage data and unknown IDs are ignored; unavailable storage leaves the controls usable in memory. These preferences stay outside project JSON, revisions and undo history.

### Search benchmark gate

Run `npm run benchmark:catalog` after selecting the repository's Node version. The script constructs 50,000 explicitly synthetic variants in memory and writes no assets or catalog data. It measures the same search function used by the library and the schema-validated MCP catalog path. Library entries precompute lowercase haystacks when building category shells; MCP caches equivalent indexes in a WeakMap keyed by catalog record, preserving original result objects and avoiding repeat string construction.

The fixed eight-query set covers an empty query, sofa text, series plus brand, a separated article number, rotation-aware fit, text plus generic identity plus fit, no matches, and brand plus width/depth/height. Each path receives three warmup rounds and thirty measured rounds (240 timing samples). The script prints p50/p95 and returns a failing exit status if either p95 exceeds 500 ms. These are computation timings, excluding browser card rendering and 3D loading.

Measured December 7, 2026 on an Apple M1, Darwin 24.5.0 arm64, Node v24.23.0: synthetic construction and library indexing took 80.15 ms.

| Path        | First search | p50      | p95      | Gate   |
| ----------- | ------------ | -------- | -------- | ------ |
| Library     | 3.30 ms      | 5.88 ms  | 7.76 ms  | Passed |
| MCP catalog | 52.23 ms     | 17.70 ms | 21.97 ms | Passed |

## Identity and provenance

Every built-in variant has an explicit, permanent `floorcery:variant:*` ID. It is stored with its version and representation ID on new furniture placements. IDs never depend on display names or current category order. Old `builtin:*` IDs and the former name-based asset IDs resolve as aliases. Existing projects without catalog references remain editable and can receive manual prices.

`get_catalog_item` returns a variant, its aliases, representation, fidelity and rights record. Built-in procedural assets retain the upstream MIT attribution. Future imports must carry their own rights records; they do not inherit MIT from the application.

A rights record identifies the source, rights holder, license, attribution, territories, expiry and separate permissions for redistribution, hosted display, MCP use, exports, modification and caching. `canUseAsset` denies missing, malformed, expired or out-of-territory permissions. This is a technical policy record, not proof that a supplier granted those rights.

## Flooring products

`src/data/flooringProducts.json` lists flooring collections with the brand, collection, category, markets, plank length, width and thickness, wear class and edge when the maker publishes them, pack coverage and boards per pack, and the source pages the facts come from, with the date they were read. Each decor has its name, article code where published, its own page and an approximate tone chosen from the name; tones are not colour-managed product colours and the editor says so. No manufacturer images are copied. `src/catalog/flooring.ts` turns every decor into a material whose key starts with `flooring:`, so rooms, validation, estimates and both renderers use it like any other material, and `src/materials/plankLayout.ts` draws boards to scale in third, half or random offset at any angle for the plan and the 3D texture. Pack coverage is checked against the plank size and boards per pack in the tests. Add collections only from a manufacturer or retailer page that states the dimensions and pack contents.

## Quantities and prices

`createProjectQuote` is the pure quantity and quote engine used by the editor and MCP. It aggregates counted room polygons by flooring material, applies the project waste percentage, then rounds up whole packs. Twenty square meters with 8% waste and 2.2 square meters per pack requires ten packs. Different flooring materials are never pooled. Room-only estimates round packs independently and must not be added to reproduce the project purchase total.

Furniture lines include modeled doors and windows.

Renovation lines are opt-in through `estimateSettings.renovation` (or `renovation: true` on a read). `src/estimates/renovationScope.ts` derives per-room quantities from room polygons, the project ceiling height and openings: an opening counts for a room when its centre lies in the room or within half the wall thickness of its boundary, so a door counts for both rooms it connects. Wall area is perimeter times ceiling height minus the doors and windows below the ceiling. Rooms typed `bathroom` or `toilet` are tiled to `wetWallTileHeight` (default 2100 mm), and counters and base cabinets add a 600 mm backsplash; the remaining wall area is painted. Ceiling paint equals floor area, skirting is perimeter minus door widths, and demolition is the length, height and thickness of `demolished` walls. Rows are `renovation:wall-paint`, `renovation:ceiling-paint`, `renovation:wall-tiles` (m², with waste), `renovation:skirting` (metres, with waste) and `renovation:demolition` (m²); zero rows are omitted. Paint rows report litres from `paintCoats` (default 2) and `paintCoverageM2PerLiter` (default 10) via `paintLiters`. Rates use the row id as `targetId` and `m2`, `m` or `pack` units, so a per-m² rate can include labour. The quote adds a `renovation` object with per-room quantities and switches its `scope` to `modeled-products-flooring-and-renovation`. Quantities are planning estimates from the drawn plan, not a surveyed bill of quantities. Service points (sockets, switches, lights, fans, water and drain points) are grouped into one line per type and option set with the point count as quantity, priced per item; they never appear as individual furniture lines. The row ID is `services:<type>` for the default variant and adds the non-default options otherwise, such as `services:socket:2-gang`, `services:socket:uk:brass` or `services:drain:wall:d50`. A rate on the exact row ID wins; otherwise a rate on `services:<type>` prices every option set of that type, and rates on the former variant rows (such as `services:socket-double`) still apply. Rows carry `labelKey` and `labelParts` so `quoteRowName` shows translated labels like "Socket · 2-gang · Brass". The services catalog has variants 00318–00334: socket, double and triple socket, socket with USB, light, two-way and dimmer switches, data and TV outlet, wall light, ceiling light point, recessed downlight, pendant light point, extractor fan, cold and hot water points, floor drain and wall waste outlet; their `defaults` set the matching service properties.

When the project has an existing condition (`baseline`), demolition comes from walls removed since it was captured, and new walls add `renovation:partitions` (m², Construction) with drywall sheets of 1.2 × 2.4 m on both faces and studs at 600 mm centres. Electrical, plumbing and labour hours are not modelled yet.

Project `estimateSettings` contains an explicit ISO currency, optional country-code market, waste, contingency and manually entered rates. Interface language changes formatting only. Money is stored in integer minor units with currency-specific precision, including JPY and KWD. The exponent table is pinned to [SIX ISO 4217 list one](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml), published September 17, 2026; browser CLDR defaults cannot change stored money. Decimal price entry accepts the interface locale’s decimal separator without treating grouping separators as price digits. There is no exchange-rate conversion. Prices with a different currency remain unpriced. Old user-entered `estimatePrice` fields retain their original TWD interpretation. Projects with those prices and no explicit estimate settings initially use TWD.

Manual rates target a quote row (`floor:wood`, `furniture:<id>`) or canonical catalog ID. A rate is per item, square meter or pack; pack rates require coverage. A blank manual price removes the row-specific rate. Zero is a valid explicit price. Manual sources may include an observation date and reference URL. An `owned` furniture flag records a zero purchase requirement in the quote; it does not imply a market price.

The engine also defines a future supplier-offer contract. Offers require matching country, currency, exact catalog version, unchanged manufacturer dimensions/color, in-stock availability, current observation/expiry and approved rights for both display and MCP. Generic objects cannot acquire verified manufacturer prices. No supplier offer ingestion or live retailer pricing is enabled in this release.

`totals.knownSubtotalMinor` includes priced and owned lines only. `totalMinor` is null while any line is unpriced. `knownTotalMinor` adds contingency to the known subtotal; it remains a partial amount. Coverage counts and reason codes explain missing prices. Tax is retained as supplied by an offer; delivery, labor, tax adjustments and unmodeled work are excluded. This is a modeled purchase scope, not a renovation bid.

CSV exports retain status, source, reference, observation date and missing-price reason. Formula-like text cells are escaped. JSON project exports include settings and saved quote snapshots.

## Commands and snapshots

Read `get_project_schema` before writing. The two batch operations are:

```json
{
  "requestId": "quote-settings-1",
  "expectedRevision": 12,
  "operations": [
    {
      "type": "setEstimateSettings",
      "settings": {
        "currency": "EUR",
        "market": "DE",
        "floorWasteRate": 0.08,
        "contingencyRate": 0.1,
        "rates": [
          {
            "targetId": "floor:wood",
            "money": { "amountMinor": 3999, "currency": "EUR" },
            "unit": "pack",
            "coveragePerPack": 2.2,
            "source": { "kind": "manual", "label": "User-entered pack price" }
          }
        ]
      }
    },
    { "type": "saveQuote", "id": "quote:option-a", "label": "Option A" }
  ]
}
```

Settings replace the previous settings object and require an explicit rates array; read and merge existing rates to preserve them. Calculation overflow rejects a project write before committing. At most one quote can be saved per batch. It captures the final batch state, timestamp, command base revision and request ID, settings, quantities, sources and totals. Saved quotes are not recomputed after edits. Their `projectRevision` is null because they describe the final proposed batch state; the enclosing `baseRevision` and `requestId` identify the command, whose response supplies the actual committed revision. Local store revisions can advance more than once during a command, so the engine never guesses a resulting revision. The project keeps the latest ten snapshots within its existing 5 MB limit. Snapshot writes use normal revision checks, idempotency, validation and undo. Historical quote contents imported in project JSON are user-provided records, not signed supplier quotations.

`get_estimate` is read-only and accepts optional currency, market, waste and contingency overrides. Overrides do not persist or perform currency conversion. Comparisons recalculate both designs with the current currency, market, waste and contingency. Rates are pooled, with current-design prices winning for shared targets; monetary deltas remain unknown if either design is incompletely priced.

## Contractor quotes

The quote engine prices what the homeowner buys; contractor quotes are recorded separately in `project.bids` and never feed `estimateSettings.rates` or the known subtotal. They follow the same money rules: integer minor units with the currency's exponent from the pinned ISO 4217 table, an explicit currency per quote, and no conversion. A comparison uses one currency; quotes in another one are listed and left out of the statistics and comparable totals. Amounts read from returned spreadsheets keep their exact decimal digits and round half up only beyond the currency's precision, so "4.364,70 €" is 436470 cents and "1500" yen is 1500. Medians of an even number of prices round to the nearest minor unit. Bill lines are referenced by stable codes derived from the quote row (see [architecture](ARCHITECTURE.md#contractor-package)), so prices returned against an earlier package still match. See [Quote comparison](ARCHITECTURE.md#quote-comparison) for the model, the import and the comparison math.

## Expansion sequence

1. **Open generic coverage.** Expand appliances, kitchen modules, storage, plumbing and electrical fixtures with tested dimensions, adjustable generic finishes, plan symbols and installation/operating clearances. Keep physical footprint and clearance volumes separate. Add paint surface calculations with opening deductions, coats, coverage and purchase sizes.
2. **Approved PBR materials.** Start with CC0 sources such as [Poly Haven](https://polyhaven.com/license) and [ambientCG](https://docs.ambientcg.com/license/). Store source/version, physical repeat size, color space and maps. Separate floor construction type from surface appearance, orientation and tint. Selectable colors are not a claim of licensed RAL/Pantone equivalence.
3. **Manufacturer pilots.** Seek explicit agreements with IKEA, JYSK and appliance manufacturers/distributors for catalog facts, images, meshes, display, caching, exports and agent use. Start with a manageable set of exact regional variants across beds, storage, seating, refrigerators, freezers, washers, dryers, ovens and dishwashers. Generic approximations must be labeled as such. Product families, exact variants, digital representations and regional seller offers remain separate records.
4. **Asset pipeline.** Validate glTF, units, bounding boxes, pivot, footprint and height; reject external resource URLs; check attribution and rights; generate thumbnails, 2D footprints and optimized GLB with mesh compression, KTX2 textures and levels of detail. Load lazily under measured device budgets. A browser import is not automatic permission to distribute it through a public catalog.
5. **Worldwide offers.** Discover worldwide from the start, but verify offers per country/currency/seller/SKU. Integrate approved affiliate or supplier feeds with freshness policies, stock, tax basis, pack size and source links. Unsupported regions show quantities and unknown prices. Never substitute a foreign offer or static currency conversion for local availability. Resolve region and budget before agents choose purchasable items.
6. **Agent workflows.** Add structured filters for dimensions, installation clearances, style, materials, budget and regional stock; exact-variant substitution; material application; purchase lists; and quote comparisons using a fixed offer snapshot. Keep all modifications behind the shared validated command boundary. Agents cannot manufacture provenance or rights by supplying arbitrary URLs.

The public repository owns open catalog contracts, generic assets, the quantity engine and local MCP. Licensed manifests/assets, supplier adapters, credentials, entitlements and paid services belong in the private platform repository and controlled object storage. Do not mix restricted assets into public Git history.

## Sourcing boundaries

[CC0](https://creativecommons.org/publicdomain/zero/1.0/legalcode.en) does not clear unrelated trademarks, patents or third-party rights. [IKEA's website terms](https://www.ikea.com/us/en/customer-service/terms-conditions/) do not grant general commercial model redistribution. [BIMobject's EULA](https://business.bimobject.com/terms-of-service-eula) and [Fab's license](https://www.fab.com/eula) distinguish project use from a competing or redistributable asset library. [RAL](https://www.ral-farben.de/en/licensing) offers explicit software licensing. A self-made exact replica can still raise design-right questions; see [EUIPO](https://www.euipo.europa.eu/en/help-centre/design/faq-basic-questions).

[Icecat's license](https://iceclog.com/open-content-license/) includes AI-related restrictions, while its [official Claude MCP integration](https://iceclog.com/how-to-connect-claude-to-icecat-mcp/) supports specific agent use. Our aggregation, caching, redistribution and MCP use need contractual clarification rather than an assumption that all use is either permitted or prohibited. Feed access and media rights must be reviewed separately. Brand/retailer permission and legal review remain prerequisites for those integrations.

## Expanded starter library

The open catalog now has 172 placeable generic furniture variants: 66 original variants, 40 expansion presets, 22 textured CC0 models, 15 music and leisure presets and 29 everyday presets. Architecture tools remain separate. New presets cover kitchen base/drawer/upper/pantry modules, induction hobs, extractors, ovens, microwaves, upright and chest freezers, compact laundry appliances, washer/dryer towers, open shelving, consoles, ottomans and walk-in shower elements. These are adjustable planning presets with explicit height/elevation; their dimensions are not verified manufacturer specifications.

The Studio collection contains a wooden table, painted chair, two-seat sofa and steel-frame shelving from Poly Haven. Each model retains its contributing artist, source, CC0 rights, original geometry dimensions and hashes. They are community digital assets, not branded products or purchasable SKUs. The four self-contained GLBs total about 5 MB, use 1K textures and stay below 10,000 source triangles each. They load only when needed in 3D or preview; repeated placements reuse cached source geometry and textures. Instance material changes preserve the cache, and removing instances releases their materials. Model loading is restricted to the approved built-in manifest; projects cannot supply arbitrary model URLs.

There are 37 floor finishes, including the original 22 choices: oak treatments, bamboo, slate, sandstone, terracotta, porcelain, concrete, microcement, carpet colors and two scanned CC0 PBR surfaces. New finishes have actual 2D patterns and 3D rendering rather than falling back to an unrelated tile. Scanned surfaces retain separate sRGB color, linear OpenGL normal and packed roughness maps. Visual repeat size is an application setting; it is not a supplier's product measurement or pack coverage.

Twelve generic paint swatches complement unrestricted custom wall/ceiling colors. Project `finishes` persists both colors, participates in undo and native JSON, and is editable by `setProjectFinishes` through `apply_batch`. Colors are visual approximations and do not claim RAL, Pantone or manufacturer color matching. Paint quantities and purchase prices are not included in the estimate yet.

Brand product references, such as IKEA articles and Samsung appliances with their published dimensions, are described in [PRODUCT_REFERENCES.md](PRODUCT_REFERENCES.md). They use Floorcery's generic geometry at the published size and carry `identity: "manufacturer"` with `appearance: "approximate"`.

## Planning size presets

The standard furniture categories include 240 reusable planning sizes across 30 families, including compact seating, bed frames, wardrobes, shallow storage, tables, office furniture, kitchen cabinets and bathroom furniture. Use **Generic** under **Brand / source** or narrow the options by room, dimensions or fit. The card gives outside width × depth × height in millimetres. Each size has a stable ID based on its family and dimensions. Presets use generic geometry, have no seller or article number, and accept the same adjustments as other furniture.

Agents can use `search_catalog` with `category: "Size presets"`, any regular room or section, and the maximum width, depth and height. These entries keep `identity: "generic"` and `dimensionSource: "planning_preset"`. The catalog can expand by adding reviewed dimension tuples without assigning new translations, textures, or identifiers by hand.

`search_catalog` accepts `representation` (`mesh` or `procedural`), `brand`, `identity` (`generic` or `manufacturer`), exact English `category`, maximum width/depth/height in millimeters, offset and limit. Maximum-height filters exclude variants whose height is unspecified. Query matching includes tags. Placement applies the same height, elevation and drawer defaults in the editor and MCP. Catalog `clearances` records suggested front/back/left/right planning allowances separately from footprint. Verify installation requirements against the eventual product documentation; diagnostics do not certify these allowances. Height-aware collision checks avoid false overlaps between vertically separated objects.

Asset files live in `public/catalog`; credits are in [ATTRIBUTION.md](../public/catalog/ATTRIBUTION.md). Checked-in source manifests pin original download hashes and derived output hashes. `node scripts/rebuild-catalog-assets.ts` verifies existing files and retrieves only missing or changed approved files, rejecting unreviewed upstream changes. Tests run Khronos glTF validation, verify resource embedding and asset budgets/hashes, and check model dimensions, rotated pivots, mounted-module collisions, command atomicity and saved project identity. No remote supplier integration or premium asset package is required for this library.

## Music and leisure presets

Fifteen generic procedural presets extend Study & Leisure, using permanent variant IDs `00205`–`00219` after the reserved Studio collection IDs `00201`–`00204`. Each has a localized label, explicit height, independent planning clearances, and dedicated plan and primitive-based 3D geometry. Digital piano dimensions include its bench; drum kits include the stool and cymbal stands; guitar dimensions include the floor stand; foosball dimensions include rod handles. Table tennis height includes its 153 mm net above the 760 mm playing surface. Game-table operating clearances remain separate from the footprint. Both plan styles share the instrument silhouettes, with paper and line colors adapted for hand-drawn plans. Models use the existing fitting boundary to preserve the centered footprint, floor contact and editable height.

| Preset                         | Width × depth × height (mm) |
| ------------------------------ | --------------------------- |
| Grand Piano                    | 1500 × 1800 × 1020          |
| Digital Piano with Bench       | 1350 × 850 × 780            |
| Synthesizer on X-stand         | 1000 × 500 × 950            |
| Acoustic Drum Kit              | 1800 × 1600 × 1250          |
| Electronic Drum Kit            | 1400 × 1200 × 1150          |
| Electric Guitar on Stand       | 450 × 450 × 1100            |
| Acoustic Guitar on Stand       | 500 × 450 × 1150            |
| Guitar Amplifier               | 600 × 300 × 550             |
| DJ Table with Decks            | 1500 × 700 × 1050           |
| Music Stand                    | 550 × 450 × 1400            |
| Home Studio Desk with Monitors | 1600 × 800 × 1250           |
| Pool Table                     | 2400 × 1350 × 800           |
| Table Tennis Table             | 2740 × 1525 × 913           |
| Foosball Table                 | 1400 × 1200 × 900           |
| Arcade Cabinet                 | 700 × 850 × 1750            |

## Outdoor, nursery, fitness, pets and utility presets

Thirty generic procedural presets use permanent IDs `00220`–`00249`; `00300` and later remain reserved. Outdoor & Balcony, Kids & Nursery, Fitness and Pets have localized library groups and collapsed-rail icons. Office items join Study & Leisure; laundry accessories join Balcony Styles. The existing Garden Bench (`00140`) joins Outdoor & Balcony without adding a duplicate or changing its identity.

Each preset has a dedicated silhouette in both plan styles, primitive-based 3D geometry, dimensions in millimetres, localized labels in all 20 languages, searchable tags and planning clearances separate from its footprint. Dimensions cover the complete object: the patio set includes four chairs, the parasol includes its canopy, the hammock includes its stand, and exercise equipment includes handles and weights. The drying rack is open and the standing desk is raised. The yoga mat is 8 mm thick and permits height edits down to 5 mm. Models share the existing fitting boundary for centered footprints, floor contact and editable dimensions. These are generic planning allowances, not installation or safety specifications for a specific product.

| Preset              | Width × depth × height (mm) |
| ------------------- | --------------------------- |
| Patio Dining Set    | 2400 × 2200 × 900           |
| Sun Lounger         | 750 × 2000 × 850            |
| Parasol             | 2500 × 2500 × 2500          |
| Barbecue Grill      | 1200 × 600 × 1150           |
| Large Planter       | 650 × 650 × 1100            |
| Hammock with Stand  | 3200 × 1200 × 1200          |
| Outdoor Sofa        | 2000 × 850 × 800            |
| Bunk Bed            | 1050 × 2100 × 1800          |
| Toddler Bed         | 800 × 1600 × 600            |
| Changing Table      | 900 × 750 × 1000            |
| High Chair          | 600 × 650 × 1000            |
| Toy Storage Unit    | 1000 × 400 × 750            |
| Play Tent           | 1200 × 1200 × 1500          |
| Exercise Bike       | 600 × 1100 × 1250           |
| Rowing Machine      | 600 × 2400 × 1000           |
| Power Rack          | 1500 × 1400 × 2200          |
| Weight Bench        | 650 × 1400 × 450            |
| Dumbbell Rack       | 1200 × 550 × 850            |
| Yoga Mat            | 650 × 1850 × 8              |
| Dog Bed             | 900 × 700 × 200             |
| Dog Crate           | 650 × 950 × 750             |
| Cat Tree            | 650 × 650 × 1500            |
| Aquarium on Stand   | 1000 × 450 × 1300           |
| Standing Desk       | 1400 × 700 × 1100           |
| Filing Cabinet      | 460 × 620 × 1300            |
| Printer Cabinet     | 600 × 550 × 950             |
| Ironing Board       | 1300 × 400 × 900            |
| Laundry Drying Rack | 1800 × 600 × 1050           |
| Clothes Rack        | 1000 × 500 × 1700           |
| Ivy Trellis         | 1500 × 80 × 1100            |

## Open model and material pack C4

Permanent variant IDs `00300`–`00317` add 18 Poly Haven CC0 assets to the Studio collection. IDs `00220`–`00249` hold the everyday presets above. The pack covers carved and lounge seating, marble and oak tables, bedside and display storage, a daybed, office desk, table and pendant lighting, a succulent, garden seating, a planter and stools. Labels are translated into all 20 interface locales. Source meshes are artistic assets with wear and period details; their millimeter dimensions describe geometry rather than certified product specifications. Suggested operating clearances remain separate from the footprint.

The added GLBs total 12,345,720 bytes; each is below 900 KB and 10,000 triangles. Each embeds its 1K JPEG textures without Draco, meshopt or additional runtime dependencies. Root transforms center the footprint at the origin and place the lowest geometry at floor level; local +Z is the front. The globe pendant defaults to a 1500 mm elevation, placing its top at 2452 mm. Other objects start on the floor, including small decorative objects that can be raised in properties.

Fourteen additional PBR surfaces total 7,156,356 bytes across wood, decking, laminate, marble, slate, terracotta, blue-gray and white tile, smooth and brushed concrete, woven carpet, plaster and vinyl/linoleum appearances. Color is sRGB; OpenGL normal and packed AO/roughness/metalness are linear. Rendering uses the green ARM channel for roughness, matching the existing pipeline. Repeat sizes come from the Poly Haven scanned-patch dimensions and remain independent of purchase coverage. Plaster is available as a floor surface study through the existing material selector; wall paint continues to use project finish colors.

`src/data/openPackModels.json` stores explicit identities, types, localized label keys, search tags and clearances. `bundledAssets.json` and `bundledMaterials.json` pin retrieval dates, artists, rights, source IDs, upstream MD5/SHA-256 and derived SHA-256. Individual output hashes are also listed in `public/catalog/ATTRIBUTION.md`. Models retain source geometry; 1K images use JPEG quality 82 and 4:4:4 sampling to preserve normal-map channels. Rebuilding missing C4 outputs requires Python with Pillow **12.0.0** (`python3 -m venv /tmp/floorcery-assets && /tmp/floorcery-assets/bin/pip install Pillow==12.0.0`), then `FLOORCERY_PYTHON=/tmp/floorcery-assets/bin/python node scripts/rebuild-catalog-assets.ts`. Existing valid outputs need no Python or network access. The image tool is offline asset tooling, not a runtime dependency.

## Furniture illustrations

The 22 CC0 models have transparent three-quarter WebP thumbnails in `public/catalog/previews`. The optional **Furnished** style uses the overhead WebPs from `public/catalog/plan` at the object's exact footprint and rotation in 2D and shades the existing vector symbols for other furniture. Warm wooden surfaces on standalone tables, desks and benches have drawn grain. Manufacturer table and desk references use bare surfaces at the published size.

The small images load from the same origin. The editor uses a vector symbol while an illustration loads, after a load error, and when a user applies a custom colour to a bundled model. The printed sheet and **Print view** use vector linework, while colour PNGs and captures embed loaded WebPs. Door swings, windows, stairs, and service symbols keep their drafting treatment. The style is a browser preference and adds no project data.

Run `node scripts/render-furniture-plan-images.ts` from the repository root with Playwright Chromium installed. It renders the licensed GLBs with orthographic cameras. The plan view puts the front at the bottom of the image, and the library camera frames a three-quarter view on a square canvas. The asset tool uses local routes within its test browser.

## Stairs

The **Stairs** section (`stairs`, rooms `any`) holds Straight, L-shaped and U-shaped staircases with ids `floorcery:variant:00335` to `00337`. They are generic procedural presets whose descriptors (`rise`, `steps`, `going`, `width`, `turn`, `landing`, `handrail`, `openRisers`, `walkLine`, `openingAbove`) are returned by `search_catalog`. Search finds them by stairs, staircase, stairwell and steps. Estimate rows use category `Stairs`; set a rate with `targetId` `stairs:stair-l`, or `stairs:step` to price per step.
