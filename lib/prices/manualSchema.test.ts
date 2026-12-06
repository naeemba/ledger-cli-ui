import { afterEach, describe, it, expect, vi } from 'vitest';
import {
  browserUtcOffsetMinutes,
  buildPricedAt,
  manualPriceDraftSchema,
} from './manualSchema';

describe('manualPriceDraftSchema', () => {
  const valid = {
    date: '2026-06-27',
    utcOffsetMinutes: 210,
    quote: 'USD',
    rows: [{ symbol: 'KIRT', price: 0.0000033 }],
  };

  it('accepts a well-formed draft', () => {
    expect(manualPriceDraftSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects a malformed date', () => {
    expect(
      manualPriceDraftSchema.safeParse({ ...valid, date: '27/06/2026' }).success
    ).toBe(false);
  });

  it('rejects a non-positive price', () => {
    expect(
      manualPriceDraftSchema.safeParse({
        ...valid,
        rows: [{ symbol: 'KIRT', price: 0 }],
      }).success
    ).toBe(false);
  });

  it('rejects an empty rows array', () => {
    expect(
      manualPriceDraftSchema.safeParse({ ...valid, rows: [] }).success
    ).toBe(false);
  });

  it('rejects a bad time format', () => {
    expect(
      manualPriceDraftSchema.safeParse({ ...valid, time: '9am' }).success
    ).toBe(false);
  });

  it('rejects a draft without the browser offset', () => {
    const { utcOffsetMinutes: _, ...withoutOffset } = valid;
    expect(manualPriceDraftSchema.safeParse(withoutOffset).success).toBe(false);
  });

  it('allows an empty-string time (means "no time")', () => {
    expect(
      manualPriceDraftSchema.safeParse({ ...valid, time: '' }).success
    ).toBe(true);
  });
});

describe('buildPricedAt', () => {
  // The owner's case: +03:30, 16:29 local on 2026-12-06 is 12:59 UTC.
  const TEHRAN_OFFSET = 210;
  const now = new Date('2026-12-06T12:59:00Z');

  it("stamps a blank time on the browser's today as now", () => {
    expect(
      buildPricedAt(
        { date: '2026-12-06', utcOffsetMinutes: TEHRAN_OFFSET },
        now
      )
    ).toEqual(now);
    expect(
      buildPricedAt(
        { date: '2026-12-06', time: '', utcOffsetMinutes: TEHRAN_OFFSET },
        now
      )
    ).toEqual(now);
  });

  it("uses the browser's today, not UTC's, near midnight", () => {
    // 01:00 local on Dec 7 is still Dec 6 in UTC.
    const lateNight = new Date('2026-12-06T21:30:00Z');
    expect(
      buildPricedAt(
        { date: '2026-12-07', utcOffsetMinutes: TEHRAN_OFFSET },
        lateNight
      )
    ).toEqual(lateNight);
  });

  it("starts a blank time on a past date at that local day's 00:00", () => {
    expect(
      buildPricedAt(
        { date: '2026-12-01', utcOffsetMinutes: TEHRAN_OFFSET },
        now
      )?.toISOString()
    ).toBe('2026-11-30T20:30:00.000Z');
  });

  it('reads an explicit time as local wall-clock time', () => {
    expect(
      buildPricedAt(
        { date: '2026-12-06', time: '16:29', utcOffsetMinutes: TEHRAN_OFFSET },
        now
      )?.toISOString()
    ).toBe('2026-12-06T12:59:00.000Z');
    expect(
      buildPricedAt(
        { date: '2026-12-06', time: '08:00', utcOffsetMinutes: -300 },
        now
      )?.toISOString()
    ).toBe('2026-12-06T13:00:00.000Z');
  });

  it('returns null for an unparseable date', () => {
    expect(
      buildPricedAt({ date: '2026-13-40', utcOffsetMinutes: 0 })
    ).toBeNull();
  });
});

describe('browserUtcOffsetMinutes', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reads the offset at the typed date, not today', () => {
    vi.stubEnv('TZ', 'America/New_York');
    expect(browserUtcOffsetMinutes('2026-07-01')).toBe(-240);
    expect(browserUtcOffsetMinutes('2026-01-15')).toBe(-300);
  });

  it('reports an offset east of UTC as positive', () => {
    vi.stubEnv('TZ', 'Asia/Tehran');
    expect(browserUtcOffsetMinutes('2026-12-06', '16:29')).toBe(210);
  });
});
