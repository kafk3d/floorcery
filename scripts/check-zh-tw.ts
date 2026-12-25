import fs from 'node:fs';
const entries: Record<string, string> = JSON.parse(
  fs.readFileSync(new URL('../src/i18n/zh-TW.json', import.meta.url)) as unknown as string,
);
const simplifiedOnly =
  /[\u536b\u5367\u7816\u5a74\u5355\u53cc\u6a71\u67dc\u4e66\u53a8\u5899\u56fe\u5bfc\u9009\u6237\u533a\u5385\u98d8\u957f\u53d1\u7535\u673a\u98ce\u5f00\u5173\u7ebf\u7ed8\u6d4b\u6807\u89c6\u8bbe\u8f6e\u9897\u8fc7]/u;

const warnings = Object.entries(entries).filter(([, value]) => simplifiedOnly.test(value));
for (const [key, value] of warnings) console.log(`${key}: ${value}`);
console.log(`Review candidates: ${warnings.length}`);
