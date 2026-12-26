import { coinColour, coinShort } from '../../apps/piggybank-native/src/shared/coins.ts';

/** A coin or network as a coloured disc with its short name: drawn here, so no logo of another company is used. */
export const CoinDot = ({ symbol }: { symbol: string }) => <span className="cdot" aria-hidden="true" style={{ background: coinColour(symbol) }}>{coinShort(symbol)}</span>;
