import type { ParsedBlock } from '@/lib/journal/parser';
import { commodityName } from '@/lib/settings/commodityName';
import type { TemplateDraft } from '@/lib/templates/schema';
import { type Balance, computeBalance } from '@/lib/transactions/balance';
import { carryAnnotations } from '@/lib/transactions/carryAnnotations.util';
import {
  isBare,
  type Posting,
  withoutDatedAssertions,
} from '@/lib/transactions/posting';
import type { TransactionDraft } from '@/lib/transactions/schema';

export type { Posting } from '@/lib/transactions/posting';
export type { Balance } from '@/lib/transactions/balance';

export type TransactionStatus = TransactionDraft['status'];

/**
 * Plain, structurally-cloneable projection of a {@link Transaction}. This is the
 * shape that crosses the two serialization boundaries where class instances are
 * forbidden — React Server Component props and `unstable_cache` — and that
 * {@link Transaction.from} rehydrates back into a working instance.
 *
 * Content fields are always present; the identity/location fields are optional
 * because a freshly-composed draft has no file, line span, or fingerprint yet —
 * only a transaction parsed from a journal file carries them.
 */
export type TransactionData = {
  date: string;
  payee: string;
  status: TransactionStatus;
  note: string;
  postings: readonly Posting[];
  uid?: string;
  file?: string;
  startLine?: number;
  endLine?: number;
  rawBlock?: string;
  /**
   * Lines of `rawBlock` the parser could not read, such as an inline posting
   * comment (`Assets:Cash  -10 KIRT  ; note`) or an amount with an assertion
   * (`-649 Kirt = 15,124.1064 Kirt`). `postings` leaves each one out, so
   * writing this transaction back would delete it from the journal.
   */
  unparsedLines?: readonly string[];
  fingerprint?: string;
};

/** The wire payload the entry form submits (see {@link Transaction.toWire}). */
export type TransactionJSON = {
  date: string;
  payee: string;
  status: TransactionStatus;
  note?: string;
  uid?: string;
  postings: Posting[];
};

/** Read-only projection rendered by the transactions list (client boundary). */
export type TransactionRow = {
  uid?: string;
  file?: string;
  startLine?: number;
  date: string;
  payee: string;
  status: TransactionStatus;
  note: string;
  fingerprint?: string;
  postings: Posting[];
  /** The entry writes `87,75`, which `postings` hold as 8775, or the like. */
  hasMisreadAmount?: true;
  /**
   * Positive amounts, one '\n'-separated line per commodity, summed and
   * rendered by ledger (see `features/transactions/ledgerRowAmounts.ts`).
   * Absent until the server attaches them, or when ledger refused the journal.
   */
  amount?: string;
};

const trimAnnotation = (a: { amount: string; currency: string }) => ({
  amount: a.amount.trim(),
  currency: a.currency.trim(),
});

const trimPosting = (p: Posting): Posting => ({
  account: p.account.trim(),
  amount: p.amount.trim(),
  currency: p.currency.trim(),
  ...(p.cost ? { cost: trimAnnotation(p.cost) } : {}),
  ...(p.assertion ? { assertion: trimAnnotation(p.assertion) } : {}),
  ...(p.comment ? { comment: p.comment } : {}),
});

/**
 * The single handler for every transaction and posting operation: constructing
 * one (from a parsed block, a template, a form, or scratch), mutating it, and
 * projecting it to a wire/row/template/plain shape. Instances are immutable —
 * every mutator returns a new instance.
 */
export class Transaction {
  readonly date: string;
  readonly payee: string;
  readonly status: TransactionStatus;
  readonly note: string;
  readonly postings: readonly Posting[];
  readonly uid?: string;
  readonly file?: string;
  readonly startLine?: number;
  readonly endLine?: number;
  readonly rawBlock?: string;
  readonly unparsedLines?: readonly string[];
  readonly fingerprint?: string;

  constructor(data: TransactionData) {
    this.date = data.date;
    this.payee = data.payee;
    this.status = data.status;
    this.note = data.note;
    this.postings = data.postings;
    this.uid = data.uid;
    this.file = data.file;
    this.startLine = data.startLine;
    this.endLine = data.endLine;
    this.rawBlock = data.rawBlock;
    this.unparsedLines = data.unparsedLines;
    this.fingerprint = data.fingerprint;
  }

  /** Rehydrate an instance from its plain projection (cache / RSC boundary). */
  static from(data: TransactionData): Transaction {
    return new Transaction(data);
  }

  /**
   * Terse positional factory for fixtures and tests:
   * `(date, payee, status, note, postings, uid?)`. Production code builds
   * through the named factories ({@link empty}, {@link fromParsedBlock},
   * {@link fromTemplate}, {@link from}) or the object constructor.
   */
  static of(
    date: string,
    payee: string,
    status: TransactionStatus,
    note: string,
    postings: readonly Posting[],
    uid?: string
  ): Transaction {
    return new Transaction({ date, payee, status, note, postings, uid });
  }

  /** The two blank postings a fresh entry seeds with. */
  static blankPostings(defaultCurrency: string): Posting[] {
    return [
      { account: '', amount: '', currency: defaultCurrency },
      { account: '', amount: '', currency: defaultCurrency },
    ];
  }

  /** A blank two-posting draft for a fresh entry. */
  static empty(defaultCurrency: string): Transaction {
    return new Transaction({
      date: '',
      payee: '',
      status: 'none',
      note: '',
      postings: Transaction.blankPostings(defaultCurrency),
    });
  }

  static fromParsedBlock(
    block: Omit<ParsedBlock, 'unparsedLines'>,
    prev?: Transaction
  ): Transaction {
    return new Transaction({
      date: block.date,
      payee: block.payee,
      status: block.status,
      note: block.note ?? '',
      postings: block.postings.map((p) => ({
        account: p.account,
        amount: p.amount,
        currency: p.currency,
        ...carryAnnotations(p),
      })),
      uid: block.uid ?? prev?.uid,
    });
  }

  /** Assemble a draft from its header fields and an explicit posting list. */
  static fromHeader(
    header: {
      date: string;
      payee: string;
      status: TransactionStatus;
      note: string;
      uid?: string;
    },
    postings: readonly Posting[]
  ): Transaction {
    return new Transaction({ ...header, postings });
  }

  static fromTemplate(t: TemplateDraft, defaultCurrency: string): Transaction {
    return new Transaction({
      date: '',
      payee: t.payee,
      status: t.status,
      note: t.note ?? '',
      postings: t.postings.map((p) => ({
        account: p.account,
        amount: p.amount,
        currency: p.currency || defaultCurrency,
        ...carryAnnotations(p),
      })),
    });
  }

  /**
   * Fill the blank currency of amount-less postings with the user's default.
   * Used when a parsed transaction is loaded into the editable form. A bare
   * amount ("10") keeps its empty currency: ledger reads it commodity-less,
   * so stamping one would make a save rewrite it as `10 USD`.
   */
  withDefaultCurrency(defaultCurrency: string): Transaction {
    return this.replacePostings(
      this.postings.map((p) => ({
        ...p,
        currency: p.currency || (isBare(p) ? '' : defaultCurrency),
      }))
    );
  }

  /**
   * Name every posting's commodities as ledger prints them: an alias the
   * journal wrote (`10 AUD`) becomes its commodity (`AU$`), the same commodity
   * to ledger. Applied when a parsed transaction is loaded into the form.
   */
  withCommodityNames(aliasMap: ReadonlyMap<string, string>): Transaction {
    const withCommodityName = <T extends { currency: string }>(
      value: T
    ): T => ({
      ...value,
      currency: commodityName(value.currency, aliasMap),
    });
    return this.replacePostings(
      this.postings.map((posting) => ({
        ...withCommodityName(posting),
        ...(posting.cost ? { cost: withCommodityName(posting.cost) } : {}),
        ...(posting.assertion
          ? { assertion: withCommodityName(posting.assertion) }
          : {}),
      }))
    );
  }

  withField(
    field: 'date' | 'payee' | 'status' | 'note',
    value: string
  ): Transaction {
    return new Transaction({
      ...this.toData(),
      date: field === 'date' ? value : this.date,
      payee: field === 'payee' ? value : this.payee,
      status: field === 'status' ? (value as TransactionStatus) : this.status,
      note: field === 'note' ? value : this.note,
    });
  }

  withPosting(index: number, patch: Partial<Posting>): Transaction {
    return this.replacePostings(
      this.postings.map((p, i) => (i === index ? { ...p, ...patch } : p))
    );
  }

  addPosting(currency: string): Transaction {
    return this.replacePostings([
      ...this.postings,
      { account: '', amount: '', currency },
    ]);
  }

  removePosting(index: number): Transaction {
    if (this.postings.length <= 2) return this;
    return this.replacePostings(this.postings.filter((_, i) => i !== index));
  }

  private replacePostings(postings: readonly Posting[]): Transaction {
    return new Transaction({ ...this.toData(), postings: [...postings] });
  }

  /** Plain projection for the cache / server→client boundary. */
  toData(): TransactionData {
    return {
      date: this.date,
      payee: this.payee,
      status: this.status,
      note: this.note,
      postings: [...this.postings],
      uid: this.uid,
      file: this.file,
      startLine: this.startLine,
      endLine: this.endLine,
      rawBlock: this.rawBlock,
      unparsedLines: this.unparsedLines,
      fingerprint: this.fingerprint,
    };
  }

  /** Lean read-only projection for the transactions list. */
  toRow(): TransactionRow {
    return {
      uid: this.uid,
      file: this.file,
      startLine: this.startLine,
      date: this.date,
      payee: this.payee,
      status: this.status,
      note: this.note,
      fingerprint: this.fingerprint,
      postings: [...this.postings],
    };
  }

  toWire(mode: 'create' | 'edit'): TransactionJSON {
    return {
      date: this.date,
      payee: this.payee.trim(),
      status: this.status,
      note: this.note.trim() || undefined,
      uid: mode === 'edit' ? this.uid : undefined,
      postings: this.postings.map(trimPosting),
    };
  }

  /** Classify whether the postings balance to zero per currency. */
  balance(): Balance {
    return computeBalance(this.postings);
  }

  /**
   * Compact `source → destination` summary using leaf account names. Sides are
   * split by posting sign (money out vs money in) so the arrow reflects the
   * real flow — `Blubank → Cigarette_Alcohol, Wage` — rather than journal
   * order. Leaf names keep the useful legs from being truncated away behind
   * long `Expenses:`/`Assets:Bank:` prefixes. Not accounting math: it only
   * reads the signs ledger already assigned, and never sums across currencies.
   */
  accountsSummary(): string {
    const leaf = (account: string) => account.split(':').pop() || account;
    // Deduped on the full account: two postings to one account name it once,
    // not `Restaurant, Restaurant`; two accounts sharing a leaf stay distinct.
    const side = (accounts: string[]) => {
      const names = [...new Set(accounts)].map(leaf);
      return names.length > 2
        ? `${names.slice(0, 2).join(', ')} +${names.length - 2}`
        : names.join(', ');
    };
    const sources: string[] = [];
    const destinations: string[] = [];
    const balancing: string[] = [];
    for (const p of this.postings) {
      const value = Number(p.amount);
      if (value < 0) sources.push(p.account);
      else if (value > 0) destinations.push(p.account);
      // A bare auto-balanced posting parses to `amount: ''` (→ NaN). It's the
      // balancing leg, so its sign is opposite the explicit legs — the most
      // common ledger style elides exactly this side.
      else if (p.amount.trim() === '' || !Number.isFinite(value))
        balancing.push(p.account);
    }
    // Assign the elided balancing leg to whichever side is empty: if every
    // explicit posting is money-out it settles as money-in, and vice versa.
    if (balancing.length) {
      if (destinations.length && !sources.length) sources.push(...balancing);
      else if (sources.length && !destinations.length)
        destinations.push(...balancing);
    }
    if (sources.length && destinations.length) {
      return `${side(sources)} → ${side(destinations)}`;
    }
    // No clear two sides (single posting, or amounts that don't parse):
    // fall back to a plain leaf-name list.
    return side(this.postings.map((p) => p.account));
  }

  toTemplate(): TemplateDraft {
    // Drop blank filler rows (the default two-row scaffold and leftover "Add
    // posting" rows) so the saved template matches the postings the entry form
    // counted as savable — an empty account fails accountSchema and would
    // otherwise reject the whole template with an opaque "Validation failed."
    return {
      payee: this.payee.trim() || '—',
      status: this.status,
      note: this.note.trim() || undefined,
      // A template is a new entry on a later date: its old balance assertions
      // would refuse every save made from it.
      postings: withoutDatedAssertions(
        this.postings.filter((p) => p.account.trim() !== '').map(trimPosting)
      ),
    };
  }
}

/**
 * A {@link Transaction} that came from a parsed journal file, where the
 * identity/location fields are guaranteed present. The base model widens these
 * to optional so scratch drafts can share the class; this alias restores the
 * compile-time guarantee for the read/write paths that require a real file,
 * line span, and fingerprint. `parseJournalFile` is the sole producer — the one
 * place that vouches for these fields, so consumers never need `!`.
 */
export type ParsedTransaction = Transaction &
  Required<
    Pick<
      Transaction,
      'file' | 'startLine' | 'endLine' | 'rawBlock' | 'fingerprint'
    >
  >;
