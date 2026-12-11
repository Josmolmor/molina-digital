import { cookies } from 'next/headers';
import Link from 'next/link';
import type { ReactNode } from 'react';

import {
  getCachedItems,
  isAnimation,
  normalizeTag,
  type StashItem,
} from '@/lib/stash';
import { toCardItem } from '@/lib/stash-media';
import { parseYouTube } from '@/lib/youtube';

import { BackLink } from './back-link';
import type { Option } from './canvas/controls';
import { StashCanvas } from './canvas/stash-canvas';
import { isView, VIEW_COOKIE, type Card } from './canvas/types';
import { daysBetween, isFresh } from './fresh';
import {
  isMediaType,
  MEDIA_TYPES,
  mediaType,
  type MediaType,
} from './media-type';
import { optimizedUrl } from './image-url';
import type { Entry } from './timeline/entry';

async function loadItems(): Promise<StashItem[] | null> {
  try {
    return await getCachedItems();
  } catch (error) {
    console.error('[stash] failed to load items', error);
    return null;
  }
}

/*
 * Every type and tag in the stash, so the row stays put, but counted within
 * the other active filter: the number is what a click would show.
 */
function countFilters(items: StashItem[], type?: MediaType, tag?: string) {
  const usedTypes = new Set(items.map(mediaType));
  const withTag = tag ? items.filter((i) => i.tags?.includes(tag)) : items;
  const types = (Object.keys(MEDIA_TYPES) as MediaType[])
    .filter((value) => usedTypes.has(value))
    .map((value): Option => ({
      value,
      label: MEDIA_TYPES[value],
      count: withTag.filter((item) => mediaType(item) === value).length,
    }));

  const totals = new Map<string, number>();
  for (const item of items) {
    for (const t of item.tags ?? []) totals.set(t, (totals.get(t) ?? 0) + 1);
  }
  const ofType = type ? items.filter((i) => mediaType(i) === type) : items;
  // Most used first, alphabetical on ties
  const tags = [...totals]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([value]): Option => ({
      value,
      label: `#${value}`,
      count: ofType.filter((item) => item.tags?.includes(value)).length,
    }));

  return { types, tags };
}

/* Just what Lens draws. Sent to the client, so no Telegram fileId */
function toFace(item: StashItem): Card['face'] {
  switch (item.kind) {
    case 'text':
      return { text: item.text };
    case 'image':
      return {
        // GIFs are videos and stay as they are; photos, resized for the texture
        src: isAnimation(item.mimeType)
          ? `/api/stash/image/${item.id}`
          : optimizedUrl(`/api/stash/image/${item.id}`, 640),
        video: isAnimation(item.mimeType),
        aspect: item.width && item.height ? item.width / item.height : 1,
        title: item.note,
      };
    case 'link': {
      const hasImage = item.preview?.image || parseYouTube(item.url);
      return {
        src: hasImage
          ? optimizedUrl(`/api/stash/preview/${item.id}`, 640)
          : undefined,
        aspect: 1200 / 630,
        title: item.preview?.title ?? item.url,
      };
    }
  }
}

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });
const dayLabel = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'Europe/Madrid',
});

/* The still image behind an item, if any: GIFs are videos, notes have none */
function stillImage(item: StashItem) {
  if (item.kind === 'image')
    return isAnimation(item.mimeType)
      ? undefined
      : `/api/stash/image/${item.id}`;
  if (item.kind === 'link' && (item.preview?.image || parseYouTube(item.url)))
    return `/api/stash/preview/${item.id}`;
}

/* What the timeline lists. Sent to the client, so no Telegram fileId */
function toEntry(item: StashItem, now: number): Entry {
  const days = daysBetween(item.createdAt, now);
  const still = stillImage(item);
  return {
    id: item.id,
    createdAt: item.createdAt,
    day: dayKey.format(item.createdAt),
    dayLabel:
      days <= 0
        ? 'Today'
        : days === 1
          ? 'Yesterday'
          : dayLabel.format(item.createdAt),
    // The folded day's strip draws these at 20px
    thumb: still && optimizedUrl(still, 64),
    fresh: isFresh(item.createdAt, now),
  };
}

function Message({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-8">
      <p className="text-muted-foreground text-center">{children}</p>
    </main>
  );
}

export default async function Stash({
  searchParams,
}: {
  searchParams: Promise<{ tag?: string | string[]; type?: string | string[] }>;
}) {
  const { tag: rawTag, type: rawType } = await searchParams;
  const tag =
    typeof rawTag === 'string' ? normalizeTag(rawTag) || undefined : undefined;
  const type = isMediaType(rawType) ? rawType : undefined;
  const storedView = (await cookies()).get(VIEW_COOKIE)?.value;

  const items = await loadItems();
  // One clock for the whole render: the timeline and the cards agree on "today"
  const now = Date.now();
  const visible = items?.filter(
    (item) =>
      (!tag || item.tags?.includes(tag)) && (!type || mediaType(item) === type),
  );

  return (
    <>
      {/* The way home, on a soft scrim. The filters float on its row too:
          they're the canvas's sentence (canvas/controls.tsx) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center gap-8 stash-scrim px-6 pt-4 pb-28 *:pointer-events-auto">
        <BackLink />
      </header>

      {!items || !visible ? (
        <Message>
          The stash is unreachable right now. Try again in a bit.
        </Message>
      ) : items.length === 0 ? (
        <Message>Nothing stashed yet.</Message>
      ) : visible.length === 0 ? (
        <Message>
          Nothing here yet with those filters.{' '}
          <Link
            href="/stash"
            className="text-foreground underline underline-offset-2"
          >
            See everything
          </Link>
        </Message>
      ) : (
        <>
          {/* Cards are rendered here, on the server: they reach Redis code */}
          <StashCanvas
            items={visible.map((item) => ({
              item: toCardItem(item),
              face: toFace(item),
            }))}
            entries={visible.map((item) => toEntry(item, now))}
            filters={{
              ...countFilters(items, type, tag),
              total: items.length,
              shown: visible.length,
              active: { type, tag },
            }}
            filter={`${type ?? ''}/${tag ?? ''}`}
            initialView={isView(storedView) ? storedView : 'drift'}
          />
          {/* The canvas lays itself out in the browser; without JS, a plain wall */}
          {/* The canvas lays itself out in the browser. Without JS, the same
              items as a plain list: light, since the cards come from data */}
          <noscript>
            <ul className="mx-auto flex max-w-xl flex-col gap-3 px-6 pt-24 pb-12 text-sm">
              {visible.map((item) => (
                <li key={item.id} className="flex flex-col gap-0.5">
                  {item.kind === 'link' ? (
                    <a href={item.url} className="underline underline-offset-2">
                      {item.preview?.title ?? item.url}
                    </a>
                  ) : item.kind === 'image' ? (
                    <a
                      href={`/api/stash/image/${item.id}`}
                      className="underline underline-offset-2"
                    >
                      {item.note || 'Image'}
                    </a>
                  ) : (
                    <span className="whitespace-pre-wrap">{item.text}</span>
                  )}
                </li>
              ))}
            </ul>
          </noscript>
        </>
      )}
    </>
  );
}
