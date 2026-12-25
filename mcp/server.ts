import { readFile } from 'node:fs/promises';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  batchSchema,
  proposalSchema,
  replaceProjectSchema,
  setFloorPlanSchema,
  insightsInputSchema,
} from '../src/editor/editorApi.ts';
import { catalogSearchSchema } from '../src/services/catalogIndex.ts';
import { planToolSchemas } from '../src/services/planToolSchemas.ts';
import { quoteReadSchema } from '../src/catalog/contracts.ts';
import { findNotesSchema } from '../src/homeRecord/notes.ts';
import { compareBidsSchema } from '../src/estimates/bidComparison.ts';
import {
  replacementFitDescription,
  replacementFitSchema,
} from '../src/homeRecord/replacementFit.ts';
import { renderRequestSchema } from '../src/render/renderRequest.ts';
import { configPath } from './bridge.ts';

type BridgeResponse = { error?: unknown; result?: unknown };
type ImageResult = { mimeType: string; data: string };
async function bridgeRequest(path: string, body?: unknown): Promise<BridgeResponse> {
  let config: { port: number; token: string };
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
  const result: BridgeResponse = await response.json();
  if (!response.ok)
    throw Error(typeof result.error === 'string' ? result.error : JSON.stringify(result.error));
  return result;
}
const server = new McpServer(
  { name: 'floorcery', version: '0.1.0' },
  {
    instructions:
      'List sessions first and explicitly choose the editor session. The browser keeps several plans; every tool except the plan tools works on the open plan. Call list_plans to see them, and create_plan or duplicate_plan for a new home or a variant instead of overwriting the open plan unless the user asked to change it. Read the project and catalog before editing. All dimensions are millimetres. Use apply_batch with the current revision and a unique requestId. Reuse that requestId only for an identical retry. Batches produce one undo step. Read diagnostics after edits; they are advisory. Use get_insights to see what the plan still needs, and prefer propose_batch for changes the user did not ask for: the user approves or rejects each proposal in the editor. Use find_notes to answer questions about the home from its recorded notes, and record facts with addNote with an honest source: never mark an inferred fact as measured, and leave unknown facts out. Record contractor quotes with addBid exactly as quoted and read compare_bids to explain differences and gaps; never call one contractor better. A plan is one building: put its storeys in levels (addLevel), not in separate plans, and target a level with levelId on a batch or operation.',
  },
);
const sessionId = z.string().min(1).describe('The editor session ID returned by list_sessions.');
const levelId = z
  .string()
  .regex(/^[a-zA-Z0-9:_-]{1,60}$/)
  .optional()
  .describe('Level ID from get_project levels. Defaults to every level, or the active level.');
const textResult = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value) }],
});
const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
const edit = (destructive: boolean) => ({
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
      return { ...textResult({ error: (error as Error).message }), isError: true };
    }
  },
);
function register(
  name: string,
  title: string,
  description: string,
  schema: z.ZodRawShape,
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  },
) {
  server.registerTool(
    name,
    { title, description, inputSchema: { sessionId, ...schema }, annotations },
    async ({ sessionId, ...args }: { sessionId: string; [key: string]: unknown }) => {
      try {
        const response = await bridgeRequest('/rpc', { sessionId, method: name, args });
        if (response.error) return { ...textResult(response.error), isError: true };
        if (name === 'capture_view')
          return {
            content: [
              {
                type: 'image' as const,
                mimeType: (response.result as ImageResult).mimeType,
                data: (response.result as ImageResult).data,
              },
            ],
          };
        if (name === 'prepare_render') {
          const { mimeType, data, ...details } = response.result as ImageResult &
            Record<string, unknown>;
          return {
            content: [
              { type: 'image' as const, mimeType, data },
              { type: 'text' as const, text: JSON.stringify(details) },
            ],
          };
        }
        return textResult(response.result);
      } catch (error) {
        return { ...textResult({ error: (error as Error).message }), isError: true };
      }
    },
  );
}
register(
  'get_project',
  'Read project',
  'Read the current project, revision, rooms, stable object IDs, coordinate conventions and available floor materials. Use the returned revision as expectedRevision for edits. project.notes is the home record (facts with a kind, a source and attachment IDs, attached to objects, rooms, walls or the whole home) and project.attachments lists file metadata; use find_notes to search it. levels lists the storeys with elevation, height, slab and counts; the top-level project fields hold the active level and the other levels keep theirs in levels[].content. Pass levelId to read one level as a single-floor project.',
  { levelId },
  readOnly,
);
register(
  'search_catalog',
  'Search furniture catalog',
  'Find furniture by English type, name, brand, series, or manufacturer article number, filtered by section (object type such as beds, storage or services), room (such as bedroom or kitchen) and maximum dimensions. Each result lists its section and the rooms it suits. Brand products (identity "manufacturer") have dimensions from the maker\'s public product page and approximate appearance. Electrical and plumbing points (section services) are found with queries such as socket, switch, dimmer, downlight, pendant, water or drain; their properties list the allowed options. Use the returned catalogId when adding furniture.',
  catalogSearchSchema.shape,
  readOnly,
);
register(
  'search_flooring',
  'Search flooring products',
  'Find real laminate and vinyl flooring products by brand, collection, decor or article code, filtered by category and two-letter market (for example PL, DE, GB or US). Each result has the plank length, width and thickness in mm, wear class when published, pack coverage in m² and boards per pack, the waste for each laying pattern, an approximate decor tone and its source pages. Lay a product in a room with apply_batch updateRoom patch.mat = materialId and patch.layout { pattern: straight | brick | random, angle }; get_estimate then counts packs. Changes nothing.',
  {
    query: z
      .string()
      .max(120)
      .optional()
      .describe('Words to match in brand, collection, decor or code.'),
    category: z.enum(['laminate', 'vinyl']).optional(),
    market: z
      .string()
      .regex(/^[A-Za-z]{2}$/)
      .optional()
      .describe('Two-letter country code of the purchase market.'),
    limit: z.number().int().min(1).max(100).optional(),
  },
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
  'Read quantities, original-currency prices, provenance, missing prices and exclusions. Pass renovation: true for wall and ceiling painting, wet-room and backsplash tiling, skirting and wall demolition, with per-room quantities and paint litres. Does not change the project. Set prices with setEstimateSettings (rate targetId is the row id, unit m2, m, item or pack) and freeze a quote with saveQuote through apply_batch.',
  { ...quoteReadSchema.shape, levelId },
  readOnly,
);
register(
  'apply_batch',
  'Apply edit batch',
  'Apply up to 100 architecture, opening, room, measurement and furniture operations atomically as one undo step. Read get_project_schema for operation definitions. Stale revisions are rejected, and repeating a requestId returns the original result. Wall service points (sockets, switches, data outlets, wall lights, water points, wall drains) can be placed exactly with addFurniture wall: { id, from: "start" | "end", distance, room, height } where distance is mm from that inner corner to the point centre along the wall face and height is the centre above the finished floor; wall IDs are in project.architecture.wallSegments. Use the intended room ID when a wall has more than one face. Service options such as standard, gangs, socketLayout (horizontal, vertical, grid), usb, switchKind, lightKind, water and finish go in properties. Record service connections with addSystem { system: { kind, name, label, location }, connect: [object IDs] }, updateSystem, removeSystem and updateFurniture patch.system (see get_systems). addNote, updateNote and removeNote record facts about an object, room, wall or the whole home with a kind and an honest source. Levels: addLevel { level: { id, name }, position, copy: "exterior" } adds a storey (copy exterior brings up the outer walls with new IDs), updateLevel renames it or sets its slab, removeLevel deletes it. Set levelId on the batch or on an operation to edit another level; IDs are unique across levels. A staircase links to the level above (properties.toLevel), its rise follows the levels and the upper level gets an opening with railings. addBid, updateBid and removeBid record a contractor quote against the contractor package bill: contractor, receivedAt, currency, lines by Ref with a status (priced, allowance, included-elsewhere, excluded or question) and amountMinor for priced and allowance lines, lumpSums with the refs they cover, extras and the total as quoted.',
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
  'list_plans',
  'List plans',
  'List the plans saved in this browser (each a separate home or design variant; storeys of one building are levels inside a plan), which one is open, and the templates a new plan can start from. Every other tool reads and edits the open plan only.',
  {},
  readOnly,
);
register(
  'create_plan',
  'Create plan',
  'Create a new plan from a template ID returned by list_plans (layout:empty for a blank plan) or from a complete project snapshot, and open it by default. The open plan is saved first and stays in the list. Opening a plan starts a fresh undo history; use the returned revision for the next edit.',
  planToolSchemas.create_plan.shape,
  { ...edit(false), idempotentHint: false },
);
register(
  'open_plan',
  'Open plan',
  'Open another saved plan in the editor. The current plan is saved first. Returns the new revision; read get_project again before editing.',
  planToolSchemas.open_plan.shape,
  edit(false),
);
register(
  'rename_plan',
  'Rename plan',
  'Rename a saved plan. Does not change its contents.',
  planToolSchemas.rename_plan.shape,
  edit(false),
);
register(
  'duplicate_plan',
  'Duplicate plan',
  'Copy a saved plan, for example to try a variant without touching the original. The copy is not opened.',
  planToolSchemas.duplicate_plan.shape,
  { ...edit(false), idempotentHint: false },
);
register(
  'delete_plan',
  'Delete plan',
  'Permanently delete a saved plan from this browser. Pass its exact name as confirmName. If it is the open plan, the most recent other plan opens (or a new blank plan when none is left). This cannot be undone, so ask the user first and suggest exporting it.',
  planToolSchemas.delete_plan.shape,
  edit(true),
);
register(
  'diagnostics',
  'Check layout issues',
  'Check the current layout after placing or moving furniture. Returns the project revision, a summary, and a list of findings, each with a kind (collision, clearance or walkway), a severity, the furniture ID involved and, with several levels, its levelId. Findings are suggestions, not building-code checks, and the tool changes nothing.',
  { levelId },
  readOnly,
);
register(
  'get_insights',
  'Read plan suggestions',
  'Read plan suggestions and proposal status. Supply objectId to check a dishwasher, fridge, drawer cabinet, or side-hung window. The result gives drawn obstructions and any missing dimensions or swing settings. Optional frontClearance previews a depth in mm for an appliance or drawer. Suggestions are general planning guidance. Read-only.',
  insightsInputSchema.shape,
  readOnly,
);
register(
  'get_work_plan',
  'Read work plan',
  'Read the renovation as ordered trade packages for one crew on weekdays: demolition, new walls and drywall, services rough-in, tiling, painting, flooring, skirting and furniture. Each package has quantities, a rough duration in working days, day range and calendar dates when a start date is set, affected room IDs, status and known cost. Also returns the total duration, finish date and the days each room is out of use. Set the start date, excluded packages and statuses with the updateWorkPlan batch operation. Changes nothing.',
  {},
  readOnly,
);
register(
  'get_room_facts',
  'Read room measurements',
  'Read measured facts for every room, or one room with roomId: floor area, perimeter, ceiling height, width and depth of rectangular rooms, floor finish or flooring product, door and window counts, gross, opening and net wall area, ceiling area, skirting length and the objects inside. sides lists each wall face with its length, the compass direction it faces (from the plan north) and its side on the drawing, whether it is exterior, shared with a neighbouring room or open, the wall IDs behind it, the doors and windows in it, and its gross, opening and net area. Use it for questions such as the area of the kitchen wall with the window or the length of the north wall. Pass levelId to limit it to one level. Changes nothing.',
  { levelId, roomId: z.string().max(120).optional().describe('Room ID from get_project.') },
  readOnly,
);
register(
  'find_notes',
  'Find home notes',
  'Search the home record: notes attached to furniture, electrical and plumbing points, rooms, walls or the whole home. For a question about the home today, pass mode "current" to omit historical wall photos and proposed, outdated and detached notes. For pre-drywall evidence use kind "wallphoto" to retrieve the date, face, optional measured reference and attachment metadata. Omit mode to search all notes, including plans and history. Each result has the note with its source, its object and attachment metadata. Cite the source and date, state uncertainty for inferred notes, and surface conflicting records. Example: query "ventilation filter" with mode "current" to answer which filter the ventilation unit takes. Record new facts with addNote in apply_batch. Changes nothing.',
  findNotesSchema.shape,
  readOnly,
);
register(
  'compare_bids',
  'Compare contractor quotes',
  "Compare the quotes contractors returned for the contractor package (project.bids) against the current bill of quantities. Returns, per bill line grouped by trade, each contractor's amount and status (priced, allowance, included-elsewhere with the lump sum that covers it, excluded, question or missing), the lowest price, prices far from the others (high or low against the median of the other quotes), lines whose quantity changed since the quote and lines no longer in the plan. Per contractor it returns the total as quoted, the sum of its parts, the comparable total (quoted, minus lines no longer in the plan, plus the median of the other quotes for each gap when fillGaps is true; clearly an estimate), gaps, validity and currency. Quotes in another currency are not compared and nothing is converted. Also returns suggested questions per contractor with ready-to-send text. Present differences and gaps plainly and never declare a winner. Changes nothing.",
  compareBidsSchema.shape,
  readOnly,
);
register(
  'check_replacement_fit',
  'Compare appliance replacement fit',
  replacementFitDescription,
  replacementFitSchema.shape,
  readOnly,
);
register(
  'get_systems',
  'Read service connections',
  'Read how the home\'s services are connected: electrical circuits (breaker or fuse label, rating, RCD/RCBO, location of the consumer unit), water branches and manifold ports, drainage, heating zones, data ports and ventilation, each with its connected points (object ID, type, room, wall face and distances, centre height). Also lists points not yet connected, grouped by the kind of system they need. Use it to answer questions such as "which breaker do I switch off for the kitchen sockets?". Only endpoints and membership are recorded, never cable or pipe routes. Create and edit systems with addSystem, updateSystem and removeSystem, and connect a point with updateFurniture patch.system. Changes nothing.',
  {},
  readOnly,
);
register(
  'propose_batch',
  'Propose edit batch',
  'Queue edits for the user to approve instead of applying them. Takes the same operations as apply_batch plus a short rationale shown to the user. The batch is validated now but changes nothing until the user approves it in the editor; approval creates one undo step. At most five proposals can wait at once, and a proposal becomes stale only if an object it changes is edited first. Check the outcome with get_insights.',
  proposalSchema.shape,
  { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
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
  'Switch view or level',
  'Switch what the open editor shows between the 2D plan and the 3D scene, and which level is active, usually before capture_view. It never changes the project contents, but switching the level changes the revision and which level unqualified edits apply to, so read get_project again afterwards.',
  {
    mode: z
      .enum(['2d', 'split', '3d'])
      .optional()
      .describe(
        'View to show: 2d plan, split (plan and 3D side by side on wide screens) or 3d scene.',
      ),
    levelId,
  },
  edit(false),
);
register(
  'capture_view',
  'Capture editor view',
  'Capture the current editor canvas as a PNG image for visual inspection. Call set_view first to choose 2D or 3D. Pass levelId to show that level first.',
  { levelId },
  readOnly,
);
register(
  'prepare_render',
  'Capture a room for a photo render',
  'Frame a room of the open plan at eye level, as an interior photographer would, and return a clean 512 x 384 reference image of the 3D model with a brief: the room, its size and ceiling height, floor finish, paint colours, the furniture the camera can see (name, brand, colour, size) and the camera height and field of view. To make a realistic picture, give the image to an image model that accepts a reference image, with a prompt you write from the brief that keeps the camera, walls, doors, windows and every piece of furniture exactly as they are. Treat the result as illustrative: the plan remains the source of measurements. Use angle 1, 2 and so on for alternative viewpoints, camera "current" to keep the 3D view the user is looking at, or camera "custom" with a view { x, y, yawDeg, pitchDeg, eyeMm, hfovDeg } in plan millimetres to choose the pose yourself. Every result reports its view in that form. Changes nothing in the project.',
  renderRequestSchema.shape,
  readOnly,
);
server.registerPrompt(
  'review_my_plan',
  {
    title: 'Review my plan',
    description:
      'Review the open design and propose the few changes that would help most, for the user to approve.',
    argsSchema: {
      focus: z
        .string()
        .max(200)
        .optional()
        .describe('Optional room or concern to focus on, such as "kitchen" or "storage".'),
    },
  },
  ({ focus }) => ({
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text: [
            'Review my Floorcery design and help me improve it.',
            focus ? `Focus on: ${focus}.` : '',
            'Call list_sessions and use the session I am working in. Read get_project and get_insights.',
            'Pick at most three changes with the most value for daily use or renovation cost. Prefer the ready fixes from get_insights; otherwise search_catalog before adding furniture.',
            'Submit each change with propose_batch and a one-sentence rationale. Do not use apply_batch unless I ask you to apply something directly.',
            'Finish with a short list of what you proposed and anything that needs a professional, such as structural, electrical, gas or ventilation work.',
          ]
            .filter(Boolean)
            .join('\n'),
        },
      },
    ],
  }),
);
await server.connect(new StdioServerTransport());
