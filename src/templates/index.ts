import type { Project } from '../types/project.ts';

type TemplateModule = {
  template: { id: string; nameKey: string; descriptionKey: string; tags?: string[] };
  project: Project;
};
export type PlanTemplate = {
  id: string;
  nameKey: string;
  descriptionKey: string;
  tags: string[];
  layoutType?: string;
  project?: Project;
};

const files: Record<string, Partial<TemplateModule>> = import.meta.glob('./*.json', {
  eager: true,
  import: 'default',
});

export const planTemplates: PlanTemplate[] = [
  ...['empty', '1', '2', '3', '4'].map((type) => ({
    id: `layout:${type}`,
    layoutType: type,
    nameKey: `ui.layout.name.${type}`,
    descriptionKey: `ui.plans.template.layout.${type}`,
    tags: type === 'empty' ? ['blank'] : ['apartment', `bedrooms:${type}`],
  })),
  ...(
    Object.values(files).filter((file) => file?.template?.id && file.project) as TemplateModule[]
  ).map(({ template, project }) => ({
    id: `template:${template.id}`,
    nameKey: template.nameKey,
    descriptionKey: template.descriptionKey,
    tags: template.tags || [],
    project,
  })),
];
