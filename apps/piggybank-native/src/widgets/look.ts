import { lookOf } from '../../node_modules/@almash/kit/src/glance/model.ts';
import { colors } from '../theme';
// The widget's name, link scheme, mark and colours. The site has its own copy for a card it starts itself (src/server/glance-view.ts;
// a test keeps them the same). The brand is dark only, so the widget is dark on a light phone too.
export const look = lookOf({ name: 'PiggyBank', light: colors, dark: colors }, 'piggybank', 'creditcard.fill');
