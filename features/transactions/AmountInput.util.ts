import { groupThousands } from '@/utils/amountParts';

export const DECIMALS_REFUSED =
  'This journal writes decimals with a comma, which cannot be saved here yet. ' +
  'Type a whole number, or add the entry in the journal file.';

/** Why a journal that writes decimals with a comma cannot save `amount`. */
export const decimalsRefusal = (
  amount: string,
  usesDecimalComma: boolean
): string | null =>
  usesDecimalComma && /[.,]/.test(amount) ? DECIMALS_REFUSED : null;

// Strips a free-text amount field back to a raw, parseable number string:
// a single optional leading minus, the digits, and at most one decimal point.
// This is the value that gets stored and submitted, so it must never contain
// the grouping commas the user sees while typing.
export const cleanAmountInput = (input: string): string => {
  const digitsAndDots = input.replace(/[^0-9.]/g, '');
  const firstDot = digitsAndDots.indexOf('.');
  const single =
    firstDot === -1
      ? digitsAndDots
      : digitsAndDots.slice(0, firstDot + 1) +
        digitsAndDots.slice(firstDot + 1).replace(/\./g, '');
  // A minus is only meaningful at the very start of the field.
  const negative = input.trimStart().startsWith('-');
  return (negative ? '-' : '') + single;
};

// A character cleaning would drop although it carries the number: anything
// other than ASCII digits, separators, a minus, spaces, letters or a currency
// symbol (Persian digits `۴٬۲۹۰`).
export const hasUnreadableCharacter = (input: string): boolean =>
  /[^0-9.,\-\s\p{L}\p{Sc}]/u.test(input);

// True when cleaning would silently turn pasted text into a different number:
// a comma not followed by exactly three digits, so it is a decimal comma
// (`290,50`, `4.290,50`), a comma no grouped integer can carry (`0,125`,
// `1234,567`, or any comma after a dot: `1.234,567`), more than one dot
// (`1.234.567`), or an unreadable character. Such text is kept as typed so the
// server rejects it by name instead of booking the wrong amount. A bare `1.234`
// stays ambiguous. Known limit: `1234,567` typed key by key is judged as the
// displayed `1,234,`, the same text as habitual grouping in `12,345,678`, so it
// still cleans to `1234567`; telling them apart needs keystroke history.
export const isUnreadableAmount = (input: string): boolean =>
  /,(?!\d{3}(?!\d))/.test(input) ||
  /(?<!\d)0,|\d{4},|\.\d*,/.test(input) ||
  (input.match(/\./g) ?? []).length > 1 ||
  hasUnreadableCharacter(input);

// Whether the field should keep `typed` as text rather than clean it. Pasted
// text, a keystroke that inserts a comma, and an edit to a value already kept
// as text are judged strictly, so a phone's decimal comma (`290,50`) is never
// cleaned into `29050`. Other keystrokes edit the grouped display, so `1,000`
// backspaced to `1,00` still cleans to `100`.
export const keepsTypedText = (
  previous: string,
  typed: string,
  insertedText: string | null,
  pasted: boolean
): boolean => {
  const strict =
    pasted ||
    (insertedText ?? '').includes(',') ||
    isUnreadableAmount(previous);
  return strict ? isUnreadableAmount(typed) : hasUnreadableCharacter(typed);
};

// Renders a raw number string with comma thousands separators for display in
// the input. Preserves a trailing dot and the exact decimals the user typed so
// editing stays lossless; tolerates already-grouped input defensively. The
// grouping rule itself is shared with `groupThousands` so display and input
// never drift.
export const groupAmountInput = (raw: string): string => {
  const clean = cleanAmountInput(raw);
  if (clean === '') return '';
  const negative = clean.startsWith('-');
  const body = negative ? clean.slice(1) : clean;
  const dot = body.indexOf('.');
  const intPart = dot === -1 ? body : body.slice(0, dot);
  const decPart = dot === -1 ? undefined : body.slice(dot + 1);
  const groupedInt = groupThousands(intPart);
  const out = decPart === undefined ? groupedInt : `${groupedInt}.${decPart}`;
  return (negative ? '-' : '') + out;
};

// Maps a caret position expressed as "after N significant characters" onto the
// grouped string, where commas are the only non-significant characters. Keeps
// the caret anchored to the digit the user was editing across reformatting.
export const caretAfterFormat = (
  formatted: string,
  significantBefore: number
): number => {
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (seen >= significantBefore) return i;
    if (formatted[i] !== ',') seen++;
  }
  return formatted.length;
};

// Counts the decimal places in a raw number string (digits after a single dot).
// Used to render a derived amount at the same precision as its source rather
// than a hard-coded scale.
export const decimalPlaces = (raw: string): number => {
  const clean = cleanAmountInput(raw);
  const dot = clean.indexOf('.');
  return dot === -1 ? 0 : clean.length - dot - 1;
};

const SIGNIFICANT = /[0-9.-]/;

export const countSignificant = (value: string, end: number): number => {
  let n = 0;
  for (let i = 0; i < end && i < value.length; i++) {
    if (SIGNIFICANT.test(value[i])) n++;
  }
  return n;
};
