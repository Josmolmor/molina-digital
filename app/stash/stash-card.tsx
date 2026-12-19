'use client';

/*
 * Rendered in the browser from plain item data (CardItem), not sent as
 * server-rendered markup: a card's data is a fraction of its markup, and
 * the page only ever shows cards after it has measured the screen.
 */
import Link from 'next/link';

import { isAnimation, type CardItem } from '@/lib/stash-media';
import { cn } from '@/lib/utils';

import { daysBetween, FRESH_DAYS, FreshDot, isFresh } from './fresh';
import { parseYouTube, youTubeWatchUrl } from '@/lib/youtube';

import { LightboxImage } from './lightbox-image';
import { MediaCarousel } from './media-carousel';
import { PreviewImage } from './preview-image';
import { YouTubePlayer } from './youtube-player';

const TIME_ZONE = 'Europe/Madrid';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: TIME_ZONE,
});

/*
 * The entrance animation lives on the wrapper: see card-enter.tsx.
 * Media that fills a card (lightbox, video poster) marks its button
 * data-card-ring: its focus ring is drawn here, on the card's rounded edge,
 * instead of square and clipped at the corners.
 */
const CARD =
  'flex flex-col overflow-hidden rounded-2xl bg-card has-[[data-card-ring]:focus-visible]:outline-2 has-[[data-card-ring]:focus-visible]:outline-ring';

function hostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/* Younger than this reads as a relative date: Today, Yesterday, 3 days ago */
const RECENT_DAYS = 7;

const relativeFormat = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

function DateTime({ item, className }: { item: CardItem; className?: string }) {
  // Server-rendered per request, so this is the visit's time: no hydration drift
  const days = daysBetween(item.createdAt, Date.now());
  const recent = days >= 0 && days < RECENT_DAYS;
  const absolute = dateFormat.format(item.createdAt);
  const relative = relativeFormat.format(-days, 'day');

  return (
    <time
      dateTime={new Date(item.createdAt).toISOString()}
      title={recent ? absolute : undefined}
      className={cn('tabular-nums', className)}
    >
      {recent ? relative[0].toUpperCase() + relative.slice(1) : absolute}
    </time>
  );
}

function Meta({ item, label }: { item: CardItem; label?: string }) {
  return (
    <p className="flex items-center justify-between gap-3 text-xs tabular-nums text-muted-foreground text-[10px]">
      {label && <span className="min-w-0 truncate">{label}</span>}
      <DateTime item={item} className="ml-auto shrink-0 text-[10px]" />
    </p>
  );
}

const CHIP =
  'pointer-events-auto block rounded-full px-2 py-1 font-mono text-xs transition-[background-color,color] duration-150 ease-[ease]';

/* Each ground gets a focus ring that reads on it: the theme's ring can't on a photo or a dark tint */
const CHIP_STYLES = {
  /* Fixed dark glass: it sits on arbitrary images, so it can't follow the theme */
  overlay: {
    idle: 'bg-black/50 text-white backdrop-blur-sm saturate-120 hover:bg-black/70',
    active: 'bg-white text-black',
    focus: 'focus-visible:outline-white',
  },
  inline: {
    idle: 'bg-background text-muted-foreground hover:text-foreground',
    active: 'bg-foreground text-background',
    focus: 'focus-visible:outline-ring',
  },
  /* On a poster's tinted ground: follows its text color */
  tint: {
    idle: 'bg-white/10 text-current hover:bg-white/20',
    active: 'bg-white text-black',
    focus: 'focus-visible:outline-current',
  },
};

/*
 * Top-left of every card: over the media when there is some, otherwise the
 * first row. z-1 lifts the chips above a link card's stretched overlay; the
 * list itself ignores the pointer so the gaps between chips stay clickable.
 */
function Tags({
  tags,
  active,
  overlay = false,
  tone,
}: {
  tags?: string[];
  active?: string;
  overlay?: boolean;
  tone?: keyof typeof CHIP_STYLES;
}) {
  if (!tags?.length) return null;
  const styles = CHIP_STYLES[tone ?? (overlay ? 'overlay' : 'inline')];

  return (
    <ul
      className={cn(
        'pointer-events-none z-1 flex flex-wrap gap-1',
        overlay ? 'absolute top-3 right-3 left-3' : 'relative',
      )}
    >
      {tags.map((tag) => (
        <li key={tag}>
          <Link
            href={`/stash?tag=${encodeURIComponent(tag)}`}
            aria-current={tag === active ? 'page' : undefined}
            className={cn(
              CHIP,
              'focus-visible:outline-2 focus-visible:outline-offset-2',
              styles.focus,
              tag === active ? styles.active : styles.idle,
            )}
          >
            #{tag}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/*
 * Text sent wrapped in quotation marks is a quote. A last line starting with
 * a dash credits someone ("—Name", "– Name", "- Name", "~ Name"). The marks
 * are dropped: the card draws its own.
 */
function asQuote(text: string) {
  const lines = text.trim().split('\n');
  const credit =
    lines.length > 1
      ? /^(?:[—–~]|-\s?)\s*(.+)$/.exec(lines.at(-1)!.trim())
      : null;
  const body = (credit ? lines.slice(0, -1) : lines).join('\n').trim();
  const quoted = /^["“«'‘„]([\s\S]+?)["”»'’“]$/.exec(body);
  return quoted ? { body: quoted[1].trim(), by: credit?.[1].trim() } : null;
}

/* Short text sets larger: a one-liner is a headline, a paragraph is a read */
const bySize = (length: number, steps: [number, string][], rest: string) =>
  steps.find(([max]) => length <= max)?.[1] ?? rest;

/* A quote: a hanging mark, type sized by length, the credit set apart */
function PullQuote({
  item,
  quote,
  activeTag,
}: {
  item: CardItem;
  quote: { body: string; by?: string };
  activeTag?: string;
}) {
  return (
    <article className={cn(CARD, 'gap-4 p-5')}>
      <Tags tags={item.tags} active={activeTag} />
      <blockquote className="relative pt-5">
        <span
          aria-hidden
          className="absolute -top-3 -left-1 font-serif text-6xl leading-none text-muted-foreground/30 select-none"
        >
          “
        </span>
        <p
          className={cn(
            'relative font-serif text-pretty whitespace-pre-wrap',
            bySize(
              quote.body.length,
              [
                [50, 'text-[26px] leading-8'],
                [110, 'text-[22px] leading-7'],
                [200, 'text-lg leading-7'],
              ],
              'text-base leading-6',
            ),
          )}
        >
          {quote.body}
        </p>
        {quote.by && (
          <footer className="mt-3 flex items-center gap-2 font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
            <span aria-hidden className="h-px w-4 bg-current" />
            <cite className="not-italic">{quote.by}</cite>
          </footer>
        )}
      </blockquote>
      <Meta item={item} />
    </article>
  );
}

/* Fixed dark grounds, one per note, kept by its id: like photos, not themed */
const TINTS = [
  'bg-[#1f2a44] text-[#dfe6ff]',
  'bg-[#3b2417] text-[#ffe2cf]',
  'bg-[#16352b] text-[#d3f5e6]',
  'bg-[#3a1d33] text-[#ffd8f1]',
  'bg-[#2f2f2f] text-[#f2f2f2]',
];

/* Any other text: type as image, a tall card the words fill */
function Poster({
  item,
  activeTag,
}: {
  item: CardItem & { kind: 'text' };
  activeTag?: string;
}) {
  return (
    <article
      className={cn(
        CARD,
        // A ratio, not a height: long text still grows the card
        'aspect-4/5 gap-3 p-5',
        TINTS[item.id % TINTS.length],
      )}
    >
      <Tags tags={item.tags} active={activeTag} tone="tint" />
      <p
        className={cn(
          'mt-auto font-semibold tracking-[-0.035em] text-balance whitespace-pre-wrap',
          bySize(
            item.text.length,
            [
              [50, 'text-[34px] leading-[1.02]'],
              [110, 'text-[26px] leading-[1.08]'],
              [200, 'text-xl leading-tight'],
            ],
            'text-base leading-snug',
          ),
        )}
      >
        {item.text}
      </p>
      <p className="flex items-end justify-between gap-3 text-[10px] text-muted-foreground">
        <span className="tracking-widest uppercase font-mono">Note</span>
        <DateTime item={item} />
      </p>
    </article>
  );
}

function Note({ children }: { children?: string }) {
  if (!children) return null;
  return <p className="whitespace-pre-wrap text-xs text-pretty">{children}</p>;
}

/*
 * Every card, with the fresh dot just outside its corner (the card clips its
 * own overflow, so the dot can't live inside). data-stash-id is how the
 * canvas finds a card to pan to.
 */
export function StashCard(props: { item: CardItem; activeTag?: string }) {
  const { item } = props;
  const fresh = isFresh(item.createdAt);
  return (
    <div
      data-stash-id={item.id}
      // stash-fresh: where border-shape exists, the card cuts its corner
      // around the dot (globals.css); elsewhere the dot wears a ring instead
      className={cn('relative rounded-2xl', fresh && 'stash-fresh')}
    >
      <Card {...props} />
      {fresh && (
        <>
          <FreshDot className="stash-fresh-dot absolute -top-1 -right-1 z-2 size-3 shadow-[0_0_0_3px_var(--background)]" />
          <span className="sr-only">
            Fresh: added in the last {FRESH_DAYS} days
          </span>
        </>
      )}
    </div>
  );
}

function Card({ item, activeTag }: { item: CardItem; activeTag?: string }) {
  switch (item.kind) {
    case 'link': {
      const { preview } = item;
      const video = parseYouTube(item.url);

      /* Not a single <a>: the player inside it is a button of its own */
      if (video) {
        const title = preview?.title ?? 'YouTube video';
        return (
          <article className={CARD}>
            <YouTubePlayer
              video={video}
              title={title}
              thumbnail={`/api/stash/preview/${item.id}`}
              overlay={<Tags tags={item.tags} active={activeTag} overlay />}
            />
            <div className="flex flex-col gap-3 p-4.5">
              <div className="flex flex-col gap-1">
                <a
                  href={youTubeWatchUrl(video)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-sm leading-6.5 font-medium text-pretty underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {title}
                </a>
                {preview?.description && (
                  <span className="line-clamp-3 text-sm text-muted-foreground text-pretty">
                    {preview.description}
                  </span>
                )}
              </div>
              <Note>{item.note}</Note>
              <Meta item={item} label="YouTube" />
            </div>
          </article>
        );
      }

      const site = preview?.siteName ?? hostname(item.url);
      /*
       * Stretched link: the title's overlay makes the whole card clickable,
       * while the tag chips (z-1) stay links of their own. Links can't nest.
       */
      return (
        <article className={cn(CARD, 'group relative')}>
          {preview?.media && preview.media.length > 1 ? (
            // Above the stretched link: swiping and its buttons can't open the post
            <MediaCarousel
              itemId={item.id}
              media={preview.media}
              overlay={<Tags tags={item.tags} active={activeTag} overlay />}
            />
          ) : (
            preview?.image && (
              <PreviewImage
                src={`/api/stash/preview/${item.id}`}
                overlay={<Tags tags={item.tags} active={activeTag} overlay />}
                placeholder={hostname(item.url)}
              />
            )
          )}
          <div className="flex flex-col gap-3 p-4.5">
            {!preview?.image && <Tags tags={item.tags} active={activeTag} />}
            <div className="flex flex-col gap-1">
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                // Its ring is the card's, like the media buttons': drawn on the card
                // itself, so it follows a fresh card's cut corner too
                data-card-ring
                className="leading-5 text-sm font-medium text-pretty underline-offset-2 outline-none group-hover:underline after:absolute after:inset-0 after:rounded-2xl"
              >
                {preview?.title ?? hostname(item.url)}
              </a>
              {preview?.description && (
                <span className="line-clamp-3 text-xs text-muted-foreground text-pretty">
                  {preview.description}
                </span>
              )}
            </div>
            <Note>{item.note}</Note>
            <Meta item={item} label={site} />
          </div>
        </article>
      );
    }

    case 'image':
      return (
        <figure className={CARD}>
          <div className="relative">
            <LightboxImage
              src={`/api/stash/image/${item.id}`}
              alt={item.note ?? (isAnimation(item.mimeType) ? 'GIF' : '')}
              width={item.width}
              height={item.height}
              video={isAnimation(item.mimeType)}
            />
            <Tags tags={item.tags} active={activeTag} overlay />
            {/* Fixed dark pill: it sits on arbitrary photos, so it can't follow the theme */}
            <DateTime
              item={item}
              className="absolute right-3 bottom-3 rounded-full bg-black/50 px-2 py-1 text-white backdrop-blur-sm saturate-120 text-xs"
            />
          </div>
          {item.note && (
            <figcaption className="p-4.5">
              <Note>{item.note}</Note>
            </figcaption>
          )}
        </figure>
      );

    case 'text': {
      const quote = asQuote(item.text);
      return quote ? (
        <PullQuote item={item} quote={quote} activeTag={activeTag} />
      ) : (
        <Poster item={item} activeTag={activeTag} />
      );
    }
  }
}
