import type { Pair } from '../../types/project.ts';
export type PlanSymbol = string | null;
export function everydayPlanSymbol(
  type: string,
  w: number,
  d: number,
  color: string,
  handDrawn: boolean = false,
): PlanSymbol {
  const ink = handDrawn ? '#665b4e' : '#59665c',
    paper = handDrawn ? '#fcf9f2' : '#eeefea',
    line = Math.max(3, Math.min(w, d) * 0.012);
  const rect = (x: number, y: number, a: number, b: number, fill: string = color): string =>
    `<rect x="${x * w}" y="${y * d}" width="${a * w}" height="${b * d}" rx="${line}" fill="${fill}" stroke="${ink}" stroke-width="0.9" vector-effect="non-scaling-stroke"/>`;
  const ellipse = (x: number, y: number, a: number, b: number, fill: string = paper): string =>
    `<ellipse cx="${x * w}" cy="${y * d}" rx="${a * w}" ry="${b * d}" fill="${fill}" stroke="${ink}" stroke-width="0.9" vector-effect="non-scaling-stroke"/>`;
  const path = (points: Pair[], fill: string = 'none'): string =>
    `<path d="${points.map(([x, y], i) => `${i ? 'L' : 'M'}${x * w} ${y * d}`).join(' ')}" fill="${fill}" stroke="${ink}" stroke-width="0.9" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>`;
  const slats = (count: number, x: number, y: number, a: number, b: number): string =>
    Array.from({ length: count }, (_, i) =>
      path([
        [x, y + (i * b) / (count - 1)],
        [x + a, y + (i * b) / (count - 1)],
      ]),
    ).join('');
  switch (type) {
    case 'patiodiningset': {
      let symbol = rect(-0.3, -0.22, 0.6, 0.44);
      for (const x of [-0.2, 0.2])
        for (const y of [-0.5, 0.3])
          symbol +=
            rect(x - 0.11, y, 0.22, 0.2, paper) + rect(x - 0.11, y < 0 ? y : y + 0.16, 0.22, 0.04);
      return symbol + slats(5, -0.28, -0.18, 0.56, 0.36);
    }
    case 'sunlounger':
      return (
        rect(-0.5, -0.5, 1, 1) +
        rect(-0.42, -0.45, 0.84, 0.32, paper) +
        slats(7, -0.42, -0.07, 0.84, 0.5)
      );
    case 'parasol': {
      let symbol = ellipse(0, 0, 0.49, 0.49, color);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        symbol += path([
          [0, 0],
          [Math.cos(a) * 0.49, Math.sin(a) * 0.49],
        ]);
      }
      return symbol + ellipse(0, 0, 0.025, 0.025, ink);
    }
    case 'barbecue':
      return (
        rect(-0.5, -0.4, 1, 0.8) +
        rect(-0.3, -0.5, 0.6, 1, ink) +
        rect(-0.26, -0.42, 0.52, 0.7, paper) +
        slats(7, -0.23, -0.36, 0.46, 0.54) +
        rect(-0.18, 0.37, 0.36, 0.05, paper)
      );
    case 'largeplanter': {
      let symbol = ellipse(0, 0, 0.49, 0.49, color) + ellipse(0, 0, 0.4, 0.4, '#685d4b');
      for (let i = 0; i < 7; i++) {
        const a = (i * Math.PI * 2) / 7;
        symbol += path(
          [
            [0, 0],
            [Math.cos(a - 0.25) * 0.27, Math.sin(a - 0.25) * 0.27],
            [Math.cos(a) * 0.46, Math.sin(a) * 0.46],
            [Math.cos(a + 0.25) * 0.27, Math.sin(a + 0.25) * 0.27],
            [0, 0],
          ],
          '#8b9b78',
        );
      }
      return symbol;
    }
    case 'ivytrellis': {
      const leaves = Math.max(4, Math.min(40, Math.round(w / 90)));
      return (
        rect(-0.5, -0.5, 1, 1, paper) +
        Array.from({ length: leaves }, (_, i) => {
          const x = (i + 0.5) / leaves - 0.5;
          return `<ellipse cx="${x * w}" cy="${(i % 2 ? 0.14 : -0.14) * d}" rx="${(w / leaves) * 0.62}" ry="${d * 0.34}" fill="${color}" stroke="${ink}" stroke-width="0.6" vector-effect="non-scaling-stroke"/>`;
        }).join('')
      );
    }
    case 'hammock':
      return (
        path([
          [-0.48, -0.45],
          [-0.48, 0.45],
        ]) +
        path([
          [0.48, -0.45],
          [0.48, 0.45],
        ]) +
        path(
          [
            [-0.49, 0],
            [-0.3, -0.43],
            [0.3, -0.43],
            [0.49, 0],
            [0.3, 0.43],
            [-0.3, 0.43],
            [-0.49, 0],
          ],
          color,
        ) +
        slats(6, -0.27, -0.32, 0.54, 0.64)
      );
    case 'outdoorsofa':
      return (
        rect(-0.5, -0.5, 1, 1) +
        rect(-0.42, -0.43, 0.84, 0.18, paper) +
        [-0.4, 0.01].map((x) => rect(x, -0.21, 0.39, 0.64, paper)).join('')
      );
    case 'bunkbed':
    case 'toddlerbed': {
      const bunk = type === 'bunkbed';
      return (
        rect(-0.5, -0.5, 1, 1) +
        rect(-0.41, -0.45, 0.82, 0.9, paper) +
        rect(-0.33, -0.4, 0.66, 0.18) +
        path([
          [-0.4, -0.12],
          [0.4, -0.12],
        ]) +
        (bunk
          ? rect(0.28, 0.1, 0.22, 0.38, paper) + slats(5, 0.29, 0.12, 0.2, 0.34)
          : rect(-0.5, -0.13, 0.08, 0.4) + rect(0.42, -0.13, 0.08, 0.4))
      );
    }
    case 'changingtable':
      return (
        rect(-0.5, -0.5, 1, 1) +
        rect(-0.4, -0.4, 0.8, 0.8, paper) +
        rect(-0.3, -0.34, 0.6, 0.18) +
        path([
          [-0.38, 0.06],
          [0.38, 0.06],
        ])
      );
    case 'highchair':
      return (
        path([
          [-0.48, 0.48],
          [-0.3, -0.45],
          [0.3, -0.45],
          [0.48, 0.48],
        ]) +
        rect(-0.3, -0.4, 0.6, 0.56) +
        rect(-0.46, 0.03, 0.92, 0.35, paper) +
        rect(-0.3, -0.43, 0.6, 0.1, paper)
      );
    case 'toystorage':
      return (
        rect(-0.5, -0.5, 1, 1) +
        [-0.46, -0.14, 0.18]
          .map((x) => rect(x, -0.42, 0.28, 0.84, paper) + ellipse(x + 0.14, 0.23, 0.05, 0.04, ink))
          .join('')
      );
    case 'playtent':
      return (
        path(
          [
            [-0.48, -0.48],
            [0.48, -0.48],
            [0.48, 0.48],
            [0.16, 0.48],
            [0, 0],
            [-0.16, 0.48],
            [-0.48, 0.48],
            [-0.48, -0.48],
          ],
          color,
        ) +
        path([
          [-0.48, -0.48],
          [0, 0],
          [0.48, -0.48],
        ]) +
        path([
          [-0.48, 0.48],
          [0, 0],
          [0.48, 0.48],
        ])
      );
    case 'exercisebike':
      return (
        path([
          [-0.48, -0.43],
          [0.48, -0.43],
        ]) +
        path([
          [-0.48, 0.43],
          [0.48, 0.43],
        ]) +
        rect(-0.16, -0.4, 0.32, 0.8) +
        rect(-0.38, -0.46, 0.76, 0.08, ink) +
        ellipse(0, 0.2, 0.23, 0.13, paper) +
        path([
          [-0.34, 0],
          [0.34, 0],
        ])
      );
    case 'rowingmachine':
      return (
        path([
          [-0.48, -0.4],
          [0.48, -0.4],
        ]) +
        rect(-0.055, -0.22, 0.11, 0.71, ink) +
        ellipse(0, -0.34, 0.32, 0.15, color) +
        rect(-0.3, 0.12, 0.6, 0.12) +
        path([
          [-0.45, -0.12],
          [0.45, -0.12],
        ]) +
        rect(-0.48, -0.07, 0.27, 0.1, paper) +
        rect(0.21, -0.07, 0.27, 0.1, paper)
      );
    case 'powerrack':
      return (
        rect(-0.44, -0.48, 0.07, 0.96, ink) +
        rect(0.37, -0.48, 0.07, 0.96, ink) +
        path([
          [-0.4, -0.44],
          [0.4, -0.44],
        ]) +
        path([
          [-0.49, 0.1],
          [0.49, 0.1],
        ]) +
        [-0.46, 0.4].map((x) => rect(x, -0.03, 0.06, 0.26)).join('')
      );
    case 'weightbench':
      return (
        path([
          [-0.48, -0.4],
          [0.48, -0.4],
        ]) +
        path([
          [-0.48, 0.4],
          [0.48, 0.4],
        ]) +
        rect(-0.3, -0.49, 0.6, 0.69) +
        rect(-0.3, 0.23, 0.6, 0.26, paper)
      );
    case 'dumbbellrack': {
      let symbol = rect(-0.5, -0.5, 1, 1);
      for (const x of [-0.36, -0.12, 0.12, 0.36])
        for (const y of [-0.24, 0.24])
          symbol +=
            path([
              [x - 0.07, y],
              [x + 0.07, y],
            ]) +
            rect(x - 0.1, y - 0.13, 0.05, 0.26, ink) +
            rect(x + 0.05, y - 0.13, 0.05, 0.26, ink);
      return symbol;
    }
    case 'yogamat':
      return rect(-0.5, -0.5, 1, 1) + slats(9, -0.42, -0.42, 0.84, 0.84);
    case 'dogbed':
      return (
        ellipse(0, 0, 0.49, 0.49, color) +
        ellipse(0, 0.03, 0.36, 0.33, paper) +
        path([
          [-0.17, 0.4],
          [0.17, 0.4],
        ])
      );
    case 'dogcrate':
      return (
        rect(-0.5, -0.5, 1, 1, paper) +
        slats(9, -0.47, -0.46, 0.94, 0.92) +
        path([
          [-0.25, -0.48],
          [-0.25, 0.48],
        ]) +
        path([
          [0.25, -0.48],
          [0.25, 0.48],
        ]) +
        rect(-0.32, 0.4, 0.64, 0.1)
      );
    case 'cattree':
      return (
        rect(-0.5, -0.5, 1, 1) +
        rect(-0.44, -0.42, 0.58, 0.58, paper) +
        ellipse(0.24, 0.23, 0.24, 0.24, paper) +
        ellipse(-0.1, -0.1, 0.12, 0.12, ink)
      );
    case 'aquarium':
      return (
        rect(-0.5, -0.5, 1, 1, ink) +
        rect(-0.45, -0.38, 0.9, 0.76, '#a7c7bd') +
        ellipse(-0.25, -0.1, 0.1, 0.16, color) +
        path(
          [
            [0.12, 0],
            [0.23, -0.1],
            [0.34, 0],
            [0.23, 0.1],
            [0.12, 0],
            [0.06, -0.1],
            [0.06, 0.1],
            [0.12, 0],
          ],
          paper,
        )
      );
    case 'standingdesk':
      return (
        rect(-0.5, -0.5, 1, 1) +
        path([
          [-0.37, -0.32],
          [-0.37, 0.32],
        ]) +
        path([
          [0.37, -0.32],
          [0.37, 0.32],
        ]) +
        rect(0.25, 0.35, 0.16, 0.09, ink)
      );
    case 'filingcabinet':
      return (
        rect(-0.5, -0.5, 1, 1) +
        rect(-0.3, 0.3, 0.6, 0.1, paper) +
        rect(-0.18, 0.14, 0.36, 0.1, paper)
      );
    case 'printercabinet':
      return (
        rect(-0.5, -0.5, 1, 1) +
        rect(-0.4, -0.4, 0.8, 0.7, ink) +
        rect(-0.28, -0.32, 0.56, 0.35, paper) +
        rect(-0.3, 0.08, 0.6, 0.33, paper)
      );
    case 'ironingboard':
      return (
        path(
          [
            [-0.49, -0.38],
            [0.22, -0.48],
            [0.49, -0.15],
            [0.49, 0.15],
            [0.22, 0.48],
            [-0.49, 0.38],
            [-0.49, -0.38],
          ],
          color,
        ) + rect(-0.46, -0.26, 0.12, 0.52, paper)
      );
    case 'dryingrack':
      return (
        rect(-0.5, -0.5, 1, 1, paper) +
        slats(7, -0.48, -0.44, 0.96, 0.88) +
        path([
          [-0.23, -0.5],
          [-0.23, 0.5],
        ]) +
        path([
          [0.23, -0.5],
          [0.23, 0.5],
        ])
      );
    case 'clothesrack':
      return (
        path([
          [-0.48, -0.48],
          [-0.48, 0.48],
        ]) +
        path([
          [0.48, -0.48],
          [0.48, 0.48],
        ]) +
        path([
          [-0.48, 0],
          [0.48, 0],
        ]) +
        [-0.3, -0.1, 0.1, 0.3]
          .map((x) =>
            path(
              [
                [x, -0.36],
                [x - 0.055, 0.32],
                [x + 0.055, 0.32],
                [x, -0.36],
              ],
              color,
            ),
          )
          .join('')
      );
    default:
      return null;
  }
}
