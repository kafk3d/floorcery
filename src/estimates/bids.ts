import { z } from 'zod';
import { currencySchema } from '../catalog/contracts.ts';
import type { Project } from '../types/project.ts';
export const refPattern = /^[A-Za-z0-9][A-Za-z0-9-]{0,47}$/;

export const bidStatuses = [
  'priced',
  'allowance',
  'included-elsewhere',
  'excluded',
  'question',
] as const;
export const bidLimits = {
  bids: 20,
  lines: 2000,
  lumpSums: 50,
  extras: 100,
  label: 160,
  note: 500,
  notes: 4000,
};
export class BidError extends Error {
  declare code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
const recordId = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-zA-Z0-9:_-]+$/);
const text = (max: number) => z.string().max(max);
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value: string) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, 'Use a real calendar date as YYYY-MM-DD.');
const amount = z.number().int().nonnegative().safe();
const ref = z
  .string()
  .regex(refPattern, 'Use the Ref from the contractor package.')
  .describe('Bill line reference from the contractor package, such as PT-WALL.');
export const bidLineSchema = z
  .object({
    ref,
    status: z
      .enum(bidStatuses)
      .describe(
        'priced (a firm price), allowance (a provisional sum that may change), included-elsewhere (covered by a lump sum or another line), excluded (not offered) or question (the contractor asked something or left it unclear).',
      ),
    amountMinor: amount
      .nullable()
      .optional()
      .describe('Line amount in minor units. Required for priced and allowance lines only.'),
    quantity: z
      .number()
      .finite()
      .nonnegative()
      .max(1e9)
      .optional()
      .describe('Quantity the contractor priced, used to spot lines that changed since.'),
    item: text(240).optional().describe('Item text as it appeared on the quote.'),
    note: text(bidLimits.note).optional(),
  })
  .strict();
export type BidLine = z.infer<typeof bidLineSchema>;
const lumpSumSchema = z
  .object({
    label: text(bidLimits.label).min(1),
    amountMinor: amount,
    covers: z
      .array(ref)
      .max(bidLimits.lines)
      .optional()
      .describe(
        'Refs of the bill lines this lump sum covers. Leave out when the quote is unclear.',
      ),
  })
  .strict();
export type BidLumpSum = z.infer<typeof lumpSumSchema>;
const extraSchema = z
  .object({ label: text(bidLimits.label).min(1), amountMinor: amount })
  .strict()
  .describe('A cost the contractor added that is not on the bill, such as skip hire.');
export type BidExtra = z.infer<typeof extraSchema>;
const contractorSchema = z
  .object({
    name: text(120).trim().min(1),
    company: text(160).optional(),
    contact: text(200).optional(),
  })
  .strict();
const fields = {
  contractor: contractorSchema,
  receivedAt: isoDate.describe('Date the quote arrived (YYYY-MM-DD).'),
  currency: currencySchema.describe('ISO 4217 currency of every amount in this quote.'),
  validUntil: isoDate.optional(),
  packageId: z
    .string()
    .regex(/^[A-Za-z0-9-]{1,40}$/)
    .optional()
    .describe('ID of the contractor package that was priced, printed on the package.'),
  packageRevision: z.number().int().nonnegative().optional(),
  packageGeneratedAt: z.string().datetime({ offset: true }).optional(),
  lines: z.array(bidLineSchema).max(bidLimits.lines),
  lumpSums: z.array(lumpSumSchema).max(bidLimits.lumpSums),
  extras: z.array(extraSchema).max(bidLimits.extras),
  notes: text(bidLimits.notes).optional(),
  totalMinor: amount.describe('Total exactly as the contractor quoted it, in minor units.'),
};
type BidShape = z.infer<z.ZodObject<{ id: typeof recordId } & typeof fields>>;
function checkBid(bid: BidShape, context: z.RefinementCtx) {
  const seen = new Set<string>();
  bid.lines.forEach((line, index) => {
    const key = line.ref.toUpperCase();
    if (seen.has(key))
      context.addIssue({
        code: 'custom',
        path: ['lines', index, 'ref'],
        message: 'Duplicate ref.',
      });
    seen.add(key);
    const needsAmount = line.status === 'priced' || line.status === 'allowance';
    if (needsAmount && !Number.isInteger(line.amountMinor))
      context.addIssue({
        code: 'custom',
        path: ['lines', index, 'amountMinor'],
        message: 'Priced and allowance lines need an amount.',
      });
    if (!needsAmount && Number.isInteger(line.amountMinor))
      context.addIssue({
        code: 'custom',
        path: ['lines', index, 'amountMinor'],
        message: 'Only priced and allowance lines carry an amount.',
      });
  });
}
export const bidSchema = z
  .object({ id: recordId, ...fields })
  .strict()
  .superRefine(checkBid);
export type Bid = z.infer<typeof bidSchema>;
export const projectBidsSchema = z.array(bidSchema).max(bidLimits.bids);
const bidInput = z
  .object({
    ...fields,
    lines: fields.lines.default([]),
    lumpSums: fields.lumpSums.default([]),
    extras: fields.extras.default([]),
    totalMinor: fields.totalMinor
      .optional()
      .describe(
        'Total as quoted in minor units. When left out it is the sum of lines, lump sums and extras.',
      ),
  })
  .strict();
export type BidInput = z.input<typeof bidInput>;
export const bidOperations = [
  z
    .object({
      type: z.literal('addBid'),
      id: recordId.optional().describe('Stable quote ID. Generated and returned when omitted.'),
      bid: bidInput,
    })
    .strict(),
  z
    .object({
      type: z.literal('updateBid'),
      id: recordId,
      patch: z
        .object(fields)
        .partial()
        .extend({
          validUntil: fields.validUntil.nullable().optional(),
          packageId: fields.packageId.nullable().optional(),
          notes: fields.notes.nullable().optional(),
        })
        .strict()
        .describe(
          'Fields to replace. Lists are replaced whole. Pass null to clear validUntil, packageId or notes.',
        ),
    })
    .strict(),
  z.object({ type: z.literal('removeBid'), id: recordId }).strict(),
];
export const bidOperationTypes = new Set(['addBid', 'updateBid', 'removeBid']);
export type BidOperation = z.infer<(typeof bidOperations)[number]>;
type BidDraft = Omit<Bid, 'totalMinor' | 'validUntil' | 'packageId' | 'notes'> & {
  totalMinor?: number;
  validUntil?: string | null;
  packageId?: string | null;
  notes?: string | null;
};
export function bidSum(bid: Pick<Bid, 'lines' | 'lumpSums' | 'extras'>): number {
  return (
    bid.lines.reduce(
      (sum, line) => sum + (Number.isInteger(line.amountMinor) ? (line.amountMinor as number) : 0),
      0,
    ) +
    bid.lumpSums.reduce((sum, item) => sum + item.amountMinor, 0) +
    bid.extras.reduce((sum, item) => sum + item.amountMinor, 0)
  );
}
function normalize(bid: BidDraft): Bid {
  for (const line of bid.lines)
    if (line.status !== 'priced' && line.status !== 'allowance') delete line.amountMinor;
  if (!Number.isInteger(bid.totalMinor)) bid.totalMinor = bidSum(bid);
  for (const key of [
    'validUntil',
    'packageId',
    'notes',
    'packageRevision',
    'packageGeneratedAt',
  ] as const)
    if (bid[key] === null || bid[key] === '') delete bid[key];
  const parsed = bidSchema.safeParse(bid);
  if (!parsed.success)
    throw new BidError('INVALID_BID', parsed.error.issues.map((issue) => issue.message).join(' '));
  return parsed.data;
}
export function applyBidOperation(project: Project, operation: BidOperation): string | null {
  project.bids ||= [];
  if (operation.type === 'addBid') {
    const id = operation.id || `bid-${globalThis.crypto.randomUUID()}`;
    if (project.bids.some((bid) => bid.id === id))
      throw new BidError('DUPLICATE_ID', `Quote already exists: ${id}`);
    if (project.bids.length >= bidLimits.bids)
      throw new BidError('LIMIT', `A project can hold at most ${bidLimits.bids} quotes.`);
    project.bids.push(normalize({ id, ...structuredClone(operation.bid) }));
    return id;
  }
  const index = project.bids.findIndex((bid) => bid.id === operation.id);
  if (index < 0) throw new BidError('NOT_FOUND', `Unknown quote: ${operation.id}`);
  if (operation.type === 'removeBid') {
    project.bids.splice(index, 1);
    if (!project.bids.length) delete project.bids;
    return null;
  }
  const { totalMinor, ...patch } = structuredClone(operation.patch);
  const next: BidDraft = { ...project.bids[index], ...patch };
  if (totalMinor !== undefined) next.totalMinor = totalMinor;
  else if (patch.lines || patch.lumpSums || patch.extras) {
    const before = project.bids[index];
    if (before.totalMinor === bidSum(before)) delete next.totalMinor;
  }
  project.bids[index] = normalize(next);
  return null;
}
export function sanitizeBids<T extends Partial<Project>>(project: T): T {
  if (project.bids !== undefined && !Array.isArray(project.bids)) delete project.bids;
  if (Array.isArray(project.bids))
    project.bids = project.bids.filter((bid) => bidSchema.safeParse(bid).success);
  if (Array.isArray(project.bids) && !project.bids.length) delete project.bids;
  return project;
}
