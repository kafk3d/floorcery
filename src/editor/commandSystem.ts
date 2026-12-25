export type CommandChange = {
  changed: boolean;
  type: 'commit' | 'execute' | 'rollback' | 'cancel';
  name: string;
};
export type CommandLike = (() => void) | { name?: string; execute: () => void };
export type CommandSystem<S> = {
  execute: (command: CommandLike) => boolean;
  complete: (before: S, options?: { name?: string; finalize?: () => void }) => boolean;
  cancel: (before: S, options?: { name?: string }) => void;
};

export function createCommandSystem<S>({
  snapshot,
  restore,
  record,
  onChange = () => {},
}: {
  snapshot: () => S;
  restore: (before: S) => void;
  record: (before: S) => boolean;
  onChange?: (change: CommandChange) => void;
}): CommandSystem<S> {
  if ([snapshot, restore, record, onChange].some((fn) => typeof fn !== 'function'))
    throw new TypeError('Command callbacks required');
  let executing = false;
  function complete(
    before: S,
    { name = 'edit', finalize }: { name?: string; finalize?: () => void } = {},
  ): boolean {
    if (executing) throw new Error('Nested commands are not supported');
    executing = true;
    try {
      if (finalize) finalize();
      const changed = record(before);
      onChange({ changed, type: 'commit', name });
      return changed;
    } catch (error) {
      restore(before);
      onChange({ changed: false, type: 'rollback', name });
      throw error;
    } finally {
      executing = false;
    }
  }
  function execute(command: CommandLike): boolean {
    const action = typeof command === 'function' ? command : command?.execute;
    if (typeof action !== 'function') throw new TypeError('Invalid command');
    if (executing) throw new Error('Nested commands are not supported');
    const before = snapshot();
    executing = true;
    try {
      action();
      const changed = record(before);
      onChange({ changed, type: 'execute', name: command?.name || 'edit' });
      return changed;
    } catch (error) {
      restore(before);
      onChange({ changed: false, type: 'rollback', name: command?.name || 'edit' });
      throw error;
    } finally {
      executing = false;
    }
  }
  function cancel(before: S, { name = 'drag' }: { name?: string } = {}): void {
    if (executing) throw new Error('Nested commands are not supported');
    restore(before);
    onChange({ changed: false, type: 'cancel', name });
  }
  return { execute, complete, cancel };
}
