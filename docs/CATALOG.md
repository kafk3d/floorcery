# Catalog and quote foundation

Floorcery distinguishes generic planning objects from manufacturer products. The bundled procedural library is generic; its names and dimensions do not certify a branded SKU. No manufacturer meshes, retailer feeds, licensed color systems or invented market prices are bundled.

## Identity and provenance

Every built-in variant has an explicit, permanent `floorcery:variant:*` ID. It is stored with its version and representation ID on new furniture placements. IDs never depend on display names or current category order. Old `builtin:*` IDs and the former name-based asset IDs resolve as aliases. Existing projects without catalog references remain editable and can receive manual prices.

`get_catalog_item` returns a variant, its aliases, representation, fidelity and rights record. Built-in procedural assets retain the upstream MIT attribution. Future imports must carry their own rights records; they do not inherit MIT from the application.

A rights record identifies the source, rights holder, license, attribution, territories, expiry and separate permissions for redistribution, hosted display, MCP use, exports, modification and caching. `canUseAsset` denies missing, malformed, expired or out-of-territory permissions. This is a technical policy record, not proof that a supplier granted those rights.

## Quantities and prices

`createProjectQuote` is the pure quantity and quote engine used by the editor and MCP. It aggregates counted room polygons by flooring material, applies the project waste percentage, then rounds up whole packs. Twenty square meters with 8% waste and 2.2 square meters per pack requires ten packs. Different flooring materials are never pooled. Room-only estimates round packs independently and must not be added to reproduce the project purchase total.

Furniture lines include modeled doors and windows. This version does not quantify structural walls, paintable wall surfaces, labor or demolition. `paintLiters` provides a tested coverage/coats calculation for future material takeoffs; it is not a wall-paint estimate today.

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
