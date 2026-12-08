/* Wraps into [-period/2, period/2), so the seam is always far off-screen */
export const wrap = (value: number, period: number) =>
  ((((value + period / 2) % period) + period) % period) - period / 2;

export type Slot = { x: number; y: number; h: number; period: number };

/*
 * Masonry that tiles forever. Slots are row-major, with slot 0 centred on
 * the origin. Each column loops on its own height, so uneven columns never
 * leave a ragged seam.
 */
export function masonry(
  heights: number[],
  cols: number,
  colW: number,
  gap: number,
) {
  const tops = Array.from({ length: cols }, (_, col) => -heights[col] / 2);
  const ends = [...tops];
  const slots = heights.map((h, i) => {
    const col = i % cols;
    const y = ends[col] + h / 2;
    ends[col] += h + gap;
    return { x: col * colW, y, h, col };
  });
  const periods = ends.map((end, col) => end - tops[col]);
  return {
    width: cols * colW,
    shortest: Math.min(...periods),
    slots: slots.map(({ col, ...slot }): Slot => ({
      ...slot,
      period: periods[col],
    })),
  };
}

/*
 * Which item goes in each slot of a looping grid. `primary` items go in
 * order from the centre out, so the first is what you land on. The slots
 * left over repeat items, each as far as possible from its other copies.
 */
export function arrange(
  cols: number,
  rows: number,
  count: number,
  primary = Array.from({ length: count }, (_, i) => i),
) {
  const total = cols * rows;
  const distance = (a: number, b: number) => {
    const dx = Math.abs((a % cols) - (b % cols));
    const dy = Math.abs(Math.floor(a / cols) - Math.floor(b / cols));
    return Math.hypot(Math.min(dx, cols - dx), Math.min(dy, rows - dy));
  };
  const outward = Array.from({ length: total }, (_, i) => i).sort(
    (a, b) => distance(a, 0) - distance(b, 0),
  );

  const placed = Array.from({ length: count }, (): number[] => []);
  const slots = new Array<{ item: number; copy: boolean }>(total);
  outward.forEach((slot, k) => {
    const copy = k >= primary.length;
    let item = primary[k];
    if (copy) {
      let best = -1;
      for (let j = 0; j < count; j++) {
        const candidate = (j + k) % count;
        const nearest = Math.min(
          ...placed[candidate].map((other) => distance(slot, other)),
        );
        if (nearest > best) {
          best = nearest;
          item = candidate;
        }
      }
    }
    placed[item].push(slot);
    slots[slot] = { item, copy };
  });
  return slots;
}

/* Stable pseudo-random 0..1 */
export function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
