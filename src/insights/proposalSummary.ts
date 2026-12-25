const groups: Record<string, string> = {
  addFurniture: 'add',
  updateFurniture: 'update',
  removeFurniture: 'remove',
  addRoom: 'rooms',
  updateRoom: 'rooms',
  removeRoom: 'rooms',
  addWall: 'walls',
  updateWall: 'walls',
  moveWall: 'walls',
  removeWall: 'walls',
  addOpening: 'walls',
  updateOpening: 'walls',
  removeOpening: 'walls',
  updateArchitecture: 'walls',
  setFloorPlan: 'floorplan',
  syncRoomsWithWalls: 'rooms',
};
const order = ['floorplan', 'clear', 'remove', 'walls', 'rooms', 'add', 'update', 'settings'];
export type OperationLine = { key: string; count: number; destructive: boolean };
export function summarizeOperations(
  operations: { type: string; preserveFurniture?: boolean }[] = [],
): OperationLine[] {
  const lines = new Map<string, OperationLine>();
  const bump = (key: string, destructive: boolean = false): void => {
    const line = lines.get(key) || { key, count: 0, destructive: false };
    line.count++;
    line.destructive ||= destructive;
    lines.set(key, line);
  };
  for (const operation of operations) {
    const key = groups[operation.type] || 'settings';
    bump(
      key,
      operation.type.startsWith('remove') ||
        key === 'floorplan' ||
        operation.type === 'clearBaseline',
    );
    if (operation.type === 'setFloorPlan' && operation.preserveFurniture === false)
      bump('clear', true);
  }
  return [...lines.values()].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}
