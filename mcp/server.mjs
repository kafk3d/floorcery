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
const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
const edit = (destructive) => ({
  readOnlyHint: false,
  destructiveHint: destructive,
  idempotentHint: true,
  openWorldHint: false,
});
server.registerTool(
  'list_sessions',
  {
    title: 'List editor sessions',
    description:
      'List open Floorcery tabs that have explicitly enabled agent access, with the session ID each tool needs. Call this first and pick the session the user means.',
    inputSchema: {},
    annotations: readOnly,
  },
  async () => {
    try {
      return textResult(await bridgeRequest('/sessions'));
    } catch (error) {
      return { ...textResult({ error: error.message }), isError: true };
    }
  },
);
function register(name, title, description, schema, annotations) {
  server.registerTool(
    name,
    { title, description, inputSchema: { sessionId, ...schema }, annotations },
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
  'Read project',
  'Read the current project, revision, rooms, stable object IDs, coordinate conventions and available floor materials. Use the returned revision as expectedRevision for edits.',
  {},
  readOnly,
);
register(
  'search_catalog',
  'Search furniture catalog',
  'Find furniture by English type, name, category, brand, series, or manufacturer article number, optionally limited by maximum dimensions. Brand products (identity "manufacturer") have dimensions from the maker\'s public product page and approximate appearance. Use the returned catalogId when adding furniture.',
  catalogSearchSchema.shape,
  readOnly,
);
register(
  'get_catalog_item',
  'Read catalog item',
  'Read the full record for one catalog variant found with search_catalog, before placing it or quoting it. Returns its dimensions in millimetres, whether it is a generic preset or a real product (with brand, article number and source page), whether it is drawn as generated geometry or a textured model, its planning clearances, and the license that governs its use.',
  { id: z.string().min(1).max(160).describe('Catalog variant ID returned by search_catalog.') },
  readOnly,
);
register(
  'get_estimate',
  'Read cost estimate',
  'Read quantities, original-currency prices, provenance, missing prices and exclusions. Does not change the project. Set prices with setEstimateSettings and freeze a quote with saveQuote through apply_batch.',
  quoteReadSchema.shape,
  readOnly,
);
register(
  'apply_batch',
  'Apply edit batch',
  'Apply up to 100 architecture, opening, room, measurement and furniture operations atomically as one undo step. Read get_project_schema for operation definitions. Stale revisions are rejected, and repeating a requestId returns the original result.',
  batchSchema.shape,
  edit(true),
);
register(
  'get_project_schema',
  'Read project schemas',
  'Discover full project, floor-plan and batch JSON schemas. Read this before creating architecture or importing a project.',
  {},
  readOnly,
);
register(
  'set_floor_plan',
  'Set floor plan',
  'Build or replace the entire floor plan: walls, room polygons, doors, windows and ceiling height. Furniture is preserved by default; set preserveFurniture=false for a fresh design. One undoable revision.',
  setFloorPlanSchema.shape,
  edit(true),
);
register(
  'replace_project',
  'Replace project',
  'Import or replace the entire native project snapshot, including all architecture, furniture, room settings and measurements. Read get_project_schema first. Requires the current revision and a unique requestId. One undo step.',
  replaceProjectSchema.shape,
  edit(true),
);
register(
  'diagnostics',
  'Check layout issues',
  'Check the current layout after placing or moving furniture. Returns the project revision, a summary, and a list of findings, each with a kind (collision, clearance or walkway), a severity and the furniture ID involved. Findings are suggestions, not building-code checks, and the tool changes nothing.',
  {},
  readOnly,
);
register(
  'undo_agent_batch',
  'Undo agent batch',
  'Undo the latest agent batch only if no subsequent project edit has occurred. Pass the revision that batch produced.',
  {
    expectedRevision: z
      .number()
      .int()
      .nonnegative()
      .describe('Project revision returned by the batch being undone.'),
  },
  { ...edit(false), idempotentHint: false },
);
register(
  'set_view',
  'Switch 2D or 3D view',
  'Switch what the open editor shows between the 2D plan and the 3D scene, usually before capture_view. It only changes the display, never the project, and can be switched back at any time.',
  { mode: z.enum(['2d', '3d']).describe('View to show: 2d plan or 3d scene.') },
  edit(false),
);
register(
  'capture_view',
  'Capture editor view',
  'Capture the current editor canvas as a PNG image for visual inspection. Call set_view first to choose 2D or 3D.',
  {},
  readOnly,
);
await server.connect(new StdioServerTransport());
