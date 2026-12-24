// Text that grows with window.__scale, as a phone set to larger text does (allowFontScaling and maxFontSizeMultiplier respected).
import * as React from 'react';
import Text from 'react-native-web/dist/exports/Text';
import StyleSheet from 'react-native-web/dist/exports/StyleSheet';
const Scaled = React.forwardRef(({ allowFontScaling, maxFontSizeMultiplier, adjustsFontSizeToFit, minimumFontScale, ...p }, ref) => {
  const k = allowFontScaling === false ? 1 : Math.min(globalThis.__scale || 1, maxFontSizeMultiplier || 9);
  const s = StyleSheet.flatten(p.style) || {};
  const style = k === 1 ? p.style : [s, s.fontSize ? { fontSize: s.fontSize * k } : null, s.lineHeight ? { lineHeight: s.lineHeight * k } : null];
  return React.createElement(Text, { ...p, style, ref });
});
export default Scaled;
