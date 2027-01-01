import { groupMagnitude, type DecimalMark } from '@/utils/amountParts';

export type CommodityDefinition = {
  symbol: string;
  note: string;
  aliases: string[];
  decimalPlaces: number | null;
  nomarket: boolean;
  isDefault: boolean;
};

/** The most decimals a commodity format can be set to show. */
export const MAX_DECIMAL_PLACES = 8;

export type CommodityBlock = CommodityDefinition & {
  /** The decimal mark ledger reads the block with. */
  decimalMark: DecimalMark;
  /** The `format` argument as written (`BTC 1,000.00 ₿`), or null without one. */
  format: string | null;
  /** Line index of the block's only `format` line; null when it has none,
   * more than one, or an unusable one. */
  formatLine: number | null;
  /** Line indexes of the block's `nomarket` lines. */
  nomarketLines: number[];
  startLine: number;
  endLine: number;
  opaque: boolean;
  raw: string;
};

export const unquote = (symbol: string): string =>
  symbol.replace(/^"(.*)"$/, '$1');

// Ledger requires quoting when the symbol contains a digit or one of the
// characters it tokenizes on: ledger 3.4.1 cannot parse `S&P 2`, `A(B 2`,
// `A~B 2` or `AU-1 2` unquoted. `"` is in the class only so a symbol holding
// one is never treated as safe to write bare (`commodityName` keeps the
// alias): ledger has no escape inside a quoted symbol, so neither form writes
// it correctly, and the forms refuse it.
export const needsQuoting = (symbol: string): boolean =>
  /[\s\d.,;:?!\-+*/^&|=<>{}[\]()@"~]/.test(symbol);

export const renderSymbol = (symbol: string): string =>
  needsQuoting(symbol) ? `"${symbol}"` : symbol;

// Only a thousands-grouped sample is editable: serialization always emits
// `1,000...` (`1.000...` under a decimal comma), so accepting a non-grouped
// sample (`100000`) would silently switch the commodity to grouped display on
// the first edit.
const GROUPED_NUMBER_TOKENS: Record<DecimalMark, RegExp> = {
  '.': /\d{1,3}(?:,\d{3})+(?:\.(\d+))?/,
  ',': /\d{1,3}(?:\.\d{3})+(?:,(\d+))?/,
};

/** Decimal places of a format sample, or null when it has no grouped numeric token. */
const sampleDecimalPlaces = (
  sample: string,
  decimalMark: DecimalMark
): number | null => {
  const match = GROUPED_NUMBER_TOKENS[decimalMark].exec(sample);
  if (!match) return null;
  return match[1]?.length ?? 0;
};

/**
 * The `commodity` blocks of a journal file. From line `decimalCommaStart` on
 * (see findDecimalCommaStart) format samples are read with a decimal comma;
 * only a caller that uses neither decimals nor marks may leave it out.
 */
export const parseCommodityBlocks = (
  text: string,
  decimalCommaStart = Infinity
): CommodityBlock[] => {
  const lines = text.split('\n');
  const blocks: CommodityBlock[] = [];
  let current: (CommodityBlock & { lines: string[] }) | null = null;
  let formatLines = 0;

  const close = () => {
    if (!current) return;
    // Drop trailing blank lines from the block span.
    while (
      current.lines.length > 1 &&
      current.lines[current.lines.length - 1].trim() === ''
    ) {
      current.lines.pop();
      current.endLine -= 1;
    }
    const { lines: blockLines, ...block } = current;
    blocks.push({ ...block, raw: blockLines.join('\n') });
    current = null;
  };

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    // `[\s\S]`, not `.`: see the directive regex below.
    const commodityMatch = /^commodity\s+([\s\S]+)$/.exec(trimmed);
    // A non-indented, non-blank line closes the open block.
    if (current && trimmed && !/^\s/.test(line) && !commodityMatch) close();
    if (commodityMatch && !/^\s/.test(line)) {
      close();
      formatLines = 0;
      current = {
        symbol: unquote(commodityMatch[1].trim()),
        note: '',
        aliases: [],
        decimalPlaces: null,
        decimalMark: index >= decimalCommaStart ? ',' : '.',
        format: null,
        formatLine: null,
        nomarketLines: [],
        nomarket: false,
        isDefault: false,
        startLine: index,
        endLine: index,
        opaque: false,
        raw: '',
        lines: [line],
      };
      return;
    }
    if (!current) return;
    current.lines.push(line);
    current.endLine = index;
    if (trimmed === '') return;

    // The argument takes any character: `.` stops at a mid-line `\r`, and the
    // failed `$` then hands back one space of a long run at a time, rescanning
    // the rest of the line each time.
    const directive = /^(\S+)(?:\s+([\s\S]*))?$/.exec(trimmed);
    const keyword = directive?.[1];
    const argument = directive?.[2]?.trim() ?? '';
    if (keyword === 'note') {
      if (current.note) current.opaque = true;
      else current.note = argument;
    } else if (keyword === 'alias') current.aliases.push(unquote(argument));
    else if (keyword === 'nomarket' && argument === '') {
      current.nomarket = true;
      current.nomarketLines.push(index);
    } else if (keyword === 'default' && argument === '')
      current.isDefault = true;
    else if (keyword === 'format') {
      formatLines += 1;
      current.formatLine = null;
      if (current.decimalPlaces !== null) current.opaque = true;
      else {
        const decimals = sampleDecimalPlaces(argument, current.decimalMark);
        // Past the cap the writer refuses, so leave the block as written.
        if (decimals === null || decimals > MAX_DECIMAL_PLACES) {
          current.opaque = true;
        } else {
          current.decimalPlaces = decimals;
          current.format = argument;
          if (formatLines === 1) current.formatLine = index;
        }
      }
    } else current.opaque = true; // comment or unknown sub-directive
  });
  close();
  return blocks;
};

const formatSample = (
  decimalPlaces: number,
  decimalMark: DecimalMark
): string => {
  if (
    !Number.isInteger(decimalPlaces) ||
    decimalPlaces < 0 ||
    decimalPlaces > MAX_DECIMAL_PLACES
  ) {
    throw new RangeError(
      `decimalPlaces must be an integer from 0 to ${MAX_DECIMAL_PLACES}, got ${decimalPlaces}`
    );
  }
  const decimals =
    decimalPlaces > 0 ? `${decimalMark}${'0'.repeat(decimalPlaces)}` : '';
  return groupMagnitude(`1000${decimals}`, decimalMark);
};

/**
 * `text` with its format sample's number set to `decimalPlaces` decimals and
 * every other character kept, so a whole `\tformat BTC 1,000.00 ₿` line keeps
 * its indent, its symbol placement and any trailing text.
 */
export const withDecimalPlaces = (
  text: string,
  decimalPlaces: number,
  decimalMark: DecimalMark
): string =>
  text.replace(
    GROUPED_NUMBER_TOKENS[decimalMark],
    formatSample(decimalPlaces, decimalMark)
  );

/**
 * Serializes a block. Given the `format` argument it was read with, the
 * existing line keeps its layout and only its number changes, so a suffix
 * symbol (`1,000.00 BTC`) or trailing text (`BTC 1,000.00 ₿`) stays put.
 */
export const serializeCommodityBlock = (
  definition: CommodityDefinition & { format?: string | null },
  decimalMark: DecimalMark
): string => {
  const lines = [`commodity ${renderSymbol(definition.symbol)}`];
  if (definition.note) lines.push(`\tnote ${definition.note}`);
  // ledger keeps an alias's quotes, so `alias "S&P"` registers `"S&P"`
  // quotes and all, and no posting ever matches it.
  for (const alias of definition.aliases) {
    lines.push(`\talias ${alias}`);
  }
  if (definition.decimalPlaces !== null) {
    const sample = formatSample(definition.decimalPlaces, decimalMark);
    // A quoted symbol goes after the sample (the form ledger accepts for
    // symbols containing separator characters); a plain one prefixes it.
    const argument = definition.format
      ? withDecimalPlaces(
          definition.format,
          definition.decimalPlaces,
          decimalMark
        )
      : needsQuoting(definition.symbol)
        ? `${sample} ${renderSymbol(definition.symbol)}`
        : `${definition.symbol} ${sample}`;
    lines.push(`\tformat ${argument}`);
  }
  if (definition.nomarket) lines.push('\tnomarket');
  if (definition.isDefault) lines.push('\tdefault');
  return lines.join('\n');
};
