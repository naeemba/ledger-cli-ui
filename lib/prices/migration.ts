import { promises as fs } from 'fs';
import path from 'path';
import { hasGeneratedBanner, type CommodityPriceRow } from './formatter';
import type { CommodityPriceRepository } from './repository';
import { PRICE_DB_NAME } from '@/lib/journal/layout';
import type { JournalRepository } from '@/lib/journal/repository';

const LINE_RE =
  /^P\s+(\d{4})[/-](\d{2})[/-](\d{2})(?:\s+(\d{2}):(\d{2}):(\d{2}))?\s+(\S+)\s+([0-9.]+)\s+(\S+)\s*$/;

/**
 * Best-effort parse of a pre-existing price-db.ledger. Returns one row per
 * recognized `P` directive; silently skips comments, blank lines, and
 * malformed entries. Caller is responsible for upserting into commodity_price.
 */
export const parseLegacyPriceDb = (
  text: string
): Omit<CommodityPriceRow, 'id'>[] => {
  const out: Omit<CommodityPriceRow, 'id'>[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith(';')) continue;
    const m = LINE_RE.exec(line);
    if (!m) continue;
    const [
      ,
      y,
      mo,
      d,
      hh = '00',
      mm = '00',
      ss = '00',
      symbol,
      priceStr,
      quote,
    ] = m;
    const price = Number(priceStr);
    if (!Number.isFinite(price)) continue;
    const fetchedAt = new Date(
      Date.UTC(
        Number(y),
        Number(mo) - 1,
        Number(d),
        Number(hh),
        Number(mm),
        Number(ss)
      )
    );
    out.push({
      symbol,
      quote,
      price,
      fetchedAt,
      fetchedDate: `${y}-${mo}-${d}`,
    });
  }
  return out;
};

/**
 * Import each user's hand-kept `price-db.ledger` (one without the generated
 * banner) into commodity_price, so its prices survive the switch to the
 * generated file.
 */
export const migrateLegacyPriceFiles = async (
  journalRepository: JournalRepository,
  commodityRepository: CommodityPriceRepository,
  users: string[]
): Promise<void> => {
  for (const userId of users) {
    const layout = await journalRepository.ensureLayout(userId);
    let text: string;
    try {
      text = await fs.readFile(path.join(layout.dir, PRICE_DB_NAME), 'utf-8');
    } catch {
      continue; // no existing file → nothing to migrate
    }
    if (hasGeneratedBanner(text)) continue;
    const rows = parseLegacyPriceDb(text);
    if (rows.length === 0) continue;
    await commodityRepository.insert(rows);
  }
};
