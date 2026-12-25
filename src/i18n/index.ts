import sourceCompatibility from './source-compatibility.json';
import { reactive } from 'vue';
import t0 from './en.json';
import legacyAliases from './legacy-aliases.json';

import localeOptions from './locales.json';
import type { TranslateParams } from '../types/editor.ts';

type LocaleState = { locale: string };
type Catalog = Record<string, string>;

export const sourceEnglish = (value: string): string =>
  Object.hasOwn(sourceCompatibility, value) ? (sourceCompatibility as Catalog)[value] : value;

export const locales = localeOptions;
const catalogs: Record<string, Catalog> = { en: t0 };
const loaders = import.meta.glob('./*.json');
let localeRequest = 0;
async function loadLocale(locale: string): Promise<void> {
  if (!catalogs[locale])
    catalogs[locale] = (
      await (loaders[`./${locale}.json`] as () => Promise<{ default: Catalog }>)()
    ).default;
}

const available = new Set<string>(locales.map((item) => item.code));
function readInitialLocale(): string {
  try {
    const previous =
      localStorage.getItem('floorplan:locale') || localStorage.getItem('huxing-lang');
    return previous === 'zht'
      ? 'zh-TW'
      : available.has(previous as string)
        ? (previous as string)
        : 'en';
  } catch {
    return 'en';
  }
}
export const localeState = reactive<LocaleState>({ locale: readInitialLocale() });
export async function setLocale(locale: string): Promise<void> {
  if (!available.has(locale)) return;
  const request = ++localeRequest;
  await loadLocale(locale);
  if (request !== localeRequest) return;
  localeState.locale = locale;
  document.documentElement.lang = locale;
  document.documentElement.dir = ['ar', 'fa'].includes(locale) ? 'rtl' : 'ltr';
  try {
    localStorage.setItem('floorplan:locale', locale);
    localStorage.setItem('huxing-lang', locale === 'zh-TW' ? 'zht' : locale);
  } catch {}
  window.dispatchEvent(new CustomEvent('floorplan:locale-changed', { detail: locale }));
}

const missing = new Set<string>();
export function t(id: string | number | null | undefined, params?: TranslateParams): string {
  if (id === undefined || id === null) return '';
  const input = String(id);
  const key = Object.hasOwn(catalogs.en, input) ? input : (legacyAliases as Catalog)[input.trim()];
  if (!key) {
    missing.add(input);
    return input;
  }
  const current = catalogs[localeState.locale] || catalogs.en;
  let value = current[key];
  if (typeof value !== 'string' || !value.trim()) value = catalogs.en[key];
  if (params && typeof params === 'object')
    return value.replace(/\{([\w]+)\}/g, (_, param) => String(params[param] ?? `{${param}}`));
  return value;
}
export function englishText(
  id: string | number | null | undefined,
  params?: TranslateParams,
): string {
  const key = Object.hasOwn(catalogs.en, String(id))
    ? String(id)
    : (legacyAliases as Catalog)[String(id).trim()];
  const value = key ? catalogs.en[key] : String(id ?? '');
  if (params && typeof params === 'object')
    return value.replace(/\{([\w]+)\}/g, (_, param) => String(params[param] ?? `{${param}}`));
  return value;
}
export function translateName(value: string | number | null | undefined): string {
  const text = sourceEnglish(String(value ?? ''));
  const direct = t(text);
  if (direct !== text) return direct;
  const numbered = text.match(/^(.*\S)\s+(\d+)$/);
  if (numbered) {
    const base = t(numbered[1]);
    if (base !== numbered[1]) return `${base} ${numbered[2]}`;
  }
  return text;
}
export function missingTranslationKeys(): string[] {
  return [...missing].sort();
}
export async function initLocale(): Promise<void> {
  await loadLocale(localeState.locale);
  document.documentElement.lang = localeState.locale;
  document.documentElement.dir = ['ar', 'fa'].includes(localeState.locale) ? 'rtl' : 'ltr';
}
