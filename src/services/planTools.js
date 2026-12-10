import { planToolSchemas } from './planToolSchemas.js';
import {
  createPlan,
  deletePlan,
  duplicatePlan,
  listPlans,
  openPlan,
  planState,
  renamePlan,
} from './planSession.js';
import { sanitizeProjectStrings, validateProject } from './projectValidation.js';
import { planTemplates } from '../templates/index.js';
import { t } from '../i18n/index.js';

export class PlanToolError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const view = (plan) =>
  plan && {
    id: plan.id,
    name: plan.name,
    areaM2: plan.area == null ? null : Math.round(plan.area * 100) / 100,
    template: plan.template,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
  };
export function createPlanTools({ isBusy, getRevision, newProjectFromLayout }) {
  const ready = (switching) => {
    if (!planState.ready)
      throw new PlanToolError('UNAVAILABLE', 'Plans are not available in this browser session.');
    if (switching && isBusy())
      throw new PlanToolError('BUSY', 'Finish the current interaction before switching plans.');
  };
  const find = (id) => {
    const plan = listPlans().plans.find((value) => value.id === id);
    if (!plan) throw new PlanToolError('NOT_FOUND', `Unknown plan: ${id}`);
    return plan;
  };
  const opened = (plan) => ({
    plan: view(plan),
    currentPlanId: planState.currentId,
    revision: getRevision(),
  });
  const templateProject = (id) => {
    const template = planTemplates.find((value) => value.id === id);
    if (!template)
      throw new PlanToolError(
        'NOT_FOUND',
        `Unknown template: ${id}. Read list_plans for template IDs.`,
      );
    return template.project || newProjectFromLayout(template.layoutType);
  };
  return {
    list_plans(input = {}) {
      planToolSchemas.list_plans.parse(input);
      const { currentId, plans } = listPlans();
      return {
        available: planState.ready,
        currentPlanId: currentId,
        plans: plans.map(view),
        templates: planTemplates.map((template) => ({
          id: template.id,
          name: t(template.nameKey),
          description: template.descriptionKey ? t(template.descriptionKey) : '',
          tags: template.tags,
        })),
      };
    },
    async create_plan(input) {
      const command = planToolSchemas.create_plan.parse(input);
      ready(command.open);
      const project = command.project
        ? validateProject(sanitizeProjectStrings(command.project))
        : templateProject(command.template || 'layout:empty');
      const plan = await createPlan({
        name: command.name,
        project: JSON.parse(JSON.stringify(project)),
        template: command.project ? 'agent' : command.template || 'layout:empty',
        open: command.open,
      });
      return opened(plan);
    },
    async open_plan(input) {
      const { planId } = planToolSchemas.open_plan.parse(input);
      ready(true);
      find(planId);
      return opened(await openPlan(planId));
    },
    rename_plan(input) {
      const { planId, name } = planToolSchemas.rename_plan.parse(input);
      ready(false);
      find(planId);
      return { plan: view(renamePlan(planId, name)) };
    },
    async duplicate_plan(input) {
      const { planId, name } = planToolSchemas.duplicate_plan.parse(input);
      ready(false);
      const source = find(planId);
      const plan = await duplicatePlan(planId, name || t('ui.plans.copy', { name: source.name }));
      return { plan: view(plan) };
    },
    async delete_plan(input) {
      const { planId, confirmName } = planToolSchemas.delete_plan.parse(input);
      ready(planId === planState.currentId);
      const plan = find(planId);
      if (plan.name !== confirmName)
        throw new PlanToolError(
          'CONFIRMATION_MISMATCH',
          `confirmName must match the plan name exactly: "${plan.name}".`,
        );
      await deletePlan(planId, () => newProjectFromLayout('empty'));
      return { deleted: planId, currentPlanId: planState.currentId, revision: getRevision() };
    },
  };
}
