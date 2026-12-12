import sourceCompatibility from './source-compatibility.json';
import { reactive } from 'vue';
import t0 from './en.json';
import legacyAliases from './legacy-aliases.json';

import localeOptions from './locales.json';
export const sourceEnglish = (value) =>
  Object.hasOwn(sourceCompatibility, value) ? sourceCompatibility[value] : value;

export const locales = localeOptions;
const catalogs = { en: t0 };
const loaders = import.meta.glob('./*.json');
let localeRequest = 0;
async function loadLocale(locale) {
  if (!catalogs[locale]) catalogs[locale] = (await loaders[`./${locale}.json`]()).default;
}

const available = new Set(locales.map((item) => item.code));
function readInitialLocale() {
  try {
    const previous =
      localStorage.getItem('floorplan:locale') || localStorage.getItem('huxing-lang');
    return previous === 'zht' ? 'zh-TW' : available.has(previous) ? previous : 'en';
  } catch {
    return 'en';
  }
}
export const localeState = reactive({ locale: readInitialLocale() });
export async function setLocale(locale) {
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

const missing = new Set();
export function t(id, params) {
  if (id === undefined || id === null) return '';
  const input = String(id);
  const key = Object.hasOwn(catalogs.en, input) ? input : legacyAliases[input.trim()];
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
export function englishText(id, params) {
  const key = Object.hasOwn(catalogs.en, String(id))
    ? String(id)
    : legacyAliases[String(id).trim()];
  const value = key ? catalogs.en[key] : String(id ?? '');
  if (params && typeof params === 'object')
    return value.replace(/\{([\w]+)\}/g, (_, param) => String(params[param] ?? `{${param}}`));
  return value;
}
export function translateName(value) {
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
export function missingTranslationKeys() {
  return [...missing].sort();
}
export async function initLocale() {
  await loadLocale(localeState.locale);
  document.documentElement.lang = localeState.locale;
  document.documentElement.dir = ['ar', 'fa'].includes(localeState.locale) ? 'rtl' : 'ltr';
}
