import { Text, View } from 'react-native';
import { coinColour, coinShort } from '../../shared/coins';

/** A coin as the site draws it: a coloured disc with its short name, never another company's logo. */
export function CoinDot({ symbol, size = 34 }: { symbol: string; size?: number }) {
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: coinColour(symbol), alignItems: 'center', justifyContent: 'center' }}><Text maxFontSizeMultiplier={1} style={{ color: '#0E0E14', fontWeight: '800', fontSize: Math.round(size * 0.29) }}>{coinShort(symbol)}</Text></View>;
}
