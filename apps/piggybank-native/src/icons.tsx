import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { useTheme } from '@almash/kit/native-app/theme';

// The site's line icons (kit seo-viz icons): one weight (1.7), a 24 unit box, the same shapes, drawn with react-native-svg.
const P = {
  pin: <><Path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.800 12 21 12 21z" /><Circle cx="12" cy="9.5" r="2.5" /></>,
  power: <><Path d="M12 3v8" /><Path d="M6.3 6.8a8 8 0 1 0 11.4 0" /></>,
  lock: <><Rect x="5" y="10.500" width="14" height="9.500" rx="2" /><Path d="M8 10.500V7.500a4 4 0 0 1 8 0v3" /></>,
  bell: <><Path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15z" /><Path d="M10 20.500a2 2 0 0 0 4 0" /></>,
  route: <><Circle cx="6" cy="18" r="2" /><Circle cx="18" cy="6" r="2" /><Path d="M8 18h6.500a3.500 3.500 0 0 0 0-7h-5a3.500 3.500 0 0 1 0-7H16" /></>,
  receipt: <><Path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><Path d="M9 8h6M9 12h6" /></>,
  wrench: <Path d="M14.500 6.500a4 4 0 0 0 5 5L10 21a2.100 2.100 0 0 1-3-3l9.500-9.500a4 4 0 0 0-2-2z" />,
  key: <><Circle cx="8" cy="15" r="4" /><Path d="M11 12l8.500-8.500M16 6.500l2.500 2.500" /></>,
  wheel: <><Circle cx="12" cy="12" r="8.500" /><Circle cx="12" cy="12" r="2" /><Path d="M12 14v6.500M10.200 11.200L4 9.200M13.800 11.200L20 9.200" /></>,
  sparkle: <><Path d="M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800z" /><Path d="M18.500 16l.700 2 2 .700-2 .700-.700 2-.700-2-2-.700 2-.700z" /></>,
  truck: <><Path d="M3 7h10.500v9.500H3zM13.500 10.500h4l3 3v3h-7z" /><Circle cx="7.500" cy="17.500" r="1.800" /><Circle cx="16.500" cy="17.500" r="1.800" /></>,
  plane: <Path d="M10 13.500L3.500 15v-2l6.500-4V5a2 2 0 0 1 4 0v4l6.500 4v2L14 13.500V18l2 1.500V21l-4-1-4 1v-1.500L10 18z" />,
  shield: <><Path d="M12 3l7.500 3v5.500c0 4.700-3.200 8-7.500 9.500-4.300-1.500-7.500-4.800-7.500-9.500V6z" /><Path d="M9 12l2.200 2.200L15.200 10" /></>,
  users: <><Circle cx="9" cy="8.500" r="3" /><Path d="M3.500 19.500a5.500 5.500 0 0 1 11 0" /><Circle cx="17" cy="9.500" r="2.300" /><Path d="M16 14.200a4.500 4.500 0 0 1 5 4.800" /></>,
  calendar: <><Rect x="4" y="5.500" width="16" height="14.500" rx="2" /><Path d="M4 10h16M8.500 3.500v4M15.500 3.500v4" /></>,
  plug: <><Path d="M9 3.500v5M15 3.500v5" /><Path d="M6.500 8.500h11V12a5.500 5.500 0 0 1-11 0z" /><Path d="M12 17.500v3.500" /></>,
  flower: <><Circle cx="12" cy="9" r="2.200" /><Path d="M12 6.800V4.500a2.300 2.300 0 0 1 4 1.600L14.200 8M14.200 10l1.800 1.900a2.300 2.300 0 0 1-4 1.600V11.200M12 13.500a2.300 2.300 0 0 1-4-1.600L9.800 10M9.800 8L8 6.100a2.300 2.300 0 0 1 4-1.600" /><Path d="M12 13.500V21M12 18c-1.500 0-3-.800-3.500-2.500M12 16.500c1.500 0 3-.800 3.500-2.500" /></>,
  seat: <><Path d="M8 4.500h6a2 2 0 0 1 2 2v6.500H8z" /><Path d="M6 13h12v3.500a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" /><Path d="M9 18.500V21M15 18.500V21" /></>,
  check: <Path d="M5 12.500l4.500 4.500L19 7.500" />,
  star: <Path d="M12 3.500l2.600 5.300 5.900.900-4.300 4.100 1 5.800-5.200-2.700-5.200 2.700 1-5.800-4.300-4.100 5.900-.900z" />,
  clock: <><Circle cx="12" cy="12" r="8.500" /><Path d="M12 7.500V12l3 2" /></>,
  phone: <Path d="M6.500 3.500h3l1.500 4-2 1.500a11 11 0 0 0 6 6l1.500-2 4 1.500v3a2 2 0 0 1-2 2A15.500 15.500 0 0 1 4.500 5.500a2 2 0 0 1 2-2z" />,
  car: <><Path d="M4 16.500v-3l2-5.500a2 2 0 0 1 1.900-1.400h8.200A2 2 0 0 1 18 8l2 5.500v3" /><Path d="M3.500 13.500h17v4h-17z" /><Circle cx="7.500" cy="17.500" r="1.500" /><Circle cx="16.500" cy="17.500" r="1.500" /></>,
  card: <><Rect x="3" y="6" width="18" height="12.500" rx="2" /><Path d="M3 10.500h18M7 15h3.500" /></>,
  fleet: <><Rect x="3" y="4" width="7.500" height="6.500" rx="1.500" /><Rect x="13.500" y="4" width="7.500" height="6.500" rx="1.500" /><Rect x="3" y="13.500" width="7.500" height="6.500" rx="1.500" /><Rect x="13.500" y="13.500" width="7.500" height="6.500" rx="1.500" /></>,
  dollar: <><Circle cx="12" cy="12" r="8.500" /><Path d="M14.500 9.200c-.500-.900-1.400-1.400-2.500-1.400-1.500 0-2.600.800-2.600 2 0 2.900 5.300 1.400 5.300 4.300 0 1.200-1.200 2.100-2.700 2.100-1.200 0-2.200-.600-2.700-1.600M12 6v1.800M12 16.200V18" /></>,
  arrow: <Path d="M4 12h15M13.500 6.500L19 12l-5.500 5.500" />,
  gauge: <><Path d="M4.500 17a8 8 0 1 1 15 0" /><Path d="M12 13l3.500-4" /><Circle cx="12" cy="13" r="1.200" /></>,
  fuel: <><Path d="M5 20.500V5a1.500 1.500 0 0 1 1.500-1.500h6A1.500 1.500 0 0 1 14 5v15.500M3.500 20.500h12M5 10h9" /><Path d="M14 8.500h1.500a1.500 1.500 0 0 1 1.500 1.500v6a1.500 1.500 0 0 0 3 0V8l-2.500-2.500" /></>,
  drop: <Path d="M12 3.500s6 6.300 6 10.500a6 6 0 0 1-12 0c0-4.200 6-10.500 6-10.500z" />,
  camera: <><Path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z" /><Circle cx="12" cy="13.500" r="3.200" /></>,
  palette: <><Path d="M12 3.500a8.500 8.500 0 1 0 0 17c1.200 0 1.800-.800 1.800-1.700 0-1.400-1.300-1.600-1.300-2.800 0-1 .800-1.800 1.800-1.800H17a3.500 3.500 0 0 0 3.500-3.500c0-4-3.800-7.200-8.500-7.200z" /><Circle cx="8" cy="11" r="1" /><Circle cx="11" cy="7.500" r="1" /><Circle cx="15.500" cy="8.500" r="1" /></>,
  bag: <><Rect x="5" y="7.500" width="14" height="12.500" rx="2" /><Path d="M9.500 7.500V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2.500M9 11v5.500M15 11v5.500" /></>,
  home: <><Path d="M4 11.500L12 4.500l8 7" /><Path d="M6 10v9.500h12V10" /><Path d="M10 19.500v-5h4v5" /></>,
  globe: <><Circle cx="12" cy="12" r="8.500" /><Path d="M3.500 12h17M12 3.500c2.500 2.600 3.500 5.400 3.500 8.500s-1 5.900-3.500 8.500c-2.500-2.600-3.500-5.400-3.500-8.500s1-5.900 3.500-8.500z" /></>,
  coin: <><Ellipse cx="12" cy="7" rx="7" ry="3" /><Path d="M5 7v5c0 1.700 3.100 3 7 3s7-1.300 7-3V7" /><Path d="M5 12v5c0 1.700 3.100 3 7 3s7-1.300 7-3v-5" /></>,
  chart: <><Path d="M4 20h16" /><Path d="M7 16.500V11M12 16.500V6.500M17 16.500v-4" /></>,
  box: <><Path d="M4 7.500L12 4l8 3.500v9L12 20l-8-3.500z" /><Path d="M4 7.500L12 11l8-3.500M12 11v9" /></>,
  tag: <><Path d="M4 4h7.500l8.500 8.500-7.500 7.500L4 11.500z" /><Circle cx="8.500" cy="8.500" r="1.500" /></>,
  building: <><Rect x="5" y="3.500" width="14" height="17" rx="1.500" /><Path d="M9 7.500h2M13 7.500h2M9 11h2M13 11h2M9 14.500h2M13 14.500h2M10.500 20.500v-2.500h3v2.500" /></>
} as const;
export type IconName = keyof typeof P;
export const isIcon = (s: string | undefined): s is IconName => !!s && s in P;
/** A line icon in the ink colour. An unknown name draws the sparkle, as the site does. Decorative: the label beside it says what it is. */
export function Icon({ name, size = 20, color }: { name: string | undefined; size?: number; color?: string }) {
  const { c } = useTheme();
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? c.ink} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{P[isIcon(name) ? name : 'sparkle']}</Svg>;
}
