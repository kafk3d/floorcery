import type { PlanSymbol } from './everydaySymbols.ts';
export function leisurePlanSymbol(
  type: string,
  w: number,
  d: number,
  color: string,
  handDrawn: boolean = false,
): PlanSymbol {
  const ink = handDrawn ? '#665b4e' : '#59665c',
    paper = handDrawn ? '#fcf9f2' : '#eeefea',
    line = Math.max(5, Math.min(w, d) * 0.012);
  const rect = (x: number, y: number, a: number, b: number, fill: string = color): string =>
    `<rect x="${x * w}" y="${y * d}" width="${a * w}" height="${b * d}" rx="${line}" fill="${fill}" stroke="${ink}" stroke-width="0.9" vector-effect="non-scaling-stroke"/>`;
  const ellipse = (x: number, y: number, a: number, b: number, fill: string = paper): string =>
    `<ellipse cx="${x * w}" cy="${y * d}" rx="${a * w}" ry="${b * d}" fill="${fill}" stroke="${ink}" stroke-width="0.9" vector-effect="non-scaling-stroke"/>`;
  const path = (points: string, fill: string = 'none'): string =>
    `<path d="${points}" fill="${fill}" stroke="${ink}" stroke-width="0.9" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>`;
  const keys = (y: number, depth: number): string => {
    let symbol = rect(-0.45, y, 0.9, depth, paper);
    for (let i = 1; i < 22; i++) {
      const x = (-0.45 + (i * 0.9) / 22) * w;
      symbol += path(`M${x} ${y * d}v${depth * d}`);
      if (![0, 3].includes(i % 7)) symbol += rect(x / w - 0.009, y, 0.018, depth * 0.58, ink);
    }
    return symbol;
  };
  switch (type) {
    case 'grandpiano':
      return (
        path(
          `M${-w * 0.5} ${d * 0.5}V${-d * 0.32}Q${-w * 0.48} ${-d * 0.62} ${-w * 0.12} ${-d * 0.43}C${w * 0.2} ${-d * 0.32} ${-w * 0.03} ${-d * 0.06} ${w * 0.5} ${d * 0.06}V${d * 0.5}Z`,
          color,
        ) +
        keys(0.35, 0.13) +
        path(`M${-w * 0.44} ${d * 0.27}H${w * 0.44}`)
      );
    case 'digitalpiano':
      return rect(-0.5, -0.5, 1, 0.43) + keys(-0.32, 0.22) + rect(-0.23, 0.18, 0.46, 0.32);
    case 'synthesizer':
      return (
        rect(-0.5, -0.5, 1, 0.76) +
        keys(-0.2, 0.42) +
        ellipse(-0.32, -0.36, 0.025, 0.045, ink) +
        rect(0.13, -0.43, 0.2, 0.14, ink) +
        path(
          `M${-w * 0.4} ${d * 0.48}L${w * 0.35} ${-d * 0.3}M${w * 0.4} ${d * 0.48}L${-w * 0.35} ${-d * 0.3}`,
        )
      );
    case 'drumkit':
    case 'electronicdrums': {
      const electronic = type === 'electronicdrums';
      let symbol = electronic
        ? path(`M${-w * 0.4} ${d * 0.3}V${-d * 0.18}H${w * 0.4}V${d * 0.3}`)
        : rect(-0.16, -0.48, 0.32, 0.36);
      for (const [x, y, r] of [
        [-0.18, -0.14, 0.12],
        [0.15, -0.14, 0.13],
        [-0.28, 0.2, 0.14],
        [0.28, 0.23, 0.17],
      ])
        symbol += ellipse(x, y, r, (r * w) / d, electronic ? ink : paper);
      for (const [x, y] of [
        [-0.34, -0.3],
        [0.34, -0.32],
        [-0.4, 0.02],
      ])
        symbol +=
          ellipse(x, y, 0.1, 0.09, electronic ? '#aab4ab' : '#cfb986') +
          ellipse(x, y, 0.015, 0.015, ink);
      return symbol + ellipse(0, 0.39, 0.1, 0.1, ink);
    }
    case 'electricguitar':
    case 'acousticguitar':
      return (
        path(`M${-w * 0.42} ${d * 0.45}L0 ${-d * 0.48}L${w * 0.42} ${d * 0.45}`) +
        path(
          `M0 ${-d * 0.14}C${-w * 0.4} ${-d * 0.25} ${-w * 0.16} ${d * 0.04} ${-w * 0.32} ${d * 0.12}C${-w * 0.6} ${d * 0.5} ${w * 0.6} ${d * 0.5} ${w * 0.32} ${d * 0.12}C${w * 0.16} ${d * 0.04} ${w * 0.4} ${-d * 0.25} 0 ${-d * 0.14}Z`,
          color,
        ) +
        rect(-0.055, -0.48, 0.11, 0.55, ink) +
        (type === 'acousticguitar'
          ? ellipse(0, 0.12, 0.09, 0.07, ink)
          : rect(-0.13, 0.08, 0.26, 0.04, paper))
      );
    case 'guitaramplifier':
      return (
        rect(-0.5, -0.5, 1, 1) +
        rect(-0.43, 0.3, 0.86, 0.15, ink) +
        rect(-0.17, -0.12, 0.34, 0.2, paper)
      );
    case 'djtable':
      return (
        rect(-0.5, -0.5, 1, 1) +
        rect(-0.44, -0.4, 0.33, 0.8, ink) +
        rect(0.11, -0.4, 0.33, 0.8, ink) +
        ellipse(-0.275, -0.02, 0.13, 0.28) +
        ellipse(0.275, -0.02, 0.13, 0.28) +
        rect(-0.08, -0.35, 0.16, 0.7, paper) +
        path(`M${-w * 0.035} ${-d * 0.2}V${d * 0.2}M${w * 0.035} ${-d * 0.2}V${d * 0.2}`)
      );
    case 'musicstand':
      return (
        path(`M0 0L${-w * 0.48} ${d * 0.45}M0 0L${w * 0.48} ${d * 0.45}M0 0V${-d * 0.48}`) +
        rect(-0.5, -0.3, 1, 0.35) +
        path(`M0 ${-d * 0.27}V0`)
      );
    case 'studiodesk':
      return (
        rect(-0.5, -0.5, 1, 1) +
        rect(-0.42, -0.43, 0.16, 0.3, ink) +
        rect(0.26, -0.43, 0.16, 0.3, ink) +
        rect(-0.21, -0.4, 0.42, 0.1, ink) +
        rect(-0.2, 0.12, 0.4, 0.2, paper)
      );
    case 'pooltable': {
      let symbol = rect(-0.5, -0.5, 1, 1, '#a78d6a') + rect(-0.44, -0.4, 0.88, 0.8, color);
      for (const x of [-0.44, 0, 0.44])
        for (const y of [-0.4, 0.4]) symbol += ellipse(x, y, 0.025, 0.045, ink);
      return (
        symbol +
        ellipse(0.25, 0.03, 0.014, 0.025) +
        path(`M${-w * 0.25} ${-d * 0.1}l${w * 0.06} ${d * 0.2}h${-w * 0.12}Z`)
      );
    }
    case 'tabletennis':
      return (
        rect(-0.5, -0.5, 1, 1) +
        rect(-0.47, -0.45, 0.94, 0.9, color) +
        path(`M${-w * 0.47} 0H${w * 0.47}M0 ${-d * 0.5}V${d * 0.5}`)
      );
    case 'foosball': {
      let symbol =
        rect(-0.5, -0.32, 1, 0.64, '#a78d6a') + rect(-0.44, -0.26, 0.88, 0.52, '#82957c');
      for (let i = 0; i < 8; i++) {
        const x = -0.37 + i * 0.105;
        symbol += path(`M${x * w} ${-d * 0.48}V${d * 0.48}`);
        for (const y of [-0.16, 0, 0.16])
          symbol += rect(x - 0.015, y - 0.025, 0.03, 0.05, i % 2 ? paper : ink);
      }
      return symbol;
    }
    case 'arcade':
      return (
        rect(-0.5, -0.5, 1, 1) +
        rect(-0.39, -0.36, 0.78, 0.4, ink) +
        rect(-0.5, 0.15, 1, 0.28, paper) +
        ellipse(-0.22, 0.29, 0.045, 0.04, ink) +
        ellipse(0.17, 0.27, 0.025, 0.025, color) +
        ellipse(0.29, 0.27, 0.025, 0.025, color)
      );
    default:
      return null;
  }
}
