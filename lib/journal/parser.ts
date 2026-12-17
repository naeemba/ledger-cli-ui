import { fingerprintDraft } from './fingerprint';
import { UID_LINE_REGEX } from './uid';
import { type ParsedTransaction, Transaction } from '@/lib/transactions/model';
import type { Posting } from '@/lib/transactions/posting';

export type ParsedHeader = {
  date: string;
  status: 'cleared' | 'pending' | 'none';
  payee: string;
};

const HEADER_REGEX = /^(\d{4})[-/](\d{2})[-/](\d{2})\s+(?:([*!])\s+)?(\S.*)$/;

export const parseHeader = (line: string): ParsedHeader | null => {
  const m = line.match(HEADER_REGEX);
  if (!m) return null;
  const [, y, mo, d, marker, payeeRaw] = m;
  const payee = payeeRaw.trim();
  if (!payee || payee === '*' || payee === '!') return null;
  const status =
    marker === '*' ? 'cleared' : marker === '!' ? 'pending' : 'none';
  return { date: `${y}-${mo}-${d}`, status, payee };
};

export type { Annotation } from '@/lib/transactions/posting';

/** Alias for the canonical `Posting` type; kept for backward compatibility. */
export type ParsedPosting = Posting;

// Both posting regexes run on the line's trimEnd(): a lazy capture before
// `\s*$` retries the trailing run at every step, quadratic on a long run of
// spaces. The amount part takes any character, `\r` included, so it cannot
// fail after a run and send the account part on to retry it.
const POSTING_BARE_REGEX = /^\s+([^;\s][^\t]*)$/;

const stripCommas = (s: string): string => s.replace(/,/g, '');
const isAmount = (s: string): boolean => /^-?\d[\d,]*(?:\.\d+)?$/.test(s);

const splitAccountRest = (
  line: string
): { account: string; rest: string } | null => {
  const postingMatch = line.match(
    /^\s+([^;\s][^\t]*?)(?:\s{2,}|\t+)(\S[\s\S]*)$/
  );
  if (!postingMatch) return null;
  return { account: postingMatch[1].trim(), rest: postingMatch[2] };
};

const parseAmtCur = (
  s: string
): { amount: string; currency: string } | null => {
  const parts = s.split(/\s+/);
  if (parts.length !== 2) return null;
  const [first, second] = parts;
  if (isAmount(first) && !isAmount(second)) {
    return { amount: stripCommas(first), currency: second };
  }
  if (!isAmount(first) && isAmount(second)) {
    return { amount: stripCommas(second), currency: first };
  }
  return null;
};

/**
 * A posting's inline comment (`-10 KIRT  ; note`), which ledger keeps on the
 * posting, cut from the text after the account. Only there does a `;` start
 * one: ledger reads `Assets:Cash ; :fee:` (no separator) as an account name.
 */
const splitInlineComment = (
  rest: string
): { body: string; comment?: string } => {
  const start = rest.indexOf(';');
  if (start === -1) return { body: rest };
  const comment = rest.slice(start + 1).trim();
  const body = rest.slice(0, start).trimEnd();
  return comment === '' ? { body } : { body, comment };
};

/** The amount part of a posting line, without its balance assertion. */
const parseAmountPart = (
  rest: string
): Pick<ParsedPosting, 'amount' | 'currency' | 'cost'> | null => {
  // Total-cost annotation: "AMT CUR @@ AMT CUR".
  const atAt = rest.split('@@');
  if (atAt.length === 2) {
    const main = parseAmtCur(atAt[0].trim());
    const cost = parseAmtCur(atAt[1].trim());
    if (!main || !cost) return null;
    return { amount: main.amount, currency: main.currency, cost };
  }
  if (atAt.length > 2) return null;

  // Commodity-less amount ("10"). ledger 3.4.1 reads it bare even when a
  // commodity is declared `default` (or by `D`), so it stays bare here.
  if (isAmount(rest)) return { amount: stripCommas(rest), currency: '' };

  // Plain amount posting.
  return parseAmtCur(rest);
};

/** A posting's text after its account, without the comment. */
const parsePostingValue = (
  account: string,
  body: string
): ParsedPosting | null => {
  if (body === '') return { account, amount: '', currency: '' };
  // A balance assertion ("AMT CUR = AMT CUR"), or with no amount before
  // the `=` a balance assignment ("= AMT CUR"), which ledger fills.
  const sides = body.split('=');
  if (sides.length > 2) return null;
  const assertion =
    sides.length === 2 ? parseAmtCur(sides[1].trim()) : undefined;
  if (assertion === null) return null;
  const amountText = sides[0].trim();
  if (amountText === '') {
    if (!assertion) return null;
    return { account, amount: '', currency: '', assertion };
  }
  const amount = parseAmountPart(amountText);
  if (!amount) return null;
  return { account, ...amount, ...(assertion ? { assertion } : {}) };
};

export const parsePostingLine = (rawLine: string): ParsedPosting | null => {
  const line = rawLine.trimEnd();
  const split = splitAccountRest(line);
  if (!split) {
    const bareMatch = line.match(POSTING_BARE_REGEX);
    return bareMatch
      ? { account: bareMatch[1], amount: '', currency: '' }
      : null;
  }
  const { body, comment } = splitInlineComment(split.rest);
  const posting = parsePostingValue(split.account, body);
  if (!posting) return null;
  return comment === undefined ? posting : { ...posting, comment };
};

/**
 * A posting's balance check as written after its `=` (`$ 97`, `97 KIRT`),
 * split the way {@link parsePostingLine} splits it, so a `;` or `=` in the
 * account name is not taken for a comment or a check.
 */
export const postingAssertionText = (rawLine: string): string | undefined => {
  const split = splitAccountRest(rawLine.trimEnd());
  if (!split) return undefined;
  return splitInlineComment(split.rest).body.split('=')[1]?.trim();
};

/**
 * Keep a comment line on the posting above it, where ledger attaches it (a
 * tag in it tags that posting alone); before any posting it is the entry's.
 */
export const attachCommentLine = (
  postings: ParsedPosting[],
  noteLines: string[],
  text: string
): void => {
  const last = postings.at(-1);
  if (!last) {
    noteLines.push(text);
    return;
  }
  postings[postings.length - 1] = {
    ...last,
    comment: last.comment === undefined ? text : `${last.comment}\n${text}`,
  };
};

export type ParsedBlock = {
  uid: string | null;
  date: string;
  status: 'cleared' | 'pending' | 'none';
  payee: string;
  note: string | null;
  postings: ParsedPosting[];
  /**
   * Non-empty lines after the header that were neither a uid, a comment, nor a
   * valid posting. Journal-file parsing tolerates these (junk is skipped), but
   * an interactive editor can use them to flag silently-dropped content.
   */
  unparsedLines: string[];
};

const COMMENT_LINE_REGEX = /^\s*;\s?(.*)$/;

export const parseBlock = (block: string): ParsedBlock | null => {
  const lines = block.split('\n');
  if (lines.length === 0) return null;
  const header = parseHeader(lines[0]);
  if (!header) return null;

  let uid: string | null = null;
  const noteLines: string[] = [];
  const postings: ParsedPosting[] = [];
  const unparsedLines: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') continue;
    const uidMatch = line.match(UID_LINE_REGEX);
    if (uidMatch) {
      uid = uidMatch[1];
      continue;
    }
    const commentMatch = line.match(COMMENT_LINE_REGEX);
    if (commentMatch) {
      attachCommentLine(postings, noteLines, commentMatch[1].trim());
      continue;
    }
    const posting = parsePostingLine(line);
    if (posting) {
      postings.push(posting);
    } else {
      unparsedLines.push(line);
    }
  }

  return {
    uid,
    date: header.date,
    status: header.status,
    payee: header.payee,
    note: noteLines.length > 0 ? noteLines.join('\n') : null,
    postings,
    unparsedLines,
  };
};

export type ParsedJournal = {
  files: Array<{ path: string; mtimeMs: number }>;
  transactions: ParsedTransaction[];
};

const HEADER_START_REGEX = /^\d{4}[-/]\d{2}[-/]\d{2}/;

export const parseJournalFile = (
  filePath: string,
  text: string
): ParsedTransaction[] => {
  const lines = text.split('\n');
  const transactions: ParsedTransaction[] = [];
  let blockStart: number | null = null;
  let blockLines: string[] = [];

  const flush = (endLine: number) => {
    if (blockStart === null) return;
    const block = parseBlock(blockLines.join('\n'));
    if (block) {
      const fingerprint = fingerprintDraft({
        date: block.date,
        payee: block.payee,
        status: block.status,
        note: block.note ?? undefined,
        uid: block.uid ?? undefined,
        postings: block.postings,
      });
      // The one place that vouches for the identity fields being present, so
      // ParsedTransaction consumers downstream never need `!`.
      transactions.push(
        new Transaction({
          uid: block.uid ?? undefined,
          file: filePath,
          startLine: blockStart + 1,
          endLine: endLine + 1,
          date: block.date,
          payee: block.payee,
          status: block.status,
          note: block.note ?? '',
          postings: block.postings,
          rawBlock: blockLines.join('\n'),
          unparsedLines: block.unparsedLines,
          fingerprint,
        }) as ParsedTransaction
      );
    }
    blockStart = null;
    blockLines = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (blockStart === null) {
      if (HEADER_START_REGEX.test(line)) {
        blockStart = i;
        blockLines = [line];
      }
      continue;
    }
    if (line.trim() === '') {
      flush(i - 1);
      continue;
    }
    blockLines.push(line);
  }
  flush(lines.length - 1);
  return transactions;
};
