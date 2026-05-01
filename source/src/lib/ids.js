export function nextId(existingItems) {
  if (!existingItems || existingItems.length === 0) return 1;
  let max = 0;
  for (const it of existingItems) {
    const n = typeof it.id === 'number' ? it.id : parseInt(it.id, 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max + 1;
}
