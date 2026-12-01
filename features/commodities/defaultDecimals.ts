import { MAX_DECIMAL_PLACES } from '@/lib/commodities/blocks';

/** Crypto symbols that get 8 decimals by default even when the user has not
 * mapped them as crypto: their network fees are fractions of a cent, and a
 * 2-decimal format would show those as 0 and let a transaction off by that
 * much pass as balanced. */
const KNOWN_CRYPTO_SYMBOLS = ['BTC', 'ETH', 'USDT', 'DAI', 'TRX'];

/** Decimals a new commodity's form opens with: 8 for crypto, none (no
 * format) otherwise. */
export const defaultDecimalPlaces = (
  symbol: string,
  cryptoSymbols: string[]
): number | null =>
  KNOWN_CRYPTO_SYMBOLS.includes(symbol) || cryptoSymbols.includes(symbol)
    ? MAX_DECIMAL_PLACES
    : null;
