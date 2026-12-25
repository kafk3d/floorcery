import { currencyDigits } from '../catalog/contracts.ts';
export function formatCurrency(
  value: number | null | undefined,
  locale: string = 'en',
  currency: string = 'USD',
): string {
  if (value === null || value === undefined) return '—';
  return new Intl.NumberFormat(locale === 'zht' ? 'zh-TW' : locale, {
    style: 'currency',
    currency,
  }).format(value);
}
