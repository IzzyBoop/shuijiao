/**
 * Looks for a new version when asked, but not more often than every `gap` milliseconds.
 * A look that fails (offline, or the device has only just woken up) doesn't count, so the
 * next ask tries again straight away.
 */
export function throttledCheck(
  update: () => Promise<unknown>,
  gap: number,
  now: () => number = Date.now,
): () => void {
  let last = now(); // opening the page has just looked
  let busy = false;
  return () => {
    if (busy || now() - last < gap) return;
    const before = last;
    last = now();
    busy = true;
    update()
      .catch(() => {
        last = before;
      })
      .finally(() => {
        busy = false;
      });
  };
}
