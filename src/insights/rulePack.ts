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
export const companionTypes = [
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
export const fixedTypes = new Set([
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
export function areCompanions(a, b) {
  return companionTypes.some(
    ([hosts, guests]) =>
      (hosts.includes(a.type) && guests.includes(b.type)) ||
      (hosts.includes(b.type) && guests.includes(a.type)),
  );
}
