/**
 * A journal with five commodities, two of them aliased: `Kirt` is another
 * spelling of `KIRT`, so ledger lists KIRT once, and `AUD` is how the owner
 * types `AU$`, a name the price provider cannot read. KIRT is the journal's
 * `default`, the currency a new transaction starts in. For tests of anything
 * that must hold up on a real journal and not an empty one.
 */
export const SEVERAL_COMMODITIES_JOURNAL = `commodity USD
commodity EUR
commodity BTC
commodity KIRT
    alias Kirt
    default
commodity AU$
    alias AUD

2026-01-01 Opening balances
    Assets:Bank          1000 USD
    Assets:Bank           500 EUR
    Assets:Wallet           2 BTC
    Assets:Bank         10000 KIRT
    Assets:Bank           300 AUD
    Equity:Opening

2026-01-02 Lunch
    Expenses:Food           5 Kirt
    Assets:Bank
`;
