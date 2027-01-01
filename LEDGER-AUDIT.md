# Ledger Reimplementation Audit — 2026-07-10

Full-codebase audit for application logic that reimplements in JS/TS what the
`ledger` CLI can compute directly. Principle: **ledger does the accounting
math; app code only orchestrates ledger, parses its output, and handles what
ledger genuinely cannot (DB provenance, auth, formatting, HTTP).**

Reference bug that motivated the audit (already fixed in PR #83):
`lib/prices/knownPrices.ts` `latestGenuinePrice` + `lib/prices/service.ts`
`listKnownPricesInBase` picked "latest price" by array position instead of
asking ledger to value it.

Scope: 856 TS/TSX files discovered; 205 excluded as stale `.claude/worktrees/`
copies; the remaining **651 files all scanned** (18 domain buckets, zero
overlap, zero unassigned). Every finding below was verified by actually
running ledger 3.4.1 (`3.4.1-20251025`, Homebrew) against synthetic
multi-commodity journals — commands and outputs, not memory. **Findings pass
only — no fixes applied yet.**

Result: **15 confirmed reimplementations** (3 high), **4 unavoidable
selections** (documented, leave as-is), 2 scan claims refuted during
verification.

---

## Remediation status — 2026-07-10

Legend: ✅ fixed (one commit each, `pnpm type-check`/`lint`/`test` green;
ledger replacements verified against ledger 3.4.1 on synthetic journals)·
⏸️ deferred (needs a design decision or carries risk out of proportion to
payoff — left for a deliberate follow-up).

**Fixed (10):** #4 portfolio total · #5 payees · #6 dashboard month/year ·
#7 cash-flow net · #8 portfolio CSV split · #9 fiat-USD pivot ·
#11 reconcile sort · #12 cash-flow window/sign · #13 net-worth window ·
#10 transaction magnitudes (2026-12-02).

**Deferred (3), with reasons:**

- **#1–#3 (the balancing trio, high).** The correct fix is a debounced
  *server-side* ledger check that becomes the authority for submit/save while
  the JS stays for instant per-keystroke feedback — a feature with its own
  UX/latency design, not a mechanical swap. Left intact pending that design.

The 4 "unavoidable selection" items below are intentionally left as-is per the
audit's own verification.

---

## Confirmed reimplementation — act

### High — transaction write/validation path can accept/reject data differently than ledger

| # | Location | What JS computes | Verified ledger replacement | Risk |
|---|----------|------------------|-----------------------------|------|
| 1 ⏸️ | `lib/transactions/balance.ts:15` `computeBalance` | Full balancing algorithm: per-currency float sums, `@@` cost bridging, assertion-posting exclusion, `1e-9` epsilon | `ledger -f - balance` on the formatted draft; stderr `Unbalanced remainder is:` is the authoritative verdict (verified on stdin) | Verified two-way divergence: JS excludes assertion-only postings (`= USD 500`) that ledger treats as balance assignments; JS fixed epsilon vs ledger's per-commodity display precision — each side accepts drafts the other rejects |
| 2 ⏸️ | `lib/transactions/schema.ts:111` `transactionDraftSchema` superRefine | Copy-pasted duplicate of #1, gating **server-side saves** | Ledger-backed validation before write (`lib/journal/service.ts` already shells out at :144/:383) | Same divergences as #1, at the exact point where data gets persisted |
| 3 ⏸️ | `features/transactions/entry/types/extraItems.ts:47` `balancingPostings` | Sums the residual per currency in floats and writes explicit balancing amounts into the journal | Emit a single amount-less posting and let ledger elide it (verified: absorbs multi-commodity residuals and cost annotations; `fixBalanceAdapter` already does this) | A float-computed amount written to the journal can differ from the exact residual; ledger then rejects the transaction or reports an imbalance |

Downstream consumers of #1 (same root cause, fix together):
`features/transactions/entry/TransactionEntry.tsx:144` canSubmit gate,
`features/transactions/entry/FormLens.tsx:214-243` BalanceIndicator residual
display, and the adapters' `detect()` in `expense.ts:85` / `income.ts:91` /
`transfer.ts:86` / `exchange.ts:102`.

Caveat: these run client-side per keystroke where shelling out is impossible —
keep the JS for instant feedback, but make a debounced server-side ledger
check the authority for submit/save.

### Medium — report/display values can diverge from ledger output

| # | Location | What JS computes | Verified ledger replacement | Risk |
|---|----------|------------------|-----------------------------|------|
| 4 ✅ | `features/portfolio/parsePortfolio.ts:65` `extractTotal` | Grand total = last non-empty output line | `balance <prefix> -X CCY --depth 1 --format '%A\|%T\n'`, keep every line of the prefix-anchored row (ledger sorts its commodities by name, so the base is not always first) | Reproduced live: one unpriced commodity makes the Portfolio header show `100 XYZ` as the Total (USD) figure |
| 5 ✅ | `lib/payees/parse.ts` `parsePayeeRows` (+ `app/api/payees/export/route.ts`, `features/payees/Payees.tsx` top-N total) | Per-payee sums via float Map, filter > 0, sort descending | `reg ^Expenses --by-payee --collapse --sort '-display_amount'` valued with `valuedAtEndOf` (`lib/ledger/valuation.ts`), not `-X <base>` — `-X` in a register prices each posting on its own date (see the ranged-report gotcha) and adds `<Adjustment>` rows. Sorted with the in-base flag first so an unpriced commodity is never ranked (see the `--sort` gotcha); the top-N total is `%T` at the last ranked row. Verified: one converted row per payee, correct descending order. **Do not use `-P` without `--collapse`: it segfaults (see gotchas)** | Float drift; `parseAmount`'s token-guessing coerces unexpected shapes to 0. Bonus bug: the `Commodities revalued` pseudo-payee is rendered as a real payee on the page and in the CSV export |
| 6 ✅ | `features/dashboard/Dashboard.tsx:95` | Month/year expense totals = `lastNonEmptyLine` of a periodic register's `%T` column | `bal ^Expenses -p 'this month' -X <ccy> --collapse --format '%T\n'` (single-line output, verified; same for 'this year') | `%T` accumulates in processing order; `<Revalued>` rows plus the default `--sort -date` make last-row-position fragile |
| 7 ✅ | `lib/monthly/csv.ts:22` `cashFlowRowsToCsv` + `features/monthlyComparison/MonthlyComparison.tsx:66` | `net = income − expenses` float subtraction over two separate ledger runs | Done 2026-12-10 (`lib/monthly/parse.ts` `cashFlowArgs`): three `reg -M --collapse --empty` runs, over `^Income`, `^Expenses` and `^Income ^Expenses`, the income and net ones negated in the format (`%(-display_amount)`), so ledger totals every figure and the net. Was also reading only the first line of a multi-commodity month, so `3 AAA` + `1200 KIRT` showed as 3 — now every line is kept with an in-base flag. Bare `--invert` emits per-account rows, and `--invert --collapse` double-counts on 3.4.1 | Cent-level float drift; a month whose amount fails to parse defaults to 0 silently; CSV and table code paths can diverge |
| 8 ✅ | `lib/portfolio/csv.ts:16` `splitNative` | Regex re-decomposes a rendered amount string into (quantity, commodity) | `--format '%A\|%(quantity(scrub(display_total)))\|%(commodity(scrub(display_total)))\n'` (verified: emits `2335\|$`, `0.09\|BTC`, `5\|AAPL`) | The misparse reproduces on real production data — the price-db forces commodity-prefix rendering for BTC and KIRT |
| 9 ✅ | `lib/prices/provider.ts:87` `fetchPricesUsd` | Fiat USD rate composed in JS via the tether pivot: `tetherUsd / perFiat` | Emit the raw quotes as two `P` directives (`P <date> USDT <tetherUsd> USD` and `P <date> USDT <perFiat> <FIAT>`) and let `-X USD` bridge (verified: identical valuation) | Low divergence risk in practice; but raw-quote storage changes the prices UI and manual-price-precedence data model — a design decision, not a drop-in |
| 10 ✅ | `features/transactions/ledgerRowAmounts.ts` `ROW_AMOUNTS_ARGS` (was `lib/transactions/model.ts` `magnitudesByCurrency`) | Was: positive posting sums per currency, float addition + `toFixed(2)` | `reg --limit 'amount > 0' --collapse --group-by 'filename + ":" + to_string(xact.beg_line)' --format '%(scrub(display_amount))\n'`, joined to the parsed row on its file and start line (verified: `0.00003744 BTC`, `8,000,000 Toman`, multi-commodity rows one line each) | Was: every BTC fee shown as `0.00`, Toman at 2 decimals; elided postings and `@@` costs skipped |

### Low — order/perf only, values already come from ledger

| # | Location | Issue | Fix |
|---|----------|-------|-----|
| 11 ✅ | `features/reconcile/Reconcile.utils.ts:28` `parseReconcileRows` | `Reconcile.tsx` disables runLedger's sort (`sortByDate: false`) then re-sorts ascending in JS | Pass `--sort date` to the register call; delete the `.sort()` (keep the `days` computation — it needs wall-clock now) |
| 12 ✅ | `lib/monthly/parse.ts` `cashFlowArgs` (was `features/monthlyComparison/MonthlyComparison.utils.ts` `getCashFlow`) | JS income sign flip, fetch-all-history, `.slice(-36)` windowing | `--invert` on the income run + `-b <first day of the month 35 back>` `-e <first day of next month>` (exclusive end, so post-dated entries do not add a future month). Semantic note: `slice(-36)` keeps the last 36 months-with-data while `-b` is a calendar window — the calendar window is arguably the intended behavior. Was `-p 'last 36 months'` until 2026-12-06: that period ends before the current month (see gotchas) |
| 13 ✅ | `features/netWorth/NetWorth.tsx:29` | Fetch-all-history + `.slice(-36)` | Never `-b`: the `%T` running total must accumulate from journal start. Now one row per month from the plain register (see the `reg --monthly` gotcha), so slicing the last 36 months is windowing, not math |

---

## Unavoidable selection — leave, documented

JS selecting among ledger's emitted rows where ledger has no single-answer
query. Verified by attempting (and failing) the candidate replacements.

- `features/dashboard/Dashboard.utils.ts` `getHighestExpense` — the obvious
  replacement `--sort '-amount' --head 1` fails when actually run: `--head` is
  a no-op under `--monthly` grouping, and `-amount` sorts pre-conversion
  commodities. The JS max-scan stays, over only the rows ledger's `inBaseField`
  flags as wholly in the base currency; the rest are listed unranked with
  every line, never compared as if they were base amounts.
- `features/prices/PriceHistoryView.tsx:26` — `points.at(-1)?.quote` picks the
  chart's quote commodity by array position — the exact shape of the reference
  bug. No ledger query replaces it (`-V` returns the stale cross-quote,
  verified), but it is actionable internally: reuse `latestGenuinePrice` so
  `/prices` and `/prices/[symbol]` agree on the current quote.
- `lib/prices/knownPrices.ts:100` `latestGenuinePrice` — the reference case
  itself: the set-date and original-quote views genuinely need JS (ledger's
  `value_date` is the report date, not the price's set-date — re-confirmed).
  Consider shrinking its authority to date/staleness and original-quote
  display only. Side note: the comment at lines 92–95 claims `ledger prices`
  forward-carries the prevailing price onto later posting dates; this did not
  reproduce in a direct test.
- `lib/settings/parseUnconverted.ts:27` — both candidate single-query
  replacements fail on 3.4.1: `--format '%(commodity(display_total))'` errors
  with `Cannot convert a balance with multiple commodities to an amount`, and
  the alternative errors outright on journals with @-cost postings. Keep the
  regex row-selection.

---

## Refuted during verification

- Payees via `reg ^Expenses -P -X <base>`: **segfaults ledger
  3.4.1-20251025** (exit 139, reproduced repeatedly on multi-commodity
  journals; `runLedger` uses `execFile`, so this would be a production error).
  The `--by-payee --collapse` variant works cleanly, which is why finding #5
  survives with that command. The `%T`-based grandTotal variant was only
  tested on the crashing command; with `--collapse` a trivial sum of the
  displayed rows (presentation) or a `%T` third column both remain options.

---

## Ledger 3.4.1 gotchas discovered (all verified)

- `--collapse` builds a new posting per transaction that loses its origin:
  `%(filename)` prints empty and `%(xact.beg_line)` prints `0` once more than
  one posting is folded in. Put the key in `--group-by` instead; the group
  title keeps it. A transaction has no `pathname`: use `filename`.
- `bal --group-by <expr>` segfaults when the format reads `display_amount`;
  read `display_total` instead (with `--flat` to drop the parent rows). To
  get one quantity and commodity per part of a multi-commodity balance, this
  repo uses `reg --subtotal` (per account) or
  `reg --by-payee --collapse` (per payee) with `--group-by
  'commodity(scrub(display_amount))'`: each group is in a single commodity,
  so `quantity()` reads it (`lib/balance/byCommodity.ts`).
- `commodity()` returns a commodity ledger must quote with its quotes
  (`"1INCH"`), while a rendered amount (`%T`) prints it bare (`5 1INCH`).
  Strip the quotes before a commodity reaches a CSV cell or is compared with
  a rendered amount (`unquote` in `lib/commodities/blocks.ts`).
- `reg -P -X <ccy>` segfaults on multi-commodity journals; adding
  `--collapse` avoids the crash.
- `--sort '-amount'` under `-X` compares pre-conversion commodities; use
  `--sort '-display_amount'` to rank by the converted value.
- `--sort` orders amounts in different commodities by commodity name, so an
  amount ledger had no price for (`5 ZZZ`) outranks every converted one. Sort
  on whether the amount is in the base first:
  `--sort '-(<in base> ? 1 : 0), -display_amount'` (`lib/payees/parse.ts`).
- `--head` is a no-op under `--monthly` grouping.
- `ledger prices <name>` reads the name as a case-insensitive regex over the
  priced commodity: `AU$` matches nothing (the `$` anchors), `$` matches every
  price, and an alias (`AUD` for `commodity AU$`) matches nothing, since every
  price is listed under the commodity's own name. Match exactly with
  `--limit "account == '<name>'"`: in this report the account is the priced
  commodity as `ledger commodities` prints it (`lib/prices/priceHistory.ts`).
- `ledger prices` and `ledger pricedb` list nothing for a commodity declared
  `nomarket`, though `-X` still values it with those prices. No report gives
  its price dates instead: `xml`, `select` and `pricemap` carry no history,
  and `reg -X`'s `<Revalued>` rows land on the next price date (or today) for
  a `P` line with a time. The Prices page reads the flag off the commodity
  blocks and says why its date and history are missing
  (`lib/prices/nomarket.ts`).
- `-p 'last N months'` ends before the current month: on 2026/12/06,
  `last 36 months` is 2023/12 through 2026/11 and today's postings are left
  out. For a window that includes the current month pass `-b <first day of
  the month N-1 back>` (or `--display 'date>=[...]'` when `%T` must
  accumulate). `-p 'this month'` does include today.
- `-e <date>` is exclusive, and so is the `to` of `-p 'from A to B'`. A range
  shown to the user as "From .. To" passes the day after To (`dayAfter` in
  `utils/date.ts`), or everything dated on the To day is dropped.
- A `bal -X` is valued at its `-e` date, so the day after To also moves the
  valuation: a price dated that day converts the whole range. `--now <To>`
  is no fix: `--now` takes a whole date and prices at its midnight, so a rate
  fetched during the To day is left out. A register under `-X` prices each
  posting on its own date, so a by-payee total misses every later rate, even
  with To = today. Ranged reports value at the last second of the To day
  instead, with the two expressions `-X` sets and an explicit moment:
  `--display-amount 'market(display_amount, to_datetime([<day after To>]) - 1, "<ccy>")'`
  and the same for `--display-total` (`valuedAtEndOf` in
  `lib/ledger/valuation.ts`). A literal like `[2026/12/06 23:59:59]` is
  refused (`Invalid char ':'`), and `--amount 'market(amount, ...)'` breaks
  `%t` in a `bal` (`Could not find scope`).
- `reg --monthly` is not one row per month, and it stops at the last month
  with a posting. It prints a row per account posted to in the month, plus an
  `<Adjustment>` row when `-X` revalues what was already held, all with the
  same date and each with the running total so far. `--collapse` folds the
  accounts into one `<Total>` row and drops the whole month when that row is
  zero, price move included; `--collapse --empty` brings such months back
  (`<None>` rows carrying the revalued total), but only up to the last
  posting: a price move after it never shows, with or without `-e`/`-p`.
  The plain register (no `--monthly`) has none of these holes: it prints a
  `<Revalued>` row on the date of every price move, trailing ones included,
  and its last `%T` under `-e tomorrow` equals `bal -X <ccy> -e tomorrow`.
  Net worth uses it (`netWorthRegisterArguments`) and keeps the last row per
  month. Verified on 3.4.1-20251025: last posting in September, KIRT to $5 on
  10/02 and $7 on 12/02. `--monthly --collapse --empty -e 2027/01/01` ends on
  September at `$315`; the plain register ends `$535` (10/02), `$755`
  (12/02), and `bal -X $ -e 2026/12/07` prints `$755`. Its `%t` is no help
  for a month's change either: a `<None>` month prints `%t` 0 while `%T`
  jumps by the price move.
- A period-limited `bal` (`-p 'from A to B'`, or `-b`) is not a period's
  net-worth change: it never sees holdings from before the period, so it
  leaves out their price move. There is no one-run windowed delta that keeps
  it (`--subtotal`/`--group-by` with `--display` print nothing or regroup
  without the revaluation). The dashboard takes two month closes from the
  plain register and subtracts them with `ledger eval`. A close on several
  lines (a commodity with no price) must be joined with `+`:
  `(($160) + (7 XYZ)) - (($120) + (5 XYZ))` prints `$40` and `2 XYZ`, while
  the comma form `($160, 7 XYZ) - ($120)` is a sequence and silently returns
  its left side.
- `ledger print` does **not** materialize elided amounts (with or without
  `--explicit`); only register formats expose the generated postings.
- `--invert --collapse` double-counts on grouped registers.
- `reg --monthly --collapse -X <ccy>` still prints `<Adjustment>` rows: a
  price move on what an earlier month already spent, put in a later month.
  `--no-revalued` does not stop them. `--display-amount 'market(display_amount,
  value_date, "<ccy>")'` instead of `-X` values each month at its own end, as
  `-X` does, with none (Cash Flow, `cashFlowArgs`).
- A `register -X <ccy>` inserts its own `Commodities revalued` entry whenever
  a held commodity changes price — a row nobody entered, rendered like a real
  transaction. **`--no-revalued` is not cosmetic**: it removes the price move
  from the running total too, so the register ends at the last transaction's
  prices while a collapsed `register -X` (no flag) ends at today's. Verified on
  3.4.1-20251025 with a EUR loan and a price directive dated after the last
  transaction: the list ends `$ 23.00`, the collapsed net says `$ 38.00`. Show
  the row and style it as generated; only pass `--no-revalued` where nothing on
  the same screen reports the revalued total. Mind the order: `--exchange`
  implies `--revalued`, so a `--no-revalued` placed **before** `-X` is silently
  ignored — exit 0, revaluation rows still there. Same journal on
  3.4.1-20251025: `register --format F --no-revalued -X $` prints 2 revaluation
  rows, `register --format F -X $ --no-revalued` prints 0.
- A `register -X <ccy>` values each row's running total at **that row's
  date**, so a commodity posted before its first price stays unconverted on
  the rows in between, and `%(quantity(scrub(display_total)))` throws `Cannot
  convert a balance with multiple commodities to an amount` on the first such
  row, failing the whole run even though the final total converts. Format only
  the last row: `register -X <ccy> --collapse --sort date --tail 1` ends on the
  revaluation at the latest price and equals `balance -X <ccy>`. Verified on
  3.4.1-20251025: Kirt 6758 posted 2026/10/20, `$ -1875` on 10/25, the only
  Kirt price dated 11/01 — the full register throws, `--tail 1` and `balance
  -X` both give `-1874.93`. A commodity with no price at all still throws.
- `register` leaves out a row whose own amount displays as zero, so `--tail 1`
  can end on a stale total. With `format USD 1,000.00` and postings of `USD
  10.00`, `USD -9.999` and `USD -0.001`, `register --collapse --tail 1` ends on
  a total of 0.001; `--collapse --empty --tail 1` ends on 0, as `balance
  --empty` does. Verified on 3.4.1.
- `balance` leaves out an account whose total displays as zero. With `format USD
  1,000.00` and postings of `USD 10.00` and `(USD -29.99 / 3)`, `balance
  --flat` prints nothing for the account; `balance --unround --flat` prints
  `USD 0.00333333`, and still leaves out one that is exactly zero. Verified on
  3.4.1.
- A name ledger has already auto-created cannot become an `alias`: `P … USD`
  read before `commodity $` / `alias USD` aborts with the pool.cc:110
  assertion. `--price-db` is read before every `--file`, wherever it sits on
  the command line, so a price file that names an alias must go as a `--file`
  after the declarations. Prices tie-break by instant, then by read order: of
  two `P` lines at the same instant the one read later wins, and a direct
  price beats a bridged one (`KIRT → $` over `USDT → KIRT` + `USDT → $`).
  `ledger prices` reads `P` lines from a `--file` just as from `--price-db`.
  All verified on 3.4.1-20251025 (card 5665fcc6); hermeticLedgerInvocation
  orders the files accordingly.
- `balance` folds a parent with no postings of its own and one visible child
  onto the child's line, and `%A` then names only the child: one posting to
  `Expenses:Fees:MovingMoney` prints `Expenses:Fees:MovingMoney|$1.04` and no
  line for `Expenses:Fees`. Nothing turns it off: `--no-elide` is `Illegal
  option`, `--empty` leaves the line folded, `--flat` drops every parent.
  `--depth N` cuts the chain at level N and prints that level's own total
  (`--depth 2` gives `Expenses:Fees|$1.04`), which is how
  `loadAccountBalances` fills the levels in. A parent whose children net to
  zero is not folded: it prints as `0`. But `--depth N` hides a level whose
  total is zero unless `--empty` is passed: under `Liabilities:Card:Visa|0`,
  `--depth 1` prints nothing for `Liabilities`, `--depth 1 --empty` prints
  `Liabilities|0`. Verified on 3.4.1-20251025 (card
  429b18e5).
- An account query is an unanchored regex that ignores case, and a backslash
  does not escape a character in it: the query lexer splits on `(`/`)` even when
  backslashed (`^Assets:Bank \(Old\)$` errors with `Incomplete escape
  sequence`). A hex code between slashes does work, so to query one account and
  its sub-accounts, and no other, use `accountPattern`
  (`lib/ledger/accountPattern.ts`). To read one account's own total without its
  sub-accounts, pass no query and look its row up by name under `--depth <its
  segment count>` (`ownBalanceArgs`). Verified on 3.4.1-20251025 (card 56ae1125).
- A balance assignment (`Account  = X`) settles against the account's own
  amount, excluding sub-accounts (and other commodities). With
  `Expenses:Fees:Bank 5.00 USD` and `Expenses:Fees 1.00 USD` on the books,
  `Expenses:Fees  = 10.00 USD` books a 9.00 adjustment, not 4.00. A preview of
  it must read `%(scrub(display_amount))` under `--depth`, not `%T`, which
  rolls the children up. `%T` and `%t` merge the lots an `@@` exchange leaves;
  a bare `%(display_amount)` does not, and prints `-3 KIRT` and `5 KIRT {1
  USDT} [2026/12/12]` as two amounts (card 6f9309ac). It also needs
  `--empty`: a parent whose own amount its children cancel (own `-200.00`,
  child `+200.00`) has a zero total, so `balance` drops its row and the
  preview would read `0`. Verified on 3.4.1-20251025 (card 56ae1125).
- A balance assignment works in its own commodity only: with `1,000.00 AU$`
  and `50 KIRT` on `Assets:Blubank`, `Assets:Blubank  = 1200 AUD` books
  `200.00 AU$` and leaves the KIRT alone. A `-X KIRT` preview read `100050
  KIRT`, a figure the assignment never touches, so the preview reads the own
  amounts unconverted. The adjustment and the sub-accounts' total come from
  one run under `--limit 'commodity == commodity({1 "AUD"})'` (the amount
  literal resolves the alias), formatted `%({1200 "AUD"} -
  scrub(display_amount))` and `%(scrub(display_total - display_amount))`. The
  children's total cannot come from a `^Assets:Blubank:` query: the same regex
  escaping breaks it. `inCommodityArgs`, verified on 3.4.1-20251025 (card 674112e4).
- No report lists an account that is only declared. `accounts`, `accounts
  --empty`, `balance --empty --flat`, `select account from accounts` and
  `xml` all print only accounts a posting names, so `account
  Expenses:Entertainment` with no posting yet is in none of them.
  `getAccountSuggestions` therefore reads the `account` lines out of the
  journal, the owner's `price-db.ledger` and every file those include
  (`declaredAccounts`), and offers them, sorted, after the used ones.
  ledger declares the rest of a column-0 `account`, `@account` or
  `!account` line, a trailing `; comment` included; `declaredAccounts`
  ends the name at two spaces, as a posting's name ends. An indented line
  is not a directive, `apply account Personal` prefixes it
  (`Personal:Expenses:Fun`), and one inside a `comment` block is not
  declared. Verified on 3.4.1-20251025 (card 853648c8).
- An amount-less posting whose transaction already balances is not booked:
  `register` prints no row for it, so a split bill whose parts cover it
  leaves its paying line out rather than at 0. The rows ledger fills in for
  one lose the posting's own `; tag:` note, so `%(tag(...))` reads empty on
  them. `settleSplitBill` reads both. Verified on 3.4.1 (card 15a1ef9a).
- `budget --limit 'commodity == "X"'` stops with "Cannot convert a sequence
  to an amount" on a transaction with an amount-less posting in the
  period; leave the limit off and read the commodity's rows. Verified on
  3.4.1 (card 15a1ef9a).
- `quantity()` keeps every digit ledger computed, not the commodity's
  display precision: 10 KIRT plus 120.25 USD at 119042.9090 KIRT, with
  KIRT shown at 4 decimals, is `14314919.8072 KIRT` under `%T` but
  `14314919.80725` under `%(quantity(scrub(display_total)))`. Read it back
  from its own rendering,
  `quantity(to_amount(to_string(scrub(x))))` (`displayedQuantity`), to get
  the number as shown. A zero balance renders empty there and `to_amount`
  throws `No quantity specified for amount`, so test `x` for zero first.
  Verified on 3.4.1-20251025 (card e47731df).
- `quantity()` of a conversion through an inverted price is rounded to the
  amount's decimals plus the price's: under `-X USD` with
  `P … USD 100000 KIRT`, KIRT 40000 prints `USD 0.40` but its `quantity()` is
  `0`, while KIRT 40000.00 gives `0.4` and hides the problem. `unrounded()`
  adds no digits: KIRT 100 stays `USD 0.00`. Never test it for zero, and try
  a new query on a whole-number amount. Compare the amount
  itself (`scrub(x) > 0`), and divide by 1 twice (`/ 1 / 1`) before
  `unrounded()` to see the digits (`USD 0.001`). Verified on 3.4.1 (card
  260dce47).
  For the bare number, divide by 1 after `quantity()`, never inside it
  (`convertedQuantity` in `lib/balance/parse.ts`); each division keeps six more
  decimals. A `1.000…` factor stops ledger under `--decimal-comma` with
  `Incorrect use of thousand-mark period`, and there a bare quantity prints
  with a comma (`5,25`), never grouped. `%(1/2)` in a `reg` format prints `0,5`
  there, but only with a posting to print and a journal ledger accepts, so the
  app reads the option instead (`setsDecimalComma` in `lib/journal/confinement.ts`);
  `ledger eval '1/2'` answers `0.5` whatever the journal sets. Inside, an amount that still has
  its commodity is cut to that commodity's display decimals plus six, so
  1 KIRT at `P … BTC 12000000000 KIRT` stays `0` and a price of
  1.2345678901234 loses its last digits, and an empty `get_at(display_total,
  0)` in `budget` stops ledger with `Cannot divide an uninitialized value by
  an amount`. Verified on 3.4.1 (card e5b765f0).
  A price `ledger prices` takes from a posting's cost is rounded too, to the
  decimals of the quantity plus those of the cost plus six: `1190000 KIRT @@
  10 USD` reads `0.000008` and `300000000 KIRT @@ 100 USD` reads `0`, where
  `convertedQuantity` gives 0.0000084034 and 0.00000033333. The price on a `P`
  line keeps all its digits either way. Verified on 3.4.1.
- ledger learns a commodity's display decimals from the amounts booked in it,
  never from `P` lines: under `-X USD` with `P … USD 100000 KIRT` and only
  KIRT postings, KIRT 149000 prints `USD1`. A `commodity USD` / `format USD
  1000.00` read **after** the journal prints `USD 1.49` and only raises the
  decimals: a `format` or `D` line the journal has wins, as do more decimals
  or a symbol written last. Read before the journal it would instead cap
  `USD 5.123` at `USD 5.12`. `execHermeticLedger` feeds it on stdin
  (`--file -`) for every `-X` or `market()` to a currency `exchangeFormat`
  knows. A journal that writes `1.234,56 EUR` refuses `1000.00` (`Incorrect
  use of thousand-mark period`), so that run is repeated with `1000,00`.
  Verified on 3.4.1-20251025 (card d019c18f).
- `%t` and `%T` print a value under its commodity's decimals as zero: KIRT 40
  is `BTC 0.00` in a journal that writes `BTC 1.00`. Print a converted amount
  with `shownAmount` (`lib/balance/parse.ts`) instead, which gives `BTC
  0.0000000033333333`: `unrounded(x) / 1 / 1 / 1 / 1` keeps every digit and the
  commodity, where `unrounded(x / 1 / 1)` is cut to the commodity's decimals
  plus six. Never test
  such an amount bare (`x ? a : b`): it is true under `P … BTC 12000000000
  KIRT` and false under `P … KIRT BTC 0.000000000083333333333`. A hidden part
  beside another commodity prints as zero under the first price and not at all
  under the second, and `quantity()` cannot read a balance in several.
  `to_string(unrounded(x)) =~ /\n/` finds one, and `top_amount(x)` takes one part
  off it, in no fixed order, so a lambda that is handed itself walks them all
  (`convertedPart`); a named function cannot be defined in a format. `exchange`
  gives the report's `-X` value, empty under `market()`. `balance` and `register` leave the whole row out when it
  shows as zero; `--empty` keeps it, and every empty account with it.
  Add `--display 'unrounded(scrub(total)) or unrounded(scrub(amount))'`
  (`HELD_ACCOUNTS`) to leave the empty ones out: both are the balance before
  conversion, and `amount` keeps a parent its sub-accounts cancel under
  `--flat` (Bank -20, Bank:Savings 20). A `register`, whose rows show their
  own amount, takes `--display 'unrounded(scrub(amount))'` (`HELD_AMOUNTS`),
  which also leaves out the `<None>` months of `-M --empty`. `budget` takes
  `--empty` alone: its rows are all budget lines. `--unround` is no substitute: it drops
  the tiny row when the price is `P … USDT BTC 0.00001`. Verified on
  3.4.1-20251025 (cards d019c18f, 0d5ba561).
- `to_string(x)` of a balance drops a part too small to show at its
  commodity's display precision, but `commodity()` and `quantity()` still see
  it and stop with `Cannot convert a balance with multiple commodities to an
  amount`: 5 EUR beside 0.000001 USD prints `5 EUR` alone, and so does
  45 AU$ beside 0.001 ZZZ under `format 1,000 ZZZ`. After the
  `to_string(x) =~ /\n/` test for several commodities, read the parts off the
  rendering too: `commodity(to_amount(to_string(scrub(x))))` and
  `quantity(to_amount(to_string(scrub(x))))` (`lib/balance/parse.ts`).

---

## Coverage

856 TS/TSX files discovered → 205 excluded (stale `.claude/worktrees/`
copies) → 651 partitioned into 18 buckets → **651 scanned = 651 in scope**.
447 files were logged skipped-with-reason inside their buckets (pure
presentational, type-only, test, static config) but each was individually
accounted for. Test files were read for intent only; all findings target
production code.

| Bucket | Files | Findings | Bucket | Files | Findings |
|---|---|---|---|---|---|
| prices | 47 | 3 | accounts-payees | 40 | 3 |
| settings | 54 | 1 | components-misc | 40 | 0 |
| transactions-feature-1 | 42 | 3 | savedviews-currencies | 39 | 0 |
| transactions-feature-2 | 41 | 3 | transactions-lib | 39 | 3 |
| storage-db-audit | 41 | 0 | auth-security | 38 | 0 |
| reports-balances | 37 | 7 | journal-core | 36 | 0 |
| crypto-lib | 34 | 0 | crypto-portfolio | 33 | 2 |
| utils-lib-misc | 31 | 0 | api-routes-app | 26 | 1 |
| components-ui | 24 | 0 | misc-root | 9 | 0 |

26 raw findings → 25 after cross-bucket dedup → all 25 adversarially verified
with real ledger runs (none dropped by the verification cap).

**Biggest single win: the transaction-balancing trio (#1–#3) — one root
cause, three sites, and the only cluster where divergence corrupts what gets
written rather than what gets displayed.**

---

## `--forecast` anchor-snapping — 2026-07-16

Found while implementing recurring confirm-to-post (Task 9). Verified against
ledger 3.4.1-20251025 on synthetic `~` periodic-transaction journals.

1. **No past emission, even `--now` doesn't fill the anchor period.**
   `--forecast` never emits an occurrence dated before "now" — a rules-only
   journal with a rule anchored months ago produces zero rows on a plain run.
   `--now <date>` backdates what ledger treats as "today" and lets earlier
   occurrences appear, but the anchor period itself is still skipped: asking
   for occurrences from the rule's own start date via `--now` on that exact
   date does not emit the occurrence that starts there.
2. **Date anchors are ignored — ledger snaps to calendar boundaries, not the
   rule's stated anchor.** `~ Monthly from 2026/05/05` fires on the 1st of
   each month, not the 5th. `~ every 2 weeks from <a Friday>` fires on
   Sundays, not Fridays — the weekly cadence snaps to a fixed weekday
   independent of the anchor's weekday. `~ every 30 days` is the exception:
   day-count arithmetic is preserved, but it drifts across months of varying
   length (not a calendar-boundary snap, but not stable either).
3. **Consequence:** recurring occurrence dates are computed in JS
   (`lib/journal/schedule.ts`), not by shelling out to `--forecast` — this is
   dates only, no money; amounts and balance validation still go through
   ledger. The `; :handled:` and `; :recurring:` comment tags used to track
   confirm-to-post state are plain ledger comments — `ledger` ignores them
   entirely (confirmed via `stats`/`bal` on a journal containing both), so
   journals stay portable to any other ledger-reading tool.

---

## Budget report `--format` and running-total gotchas — 2026-07-17

Verified while finishing the budgets feature (Task 8) against a synthetic
journal with a `:budget:`-tagged periodic transaction (`~ every 1 months from
2026/07/01`), a recurring bill rule also tagged `:budget:` and carrying a
`; :handled:` marker, and three real July transactions on
`Expenses:Groceries` / `Expenses:Rent`.

1. **`budget`'s `--format` needs `get_at(display_total, 0|1)`, and element 1
   is the *negated* allowance.** `ledger budget ^Expenses --flat --format
   '%A|%(get_at(display_total, 0))|%(get_at(display_total, 1))\n'` returns
   the actual in slot 0 and the allowance as a negative amount in slot 1 (a
   `$ 400.00` budget line renders as `$ -400.00` in slot 1) — `report.ts`'s
   `BUDGET_ROW_FORMAT` negates it back with `0 - get_at(display_total, 1)`
   before treating it as a positive allowance.
2. **`neg()` is not a valid identifier in this format context.** Swapping the
   working `0 - get_at(display_total, 1)` for `neg(get_at(display_total, 1))`
   fails outright:
   ```
   Error: Unknown identifier 'neg'
   ```
   confirmed on the synthetic journal above — `0 - …` is the only form that
   works inside a `--format` value expression here.
3. **`reg --budget`'s `%T` running total is global across the whole register,
   not per account.** On the synthetic journal, `ledger reg ^Expenses
   --budget -p 'jul 2026' --format '%A|%T\n'` interleaves `Expenses:Groceries`
   and `Expenses:Rent` postings and accumulates one running total across both
   accounts (`-$400 → -$1,600 → -$1,450 → -$250 → -$130`), never resetting
   per account. This is why the year-to-date column in `getBudgetReport`
   re-runs the `budget` command over the Jan-1-to-month-end span instead of
   trying to read a cumulative total off `reg --budget` — `budget` totals
   each account independently over the requested period.
4. **Recurring bill rules count as budget allowances by design.** The
   synthetic journal's `Expenses:Rent` bill (`~ ... ; :budget: ... ;
   :handled: 2026-07-01`) showed up in the `budget` report's allowance column
   exactly like the plain `:budget:`-tagged Groceries line — both rows
   appeared in the same `budget ^Expenses -p 'jul 2026' --flat --format
   BUDGET_ROW_FORMAT` output:
   ```
   Expenses:Groceries|$ 270.00|$ 400.00|$ -130.00|270|400
   Expenses:Rent|$ 1,200.00|$ 1,200.00|0|1200|1200
   ```
   This is the "bills are budget lines" decision (spec 2026-07-17): any `~`
   rule tagged `:budget:` — whether an explicit budget line or a recurring
   bill — is an allowance ledger's `budget` command will honor, with no
   special-casing needed in `report.ts` to distinguish the two.
5. **`budget -X` hides an amount that has no price, or stops on it.** Base
   USD, no EUR price, USD 40 allowances: an account that spent only EUR 5
   prints an empty actual, one budgeted and spent in EUR alone has no row at
   all, and one that spent EUR 7 and USD 5 prints both, on which `quantity()`
   stops ledger with "Cannot convert a balance with multiple commodities to an
   amount". `report.ts` splits the postings by whether `market(…, now, "USD")`
   gives USD, and runs the ones that do not without `-X`. A budget posting's
   `amount` is the pair `(0, amount)`, so the split reads
   `is_seq(amount) ? get_at(amount, 1) : amount`. Verified on 3.4.1 (card
   26aa59ab).
6. **An empty side of a `budget` total stops arithmetic.** An account spent in
   USD with no USD allowance left in the run (a EUR one, taken out by `--only`)
   has an empty `get_at(display_total, 1)`, and `0 - …` stops ledger with
   "Cannot subtract an uninitialized value from an amount". Test it first:
   `to_string(x) =~ /./ ? x : 0`. Verified on 3.4.1 (card 26aa59ab).
7. **Split a `budget` run with `--only`, never `--limit`.** Allowances count
   from the first posting `--limit` lets through. EUR 9 spent in March and USD
   5 in July against USD 40 a month: over the year, `--limit` to the USD
   postings prints an allowance of `USD 40.00`, `--only` prints `USD 200.00`,
   as the whole report does. Verified on 3.4.1 (card 26aa59ab).
