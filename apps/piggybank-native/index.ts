import { registerRootComponent } from 'expo';
import Constants from 'expo-constants';
import { startErrorReports } from '@almash/kit/native-app/problem';
import { getMessaging, setBackgroundMessageHandler } from '@react-native-firebase/messaging';
import App from './App';
import { glance } from './src/glance';
import { isSample } from './src/session';

// an error never closes the app: it goes to the site's own error list
if (!isSample) startErrorReports({ url: 'https://piggybank.cards/api/track', version: Constants.expoConfig?.version ?? '0' });
// an alert that arrives while the app is closed also renews the widget and the card
if (!isSample) setBackgroundMessageHandler(getMessaging(), () => glance.run(true));
registerRootComponent(App);
