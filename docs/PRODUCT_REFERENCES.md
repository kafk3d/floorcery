# Brand product references

The library includes over 750 product references from IKEA, Samsung, MUJI, Article and Herman Miller. Use **Brand / source** to browse the exact articles and model numbers. The set covers storage and cabinetry, living and dining furniture, desks and appliances. The December 2026 expansion adds [IKEA UK](https://www.ikea.com/gb/en/cat/furniture-fu001/) storage, work and dining furniture, [MUJI EU](https://www.muji.eu/furniture) shelving, tables and beds, [Article](https://www.article.com/shop) furniture for bedrooms, dining and living rooms, and [Herman Miller](https://store.hermanmiller.com/office-chairs) seating and tables.

## What an entry contains

| Field           | Meaning                                                                      |
| --------------- | ---------------------------------------------------------------------------- |
| `brand`         | The maker, for example `IKEA`                                                |
| `series`        | The product series, for example `BILLY`                                      |
| `name`          | Series and product type as the maker names them                              |
| `variant`       | Finish and nominal size from the product page                                |
| `articleNumber` | The maker's article or model number, stored as text so leading zeros survive |
| `market`        | The country or regional storefront the facts were read from                  |
| `url`           | The public product page used as the source                                   |
| `retrievedAt`   | The date the page was read                                                   |
| `type`          | The Floorcery model used to draw it                                          |
| `w`, `d`, `h`   | Width, depth, and height in millimetres, from the product page               |
| `color`         | A plain colour that approximates the finish                                  |

Catalog search returns these entries with `identity: "manufacturer"`, `appearance: "approximate"`, and `dimensionSource: "manufacturer_listing"`. Generic items keep `identity: "generic"`. Search accepts `brand`, `identity`, series names, and article numbers with or without dots.

## Accuracy

- Dimensions are the outer dimensions published on the product page on `retrievedAt`. Makers change products; check the page before buying.
- Beds use the frame's outer width and length, not the mattress size. Round items use their diameter. Extendable tables use their closed size.
- Appliances use the maker's net dimensions. Fridge depth includes the door handle where the maker publishes it, because that is what has to clear a kitchen run.
- US listings in inches are converted to the nearest millimetre. Adjustable products such as the Sayl chair use the published maximum height.
- METOD and PAX entries cover the bare cabinet and wardrobe frames in every standard size, plus finished METOD cabinets with doors or drawer fronts in the common UK fronts and PAX wardrobes with hinged or sliding doors. A finished entry uses the overall size including its fronts. Interior fittings are not listed separately.
- The 2D symbol and 3D model are Floorcery's own generic geometry at the published size. They do not reproduce the product's design, and no manufacturer images or 3D models are included.
- Resizing a placed product turns it into a custom size. The properties panel says so, and it no longer matches the article for pricing.
- Clearances are generic planning suggestions for the product type.

## How entries are collected

Use public manufacturer listings for a named market, with the maker's SKU and exterior measurements for the same configuration. Manufacturer category pages and sitemaps can help locate entries. Reject listings with missing or ambiguous dimensions. When a listing offers multiple real finishes, prefer broad size and furniture coverage and include selected finishes with distinct article numbers. Keep only the facts needed for placement and identification. The bundled references work offline and the editor never fetches the storefront at runtime.

## Trademarks

Brand and product names identify products of their respective owners. Floorcery is not affiliated with, sponsored by, or endorsed by them. To correct or remove an entry, open an issue with the article number.

Brand marks identify the makers of listed products. The marks remain trademarks of their respective owners. IKEA and Samsung use the pinned [IKEA](https://unpkg.com/simple-icons@13.21.0/icons/ikea.svg) and [Samsung](https://unpkg.com/simple-icons@13.21.0/icons/samsung.svg) paths from Simple Icons 13.21.0. MUJI uses the Latin wordmark from [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:MUJI_logo.svg). Article and Herman Miller use their compact site symbols beside the full brand names. [Article site icon](https://www.article.com/favicon.ico) · [Herman Miller site symbol](https://www.hermanmiller.com/content/dam/hmicom/icons/favicons/safari-pinned-tab.svg)
