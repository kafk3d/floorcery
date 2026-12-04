import { z } from 'zod';
const finite = z.number().finite().min(-1000000).max(1000000);
const furniture = z
  .object({
    id: z.string().min(1).max(120),
    type: z.string().min(1).max(80),
    name: z.string().max(200).optional(),
    cx: finite,
    cy: finite,
    w: z.number().finite().positive().max(100000),
    d: z.number().finite().positive().max(100000),
    rot: finite.optional(),
  })
  .passthrough();
const project = z
  .object({
    furniture: z.array(furniture).max(10000),
    rooms: z.record(
      z.string().max(120),
      z.object({ name: z.string().max(200).optional() }).passthrough(),
    ),
    architecture: z
      .object({ wallSegments: z.array(z.object({}).passthrough()).max(10000).optional() })
      .passthrough()
      .optional(),
  })
  .passthrough();
export function validateProject(input) {
  const serialized = JSON.stringify(input);
  if (new TextEncoder().encode(serialized).length > 5_000_000)
    throw new Error('Project exceeds the 5 MB limit.');
  const value = project.parse(JSON.parse(serialized));
  if (new Set(value.furniture.map((item) => item.id)).size !== value.furniture.length)
    throw new Error('Furniture IDs must be unique.');
  return value;
}
