import type { PatternMaterial } from '../types/catalog.ts';
import { MATS } from '../data/catalog.ts';
import { plankPatternMarkup } from './plankLayout.ts';
function grassBlades(width: number, height: number): string {
  return Array.from({ length: 26 }, (_, i) => {
    const x = Math.round(((i * 0.618034) % 1) * (width - 40)) + 20,
      y = Math.round(((i + 0.5) / 26) * (height - 60)) + 50;
    return `M${x} ${y}l${((i * 7) % 5) * 6 - 12} ${-26 - ((i * 3) % 4) * 5}`;
  }).join('');
}
export function expandedFloorPatterns(): string {
  return (
    Object.entries(MATS).filter(([, material]) => material.pattern) as [string, PatternMaterial][]
  )
    .map(([id, m]) => {
      if (m.pattern === 'plank') return plankPatternMarkup(id, m, null, `m-${id}`);
      const width = Math.round(m.sx * 1000),
        height = Math.round((m.pattern === 'wood' && m.sy > 0.5 ? 0.36 : m.sy) * 1000);
      const base = `<rect width="${width}" height="${height}" fill="${m.sw}"/>`;
      const lines =
        m.pattern === 'wood'
          ? `<path d="M0 0H${width}M0 ${height / 2}H${width}M${width * 0.65} 0V${height / 2}M${width * 0.3} ${height / 2}V${height}" fill="none" stroke="#796e5b" stroke-width="5" opacity=".28"/>`
          : m.pattern.startsWith('tile')
            ? `<path d="M0 0H${width}M0 0V${height}" stroke="#796e5b" stroke-width="6" opacity=".25"/>`
            : m.pattern === 'carpet'
              ? `<path d="M0 0L${width} ${height}M${width} 0L0 ${height}" stroke="#687368" opacity=".08"/>`
              : m.pattern === 'grass'
                ? `<path d="${grassBlades(width, height)}" fill="none" stroke="#3f6a2c" stroke-width="5" stroke-linecap="round" opacity=".45"/>`
                : '';
      return `<pattern id="m-${id}" patternUnits="userSpaceOnUse" width="${width}" height="${height}">${base}${lines}</pattern>`;
    })
    .join('');
}
