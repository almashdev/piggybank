import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Switches set at build time (app.json extra.flags). They keep the iPhone build inside Apple's rules until the owner decides:
// buying a tier inside the app (3.1.1) and the prize game (5.3) are off on iPhone, and both stay on the website and Android.
type F = { tier_buy_ios?: boolean; game_ios?: boolean; telegram_sign_in_ios?: boolean; widget?: boolean };
const f = ((Constants.expoConfig?.extra ?? {}) as { flags?: F }).flags ?? {};
const ios = Platform.OS === 'ios';
export const canBuyTier = !ios || !!f.tier_buy_ios;
export const showGame = !ios || !!f.game_ios;
export const telegramSignIn = !ios || f.telegram_sign_in_ios !== false;
export const hasWidget = !!f.widget;
