import fs from 'node:fs';
import path from 'node:path';
import { parse as parseJavaScript, parseExpression } from '@babel/parser';
import { parse as parseVue } from '@vue/compiler-sfc';
import { parse as parseTemplate } from '@vue/compiler-dom';

const english = JSON.parse(fs.readFileSync(new URL('../src/i18n/en.json', import.meta.url)));
const failures = [];
function walk(node, visit) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const value of node) walk(value, visit);
    return;
  }
  visit(node);
  for (const [key, value] of Object.entries(node))
    if (!['loc', 'extra', 'comments'].includes(key)) walk(value, visit);
}
function checkJavaScript(source, file, expression = false) {
  const ast = expression
    ? parseExpression(source, { plugins: ['typescript'] })
    : parseJavaScript(source, { sourceType: 'module', plugins: ['typescript'] });
  if (ast.comments?.length) failures.push(`${file}: remove source comments`);
  walk(ast, (node) => {
    if (node.type !== 'CallExpression' || !['t', 'tr', 'T', '$t'].includes(node.callee?.name))
      return;
    const key = node.arguments[0];
    if (key?.type === 'StringLiteral' && !Object.hasOwn(english, key.value))
      failures.push(`${file}: unknown translation key ${key.value}`);
  });
}
function checkFile(file) {
  const source = fs.readFileSync(file, 'utf8');
  if (/[\u3400-\u9fff]/u.test(source))
    failures.push(`${file}: move non-English source text to translation or fixture data`);
  if (file.endsWith('.vue')) {
    const { descriptor, errors } = parseVue(source);
    if (errors.length) {
      failures.push(`${file}: invalid Vue component`);
      return;
    }
    if (descriptor.styles.length)
      failures.push(`${file}: replace component CSS with inline Tailwind utilities`);
    const script = descriptor.scriptSetup || descriptor.script;
    if (script) checkJavaScript(script.content, file);
    if (descriptor.template) {
      function visit(node) {
        if (node.type === 3) failures.push(`${file}: remove template comments`);
        if (node.type === 5 || (node.type === 7 && node.exp)) {
          const value = node.type === 5 ? node.content : node.exp;
          if (node.name !== 'for') checkJavaScript(value.content, file, true);
        }
        for (const child of node.children || []) visit(child);
        for (const prop of node.props || []) visit(prop);
      }
      visit(parseTemplate(descriptor.template.content));
    }
  } else checkJavaScript(source, file);
}
function scan(directory) {
  for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, item.name);
    if (item.isDirectory()) scan(file);
    else if (/\.(ts|js|mjs|vue)$/.test(file)) checkFile(file);
  }
}
for (const directory of ['src', 'mcp', 'scripts', 'tests']) scan(directory);
for (const file of ['vite.config.ts', 'playwright.config.ts']) checkFile(file);
const variables = (text) =>
  [...text.matchAll(/\{(\w+)\}/g)]
    .map((match) => match[1])
    .sort()
    .join(',');
const locales = JSON.parse(fs.readFileSync('src/i18n/locales.json'));
for (const { code } of locales) {
  const dictionary = JSON.parse(fs.readFileSync(`src/i18n/${code}.json`));
  for (const [key, value] of Object.entries(english))
    if (typeof dictionary[key] === 'string' && variables(value) !== variables(dictionary[key]))
      failures.push(`${code}: placeholder mismatch in ${key}`);
}
if (failures.length) {
  console.error([...new Set(failures)].join('\n'));
  process.exitCode = 1;
} else
  console.log(
    'English source, comment-free code, inline Tailwind styles, translation references and placeholders verified.',
  );
