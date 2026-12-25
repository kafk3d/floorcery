import { everydayPlanSymbol } from './everydaySymbols.ts';
import { leisurePlanSymbol } from './leisureSymbols.ts';
import { servicesPlanSymbol } from './servicesSymbols.ts';
import { stairPlanSymbol } from './stairSymbols.ts';
import { catalog } from '../../services/catalogIndex.ts';
import { expandedTypes } from './expandedTypes.ts';
import type { Furniture } from '../../types/project.ts';
import type { PlanSymbol } from './everydaySymbols.ts';
export function expandedPlanSymbol(
  type: string,
  w: number,
  d: number,
  color: string,
  handDrawn: boolean = false,
  f: Furniture | null = null,
): PlanSymbol {
  if (!expandedTypes.includes(type)) return null;
  const everyday = everydayPlanSymbol(type, w, d, color, handDrawn);
  if (everyday) return everyday;
  const leisure = leisurePlanSymbol(type, w, d, color, handDrawn);
  if (leisure) return leisure;
  const service = servicesPlanSymbol(type, w, d, handDrawn, f);
  if (service) return service;
  const stair = stairPlanSymbol(type, w, d, color, handDrawn, f);
  if (stair) return stair;
  const x = -w / 2,
    y = -d / 2,
    stroke = Math.max(5, Math.min(w, d) * 0.012),
    inset = Math.min(w, d) * 0.08;
  const rect = (rx: number, ry: number, rw: number, rh: number, fill: string = color): string =>
    `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="${Math.min(18, rw * 0.04)}" fill="${fill}" stroke="#59665c" stroke-width="0.9" vector-effect="non-scaling-stroke"/>`;
  let details = '';
  if (['freezer', 'microwave', 'oven', 'uppercabinet', 'basecabinet', 'tallcabinet'].includes(type))
    details = `<path d="M${x + inset} ${d / 2 - inset}H${w / 2 - inset}" stroke="#59665c" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`;
  if (type === 'chestfreezer')
    details =
      rect(x + inset, y + inset, w - inset * 2, d - inset * 2) +
      rect(-w * 0.15, d * 0.25, w * 0.3, Math.max(stroke * 2, 8), '#59665c');
  if (type === 'cooktop')
    for (const px of [-w * 0.25, w * 0.25])
      for (const py of [-d * 0.24, d * 0.24])
        details += `<circle cx="${px}" cy="${py}" r="${Math.min(w * 0.15, d * 0.17)}" fill="none" stroke="#9ca89f" stroke-width="0.9" vector-effect="non-scaling-stroke"/>`;
  if (type === 'laundrytower')
    details = `<circle cx="0" cy="0" r="${Math.min(w, d) * 0.3}" fill="none" stroke="#59665c" stroke-width="1.6" vector-effect="non-scaling-stroke"/><path d="M${x} ${y + d * 0.15}H${w / 2}" stroke="#59665c" stroke-width="0.9" vector-effect="non-scaling-stroke"/>`;
  if (['console', 'shelfunit'].includes(type))
    for (const px of [x + inset, w / 2 - inset])
      for (const py of [y + inset, d / 2 - inset])
        details += rect(px - 10, py - 10, 20, 20, '#59665c');
  if (type === 'extractor') details = rect(-w * 0.16, y, w * 0.32, d * 0.45, '#adb5af');
  if (type === 'showertray')
    details =
      rect(x + inset, y + inset, w - inset * 2, d - inset * 2, '#eeefea') +
      `<path d="M${-w * 0.1} ${-d * 0.3}H${w * 0.1}" stroke="#59665c" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`;
  return rect(x, y, w, d) + details;
}

export function texturedPlanSymbol(
  type: string,
  w: number,
  d: number,
  color: string,
  f: Pick<Furniture, 'catalogItemId'> | null | undefined,
): PlanSymbol {
  const variant =
    f?.catalogItemId &&
    catalog.find(
      (item) => item.id === f.catalogItemId && item.type === type && item.representation === 'mesh',
    );
  if (!variant) return null;
  const x = -w / 2,
    y = -d / 2;
  const rectangle = (rx: number, ry: number, rw: number, rh: number): string =>
    `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="12" fill="${color}" stroke="#59665c" stroke-width="0.9" vector-effect="non-scaling-stroke"/>`;
  const ellipse = (rx: number, ry: number, rw: number, rh: number): string =>
    `<ellipse cx="${rx}" cy="${ry}" rx="${rw}" ry="${rh}" fill="${color}" stroke="#59665c" stroke-width="0.9" vector-effect="non-scaling-stroke"/>`;
  const footprint = rectangle(x, y, w, d);
  if (type === 'roundtable') return ellipse(0, 0, w / 2, d / 2);
  if (type === 'barstool' || variant.modelKey === 'planter_box_01')
    return footprint + rectangle(x + w * 0.08, y + d * 0.08, w * 0.84, d * 0.84);
  if (type === 'plant')
    return (
      ellipse(0, 0, w * 0.3, d * 0.3) +
      `<path d="M0 ${y}Q${w * 0.4} 0 0 ${d / 2}Q${-w * 0.4} 0 0 ${y}M${x} 0Q0 ${-d * 0.4} ${w / 2} 0Q0 ${d * 0.4} ${x} 0" fill="${color}" stroke="#59665c" stroke-width="0.9" vector-effect="non-scaling-stroke"/>`
    );
  if (type === 'floorlamp') return ellipse(0, 0, w / 2, d / 2) + ellipse(0, 0, w * 0.14, d * 0.14);
  if (
    ['cabinet', 'nightstand', 'bookshelf'].includes(type) &&
    variant.modelKey !== 'steel_frame_shelves_03'
  )
    return (
      footprint +
      `<path d="M${x + w * 0.08} ${d * 0.38}H${w * 0.42}M0 ${d * 0.3}V${d / 2}" fill="none" stroke="#59665c" stroke-width="0.9" vector-effect="non-scaling-stroke"/>`
    );
  if (['table', 'sidetable', 'desk', 'bookshelf'].includes(type))
    return (
      footprint +
      [-1, 1]
        .flatMap((a) =>
          [-1, 1].map((b) =>
            rectangle(
              a * (w / 2 - w * 0.06) - w * 0.025,
              b * (d / 2 - d * 0.1) - d * 0.035,
              w * 0.05,
              d * 0.07,
            ),
          ),
        )
        .join('')
    );
  if (type === 'chair' || type === 'armchair')
    return (
      footprint +
      rectangle(x + w * 0.05, y + d * 0.05, w * 0.9, d * 0.15) +
      rectangle(x + w * 0.1, y + d * 0.3, w * 0.8, d * 0.6) +
      (type === 'armchair'
        ? rectangle(x, y + d * 0.2, w * 0.12, d * 0.7) +
          rectangle(w * 0.38, y + d * 0.2, w * 0.12, d * 0.7)
        : '')
    );
  if (type === 'sofa')
    return (
      footprint +
      rectangle(x + w * 0.08, y + d * 0.18, w * 0.84, d * 0.72) +
      `<path d="M0 ${y + d * 0.18}V${y + d * 0.9}" stroke="#59665c" stroke-width="0.9" vector-effect="non-scaling-stroke"/>`
    );
  return footprint;
}
