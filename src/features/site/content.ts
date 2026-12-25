import type { Metadata } from 'next';
import { pageMeta, type MetaInput } from '@almash/kit/src/seo/meta.ts';
import { SITE } from '@/lib/site';

export const meta = (o: MetaInput): Metadata => pageMeta(SITE, { ...o, image: o.image ?? `/og?title=${encodeURIComponent(o.title)}` }) as Metadata;

export const STEPS: ReadonlyArray<{ title: string; body: string }> = [
  { title: 'Open the bot', body: 'Tap the button and press Start in Telegram. The bot walks you through getting your card, and our team answers there when you have a question. Simple questions may get an automated answer first, and you can ask for a person at any time.' },
  { title: 'Top up with crypto', body: 'Choose a coin and a network in the bot and send to the address it shows. The balance lands on your card once the network confirms the transfer.' },
  { title: 'Pay with the card', body: 'Use the card where cards are accepted. Your balance and your recent payments are in the bot whenever you want to check.' }
];

export { FAQ } from './faq-base';
