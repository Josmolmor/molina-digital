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

const gridDistance = (cols: number, rows: number) => (a: number, b: number) => {
  const dx = Math.abs((a % cols) - (b % cols));
  const dy = Math.abs(Math.floor(a / cols) - Math.floor(b / cols));
  return Math.hypot(Math.min(dx, cols - dx), Math.min(dy, rows - dy));
};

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
  const distance = gridDistance(cols, rows);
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

/*
 * Moves the cards `arrange` laid out to follow a new order. Returns, for each
 * slot, the slot whose card goes there. One of each item goes in order from
 * the centre out, then repeats, as far apart as they can. No card stays where
 * `previous` had it.
 */
export function rearrange(
  slots: { item: number; copy: boolean }[],
  cols: number,
  rows: number,
  order: number[] | null,
  previous: number[] = [],
) {
  const result = slots.map((_, i) => i);
  if (!order) return result;

  const distance = gridDistance(cols, rows);
  const outward = [...result].sort((a, b) => distance(a, 0) - distance(b, 0));

  // Cards left to place, by item; the original before its copies
  const left = new Map(order.map((item): [number, number[]] => [item, []]));
  const placed = new Map(order.map((item): [number, number[]] => [item, []]));
  for (const i of outward) left.get(slots[i].item)?.push(i);

  for (const slot of outward) {
    let best = -1;
    let item = -1;
    let card = -1;
    for (const [candidate, cards] of left) {
      if (!cards.length) continue;
      const mover = cards.find((c) => c !== previous[slot]);
      // Staying put is the last resort
      const nearest =
        mover === undefined
          ? -0.5
          : Math.min(
              ...placed.get(candidate)!.map((other) => distance(slot, other)),
            );
      if (nearest > best) {
        best = nearest;
        item = candidate;
        card = mover ?? cards[0];
      }
    }
    const cards = left.get(item)!;
    cards.splice(cards.indexOf(card), 1);
    placed.get(item)!.push(slot);
    result[slot] = card;
  }
  return result;
}

/*
 * Adjusts a rearranged deck so that most cards in the `visible` slots land in
 * another of them. Without it, when few of the slots are visible, nearly
 * every card in view would just leave.
 */
export function keepInView(
  deck: number[],
  previous: number[],
  visible: number[],
  itemOf: (card: number) => number,
  share: number,
) {
  const result = [...deck];
  const cards = new Set(visible.map((slot) => previous[slot]));
  const items = new Set([...cards].map(itemOf));
  const landed = new Set(visible.map((slot) => result[slot]));
  const leaving = [...cards].filter((card) => !landed.has(card));
  const spare = Math.floor(visible.length * (1 - share));

  // Newcomers give up their slots; repeats of a card already in view go first
  const taken = visible.filter((slot) => !cards.has(result[slot]));
  const repeat = (slot: number) => Number(items.has(itemOf(result[slot])));
  taken.sort((a, b) => repeat(b) - repeat(a));

  for (const slot of taken) {
    if (leaving.length <= spare) break;
    const k = leaving.findIndex((card) => card !== previous[slot]);
    if (k < 0) break;
    const [card] = leaving.splice(k, 1);
    const other = result.indexOf(card);
    [result[slot], result[other]] = [result[other], result[slot]];
  }
  return result;
}

/* Stable pseudo-random 0..1 */
export function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
