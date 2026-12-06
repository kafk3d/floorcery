import { assetRightsSchema } from './contracts.js';

export const rightsRecords = Object.freeze({
  'floorcery:rights:builtin-mit': assetRightsSchema.parse({
    id: 'floorcery:rights:builtin-mit',
    licenseId: 'MIT',
    rightsHolder: 'ecy88214 and Floorcery contributors',
    sourceUrl: 'https://github.com/kafk3d/floorcery',
    licenseUrl: 'https://github.com/kafk3d/floorcery/blob/main/LICENSE',
    attribution: 'Copyright (c) ecy88214. MIT license; preserve the license and copyright notice.',
    territories: ['*'],
    permissions: {
      publicDistribution: true,
      hostedDisplay: true,
      mcpUse: true,
      export2D: true,
      export3D: true,
      modify: true,
      cache: true,
    },
  }),
});
