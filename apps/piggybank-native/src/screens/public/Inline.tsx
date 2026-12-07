import { Text } from 'react-native';
import { useTheme } from '@almash/kit/native-app/theme';
import { inline } from '../../blocks';
import { useOpen } from './store';

/** Text with the site's inline links: a site address opens its native screen, an outside address opens the browser or mail app. */
export function Inline({ text }: { text: string }) {
  const { c } = useTheme();
  const open = useOpen();
  return <>{inline(text).map((s, i) => (s.path ? <Text key={i} accessibilityRole="link" onPress={() => open(s.path!)} style={{ color: c.ink, textDecorationLine: 'underline' }}>{s.text}</Text> : <Text key={i}>{s.text}</Text>))}</>;
}
