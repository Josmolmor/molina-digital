import { cn } from '@/lib/utils';

const TIME_ZONE = 'Europe/Madrid';
const DAY = 24 * 60 * 60 * 1000;

/* Added this many days ago or less: the item is fresh, and gets the red dot */
export const FRESH_DAYS = 7;

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });

/* Calendar days between two instants, as seen in Madrid */
export function daysBetween(then: number, now: number) {
  const day = (t: number) => Date.parse(dayFormat.format(t)); // YYYY-MM-DD, UTC midnight
  return Math.round((day(now) - day(then)) / DAY);
}

/* Judged by date alone: nothing is stored about who has seen what */
export function isFresh(createdAt: number, now = Date.now()) {
  const days = daysBetween(createdAt, now);
  return days >= 0 && days <= FRESH_DAYS;
}

/* Red, like a notification. Never alone: whatever shows it also says it in words */
export function FreshDot({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('size-2.5 shrink-0 rounded-full bg-[#ef4444]', className)}
    />
  );
}
