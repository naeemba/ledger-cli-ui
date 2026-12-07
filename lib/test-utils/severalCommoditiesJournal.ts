/**
 * A journal with four commodities, one of them aliased: `Kirt` is another
 * spelling of `KIRT`, so ledger lists KIRT once. For tests of anything that
 * must hold up on a real journal and not an empty one.
 */
export const SEVERAL_COMMODITIES_JOURNAL = `commodity USD
commodity EUR
commodity BTC
commodity KIRT
    alias Kirt

2026-01-01 Opening balances
    Assets:Bank          1000 USD
    Assets:Bank           500 EUR
    Assets:Wallet           2 BTC
    Assets:Bank         10000 KIRT
    Equity:Opening

2026-01-02 Lunch
    Expenses:Food           5 Kirt
    Assets:Bank
`;
