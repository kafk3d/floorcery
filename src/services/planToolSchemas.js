import { z } from 'zod';
import { projectSchema } from './projectValidation.js';

const planId = z.string().min(1).max(80).describe('Plan ID from list_plans.');
const planName = z.string().trim().min(1).max(80);

export const planToolSchemas = {
  list_plans: z.object({}).strict(),
  create_plan: z
    .object({
      name: planName.describe('Name shown in the plan list, for example "Holiday flat".'),
      template: z
        .string()
        .min(1)
        .max(80)
        .optional()
        .describe(
          'Template ID from list_plans, such as layout:empty for a blank plan or layout:2 for a furnished two-bedroom apartment. Defaults to layout:empty. Omit when passing project.',
        ),
      project: projectSchema
        .optional()
        .describe(
          'Complete native project snapshot in the shape returned by get_project_schema, to save as a new plan instead of a template.',
        ),
      open: z
        .boolean()
        .default(true)
        .describe('Open the new plan in the editor. The open plan is saved first.'),
    })
    .strict()
    .refine((input) => !(input.template && input.project), {
      message: 'Pass template or project, not both.',
    }),
  open_plan: z.object({ planId }).strict(),
  rename_plan: z.object({ planId, name: planName.describe('New plan name.') }).strict(),
  duplicate_plan: z
    .object({
      planId,
      name: planName.optional().describe('Name for the copy. Defaults to "<name> (copy)".'),
    })
    .strict(),
  delete_plan: z
    .object({
      planId,
      confirmName: planName.describe(
        'The exact current name of the plan, to confirm which plan is deleted.',
      ),
    })
    .strict(),
};
