import { createProjectQuote } from '../../estimates/quoteEngine.ts';
import { finding } from '../context.ts';
import type { Finding, InsightContext } from '../context.ts';

export function estimateRules(context: InsightContext): Finding[] {
  if (!context.project.estimateSettings?.rates?.length) return [];
  let quote;
  try {
    quote = createProjectQuote(context.project, { catalog: context.catalog });
  } catch {
    return [];
  }
  const { unpricedLines, totalLines } = quote.coverage;
  if (!unpricedLines) return [];
  return [
    finding('estimate.partial', 'info', ['project'], {
      title: 'ui.insights.estimate.title',
      detail: 'ui.insights.estimate.detail',
      params: { count: unpricedLines, total: totalLines },
      summary: `${unpricedLines} of ${totalLines} estimate lines have no price, so the total is incomplete.`,
      furnitureIds: [],
      roomId: null,
      at: null,
      fix: null,
    }),
  ];
}
