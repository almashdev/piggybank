import * as SecureStore from 'expo-secure-store';
import { randomUUID } from 'expo-crypto';
import { createUnsent } from '@almash/kit/leads/app';
import { getConsent, pub } from './store';

// A form left unfinished (REQ-112), as on the site: a complete contact is kept when the person leaves its field, so somebody can help them
// finish. Nothing else they typed is sent. The mark is random and says nothing about the person.
const KEY = 'piggybank.form-mark';
export const unsent = createUnsent({
  read: () => SecureStore.getItemAsync(KEY).catch(() => null), keep: (mark) => SecureStore.setItemAsync(KEY, mark).catch(() => undefined), id: () => randomUUID(),
  post: (b) => pub.typed(b), allowed: async () => (await getConsent()) !== 'no'
});
