import type { Metadata } from 'next';
import { pageMeta, type MetaInput } from '@almash/kit/src/seo/meta.ts';
import { SITE } from '@/lib/site';

export const meta = (o: MetaInput): Metadata => pageMeta(SITE, { ...o, image: o.image ?? `/og?title=${encodeURIComponent(o.title)}` }) as Metadata;

export const STEPS: ReadonlyArray<{ title: string; body: string }> = [
  { title: 'Open the bot', body: 'Tap the button and press Start in Telegram. The bot walks you through getting your card, and a person from our team answers there when you have a question.' },
  { title: 'Top up with crypto', body: 'Choose a coin and a network in the bot and send to the address it shows. The balance lands on your card once the network confirms the transfer.' },
  { title: 'Pay with the card', body: 'Use the card where cards are accepted. Your balance and your recent payments are in the bot whenever you want to check.' }
];

export const FAQ: ReadonlyArray<{ question: string; answer: string }> = [
  { question: 'What is PiggyBank?', answer: 'PiggyBank is a crypto card. You top it up with crypto and pay with it where cards are accepted. You get the card and manage it through our Telegram bot.' },
  { question: 'How do I get a card?', answer: 'Open the Telegram bot and press Start. The bot shows each step, and a person from our team replies in the same chat if you get stuck.' },
  { question: 'Which coins and networks can I top up with?', answer: 'The Coins and networks page lists every coin and network the card accepts today. If a coin is missing there, the card does not take it yet.' },
  { question: 'What does it cost?', answer: 'The Fees and limits page shows the schedule, each line with its source and the date it was last checked. For anything not listed, ask in the bot.' },
  { question: 'What does this website keep about me?', answer: 'An email address if you leave one, your Telegram name when you write to the bot, and a first-party count of page visits. Card numbers never touch this website: card details stay with the card issuer.' },
  { question: 'Do I talk to a person?', answer: 'Yes. Messages in the Telegram bot land in our team inbox and a person replies. Outside support hours the bot says so and we answer when support opens.' },
  { question: 'Is this investment advice?', answer: 'No. PiggyBank is a way to spend crypto you already hold. Crypto prices move, and nothing on this site tells you what to buy, sell or hold.' }
];
