import { assetRightsSchema } from './contracts.js';

export const rightsRecords = Object.freeze({
  'floorcery:rights:polyhaven-cc0': assetRightsSchema.parse({
    id: 'floorcery:rights:polyhaven-cc0',
    licenseId: 'CC0-1.0',
    rightsHolder: 'Poly Haven contributing artists',
    sourceUrl: 'https://polyhaven.com',
    licenseUrl: 'https://polyhaven.com/license',
    attribution:
      'CC0 assets from Poly Haven. See public/catalog/ATTRIBUTION.md for individual artists and sources.',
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
  'floorcery:rights:product-reference': assetRightsSchema.parse({
    id: 'floorcery:rights:product-reference',
    licenseId: 'MIT',
    rightsHolder: 'Floorcery contributors (geometry); product names belong to their owners',
    sourceUrl: 'https://github.com/kafk3d/floorcery/blob/main/docs/PRODUCT_REFERENCES.md',
    licenseUrl: 'https://github.com/kafk3d/floorcery/blob/main/LICENSE',
    attribution:
      'Product names, article numbers, and dimensions identify products of their respective owners and come from their public product pages. Floorcery is not affiliated with or endorsed by them. Geometry is a generic Floorcery approximation.',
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
