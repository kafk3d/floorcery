import { z } from 'zod';

export const renderAngles = 8;
export const renderReferenceSize = Object.freeze({ width: 512, height: 384 });
export const renderPreviewSize = Object.freeze({ width: 1024, height: 768 });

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
        'Room to frame from eye level. Defaults to the selected room, then the largest room.',
      ),
    camera: z
      .enum(['auto', 'current'])
      .default('auto')
      .describe(
        'auto frames the room from a corner or doorway at eye level; current keeps the 3D view the user is looking at.',
      ),
    angle: z
      .number()
      .int()
      .min(0)
      .max(renderAngles - 1)
      .default(0)
      .describe('Alternative auto-framed viewpoint, 0 is the best ranked.'),
  })
  .strict();
