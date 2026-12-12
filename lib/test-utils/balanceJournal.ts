import { SEVERAL_COMMODITIES_JOURNAL } from './severalCommoditiesJournal';

// USD converts to KIRT, and later at a higher rate; EUR, BTC, AUD (typed for
// AU$) and the quoted 1INCH have no price. Lunch's 5 Kirt leaves the bank as
// KIRT, and Settled nets to nothing. The Broker holds BTC and AAPL in two
// lots each, which ledger prints one line per lot until scrubbed.
export const BALANCE_JOURNAL = `P 2026/01/01 00:00:00 USD 1203.123 KIRT
P 2026/02/01 00:00:00 USD 1300 KIRT
${SEVERAL_COMMODITIES_JOURNAL}
2026-01-03 Tokens and a card
    Assets:Bank             5 "1INCH"
    Liabilities:Card      -40 USD
    Equity:Opening

2026-01-04 Settled
    Assets:Loan            10 USD
    Assets:Loan           -10 USD

2026-01-05 Buy
    Assets:Broker           2 BTC [2026/01/01]
    Assets:Broker           3 BTC [2026/01/05]
    Assets:Broker           4 AAPL {10 USD}
    Assets:Broker           4 AAPL {12 USD}
    Equity:Opening
`;
