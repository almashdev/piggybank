import { registerRootComponent } from 'expo';
import Constants from 'expo-constants';
import { startErrorReports } from '@almash/kit/native-app/problem';
import App from './App';
import { isSample } from './src/session';

// an error never closes the app: it goes to the site's own error list
if (!isSample) startErrorReports({ url: 'https://piggybank.cards/api/track', version: Constants.expoConfig?.version ?? '0' });
registerRootComponent(App);
