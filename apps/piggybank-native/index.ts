import { registerRootComponent } from 'expo';
import Constants from 'expo-constants';
import { startVoice } from '@almash/kit/native-app/Speak';
import { startErrorReports } from '@almash/kit/native-app/problem';
import { getMessaging, setBackgroundMessageHandler } from '@react-native-firebase/messaging';
import App from './App';
import { glance } from './src/glance';
import { apiBase, build, getStaffToken, getToken, isSample } from './src/session';

// an error never closes the app: it goes to the site's own error list
if (!isSample) startErrorReports({ url: 'https://piggybank.cards/api/track', version: Constants.expoConfig?.version ?? '0' });
// "Speak instead of typing" and "Fill by voice", for the team and cardholders who are signed in
if (!isSample) startVoice({ base: apiBase, name: 'PiggyBank', getToken: async () => (await getStaffToken()) ?? getToken(), headers: () => ({ 'x-pb-build': String(build) }) });
// an alert that arrives while the app is closed also renews the widget and the card
if (!isSample) setBackgroundMessageHandler(getMessaging(), () => glance.run(true));
registerRootComponent(App);
