/** Meet / Calendar titles are often duplicated back-to-back in the UI. */
export function normalizeMeetingTitle(title?: string | null, fallback = ''): string {
  if (!title || typeof title !== 'string') return fallback;
  let t = title.trim().replace(/\s+/g, ' ');
  if (!t) return fallback;

  const half = Math.floor(t.length / 2);
  if (half >= 4 && t.slice(0, half) === t.slice(half)) {
    t = t.slice(0, half).trim();
  }

  for (let len = Math.floor(t.length / 2); len >= 4; len--) {
    const head = t.slice(0, len);
    if (t.startsWith(head + head)) {
      t = head.trim();
      break;
    }
  }

  return t || fallback;
}
