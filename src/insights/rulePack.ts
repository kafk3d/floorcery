import type { Furniture } from '../types/project.ts';

export const defaultRulePack = Object.freeze({
  id: 'general',
  label: 'General residential planning guidance',
  tolerance: 20,
  bedSideAccess: 500,
  doubleBedWidth: 1400,
  bedHeadZone: 600,
  toiletSideClear: 380,
  toiletFrontClear: 530,
  workTriangleMax: 7900,
  cooktopFridgeGap: 300,
  doorSwingClearHeight: 2000,
  doorLanding: 150,
  doorApproach: 600,
  doorPassage: 600,
  windowAdjacency: 50,
  nudgeStep: 25,
  nudgeLimit: 600,
});
type RuleValues = typeof defaultRulePack;
export type RulePack = {
  readonly [K in keyof RuleValues]: RuleValues[K] extends number ? number : string;
};
export const companionTypes: [string[], string[]][] = [
  [
    ['counter', 'basecabinet', 'island', 'cabinet', 'tallcabinet'],
    [
      'counter',
      'basecabinet',
      'stove',
      'cooktop',
      'ksink',
      'dishwasher',
      'oven',
      'ovencol',
      'extractor',
      'microwave',
      'tallcabinet',
    ],
  ],
  [
    [
      'table',
      'roundtable',
      'island',
      'desk',
      'standingdesk',
      'studiodesk',
      'patiodiningset',
      'counter',
    ],
    ['chair', 'barstool', 'officechair', 'highchair', 'bench'],
  ],
  [
    ['vanity', 'bathtub', 'shower', 'showertray'],
    ['vanity', 'bathscreen', 'showertray', 'shower', 'bathtub'],
  ],
  [['tvstand', 'console'], ['tv']],
  [
    ['washer', 'dryer'],
    ['washer', 'dryer', 'laundrytower'],
  ],
  [
    ['sofa', 'cornersofa'],
    ['sofa', 'cornersofa', 'ottoman'],
  ],
];
export const fixedTypes: ReadonlySet<string> = new Set([
  'counter',
  'basecabinet',
  'uppercabinet',
  'tallcabinet',
  'island',
  'stove',
  'cooktop',
  'ksink',
  'dishwasher',
  'oven',
  'ovencol',
  'extractor',
  'toilet',
  'bidettoilet',
  'shower',
  'showertray',
  'bathtub',
  'bathscreen',
  'vanity',
  'radiator',
  'pipe',
  'accesspanel',
  'waterheater',
  'acwall',
]);
export function areCompanions(a: Pick<Furniture, 'type'>, b: Pick<Furniture, 'type'>): boolean {
  return companionTypes.some(
    ([hosts, guests]) =>
      (hosts.includes(a.type) && guests.includes(b.type)) ||
      (hosts.includes(b.type) && guests.includes(a.type)),
  );
}
