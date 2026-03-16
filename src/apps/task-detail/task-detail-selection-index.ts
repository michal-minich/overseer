export interface SelectableItemWithId {
  id: string;
}

export function resolveSelectionIndexById<TItem extends SelectableItemWithId>(
  items: readonly TItem[],
  selectedId: string | undefined,
): number {
  if (!selectedId) {
    return -1;
  }

  return items.findIndex((item) => item.id === selectedId);
}

export function resolveShiftBaseSelectionIndex<TItem extends SelectableItemWithId>(
  items: readonly TItem[],
  selectedId: string | undefined,
): number {
  const selectedIndex = resolveSelectionIndexById(items, selectedId);
  return selectedIndex < 0 ? 0 : selectedIndex;
}

export function clampSelectionIndex(index: number, itemCount: number): number {
  return Math.max(0, Math.min(itemCount - 1, index));
}
