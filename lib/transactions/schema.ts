import { z } from 'zod';
import {
  type Annotation,
  isBare,
  type Posting,
} from '@/lib/transactions/posting';

const ACCOUNT_MAX = 256;
const PAYEE_MAX = 200;
const NOTE_MAX = 500;
const CURRENCY_MAX = 10;
const MIN_POSTINGS = 2;
const MAX_POSTINGS = 50;

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Date is not a real date');

const accountSchema = z
  .string()
  .trim()
  .min(1, 'Account is required')
  .max(ACCOUNT_MAX, 'Account is too long')
  .refine((s) => !s.startsWith('-'), 'Account cannot start with "-"')
  .refine(
    (s) => !/[\x00-\x1f;]/.test(s),
    'Account contains forbidden characters'
  )
  .refine(
    (s) => !/ {2,}/.test(s),
    'Account cannot contain two or more consecutive spaces'
  );

const payeeSchema = z
  .string()
  .trim()
  .min(1, 'Payee is required')
  .max(PAYEE_MAX, 'Payee is too long')
  .refine(
    (s) => !/[\x00-\x1f;]/.test(s),
    'Payee contains forbidden characters'
  );

const noteSchema = z
  .string()
  .max(NOTE_MAX, 'Note is too long')
  .refine(
    (s) => !/[\x00-\x08\x0b-\x1f]/.test(s),
    'Note contains forbidden characters'
  )
  .optional();

const amountSchema = z
  .string()
  .trim()
  .regex(/^-?\d+(\.\d+)?$|^$/, 'Amount must be a number');

const currencySchema = z
  .string()
  .trim()
  .max(CURRENCY_MAX, 'Currency is too long')
  .refine(
    (s) => s === '' || /^[^\s\x00-\x1f;]+$/.test(s),
    'Currency contains forbidden characters'
  );

const uidSchema = z
  .string()
  .regex(
    /^[0-9A-HJKMNP-TV-Z]{26}$/,
    'uid must be a 26-character Crockford ULID'
  )
  .optional();

const annotationAmountSchema = z
  .string()
  .trim()
  .regex(/^-?\d+(\.\d+)?$/, 'Amount must be a number');

export const CURRENCY_REQUIRED = 'Currency is required';

const annotationSchema = z
  .object({
    amount: annotationAmountSchema,
    currency: currencySchema.refine((s) => s.trim() !== '', CURRENCY_REQUIRED),
  })
  .optional();

/**
 * The field a refusal of posting `index`'s amount is keyed by: the recurring
 * and budget forms show it under the line that posting came from.
 */
export const lineErrorKey = (index: number): string =>
  `postings.${index}.amount`;

const postingFieldsSchema = z.object({
  account: accountSchema,
  amount: amountSchema,
  currency: currencySchema,
  cost: annotationSchema,
  assertion: annotationSchema,
  comment: noteSchema,
});

type PostingAmount = Pick<Posting, 'amount' | 'currency'>;

export const postingSchema = postingFieldsSchema.refine((p) => !isBare(p), {
  message: CURRENCY_REQUIRED,
  path: ['currency'],
});

/**
 * Indexes of the bare amounts in `edited` that `original` did not already
 * hold bare. Each original bare amount covers one edited posting.
 */
const unheldBareAmounts = (
  edited: readonly PostingAmount[],
  original: readonly PostingAmount[]
): number[] => {
  const unmatched = original.filter(isBare).map((p) => p.amount);
  const refused: number[] = [];
  edited.forEach((p, index) => {
    if (!isBare(p)) return;
    const match = unmatched.indexOf(p.amount);
    if (match === -1) refused.push(index);
    else unmatched.splice(match, 1);
  });
  return refused;
};

/**
 * A draft whose amounts all need a commodity, except a bare amount `original`
 * already held: an edit passes the postings it loaded, a new entry none.
 */
export const transactionDraftSchemaFor = (
  original: readonly PostingAmount[] = []
) =>
  z
    .object({
      date: dateSchema,
      payee: payeeSchema,
      status: z.enum(['cleared', 'pending', 'none']).default('none'),
      note: noteSchema,
      uid: uidSchema,
      postings: z
        .array(postingFieldsSchema)
        .min(MIN_POSTINGS, `At least ${MIN_POSTINGS} postings are required`)
        .max(MAX_POSTINGS, `At most ${MAX_POSTINGS} postings are allowed`),
    })
    .superRefine((draft, ctx) => {
      for (const index of unheldBareAmounts(draft.postings, original)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: CURRENCY_REQUIRED,
          path: ['postings', index, 'currency'],
        });
      }
      // Structural check only: at most one blank amount (ledger's auto-balance
      // line). The "sums to zero" verdict is NOT computed here — every write is
      // validated with `ledger stats` (verifyJournalParseable) and rolled back
      // if ledger rejects it, so a JS float sum would only risk disagreeing with
      // the authority (float epsilon, `@@` cost, `= AMT` assertion handling).
      const blanks = draft.postings.filter(
        (p) => p.amount === '' && !p.assertion
      ).length;
      if (blanks > 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Only one posting may have a blank amount (auto-balance)',
          path: ['postings'],
        });
      }
    });

export const transactionDraftSchema = transactionDraftSchemaFor();

export type TransactionDraft = z.infer<typeof transactionDraftSchema>;
export type PostingDraft = z.infer<typeof postingSchema>;

const ACCOUNT_COLUMN = 48;

/** A balance assertion as the journal writes it: `= USD 100`. */
const assertionText = (assertion: Annotation): string =>
  `= ${assertion.currency} ${assertion.amount}`;

/**
 * Why a save is refused: a posting with a balance check lost its amount.
 * Written out it would be a balance assignment, which sets the balance rather
 * than checking it, and dropping the check would lose it, so the person
 * decides in Raw.
 */
export const blankedBalanceCheckMessage = (assertion: Annotation): string =>
  `This line has a balance check (${assertionText(assertion)}); give it an amount or remove the check in Raw`;

/** A note or posting comment as indented `; ` lines, blank lines dropped. */
export const commentLines = (text: string | undefined): string[] =>
  (text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `    ; ${line}`);

export const formatPosting = (p: PostingDraft): string => {
  const indent = '    ';
  const pad = (account: string) =>
    ' '.repeat(Math.max(2, ACCOUNT_COLUMN - indent.length - account.length));

  let amount = '';
  if (p.amount !== '') {
    amount = p.currency ? `${p.currency} ${p.amount}` : p.amount;
    if (p.cost) amount += ` @@ ${p.cost.currency} ${p.cost.amount}`;
  }
  const assertion = p.assertion ? assertionText(p.assertion) : '';
  const value = [amount, assertion].filter(Boolean).join(' ');
  // The first comment line stays inline; ledger keeps the lines below on the
  // posting too.
  const [inline, ...below] = commentLines(p.comment);
  let line = value
    ? `${indent}${p.account}${pad(p.account)}${value}`
    : `${indent}${p.account}`;
  if (inline !== undefined) line += `  ${inline.trimStart()}`;
  return [line, ...below].join('\n');
};

const statusMarker = (status: TransactionDraft['status']): string => {
  if (status === 'cleared') return ' *';
  if (status === 'pending') return ' !';
  return '';
};

export const formatTransaction = (draft: TransactionDraft): string => {
  const header = `${draft.date}${statusMarker(draft.status)} ${draft.payee}`;
  const uidLines = draft.uid ? [`    ; :uid: ${draft.uid}`] : [];
  const noteLines = commentLines(draft.note);
  const postings = draft.postings.map(formatPosting);
  return [header, ...uidLines, ...noteLines, ...postings].join('\n');
};
