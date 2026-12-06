import { currencyDigits } from '../catalog/contracts.js';
export function formatCurrency(value, locale = 'en', currency = 'USD') {
  if (value === null || value === undefined) return '—';
  return new Intl.NumberFormat(locale === 'zht' ? 'zh-TW' : locale, {
    style: 'currency',
    currency,
  }).format(value);
}
