/* One item as the timeline lists it: plain data, built on the server */
export type Entry = {
  id: number;
  createdAt: number;
  /* YYYY-MM-DD in Madrid, for grouping */
  day: string;
  /* "Today", "Yesterday", "Mon 7 Dec"… */
  dayLabel: string;
  /* Shown folded, as a peek at the day */
  thumb?: string;
  fresh: boolean;
};

/* Consecutive entries on the same day, in the order given */
export function groupByDay(entries: Entry[]) {
  const groups: { day: string; label: string; entries: Entry[] }[] = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    if (last?.day === entry.day) last.entries.push(entry);
    else
      groups.push({ day: entry.day, label: entry.dayLabel, entries: [entry] });
  }
  return groups;
}
