// Visual receipts only. Expire on access so scrolling and sync never start a
// timer, subscribe to the store or replay an entire list's entrance.
const entries = new Map<string, number>();

export function markTaskEntry(id: string) {
  entries.delete(id);
  entries.set(id, Date.now() + 1600);
  if (entries.size > 24) entries.delete(entries.keys().next().value!);
}

export function hasTaskEntry(id: string) {
  return (entries.get(id) ?? 0) > Date.now();
}

export function consumeTaskEntry(id: string) {
  entries.delete(id);
}

// store-tasks.addTasks appends synchronously, before the returned promise
// settles. Mark only that append, before React commits the new cells.
export function captureWithMotion<T>(reduced: boolean, tasks: () => readonly { id: string }[] | undefined, write: () => T): T {
  if (reduced) return write();
  const start = tasks()?.length;
  const result = write();
  const after = tasks();
  if (start !== undefined && after) {
    for (let i = start; i < Math.min(start + 8, after.length); i++) markTaskEntry(after[i].id);
  }
  return result;
}
