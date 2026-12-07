import { everydayPlanSymbol } from './everydaySymbols.js';
import { leisurePlanSymbol } from './leisureSymbols.js';
import { catalog } from '../../services/catalogIndex.js';
import { expandedTypes } from './expandedTypes.js';
export function expandedPlanSymbol(type, w, d, color, handDrawn = false) {
  if (!expandedTypes.includes(type)) return null;
  const everyday = everydayPlanSymbol(type, w, d, color, handDrawn);
  if (everyday) return everyday;
  const leisure = leisurePlanSymbol(type, w, d, color, handDrawn);
  if (leisure) return leisure;
  const x = -w / 2,
    y = -d / 2,
    stroke = Math.max(5, Math.min(w, d) * 0.012),
    inset = Math.min(w, d) * 0.08;
  const rect = (rx, ry, rw, rh, fill = color) =>
    `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="${Math.min(18, rw * 0.04)}" fill="${fill}" stroke="#59665c" stroke-width="${stroke}"/>`;
  let details = '';
  if (['freezer', 'microwave', 'oven', 'uppercabinet', 'basecabinet', 'tallcabinet'].includes(type))
    details = `<path d="M${x + inset} ${d / 2 - inset}H${w / 2 - inset}" stroke="#59665c" stroke-width="${stroke * 2}"/>`;
  if (type === 'chestfreezer')
    details =
      rect(x + inset, y + inset, w - inset * 2, d - inset * 2) +
      rect(-w * 0.15, d * 0.25, w * 0.3, Math.max(stroke * 2, 8), '#59665c');
  if (type === 'cooktop')
    for (const px of [-w * 0.25, w * 0.25])
      for (const py of [-d * 0.24, d * 0.24])
        details += `<circle cx="${px}" cy="${py}" r="${Math.min(w * 0.15, d * 0.17)}" fill="none" stroke="#9ca89f" stroke-width="${stroke}"/>`;
  if (type === 'laundrytower')
    details = `<circle cx="0" cy="0" r="${Math.min(w, d) * 0.3}" fill="none" stroke="#59665c" stroke-width="${stroke * 2}"/><path d="M${x} ${y + d * 0.15}H${w / 2}" stroke="#59665c" stroke-width="${stroke}"/>`;
  if (['console', 'shelfunit'].includes(type))
    for (const px of [x + inset, w / 2 - inset])
      for (const py of [y + inset, d / 2 - inset])
        details += rect(px - 10, py - 10, 20, 20, '#59665c');
  if (type === 'extractor') details = rect(-w * 0.16, y, w * 0.32, d * 0.45, '#adb5af');
  if (type === 'showertray')
    details =
      rect(x + inset, y + inset, w - inset * 2, d - inset * 2, '#eeefea') +
      `<path d="M${-w * 0.1} ${-d * 0.3}H${w * 0.1}" stroke="#59665c" stroke-width="${stroke * 2}"/>`;
  return rect(x, y, w, d) + details;
}

export function texturedPlanSymbol(type, w, d, color, f) {
  if (
    !f?.catalogItemId ||
    !catalog.some(
      (item) => item.id === f.catalogItemId && item.type === type && item.representation === 'mesh',
    )
  )
    return null;
  const line = Math.max(5, Math.min(w, d) * 0.012),
    x = -w / 2,
    y = -d / 2;
  const rectangle = (rx, ry, rw, rh) =>
    `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="12" fill="${color}" stroke="#59665c" stroke-width="${line}"/>`;
  const footprint = rectangle(x, y, w, d);
  if (type === 'table' || type === 'bookshelf')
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
  if (type === 'chair')
    return (
      footprint +
      rectangle(x + w * 0.05, y + d * 0.05, w * 0.9, d * 0.15) +
      rectangle(x + w * 0.1, y + d * 0.3, w * 0.8, d * 0.6)
    );
  if (type === 'sofa')
    return (
      footprint +
      rectangle(x + w * 0.08, y + d * 0.18, w * 0.84, d * 0.72) +
      `<path d="M0 ${y + d * 0.18}V${y + d * 0.9}" stroke="#59665c" stroke-width="${line}"/>`
    );
  return footprint;
}
