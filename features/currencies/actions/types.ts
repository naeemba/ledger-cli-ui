export type CommodityKind = 'crypto' | 'fiat' | 'manual';

export type CommoditySuggestion = {
  symbol: string;
  kind: CommodityKind;
  providerId: string | null;
  label: string;
  detail: string | null;
  /** Other names the journal declares for a journal commodity (`AUD` for `AU$`). */
  aliases?: string[];
};

export type MappingRow = {
  /** The symbol the commodity is priced under, and the mapping's key (`AUD`). */
  symbol: string;
  /** The journal's own name for it (`AU$` for `commodity AU$` / `alias AUD`). */
  name: string;
  kind: string;
  providerId: string | null;
  source: string;
  inUse: boolean;
};

export type UpsertMappingResult = { ok: true } | { ok: false; message: string };
