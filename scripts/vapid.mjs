#!/usr/bin/env -S node --experimental-strip-types --no-warnings
// Prints a fresh web push key pair for the server's env file. Run once per server:
//   node --experimental-strip-types scripts/vapid.mjs
// then store the three values with `pb secret set` (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT) and switch
// push on in Admin, Settings. The private key is printed once and belongs nowhere else.
import { newVapidKeys } from '../src/integrations/push/index.ts';
const k = newVapidKeys();
console.log(`VAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}\nVAPID_SUBJECT=mailto:CHANGE_ME`);
