import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { accountPortal } from '../../portals/account';
import { useAuth } from '../../auth';
import type { PortalDef } from '../../shell';
import { Button } from '../../ui/ui';
import { ReadOnlyCtx } from '../../ui/readonly';
import { space, type, useTheme } from '../../ui/theme';
import { viewing } from '../../view';

/** One cardholder's pages as they see them, for an Admin: the same tabs, with a strip under them that says whose they are and leaves. */
function ViewFrame({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const { leaveView } = useAuth();
  const i = useSafeAreaInsets();
  return (
    <View style={{ flex: 1 }}>
      <SafeAreaInsetsContext.Provider value={{ ...i, bottom: 0 }}><ReadOnlyCtx.Provider value>{children}</ReadOnlyCtx.Provider></SafeAreaInsetsContext.Provider>
      <View testID="view-as" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.m, backgroundColor: c.surface, borderTopWidth: 2, borderColor: c.warn, paddingTop: space.s, paddingBottom: space.s + i.bottom, paddingLeft: space.l + i.left, paddingRight: space.l + i.right }}>
        <Text accessibilityLiveRegion="polite" style={{ flexGrow: 1, flexShrink: 1, flexBasis: 180, color: c.text, fontSize: type.small, lineHeight: 18 }}><Text style={{ fontWeight: '800' }}>Read-only view. </Text>{`The account of ${viewing()?.name ?? 'a cardholder'}. Nothing can be changed here.`}</Text>
        <Button title="Leave" kind="quiet" onPress={leaveView} />
      </View>
    </View>
  );
}
export const viewPortal: PortalDef = { ...accountPortal, label: 'Their account', wrap: ViewFrame };
