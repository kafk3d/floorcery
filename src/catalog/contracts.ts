import { z } from 'zod';
import currencyExponents from './currencies.json' with { type: 'json' };
export const currencies = Object.freeze(Object.keys(currencyExponents));
const webUrl = z
  .string()
  .url()
  .refine((value) => /^https?:\/\//i.test(value), 'Use an HTTP or HTTPS source URL.');

export const identifier = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[a-zA-Z0-9:_-]+$/);
export const currencySchema = z.enum(currencies);
export const marketSchema = z
  .string()
  .regex(/^[A-Z]{2}$/)
  .nullable();
export const moneySchema = z
  .object({ amountMinor: z.number().int().nonnegative().safe(), currency: currencySchema })
  .strict();
const timestamp = z.string().datetime({ offset: true });
export const assetRightsSchema = z
  .object({
    id: identifier,
    licenseId: z.string().min(1).max(120),
    rightsHolder: z.string().min(1).max(240),
    sourceUrl: webUrl,
    licenseUrl: webUrl,
    attribution: z.string().max(1000),
    territories: z.array(z.string().regex(/^(\*|[A-Z]{2})$/)).min(1),
    expiresAt: timestamp.optional(),
    permissions: z
      .object(
        Object.fromEntries(
          [
            'publicDistribution',
            'hostedDisplay',
            'mcpUse',
            'export2D',
            'export3D',
            'modify',
            'cache',
          ].map((key) => [key, z.boolean().default(false)]),
        ),
      )
      .strict(),
  })
  .strict();
export const rateSchema = z
  .object({
    targetId: identifier,
    money: moneySchema,
    unit: z.enum(['m2', 'm', 'item', 'pack']),
    coveragePerPack: z.number().finite().positive().max(100000).optional(),
    source: z
      .object({
        kind: z.enum(['manual', 'estimate', 'legacy']),
        label: z.string().min(1).max(200),
        referenceUrl: webUrl.optional(),
        observedAt: timestamp.optional(),
      })
      .strict(),
  })
  .strict()
  .refine(
    (value) => value.unit !== 'pack' || (value.coveragePerPack as number) > 0,
    'Pack prices require coverage per pack.',
  );
export const estimateSettingsSchema = z
  .object({
    currency: currencySchema.default('USD'),
    market: marketSchema.default(null),
    floorWasteRate: z.number().finite().min(0).max(1).default(0.08),
    contingencyRate: z.number().finite().min(0).max(1).default(0),
    rates: z.array(rateSchema).max(1000).default([]),
    renovation: z.boolean().optional(),
    paintCoats: z.number().int().min(1).max(5).optional(),
    paintCoverageM2PerLiter: z.number().finite().min(1).max(40).optional(),
    wetWallTileHeight: z.number().int().min(300).max(4000).optional(),
  })
  .strict()
  .refine(
    (value) => new Set(value.rates.map((rate) => rate.targetId)).size === value.rates.length,
    'Price targets must be unique.',
  );
export const estimateSettingsWriteSchema = estimateSettingsSchema.safeExtend({
  rates: z.array(rateSchema).max(1000),
});
export const offerSchema = z
  .object({
    id: identifier,
    rightsId: identifier,
    catalogItemId: identifier,
    catalogVersion: z.number().int().positive(),
    seller: z.string().min(1).max(160),
    market: z.string().regex(/^[A-Z]{2}$/),
    money: moneySchema,
    unit: z.enum(['item', 'pack']),
    availability: z.enum(['in_stock', 'out_of_stock', 'preorder', 'unknown']),
    taxBasis: z.enum(['included', 'excluded', 'unknown']),
    sourceUrl: webUrl,
    observedAt: timestamp,
    expiresAt: timestamp,
  })
  .strict()
  .refine(
    (value) => Date.parse(value.expiresAt) > Date.parse(value.observedAt),
    'Offer expiry must follow its observation.',
  );
export const quoteReadSchema = z
  .object({
    currency: currencySchema
      .optional()
      .describe(
        'ISO 4217 currency for totals. Prices in other currencies stay unpriced; nothing is converted.',
      ),
    market: marketSchema
      .optional()
      .describe(
        'Two-letter country code of the purchase market. Offers for other markets are ignored.',
      ),
    floorWasteRate: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe('Extra flooring for cutting waste as a fraction, for example 0.1 for 10%.'),
    contingencyRate: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe('Contingency added to the priced subtotal as a fraction, for example 0.05 for 5%.'),
    renovation: z
      .boolean()
      .optional()
      .describe(
        'Include renovation work: wall and ceiling painting, wet-room and backsplash tiling, skirting and wall demolition.',
      ),
  })
  .strict();
export function canUseAsset(
  record: unknown,
  permission: string,
  {
    market = null,
    asOf = new Date().toISOString(),
  }: { market?: string | null; asOf?: string } = {},
): boolean {
  const parsed = assetRightsSchema.safeParse(record);
  if (
    !Number.isFinite(Date.parse(asOf)) ||
    !parsed.success ||
    parsed.data.permissions[permission] !== true
  )
    return false;
  if (parsed.data.expiresAt && Date.parse(parsed.data.expiresAt) <= Date.parse(asOf)) return false;
  return (
    parsed.data.territories.includes('*') ||
    (market !== null && parsed.data.territories.includes(market))
  );
}
export function currencyDigits(currency: string): number {
  return (currencyExponents as Record<string, number>)[currencySchema.parse(currency)];
}
export function majorToMinor(value: unknown, currency: string): number {
  const text = String(value).trim();
  const digits = currencyDigits(currency);
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error('Enter a nonnegative decimal price.');
  const [whole, fraction = ''] = text.split('.');
  if (fraction.length > digits && /[1-9]/.test(fraction.slice(digits)))
    throw new Error('Price precision exceeds this currency.');
  const minor =
    BigInt(whole) * 10n ** BigInt(digits) +
    BigInt(fraction.slice(0, digits).padEnd(digits, '0') || '0');
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Price is too large.');
  return Number(minor);
}
export function minorToMajor(amountMinor: number, currency: string): number {
  return amountMinor / 10 ** currencyDigits(currency);
}
export function formatMoney(
  amountMinor: number | null | undefined,
  currency: string,
  locale: string = 'en',
): string {
  if (amountMinor === null || amountMinor === undefined) return '—';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: currencyDigits(currency),
    maximumFractionDigits: currencyDigits(currency),
  }).format(minorToMajor(amountMinor, currency));
}

const amount = z.number().int().nonnegative().safe();
const quantity = z.number().finite().nonnegative();
export const savedQuoteSchema = z
  .object({
    id: identifier,
    label: z.string().min(1).max(120),
    baseRevision: z.number().int().nonnegative(),
    requestId: identifier,
    quote: z
      .object({
        schemaVersion: z.literal(1),
        asOf: timestamp,
        projectRevision: z.number().int().nonnegative().nullable(),
        currency: currencySchema,
        market: marketSchema,
        scope: z.enum([
          'modeled-products-and-flooring',
          'modeled-products-flooring-and-renovation',
        ]),
        rows: z
          .array(
            z
              .object({
                id: identifier,
                name: z.string(),
                category: z.enum([
                  'Flooring',
                  'Furniture',
                  'Painting',
                  'Tiling',
                  'Carpentry',
                  'Demolition',
                  'Construction',
                  'Services',
                  'Stairs',
                ]),
                netQuantity: quantity,
                requiredQuantity: quantity,
                purchaseQuantity: quantity,
                coverageQuantity: quantity,
                purchaseUnit: z.enum(['m2', 'm', 'pack', 'item']),
                status: z.enum(['priced', 'unpriced', 'owned']),
                amountMinor: amount.nullable(),
                unitPriceMinor: amount.nullable(),
                currency: currencySchema,
                total: quantity.nullable(),
                unitPrice: quantity.nullable(),
                quantity,
                unit: z.string(),
                reason: z.string().nullable(),
                source: z
                  .object({
                    kind: z.enum(['manual', 'estimate', 'legacy', 'offer']),
                    label: z.string(),
                  })
                  .passthrough()
                  .nullable(),
              })
              .passthrough(),
          )
          .max(11000),
        totals: z
          .object({
            knownSubtotalMinor: amount,
            contingencyMinor: amount,
            knownTotalMinor: amount,
            totalMinor: amount.nullable(),
          })
          .strict(),
        coverage: z
          .object({
            totalLines: amount,
            pricedLines: amount,
            ownedLines: amount,
            unpricedLines: amount,
            complete: z.boolean(),
          })
          .strict(),
        settings: estimateSettingsSchema,
        area: quantity,
        subtotal: quantity,
        contingency: quantity,
        total: quantity.nullable(),
        exclusions: z.array(z.string()),
        assumptions: z.string(),
        renovation: z.object({}).passthrough().optional(),
      })
      .strict(),
  })
  .strict();

export function minorToDecimal(amountMinor: number, currency: string): string {
  moneySchema.parse({ amountMinor, currency });
  const digits = currencyDigits(currency),
    divisor = 10n ** BigInt(digits),
    amount = BigInt(amountMinor);
  return (
    String(amount / divisor) + (digits ? '.' + String(amount % divisor).padStart(digits, '0') : '')
  );
}
export function localizedPriceToMinor(
  value: unknown,
  currency: string,
  locale: string = 'en',
): number {
  const separator =
    new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === 'decimal')
      ?.value || '.';
  return majorToMinor(String(value).trim().replace(separator, '.'), currency);
}
