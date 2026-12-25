import bundledAssets from '../../catalog/bundledAssets.json' with { type: 'json' };
import { canUseAsset } from '../../catalog/contracts.ts';
import { rightsRecords } from '../../catalog/rights.ts';
import { catalog } from '../../services/catalogIndex.ts';
import { isSizePreset } from '../../data/furnitureSizePresets.ts';
import type { CatalogItem } from '../../types/catalog.ts';
import type { Furniture } from '../../types/project.ts';
type ModelCatalogItem = CatalogItem & { modelKey: string };
type BundledAsset = { file: string; licenseId: string };

const models = new Map<string | undefined, ModelCatalogItem>(
  catalog
    .filter((item) => item.modelKey)
    .map((item): [string, ModelCatalogItem] => [item.id, item as ModelCatalogItem]),
);
const references = new Set<string | undefined>(
  catalog.filter((item) => item.product).map((item) => item.id),
);
const images = new Map<string, 'loading' | 'ready' | 'unavailable'>();
const bareSurfaces = new Set(['table', 'roundtable', 'desk', 'coffeetable', 'sidetable', 'bench']);
const standaloneSurfaces = new Set(['coffeetable', 'sidetable', 'desk', 'bench']);
const technicalTypes = /^(door|window|wall|stair|balcony|roomzone)/;

export const furnitureSurfacePatterns = `<pattern id="furniture-grain" width="360" height="90" patternUnits="userSpaceOnUse" patternTransform="rotate(-6)">
  <path d="M-20 27C57 20 99 40 170 27S283 16 380 28M-10 67Q90 57 175 66T380 66" fill="none" stroke="#432f22" stroke-width="1.75" opacity=".23"/>
  <path d="M-20 37C57 30 99 50 170 37S283 26 380 38M-10 74Q90 64 175 73T380 73" fill="none" stroke="#fff9ee" stroke-width="1.75" opacity=".38"/>
</pattern>`;

export function furnitureSurface(
  type: string,
  w: number,
  d: number,
  color: string,
  item: Pick<Furniture, 'catalogItemId'> | null | undefined,
  furnished: boolean,
): string {
  const reference = references.has(item?.catalogItemId) || isSizePreset(item?.catalogItemId);
  if (!(reference ? bareSurfaces.has(type) : furnished && standaloneSurfaces.has(type))) return '';
  const fill = /^#[\da-f]{6}$/i.test(color) ? color : '#c5ad8c';
  const inset = Math.min(w, d) * 0.035;
  const stroke = 'stroke="#584d42" stroke-width="1" vector-effect="non-scaling-stroke"';
  const [red, green, blue] = fill
    .slice(1)
    .match(/../g)!
    .map((value) => parseInt(value, 16));
  const grain = furnished && red - blue > 21 && red >= green && green >= blue;
  if (type === 'roundtable')
    return `<ellipse rx="${w / 2}" ry="${d / 2}" fill="${fill}" ${stroke}/>${grain ? `<ellipse data-furniture-finish rx="${w / 2 - inset}" ry="${d / 2 - inset}" fill="url(#furniture-grain)" pointer-events="none"/>` : ''}<ellipse rx="${w / 2 - inset}" ry="${d / 2 - inset}" fill="none" stroke="#fff" stroke-opacity=".38" vector-effect="non-scaling-stroke"/>`;
  const radius = Math.min(w, d) * 0.055;
  const inside = `x="${inset - w / 2}" y="${inset - d / 2}" width="${w - inset * 2}" height="${d - inset * 2}" rx="${radius / 2}"`;
  return `<rect x="${-w / 2}" y="${-d / 2}" width="${w}" height="${d}" rx="${radius}" fill="${fill}" ${stroke}/>${grain ? `<rect data-furniture-finish ${inside} fill="url(#furniture-grain)" pointer-events="none"/>` : ''}<rect ${inside} fill="none" stroke="#fff" stroke-opacity=".38" vector-effect="non-scaling-stroke"/>`;
}

export function furnitureIllustrationUrl(
  type: string,
  color: string | undefined,
  item: Pick<Furniture, 'catalogItemId' | 'representationId'>,
  preview: boolean = false,
): string {
  const variant = models.get(item?.catalogItemId);
  if (
    !variant ||
    variant.type !== type ||
    (color && color.toLowerCase() !== variant.color.toLowerCase()) ||
    (item.representationId && item.representationId !== variant.representationId) ||
    !Object.hasOwn(bundledAssets, variant.modelKey) ||
    (bundledAssets as Record<string, BundledAsset>)[variant.modelKey].licenseId !== 'CC0-1.0' ||
    !canUseAsset((rightsRecords as Record<string, unknown>)[variant.rightsId], 'hostedDisplay') ||
    !canUseAsset((rightsRecords as Record<string, unknown>)[variant.rightsId], 'export2D')
  )
    return '';
  return `${import.meta.env?.BASE_URL || '/'}catalog/${preview ? 'previews' : 'plan'}/${variant.modelKey}.webp`;
}

export function furnitureIllustrationMarkup(url: string, w: number, d: number): string {
  return `<image data-plan-illustration href="${url}" x="${-w / 2}" y="${-d / 2}" width="${w}" height="${d}" preserveAspectRatio="none" pointer-events="none"/>`;
}

export function illustrationReady(url: string, onReady: () => void): boolean {
  if (!url) return false;
  if (!images.has(url)) {
    images.set(url, 'loading');
    const image = new Image();
    image.src = url;
    image.decode().then(
      () => {
        images.set(url, 'ready');
        onReady();
      },
      () => images.set(url, 'unavailable'),
    );
  }
  return images.get(url) === 'ready';
}

export function furnishedPlanSymbol(
  type: string,
  w: number,
  d: number,
  vector: string,
  url: string,
  technical: boolean,
): string {
  if (technical || technicalTypes.test(type)) return vector;
  if (!url) return `<g data-furniture-surface filter="url(#furn-shadow)">${vector}</g>`;
  return `<g data-furniture-linework display="none">${vector}</g>
    ${furnitureIllustrationMarkup(url, w, d)}
    <rect data-furniture-illustration-target x="${-w / 2}" y="${-d / 2}" width="${w}" height="${d}" fill="transparent" pointer-events="all"/>`;
}

export function technicalFurnitureLayer(layer: Element): string {
  const clone = layer.cloneNode(true) as Element;
  clone
    .querySelectorAll('[data-furniture-linework]')
    .forEach((item) => item.removeAttribute('display'));
  clone
    .querySelectorAll(
      '[data-plan-illustration], [data-furniture-illustration-target], [data-furniture-finish]',
    )
    .forEach((item) => item.remove());
  clone
    .querySelectorAll('[data-furniture-surface]')
    .forEach((item) => item.removeAttribute('filter'));
  return clone.innerHTML;
}

const encodedImages = new Map<string, Promise<string>>();

export async function embedPlanIllustrations(svg: Element): Promise<void> {
  const illustrations = [...svg.querySelectorAll('image[data-plan-illustration]')];
  await Promise.all(
    illustrations.map(async (illustration) => {
      const url = illustration.getAttribute('href') as string;
      if (!encodedImages.has(url)) {
        encodedImages.set(
          url,
          fetch(url)
            .then((response) => {
              if (!response.ok) throw new Error('Furniture illustration unavailable.');
              return response.blob();
            })
            .then(
              (blob) =>
                new Promise<string>((resolve, reject) => {
                  const reader = new FileReader();
                  reader.onload = () => resolve(reader.result as string);
                  reader.onerror = reject;
                  reader.readAsDataURL(blob);
                }),
            )
            .catch(() => {
              encodedImages.delete(url);
              return '';
            }),
        );
      }
      const source = await encodedImages.get(url);
      if (source) illustration.setAttribute('href', source);
      else {
        illustration
          .parentElement!.querySelector('[data-furniture-linework]')
          ?.removeAttribute('display');
        illustration.remove();
      }
    }),
  );
}
