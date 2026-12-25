import type { Selection } from '../types/editor.ts';
import type { Furniture } from '../types/project.ts';

export type SelectionManager = {
  ids: Set<string>;
  getSelection: () => Selection | null;
  select: (selection: Selection | null) => Selection | null;
  selectFurniture: (
    id: string,
    options?: { additive?: boolean; groupIds?: string[] },
  ) => Selection | null;
  reconcile: (selection?: Selection | null) => Selection | null;
  clear: () => null;
};

export function createSelectionManager({
  getFurniture,
}: {
  getFurniture: () => Pick<Furniture, 'id'>[];
}): SelectionManager {
  if (typeof getFurniture !== 'function') throw new TypeError('getFurniture is required');
  const ids = new Set<string>();
  let selected: Selection | null = null;
  function valid(id: string): boolean {
    return getFurniture().some((f) => f.id === id);
  }
  function selectionForIds(): Selection | null {
    return ids.size ? { kind: 'furn', id: [...ids].at(-1) as string } : null;
  }
  return {
    ids,
    getSelection: () => selected,
    select(selection: Selection | null): Selection | null {
      ids.clear();
      selected = selection ? { ...selection } : null;
      return selected;
    },
    selectFurniture(
      id: string,
      { additive = false, groupIds = [id] }: { additive?: boolean; groupIds?: string[] } = {},
    ): Selection | null {
      const members = [...new Set(groupIds)].filter(valid);
      if (!additive) ids.clear();
      if (additive && members.length && members.every((member) => ids.has(member))) {
        for (const member of members) ids.delete(member);
      } else {
        for (const member of members) ids.add(member);
      }
      selected = selectionForIds();
      return selected;
    },
    reconcile(selection: Selection | null = selected): Selection | null {
      for (const id of ids) if (!valid(id)) ids.delete(id);
      if (selection?.kind === 'furn' && valid(selection.id)) ids.add(selection.id);
      if (selection?.kind === 'furn' && !valid(selection.id)) selected = selectionForIds();
      else selected = selection;
      return selected;
    },
    clear(): null {
      ids.clear();
      selected = null;
      return null;
    },
  };
}
