import type { RoomUse } from '../insights/roomUses.ts';
import type { SpacingLimits } from '../insights/rules/wallSpacing.ts';

export const heightTypes = ['socket', 'dataoutlet', 'switch', 'sconce'] as const;
export type HeightType = (typeof heightTypes)[number];
export type CountStep = { above: number; count: number; per?: number };
export type StandardCheck =
  | {
      kind: 'mountingHeight';
      types: readonly HeightType[];
      min?: number;
      max?: number;
      uses?: readonly RoomUse[];
    }
  | {
      kind: 'wetZone';
      types: readonly HeightType[];
      distance: number;
      below?: number;
      unlessSmaller?: boolean;
    }
  | {
      kind: 'socketCount';
      rooms: Readonly<Partial<Record<RoomUse, readonly CountStep[]>>>;
      longerThan?: number;
    }
  | ({ kind: 'spacing'; uses: readonly RoomUse[] } & SpacingLimits)
  | { kind: 'basinSocket'; uses: readonly RoomUse[]; distance: number };
export type Standard = {
  id: string;
  country: string;
  name: string;
  scope: string;
  source: string;
  checks: readonly StandardCheck[];
};

export const standardIds = [
  'fr-nf-c-15-100',
  'fr-accessibility-2015',
  'gb-approved-document-m',
  'gb-bs-7671-701',
  'us-nfpa-70',
  'us-fair-housing-act',
] as const;
export type StandardId = (typeof standardIds)[number];

const otherRoom: readonly CountStep[] = [
  { above: 0, count: 0 },
  { above: 4, count: 1 },
];
export const standards: readonly (Standard & { id: StandardId })[] = Object.freeze([
  {
    id: 'fr-nf-c-15-100',
    country: 'FR',
    name: 'ui.standards.fr.nfc.name',
    scope: 'ui.standards.fr.nfc.scope',
    source: 'https://www.legrand.fr/actualites/norme-nf-c-15-100-les-prises-de-courant',
    checks: [
      { kind: 'mountingHeight', types: ['socket'], min: 50 },
      { kind: 'wetZone', types: ['socket', 'switch'], distance: 600, below: 2250 },
      {
        kind: 'socketCount',
        rooms: {
          living: [
            { above: 0, count: 5, per: 4 },
            { above: 28, count: 7 },
          ],
          bedroom: [{ above: 0, count: 3 }],
          kitchen: [
            { above: 0, count: 3 },
            { above: 4, count: 6 },
          ],
          bathroom: otherRoom,
          hallway: otherRoom,
          entry: otherRoom,
          dining: otherRoom,
          office: otherRoom,
          storage: otherRoom,
          laundry: otherRoom,
        },
      },
    ],
  },
  {
    id: 'fr-accessibility-2015',
    country: 'FR',
    name: 'ui.standards.fr.accessibility.name',
    scope: 'ui.standards.fr.accessibility.scope',
    source:
      'https://www.ain.gouv.fr/contenu/telechargement/8751/79161/file/2016NoteAnalyseDecretArreteLogementV3.pdf',
    checks: [
      { kind: 'mountingHeight', types: ['switch'], min: 900, max: 1300 },
      { kind: 'mountingHeight', types: ['socket', 'dataoutlet'], max: 1300 },
    ],
  },
  {
    id: 'gb-approved-document-m',
    country: 'GB',
    name: 'ui.standards.gb.part.m.name',
    scope: 'ui.standards.gb.part.m.scope',
    source:
      'https://assets.publishing.service.gov.uk/media/5a7f8a82ed915d74e622b17b/BR_PDF_AD_M1_2015_with_2016_amendments_V3.pdf',
    checks: [
      {
        kind: 'mountingHeight',
        types: ['socket', 'dataoutlet', 'switch'],
        min: 450,
        max: 1200,
        uses: ['living', 'bedroom', 'kitchen', 'dining', 'office'],
      },
    ],
  },
  {
    id: 'gb-bs-7671-701',
    country: 'GB',
    name: 'ui.standards.gb.bs.name',
    scope: 'ui.standards.gb.bs.scope',
    source: 'https://certio.uk/guides/bathroom-zones-section-701',
    checks: [
      { kind: 'wetZone', types: ['socket'], distance: 2500 },
      { kind: 'wetZone', types: ['switch'], distance: 600, below: 2250 },
    ],
  },
  {
    id: 'us-nfpa-70',
    country: 'US',
    name: 'ui.standards.us.nec.name',
    scope: 'ui.standards.us.nec.scope',
    source:
      'https://www.ecmweb.com/national-electrical-code/code-basics/article/20901808/receptacles-in-dwellings',
    checks: [
      {
        kind: 'spacing',
        surface: 'wall',
        uses: ['living', 'bedroom', 'kitchen', 'dining', 'office'],
        reach: 1830,
        minWidth: 610,
        above: 0,
        below: 1680,
      },
      {
        kind: 'spacing',
        surface: 'worktop',
        uses: ['living', 'kitchen', 'dining'],
        reach: 610,
        minWidth: 305,
        above: 850,
        below: 1420,
      },
      { kind: 'basinSocket', uses: ['bathroom', 'toilet'], distance: 915 },
      { kind: 'socketCount', rooms: { hallway: [{ above: 0, count: 1 }] }, longerThan: 3050 },
      { kind: 'socketCount', rooms: { laundry: [{ above: 0, count: 1 }] } },
      { kind: 'wetZone', types: ['socket'], distance: 915, below: 2440, unlessSmaller: true },
      { kind: 'mountingHeight', types: ['switch'], max: 2007 },
    ],
  },
  {
    id: 'us-fair-housing-act',
    country: 'US',
    name: 'ui.standards.us.fha.name',
    scope: 'ui.standards.us.fha.scope',
    source:
      'https://www.corada.com/documents/24-cfr-100-fhag/requirement-5-light-switches-electrical-outlets-thermostats-and-other-environmental-controls-in-accessible-locations',
    checks: [
      { kind: 'mountingHeight', types: ['socket', 'dataoutlet', 'switch'], min: 380, max: 1220 },
    ],
  },
]);
export const findStandard = (id: string): Standard | undefined =>
  standards.find((standard) => standard.id === id);
export function requiredSockets(
  check: Extract<StandardCheck, { kind: 'socketCount' }>,
  use: RoomUse | null,
  area: number,
): number {
  const step = (use && check.rooms[use])?.findLast((value) => area > value.above);
  if (!step) return 0;
  return Math.max(step.count, step.per ? Math.floor(area / step.per) : 0);
}
