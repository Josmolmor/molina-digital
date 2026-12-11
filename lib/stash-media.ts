/*
 * The parts of the stash that the browser needs too. Kept apart from
 * lib/stash.ts, which brings the Redis client and Next's server cache:
 * nothing here may import it except as a type.
 */
import type { StashItem } from '@/lib/stash';

/* video/* means an animation: a GIF, which Telegram stores as MP4 */
export function isAnimation(mimeType: string) {
  return mimeType.startsWith('video/');
}

/*
 * An item as the browser gets it: everything a card draws, minus the
 * Telegram fileId (images are served by id, through our proxy)
 */
export type CardItem = StashItem extends infer T
  ? T extends { fileId: string }
    ? Omit<T, 'fileId'>
    : T
  : never;

export function toCardItem(item: StashItem): CardItem {
  if (item.kind !== 'image') return item;
  const { fileId: _, ...rest } = item;
  return rest;
}
