export type HistoryResult<T> = { value: T; changed: boolean; error?: unknown };

export type HistoryManager<T> = {
  snapshot: (value: T) => string;
  record: (before: string, after: T) => boolean;
  execute: (current: T, change: (value: T) => void) => HistoryResult<T>;
  undo: (current: T) => T | null;
  redo: (current: T) => T | null;
  clear: () => void;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undoCount: number;
  readonly redoCount: number;
  undoEntries: string[];
  redoEntries: string[];
};

export function createHistoryManager<T = unknown>({
  limit = 150,
  serialize = JSON.stringify,
  deserialize = JSON.parse,
}: {
  limit?: number;
  serialize?: (value: T) => string;
  deserialize?: (text: string) => T;
} = {}): HistoryManager<T> {
  if (!Number.isInteger(limit) || limit < 1)
    throw new RangeError('limit must be a positive integer');
  const undoEntries: string[] = [];
  const redoEntries: string[] = [];
  const capture = (value: T): string => serialize(value);
  const record = (before: string, after: T): boolean => {
    const next = capture(after);
    if (before === next) return false;
    undoEntries.push(before);
    if (undoEntries.length > limit) undoEntries.shift();
    redoEntries.length = 0;
    return true;
  };
  return {
    snapshot: capture,
    record,
    execute(current: T, change: (value: T) => void): HistoryResult<T> {
      if (typeof change !== 'function') throw new TypeError('change must be a function');
      const before = capture(current);

      try {
        change(current);
      } catch (error) {
        return { value: deserialize(before), changed: false, error };
      }
      return { value: current, changed: record(before, current) };
    },
    undo(current: T): T | null {
      if (!undoEntries.length) return null;
      const previous = undoEntries.pop() as string;
      redoEntries.push(capture(current));
      return deserialize(previous);
    },
    redo(current: T): T | null {
      if (!redoEntries.length) return null;
      const next = redoEntries.pop() as string;
      undoEntries.push(capture(current));
      if (undoEntries.length > limit) undoEntries.shift();
      return deserialize(next);
    },
    clear(): void {
      undoEntries.length = 0;
      redoEntries.length = 0;
    },
    get canUndo() {
      return undoEntries.length > 0;
    },
    get canRedo() {
      return redoEntries.length > 0;
    },
    get undoCount() {
      return undoEntries.length;
    },
    get redoCount() {
      return redoEntries.length;
    },

    undoEntries,
    redoEntries,
  };
}
