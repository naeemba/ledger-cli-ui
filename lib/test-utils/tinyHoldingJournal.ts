/**
 * An account whose total, converted to BTC, displays as zero at BTC's two
 * decimals, beside one that is really empty.
 */
export const TINY_HOLDING_JOURNAL = `commodity BTC
    format BTC 1.00
commodity USDT
    format USDT 1.00

P 2026/07/01 USDT BTC 0.00001

2026/07/02 Opening balances
    Assets:Tangem First       BTC 0.91
    Assets:Tangem Second      USDT 0.00315853
    Assets:Emptied            USDT 5
    Equity:Opening

2026/07/03 Spent
    Assets:Emptied            USDT -5
    Expenses:Coffee           USDT 5
`;
