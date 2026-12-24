// The shortcuts on a long press of the app icon (iPhone quick actions, Android app shortcuts). Each one is a place in src/links.ts;
// freezing needs no PIN, as everywhere, and unfreezing always does.
export const SHORTCUTS: Array<{ id: string; title: string; ios: `symbol:${string}`; href: string }> = [
  { id: 'freeze', title: 'Freeze my cards', ios: 'symbol:snowflake', href: '/shortcut/freeze' },
  { id: 'topup', title: 'Top up', ios: 'symbol:plus.circle', href: '/account/topup' },
  { id: 'activity', title: 'Last payments', ios: 'symbol:list.bullet', href: '/account/transactions' },
  { id: 'support', title: 'Support', ios: 'symbol:bubble.left', href: '/account/support' }
];
