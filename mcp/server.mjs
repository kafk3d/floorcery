import { readFile } from 'node:fs/promises';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { batchSchema, replaceProjectSchema, setFloorPlanSchema } from '../src/editor/editorApi.js';
import { catalogSearchSchema } from '../src/services/catalogIndex.js';
import { quoteReadSchema } from '../src/catalog/contracts.js';
import { configPath } from './bridge.mjs';

async function bridgeRequest(path, body) {
  let config;
  try {
    config = JSON.parse(await readFile(configPath, 'utf8'));
  } catch {
    throw Error('Start Floorcery with npm run dev, then enable agents in the editor.');
  }
  const response = await fetch(`http://127.0.0.1:${config.port}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(35000),
  });
  const result = await response.json();
  if (!response.ok)
    throw Error(typeof result.error === 'string' ? result.error : JSON.stringify(result.error));
  return result;
}
const server = new McpServer(
  { name: 'floorcery', version: '0.1.0' },
  {
    instructions:
      'List sessions first and explicitly choose the editor session. Read the project and catalog before editing. All dimensions are millimetres. Use apply_batch with the current revision and a unique requestId. Reuse that requestId only for an identical retry. Batches produce one undo step. Read diagnostics after edits; they are advisory.',
  },
);
const sessionId = z.string().min(1).describe('The editor session ID returned by list_sessions.');
const textResult = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }] });
server.registerTool(
  'list_sessions',
  {
    description: 'List open Floorcery tabs that have explicitly enabled agent access.',
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => {
    try {
      return textResult(await bridgeRequest('/sessions'));
    } catch (error) {
      return { ...textResult({ error: error.message }), isError: true };
    }
  },
);
function register(name, description, schema, readOnly = false) {
  server.registerTool(
    name,
    { description, inputSchema: { sessionId, ...schema }, annotations: { readOnlyHint: readOnly } },
    async ({ sessionId, ...args }) => {
      try {
        const response = await bridgeRequest('/rpc', { sessionId, method: name, args });
        if (response.error) return { ...textResult(response.error), isError: true };
        if (name === 'capture_view')
          return {
            content: [
              { type: 'image', mimeType: response.result.mimeType, data: response.result.data },
            ],
          };
        return textResult(response.result);
      } catch (error) {
        return { ...textResult({ error: error.message }), isError: true };
      }
    },
  );
}
register(
  'get_project',
  'Read the current project, revision, rooms, stable object IDs, coordinate conventions and available floor materials.',
  {},
  true,
);
register(
  'search_catalog',
  'Find furniture by English type, name, category, brand, series, or manufacturer article number. Brand products (identity "manufacturer") have dimensions from the maker\'s public product page and approximate appearance. Use the returned catalogId when adding furniture.',
  catalogSearchSchema.shape,
  true,
);
register(
  'get_catalog_item',
  'Read a catalog variant, immutable identity, representation and explicit usage rights.',
  { id: z.string().min(1).max(160) },
  true,
);
register(
  'get_estimate',
  'Read quantities, original-currency prices, provenance, missing prices and exclusions. Does not change the project. Set prices with setEstimateSettings and freeze a quote with saveQuote through apply_batch.',
  quoteReadSchema.shape,
  true,
);
register(
  'apply_batch',
  'Apply up to 100 architecture, opening, room, measurement and furniture operations atomically as one undo step. Read get_project_schema for operation definitions. Stale revisions are rejected.',
  batchSchema.shape,
);
register(
  'get_project_schema',
  'Discover full project, floor-plan and batch JSON schemas. Read this before creating architecture or importing a project.',
  {},
  true,
);
register(
  'set_floor_plan',
  'Build or replace the entire floor plan: walls, room polygons, doors, windows and ceiling height. Furniture is preserved by default; set preserveFurniture=false for a fresh design. One undoable revision.',
  setFloorPlanSchema.shape,
);
register(
  'replace_project',
  'Import or replace the entire native project snapshot, including all architecture, furniture, room settings and measurements. Read get_project_schema first. Requires the current revision and a unique requestId. One undo step.',
  replaceProjectSchema.shape,
);
register('diagnostics', 'Inspect advisory collision, clearance and walkway checks.', {}, true);
register(
  'undo_agent_batch',
  'Undo the latest agent batch only if no subsequent project edit has occurred.',
  { expectedRevision: z.number().int().nonnegative() },
);
register('set_view', 'Switch the open editor between its 2D plan and 3D scene.', {
  mode: z.enum(['2d', '3d']),
});
register(
  'capture_view',
  'Capture the current editor canvas as a PNG for visual inspection.',
  {},
  true,
);
await server.connect(new StdioServerTransport());
