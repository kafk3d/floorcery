import { z } from 'zod';

export const renderAngles = 6;
export const renderReferenceSize = Object.freeze({ width: 512, height: 384 });
export const renderPreviewSize = Object.freeze({ width: 1024, height: 768 });

export const renderViewSchema = z
  .object({
    x: z.number().finite().min(-1e6).max(1e6).describe('Camera x in plan millimetres.'),
    y: z
      .number()
      .finite()
      .min(-1e6)
      .max(1e6)
      .describe('Camera y in plan millimetres, down is positive.'),
    yawDeg: z
      .number()
      .finite()
      .describe(
        'Look direction on the plan: 0 looks along +x, and yaw increases clockwise because y points down.',
      ),
    pitchDeg: z
      .number()
      .min(-30)
      .max(30)
      .default(0)
      .describe('Tilt up (positive) or down. 0 keeps verticals straight.'),
    eyeMm: z.number().min(500).max(2600).describe('Camera height above the floor in millimetres.'),
    hfovDeg: z.number().min(30).max(95).describe('Horizontal field of view in degrees.'),
  })
  .strict();

export type RenderRequest = z.infer<typeof renderRequestSchema>;

export const renderRequestSchema = z
  .object({
    levelId: z
      .string()
      .regex(/^[a-zA-Z0-9:_-]{1,60}$/)
      .optional()
      .describe('Level to capture. Defaults to the active level.'),
    roomId: z
      .string()
      .regex(/^[a-zA-Z0-9:_-]{1,80}$/)
      .optional()
      .describe(
        'Room to frame from eye level. Defaults to the selected room, then the largest room. Ignored for custom, where the view decides the room.',
      ),
    camera: z
      .enum(['auto', 'current', 'custom'])
      .default('auto')
      .describe(
        'auto frames the room from a corner or doorway at eye level; current keeps the 3D view the user is looking at; custom uses the view you pass.',
      ),
    angle: z
      .number()
      .int()
      .min(0)
      .max(renderAngles - 1)
      .default(0)
      .describe('Alternative auto-framed viewpoint, 0 is the best ranked.'),
    view: renderViewSchema
      .optional()
      .describe('Camera pose in plan millimetres. Required for camera custom, rejected otherwise.'),
  })
  .strict()
  .superRefine((request, ctx) => {
    if (request.camera === 'custom' && !request.view)
      ctx.addIssue({
        code: 'custom',
        path: ['view'],
        message: 'view is required for camera custom',
      });
    if (request.camera !== 'custom' && request.view)
      ctx.addIssue({
        code: 'custom',
        path: ['view'],
        message: 'view is only accepted with camera custom',
      });
  });
