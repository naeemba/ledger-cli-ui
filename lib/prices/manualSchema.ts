import { z } from 'zod';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;
const MAX_OFFSET_MINUTES = 14 * 60;

export const manualPriceDraftSchema = z.object({
  date: z.string().regex(DATE_RE, 'Date must be YYYY-MM-DD'),
  time: z
    .union([z.string().regex(TIME_RE, 'Time must be HH:MM'), z.literal('')])
    .optional(),
  /** The browser's local − UTC offset at that date and time (+210 for +03:30). */
  utcOffsetMinutes: z
    .number()
    .int()
    .min(-MAX_OFFSET_MINUTES)
    .max(MAX_OFFSET_MINUTES),
  quote: z.string().min(1, 'Quote currency is required'),
  /**
   * Rates read "1 quote = rate commodity" instead of "1 commodity = rate
   * quote". Saved the way they were typed, never inverted here.
   */
  inverted: z.boolean().optional(),
  rows: z
    .array(
      z.object({
        symbol: z.string().min(1),
        price: z.number().finite().positive(),
      })
    )
    .min(1, 'Add at least one price'),
});

export type ManualPriceDraft = z.infer<typeof manualPriceDraftSchema>;

/**
 * The browser's local − UTC offset, in minutes, at a typed local date and
 * time; the server cannot know the browser's time zone otherwise. Taken at that
 * date rather than today, so a daylight-saving change in between is honoured.
 */
export const browserUtcOffsetMinutes = (date: string, time?: string): number =>
  -new Date(`${date}T${time || '00:00'}`).getTimezoneOffset();

const MINUTE_MS = 60_000;

/**
 * The instant a manual rate applies from. `date` and `time` are what the user
 * typed, in the browser's time zone (`utcOffsetMinutes` ahead of UTC).
 *
 * - An explicit time is that local wall-clock moment.
 * - A blank time on the browser's today is `now`: the rate applies at once,
 *   and is never stamped later than the server's clock.
 * - A blank time on any other date is that local day's 00:00.
 *
 * Returns null if the result is invalid.
 */
export const buildPricedAt = (
  {
    date,
    time,
    utcOffsetMinutes,
  }: Pick<ManualPriceDraft, 'date' | 'time' | 'utcOffsetMinutes'>,
  now: Date = new Date()
): Date | null => {
  const wallClock = new Date(`${date}T${time || '00:00'}:00Z`);
  if (Number.isNaN(wallClock.getTime())) return null;
  if (!time) {
    const localToday = new Date(now.getTime() + utcOffsetMinutes * MINUTE_MS)
      .toISOString()
      .slice(0, 10);
    if (localToday === date) return now;
  }
  return new Date(wallClock.getTime() - utcOffsetMinutes * MINUTE_MS);
};
