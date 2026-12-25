import type { FurniturePatch } from './project.ts';

export type Clearances = { front?: number; back?: number; left?: number; right?: number };
export type ProductReference = {
  brand: string;
  series: string;
  name: string;
  variant: string;
  articleNumber: string;
  market: string;
  url: string;
  retrievedAt: string;
  type: string;
  w: number;
  d: number;
  h?: number;
  color: string;
};
export type LibraryMetadata = {
  id?: string;
  legacyId?: string;
  assetId?: string;
  labelKey?: string;
  rightsId?: string;
  modelKey?: string;
  sourceUrl?: string;
  tags?: string[];
  clearances?: Clearances;
  defaults?: FurniturePatch;
  product?: Partial<ProductReference>;
};
export type LibraryItem = [
  type: string,
  name: string,
  width: number,
  depth: number,
  color: string,
  metadata?: LibraryMetadata,
];
export type ModelLibraryItem = [
  type: 'customglb',
  name: string,
  width: number,
  depth: number,
  color: string,
  modelId: string,
];
export type LibraryCategory = { cat: string; items: LibraryItem[] };
export type Library = LibraryCategory[];
export type CatalogItem = {
  id: string;
  aliases?: string[];
  assetId?: string;
  representationId: string;
  representation: 'mesh' | 'procedural';
  rightsId: string;
  fidelity: 'manufacturer' | 'generic';
  identity: 'manufacturer' | 'generic';
  appearance: 'approximate' | 'source_mesh' | 'generic';
  version: number;
  license: string;
  type: string;
  name: string;
  w: number;
  d: number;
  h?: number;
  color: string;
  category: string;
  section: string;
  rooms: string[];
  defaults: FurniturePatch;
  tags: string[];
  clearances: Clearances;
  dimensionSource: string;
  product?: Partial<ProductReference>;
  modelKey?: string;
  sourceUrl?: string;
  labelKey?: string;
};
export type Material = { name: string; sw: string };
export type Materials = Record<string, Material>;
