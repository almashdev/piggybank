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

export const LEGAL: Record<string, { title: string; description: string; sections: Array<[string, string[]]> }> = {
  privacy: { title: 'Privacy notice', description: 'What the PiggyBank website collects, why, how long it is kept, and how to have it removed. Short, in plain words.',
    sections: [
      ['What we collect', ['An email address and anything you type, when you send a form on this site.', 'Your Telegram user name, first name and messages, when you write to our bot.', 'A count of page visits tied to a first-party cookie if you accept it, or to a short-lived daily key if you decline.', 'The rough place of a visit: country, region, city and a position rounded to about 10 km. We work it out from your internet address and never ask your device where it is. We do not store your IP address; we store a salted hash that cannot be turned back into it.']],
      ['What we do not collect', ['This website does not ask for or store identity documents.', 'Card numbers, security codes and PINs never reach this website. Card details stay with the card issuer.']],
      ['Why we use it', ['To answer you, to run the card service you asked about, to keep the site secure, and to see which pages help. We send marketing email only if you tick the box, and every such email has an unsubscribe link.']],
      ['How long we keep it', ['Visit records: 180 days. The rough place of a visit: 8 days. Messages and leads: while your request is open and for as long as the law requires afterwards. Ask us to delete yours at any time.']],
      ['Who sees it', ['Our own team, and the services that carry the messages: Telegram for the bot and our email provider for email. We do not sell data and we run no advertising trackers.']],
      ['Your choices', ['Write to us in the bot or by email to see, correct or delete what we hold about you, or to withdraw a consent you gave.']]
    ] },
  terms: { title: 'Terms of use', description: 'The terms for using the PiggyBank website and Telegram bot. The card itself is covered by the cardholder terms you accept in the bot.',
    sections: [
      ['This website', ['This site explains the PiggyBank card and sends you to our Telegram bot. Using the site does not by itself open an account or issue a card.']],
      ['The card', ['The card is provided under the cardholder terms shown to you in the bot before you get a card. Where those terms and this page differ, the cardholder terms apply.']],
      ['Your part', ['Use the site and the bot lawfully and for yourself. You are responsible for following the laws that apply where you live, including tax rules.', 'Send top-ups only on the network the bot shows. A transfer sent on another network cannot be recovered by us.']],
      ['No advice', ['Nothing here is investment, legal or tax advice. Crypto prices move and you can lose money.']],
      ['Changes', ['We may update these terms. The date at the top of the page shows the latest version.']]
    ] },
  cancellation: { title: 'Cancellation and refunds', description: 'How to cancel a concierge request or a physical card order, when a price runs out, and when money goes back to your balance.',
    sections: [
      ['Concierge requests', ['You can cancel a request in your account any time before you pay. Nothing is charged for a cancelled request.', 'A price from a business runs out after the time shown with it. If no payment arrived by then, the request closes and you can ask for a new price.']],
      ['If an order cannot be fulfilled', ['When an order paid from your card balance cannot be fulfilled, the amount and any points you used go back to your balance.']],
      ['Physical cards', ['You can cancel a physical card order until it ships. If a fee was charged for it, the fee goes back to your balance.', 'A card you no longer want can be frozen or ended in your account at any time.']],
      ['Payments sent in error', ['A crypto transfer sent on the wrong network or in the wrong amount cannot be reversed by us. If the amount does not match a price, our team checks it and writes to you in your account.']],
      ['How to ask', ['Use Cases in your account or write to us in the bot. A person answers.']]
    ] },
  cookies: { title: 'Cookie notice', description: 'The cookies the PiggyBank website sets: one visit counter you can decline, and the cookies that keep the site working.',
    sections: [
      ['Cookies we set', ['pb_c: remembers whether you accepted or declined the visit counter. 13 months.', 'pb_v: a random first-party id that lets us count a return visit. Set only if you accept. 13 months.', 'pb_chat: keeps your chat thread in this browser. Set only when you send a chat message. 30 days.', 'pb_ref: remembers that you came through a partner link. Set only when you open such a link. 30 days.', 'A sign-in cookie on the account pages and one for our own team, set only when someone signs in.']],
      ['What we never set', ['No advertising cookies, no third-party analytics, no cross-site tracking.']],
      ['Changing your mind', ['Clear this site\'s cookies in your browser and the notice appears again.']]
    ] }
};
