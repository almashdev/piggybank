import { Text, View } from 'react-native';
import { Button, H2, Row } from '../../ui/ui';
import { space, type, useTheme } from '../../ui/theme';
import { titleOf } from '../../titles';
import { showGame } from '../../flags';
import { useOpen, useShell, useTelegram } from './store';

/** The site's footer as native links: the same two link columns, the entity line and the disclaimer, with the Telegram button. */
export function Footer({ path }: { path: string }) {
  const { c } = useTheme();
  const s = useShell();
  const open = useOpen();
  const tg = useTelegram(path);
  if (!s) return null;
  return (
    <View style={{ gap: space.m, paddingTop: space.xl, borderTopWidth: 1, borderColor: c.line }}>
      <Text style={{ color: c.text, fontSize: type.h2, fontWeight: '800' }}><Text style={{ color: c.ink }}>Piggy</Text>Bank</Text>
      <Text style={{ color: c.text2, fontSize: type.body }}>A crypto card you get and manage in Telegram.</Text>
      <Button title="Open the bot" icon="chat" kind="quiet" onPress={tg} />
      {s.footer.map((g) => ({ ...g, links: g.links.filter((l) => l.path !== '/play' || showGame) })).map((g) => <View key={g.title}><H2>{g.title}</H2>{g.links.map((l) => <Row key={l.path} title={l.label.startsWith('/') ? titleOf(`${l.label.charAt(1).toUpperCase()}${l.label.slice(2)}`) : l.label} onPress={() => open(l.path)} />)}</View>)}
      {s.support_email ? <Row title={s.support_email} detail="Email" onPress={() => open(`mailto:${s.support_email}`)} /> : null}
      <Text style={{ color: c.text2, fontSize: type.small }}>{s.legal_line} {s.disclaimer}</Text>
    </View>
  );
}
