import Link from 'next/link';

import { ScrollFade } from '@/components/ui/scroll-fade';
import { cn } from '@/lib/utils';

export type FilterOption = { value: string; label: string; count: number };

type Filters = { type?: string; tag?: string };

const PILL =
  'flex shrink-0 items-baseline gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-sm [transition:background-color_150ms_ease,color_150ms_ease,scale_160ms_cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:active:scale-100';
const IDLE = 'bg-card text-muted-foreground hover:text-foreground';
const ACTIVE = 'bg-foreground text-background';

function hrefFor({ type, tag }: Filters) {
  const params = new URLSearchParams();
  if (type) params.set('type', type);
  if (tag) params.set('tag', tag);
  return params.size ? `/stash?${params}` : '/stash';
}

function Pill({
  href,
  active,
  label,
  count,
}: {
  href: string;
  active: boolean;
  label: string;
  count: number;
}) {
  const content = (
    <>
      {label}
      <span
        className={cn(
          'font-mono text-xs tabular-nums',
          active ? 'text-background/70' : 'text-muted-foreground',
        )}
      >
        {count}
      </span>
    </>
  );

  /* A dead end with the other filter on: stays put, so the row doesn't shift */
  if (count === 0 && !active) {
    return (
      <span
        aria-disabled
        className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-card px-3 py-1.5 text-sm text-muted-foreground/50 *:text-inherit"
      >
        {content}
      </span>
    );
  }

  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(PILL, active ? ACTIVE : IDLE)}
    >
      {content}
    </Link>
  );
}

/*
 * Two filters in one row: what it is, then what it's about. They combine,
 * one of each; tapping the active one clears it and keeps the other.
 */
export function FilterBar({
  types,
  tags,
  active,
  total,
}: {
  types: FilterOption[];
  tags: FilterOption[];
  active: Filters;
  total: number;
}) {
  return (
    <nav aria-label="Filter the stash">
      {/* One row that scrolls sideways; py-1 keeps focus rings unclipped */}
      <ScrollFade className="-my-1 flex items-center gap-2 py-1">
        <Pill
          href="/stash"
          active={!active.type && !active.tag}
          label="All"
          count={total}
        />
        {types.map(({ value, label, count }) => (
          <Pill
            key={value}
            href={hrefFor({
              ...active,
              type: active.type === value ? undefined : value,
            })}
            active={active.type === value}
            label={label}
            count={count}
          />
        ))}
        {types.length > 0 && tags.length > 0 && (
          <span
            aria-hidden
            className="mx-1 h-4 w-px shrink-0 bg-foreground/15"
          />
        )}
        {tags.map(({ value, label, count }) => (
          <Pill
            key={value}
            href={hrefFor({
              ...active,
              tag: active.tag === value ? undefined : value,
            })}
            active={active.tag === value}
            label={label}
            count={count}
          />
        ))}
      </ScrollFade>
    </nav>
  );
}
