import { readFile, writeFile } from 'node:fs/promises';
import { Resvg } from '@resvg/resvg-js';
const source = await readFile(new URL('../src/assets/floorcery-mark.svg', import.meta.url), 'utf8');
for (const [width, name] of [
  [64, 'floorcery-logo.png'],
  [128, 'floorcery-logo@2x.png'],
] as const) {
  const image = new Resvg(source, { fitTo: { mode: 'width', value: width } }).render().asPng();
  await writeFile(new URL(`../src/assets/${name}`, import.meta.url), image);
}
