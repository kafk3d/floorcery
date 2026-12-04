export function createHistoryManager({
  limit = 150,
  serialize = JSON.stringify,
  deserialize = JSON.parse,
} = {}) {
  if (!Number.isInteger(limit) || limit < 1)
    throw new RangeError('limit must be a positive integer');
  const undoEntries = [];
  const redoEntries = [];
  const capture = (value) => serialize(value);
  const record = (before, after) => {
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
    execute(current, change) {
      if (typeof change !== 'function') throw new TypeError('change must be a function');
      const before = capture(current);

      try {
        change(current);
      } catch (error) {
        return { value: deserialize(before), changed: false, error };
      }
      return { value: current, changed: record(before, current) };
    },
    undo(current) {
      if (!undoEntries.length) return null;
      const previous = undoEntries.pop();
      redoEntries.push(capture(current));
      return deserialize(previous);
    },
    redo(current) {
      if (!redoEntries.length) return null;
      const next = redoEntries.pop();
      undoEntries.push(capture(current));
      if (undoEntries.length > limit) undoEntries.shift();
      return deserialize(next);
    },
    clear() {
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
