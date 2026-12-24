import { Text, View } from 'react-native';
import { Button, Row } from '../../ui/ui';
import { space, type, useTheme } from '../../ui/theme';
import { useOpen, useShell, useTelegram } from './store';

/** The end of every public page: the bot, the email address, the entity line and the disclaimer. The links live in Learn and More. */
export function Footer({ path, bot = true }: { path: string; bot?: boolean }) {
  const { c } = useTheme();
  const s = useShell();
  const open = useOpen();
  const tg = useTelegram(path);
  if (!s) return null;
  return (
    <View style={{ gap: space.m, paddingTop: space.xl, borderTopWidth: 1, borderColor: c.line }}>
      <Text style={{ color: c.text, fontSize: type.h2, fontWeight: '800' }}><Text style={{ color: c.ink }}>Piggy</Text>Bank</Text>
      <Text style={{ color: c.text2, fontSize: type.body }}>A crypto card you get and manage in Telegram.</Text>
      {bot ? <Button title="Open the bot" icon="chat" kind="quiet" onPress={tg} /> : null}
      {s.support_email ? <Row title={s.support_email} detail="Email" onPress={() => open(`mailto:${s.support_email}`)} /> : null}
      <Text style={{ color: c.text2, fontSize: type.small }}>{s.legal_line} {s.disclaimer}</Text>
    </View>
  );
}
