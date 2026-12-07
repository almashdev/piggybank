import { useCallback, useEffect, useState } from 'react';
import { FlatList, Linking, Pressable, RefreshControl, Text } from 'react-native';
import type { Update } from '../../api';
import { api } from '../../session';
import { Card, Empty, Reveal, Note, P, Screen, Skeleton } from '@almash/kit/native-app/ui';
import { useTheme } from '@almash/kit/native-app/theme';
import { HIT, space } from '@almash/kit/native-app/theme';

export function Updates() {
  const { c } = useTheme();
  const [rows, setRows] = useState<Update[] | null>(null); const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => { const r = await api.updates(true); if (r.ok) { setRows(r.data.rows); setErr(null); } else setErr(r.error); }, []);
  useEffect(() => { Promise.resolve().then(load); }, [load]);
  return (
    <Screen>
      {err ? <Note kind="bad">{err}</Note> : null}
      {rows === null ? <Skeleton lines={5} /> : (
        <FlatList data={rows} keyExtractor={(r) => String(r.id)} contentContainerStyle={{ gap: space.m }} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
          ListEmptyComponent={<Empty title="All caught up" body="Card news, concierge orders and support replies show here as they happen." />}
          renderItem={({ item, index }) => (
            <Reveal i={index}>
              <Pressable accessibilityRole="link" style={{ minHeight: HIT }} onPress={() => Linking.openURL(`https://piggybank.cards${item.link}`)}>
                <Card><Text numberOfLines={3} style={{ fontSize: 16, fontWeight: item.read ? '500' : '700', color: c.text }}>{item.title}</Text><P quiet>{item.body}</P></Card>
              </Pressable>
            </Reveal>
          )} />
      )}
    </Screen>
  );
}
