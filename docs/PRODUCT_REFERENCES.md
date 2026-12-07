# Brand product references

The library includes real products from IKEA and Samsung, grouped under the brand name. Each entry identifies one exact article or model and uses its published size, so a plan can show whether a specific bookcase, wardrobe, METOD cabinet, PAX frame, fridge, or washing machine fits before anyone buys it.

## What an entry contains

| Field           | Meaning                                                                      |
| --------------- | ---------------------------------------------------------------------------- |
| `brand`         | The maker, for example `IKEA`                                                |
| `series`        | The product series, for example `BILLY`                                      |
| `name`          | Series and product type as the maker names them                              |
| `variant`       | Finish and nominal size from the product page                                |
| `articleNumber` | The maker's article or model number, stored as text so leading zeros survive |
| `market`        | The country site the facts were read from                                    |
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
- METOD and PAX entries cover the bare cabinet and wardrobe frames in every standard size, plus finished METOD cabinets with doors or drawer fronts in the common UK fronts and PAX wardrobes with hinged or sliding doors. A finished entry uses the overall size including its fronts. Interior fittings are not listed separately.
- The 2D symbol and 3D model are Floorcery's own generic geometry at the published size. They do not reproduce the product's design, and no manufacturer images or 3D models are included.
- Resizing a placed product turns it into a custom size. The properties panel says so, and it no longer matches the article for pricing.
- Clearances are generic planning suggestions for the product type.

## How entries are collected

Entries are read one by one from public product pages of a single country site, at a slow pace, and reviewed before they are added. Only factual data is kept: the product name, article number, nominal size, and finish name. There is no automated crawler in this repository and no bulk scraping of retailer sites.

## Trademarks

Brand and product names identify products of their respective owners. Floorcery is not affiliated with, sponsored by, or endorsed by them. To correct or remove an entry, open an issue with the article number.

Brand marks appear only to identify the maker of listed products. The SVG path data comes from [Simple Icons](https://github.com/simple-icons/simple-icons), version **13.21.0** (CC0), fetched from the pinned [IKEA](https://unpkg.com/simple-icons@13.21.0/icons/ikea.svg) and [Samsung](https://unpkg.com/simple-icons@13.21.0/icons/samsung.svg) SVGs. The marks remain trademarks of their respective owners.
