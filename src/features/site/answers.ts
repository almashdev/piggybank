import type { AnswerPage } from '@almash/kit/answers';
import { hours, joinWords, num, pct, topUp, usd, type SiteData } from './figures.ts';
import { placeNames } from './faq.ts';

// The ten questions people put to a search engine or an AI assistant before they pick a crypto card (REQ-086): one page each under
// /answers. The site, the phone app, the site search, the sitemap and llms.txt all read this one list. Every figure is a live one; while
// there are none (the database has not answered yet) the sentence with the figure is left out. The product pages stay the long read:
// an answer is short and sends the reader there (docs/seo/keywords.md says which page answers which search).
const s = (...xs: Array<string | false | null | undefined>): string => xs.filter(Boolean).join(' ');
const points = (...xs: Array<string | false | null | undefined>): string[] => xs.filter((x): x is string => !!x);

export const ANSWERS = { title: 'Answers about crypto cards', h1: 'What people ask about crypto cards', lead: 'Ten questions people ask before they pick a card. Each page gives the answer first, then the facts behind it.',
  description: 'Ten questions people ask before they pick a crypto card, each with a straight answer first: cost, speed, ID, shops, subscriptions, travel and safety.' };

export function answerPages(d: SiteData | null): AnswerPage[] {
  const q = d && topUp('target', 100_000, d.fee_bps), fee = d && pct(d.fee_bps), top = d?.tiers[d.tiers.length - 1], first = d?.tiers[0];
  const stable = d ? [...new Set(d.assets.filter((a) => a.symbol === 'USDT' || a.symbol === 'USDC').map((a) => a.symbol))] : [], usdt = d ? d.assets.filter((a) => a.symbol === 'USDT') : [];
  const single = d?.tiers.find((t) => t.disposable), people = d ? d.tiers.map((t) => t.support_hours) : [];
  return [
    { slug: 'crypto-card-in-telegram', question: 'Which crypto card can I get inside Telegram?', title: 'A crypto card inside Telegram',
      description: 'PiggyBank is a crypto card you open, top up and control in one Telegram chat. See what the bot does, what stays in the card issuer view and how to start.',
      answer: s('PiggyBank is a crypto card that runs in a Telegram chat.', 'You press Start, accept the terms, add crypto and open a virtual card there. Balance, payments, freeze and limits are in the same chat, and a person on the team replies in it when you ask for one.'),
      parts: [
        { heading: 'What you can do in the chat', points: ['Ask for a quote and see the fee before you send.', 'Open a virtual card, or order a physical one.', 'Freeze a card, set its limits and block a shop.', 'See each payment as it happens, with the reason when one is declined.', 'Ask for a person.'] },
        { heading: 'What is not in the chat', text: 'The card number, the security code and the PIN never appear as a message. You see the number in the secure view of the card issuer. Nobody from our team asks for your PIN or for the recovery words of your wallet.' },
        { heading: 'If you lose Telegram', text: s('The same account opens on this website with your email address or a recovery code.', d && `After a sign-in with a recovery code, money actions wait ${num(d.recovery_hours)} hours.`) }],
      links: [['See how it works', '/how-it-works'], ['The virtual card', '/virtual-crypto-card'], ['Lost card or lost phone: what to do first', '/guides/lost-or-stolen-card']] },
    { slug: 'crypto-card-without-id-upload', question: 'Can I get a crypto card without uploading an ID?', title: 'Get a crypto card with no ID upload',
      description: 'What PiggyBank asks for when you open a crypto card account, when the card issuer can ask for more, and what happens to your balance while a check runs.',
      answer: 'PiggyBank opens an account with an email address or your Telegram, and we do not ask for or store identity documents. The card issuer has its own rules and may ask for more in a few cases, for example after a flagged top-up. You then see a case in your account that says why.',
      parts: [
        { heading: 'What we ask for', points: ['An email address, or your Telegram.', 'Your yes to the cardholder terms: you are an adult and the card is for you.', 'A shipping address, only when you order a physical card.'] },
        { heading: 'While a check runs', text: s('A held top-up is held, not taken.', d && `A person answers within ${hours(d.case_reply_hours)}, and a decision comes within ${num(d.case_decision_days)} business days.`) },
        { heading: 'What it does not change', text: 'A blockchain is public, and the card issuer, the card network and the shop see a card payment like any other. The rules on crypto, cards and tax where you live still apply to you.' }],
      links: [['Read what we ask for, line by line', '/non-kyc-crypto-card'], ['When we act on an account', '/freeze-policy'], ['Everything we hold about you', '/legal/privacy']] },
    { slug: 'cost-of-spending-crypto-by-card', question: 'How much does it cost to spend crypto with a card?', title: 'The cost of spending crypto by card',
      description: 'Every cost between your wallet and the shop when you spend crypto with a card: the top-up fee, the network fee, the rate and what PiggyBank leaves at $0.',
      answer: d && q ? `With PiggyBank it costs ${fee} when you top up and $0 when you pay. To have $1,000.00 on the card you send crypto worth ${usd(q.send, true)}, and the fee is ${usd(q.fee, true)}. Your wallet also pays the network fee of the coin you send. The quote shows all of it before you send.`
        : 'With PiggyBank you pay one fee, when you top up, and $0 when you pay. Your wallet also pays the network fee of the coin you send. The quote in the bot shows the fee and the amount that lands on your card before you send anything.',
      parts: [
        { heading: 'The costs, one by one', points: points(fee ? `Topping up: ${fee}. Nothing is added to the exchange rate.` : 'Topping up: one fee, shown on the quote. Nothing is added to the exchange rate.', 'Paying in a shop or online: $0.', d && `Paying in another currency: ${d.fx}`, 'A declined payment, a refund or a dispute: $0 each.', d && `A replacement physical card: ${usd(d.physical_usd * 100)}.`, 'A paid tier, only if you choose one: see every price on the fees page.', 'The network fee: set by the network, shown by your wallet, and never received by us.') },
        { heading: 'How to pay less', text: 'The network fee is often the same for a small and a large transfer. One larger top-up then costs less than several small ones, and a cheaper network for the same coin can cost a fraction of an expensive one.' },
        { heading: 'What to ask any other card', text: 'Ask for the top-up fee, the spread on the exchange rate, the fee for another currency, the monthly fee and the price of a decline. Add them up for what you really spend in a month.' }],
      links: [['Work out your own amount', '/fees'], ['Nine questions for any crypto card', '/compare'], ['How the top-up fee works', '/guides/how-the-card-fee-works']] },
    { slug: 'pay-with-usdt-in-a-shop', question: 'How do I pay with USDT in a normal shop?', title: 'How to pay with USDT in a shop',
      description: 'A shop takes cards, not USDT. Here is how USDT becomes a card balance in dollars, which networks PiggyBank takes it on, and what to check before you send.',
      answer: s('You turn the USDT into a card balance first, and then pay by card.', 'With PiggyBank you ask the bot for a quote, send USDT on the network it names, and the balance lands on your card in US dollars. The shop gets a normal card payment and never handles crypto.'),
      parts: [
        { heading: 'Step by step', steps: ['Ask the bot for a quote and choose USDT.', 'Choose the network your wallet can send on.', 'Copy the address and check its first and last characters.', 'Send, and wait until the bot says the money is on your card.', 'Pay with a physical card in the shop, or with a virtual card online.'] },
        ...(usdt.length ? [{ heading: 'USDT networks open today', points: usdt.map((a) => `${a.label}: from ${a.min} USDT, ${a.eta}.`) }] : []),
        { heading: 'The one mistake to avoid', text: 'USDT on one network does not arrive at an address of another network. The network in your wallet has to be the one in the quote.' }],
      links: [['USDT, network by network', '/spend'], ['Which network to use', '/guides/which-network-to-use'], ['The physical card', '/physical-card']] },
    { slug: 'pay-subscriptions-with-crypto', question: 'How can I pay for subscriptions with crypto?', title: 'Pay for subscriptions with crypto',
      description: 'Use a virtual card with its own limit for each subscription, topped up with crypto. How to set it up with PiggyBank, and how to stop a service that charges on.',
      answer: s('Open a virtual card, top it up with crypto and give its number to the service, like any other card.', 'PiggyBank lets you open a card for each subscription', first && top ? `(up to ${first.virtual_max} on ${first.name} and ${top.virtual_max} on ${top.name}),` : 'and', 'set a monthly limit on it, and block the shop or end the card when you are done.'),
      parts: [
        { heading: 'A set-up that stays tidy', steps: ['Open one virtual card for the subscription.', 'Set its monthly limit a little above the price.', 'Keep enough balance on the day it renews: all your cards share one balance.', 'Cancel with the company first when you want to stop, then end the card.'] },
        { heading: 'A free trial', text: single ? `Single-use cards come with the ${single.name} tier. Such a card ends after one payment, so nothing can renew on it by surprise.` : 'A card with a low limit keeps a trial from turning into a large payment.' },
        { heading: 'A service that keeps charging', text: s('Block that shop on the card and keep the message that shows you cancelled.', d && `You can dispute a settled payment for ${num(d.dispute_days)} days, at no cost.`) }],
      links: [['See what a virtual card gives you', '/virtual-crypto-card'], ['Refunds and disputes, step by step', '/guides/refunds-and-disputes'], ['Compare the tiers', '/tiers']] },
    { slug: 'how-fast-is-a-virtual-card', question: 'How fast can I get a virtual crypto card?', title: 'How fast is a virtual crypto card?',
      description: 'The card itself takes seconds in the PiggyBank bot. The wait is the crypto transfer: here is the usual time for each coin and network, and how to keep it short.',
      answer: s('A PiggyBank virtual card is ready in seconds in the Telegram bot.', 'What you wait for is the top-up, because a network has to confirm your transfer first. That takes from under a minute on the fastest networks to about an hour when Bitcoin is busy, and the bot tells you when the money is on your card.'),
      parts: [
        ...(d?.assets.length ? [{ heading: 'The usual time for each network', points: d.assets.map((a) => `${a.symbol} on ${a.label}: ${a.eta}.`) }] : []),
        { heading: 'How to keep it short', points: points('Have the coin in a wallet that can send on a fast network.', d && `Send inside the ${num(d.lock_min)} minutes the rate is held.`, 'Send at least the smallest top-up for that coin. A smaller transfer waits until the total gets there.') },
        { heading: 'A physical card', text: 'It comes by post, so it takes as long as the post does. You can pay online with a virtual card from the same balance while it travels.' }],
      links: [['Open a virtual card', '/virtual-crypto-card'], ['Coins, networks and smallest top-ups', '/spend'], ['The physical card', '/physical-card']] },
    { slug: 'crypto-card-fees-abroad', question: 'What does a crypto card cost when I pay abroad?', title: 'Crypto card costs when you pay abroad',
      description: 'What PiggyBank charges when a shop uses another currency, what a shop or a cash machine can add, and how to keep a travel payment from being declined.',
      answer: s(d && `When you pay abroad with PiggyBank: ${d.fx}`, 'The shop shows its price in its own currency and your PiggyBank balance is in US dollars. A cash machine or a shop can add its own charge, and it tells you before you agree.'),
      parts: [
        { heading: 'Before you travel', points: ['Check that payments in foreign shops are switched on for the card.', 'Top up before you go, so that you do not wait for a network at the till.', 'Take a second card. Any card can be lost.'] },
        { heading: 'At the till', text: 'When a card machine offers to charge you in your home currency, the shop sets that exchange rate. Choosing the local currency leaves that markup out.' },
        { heading: 'Where the card is offered', text: s('The card is offered worldwide', d && d.restricted.length > 0 ? `except in ${placeNames(d.restricted)}.` : 'with a few exceptions, which the questions page names.', 'Rules on crypto and cards differ from place to place, so check the ones where you go.') }],
      links: [['See every price', '/fees'], ['Look up a country', '/in'], ['Why a payment is declined', '/guides/why-a-card-payment-is-declined']] },
    { slug: 'stablecoin-or-bitcoin-for-top-up', question: 'Should I top up a crypto card with a stablecoin or with bitcoin?', title: 'Top up with a stablecoin or bitcoin?',
      description: 'Both work with the PiggyBank card. How they differ while a transfer confirms: dollar value, waiting time and network fee, with the live times for each route.',
      answer: s('Both work with PiggyBank, and the top-up fee is the same.', stable.length ? `A stablecoin (${joinWords(stable, 'or')}) is made to follow the dollar, so the amount that lands is close to the amount you sent.` : 'A stablecoin is made to follow the dollar, so the amount that lands is close to the amount you sent.', 'Bitcoin moves in price and takes longer to confirm, so it suits a top-up that can wait.'),
      parts: [
        { heading: 'While the transfer confirms', text: d ? `The rate on your quote is held for ${num(d.lock_min)} minutes. A transfer that arrives later uses the live rate. If that rate moved more than ${pct(d.rate_move_bps)} against you, we ask before we add it.` : 'The rate on your quote is held for some minutes. A transfer that arrives later uses the live rate.' },
        ...(d ? [{ heading: 'Times for these coins', points: d.assets.filter((a) => a.symbol === 'BTC' || stable.includes(a.symbol)).map((a) => `${a.symbol} on ${a.label}: ${a.eta}, from ${a.min} ${a.symbol}.`) }] : []),
        { heading: 'After it lands', text: 'Your balance is in US dollars either way. The price of a coin no longer changes what you can spend. Turning a coin into dollars can count for tax where you live. This is how the card works, not investment advice.' }],
      links: [['Compare our coins and networks', '/compare'], ['Which network to use', '/guides/which-network-to-use'], ['Find your coin', '/crypto']] },
    { slug: 'crypto-card-for-hotels-and-petrol', question: 'Can I use a crypto card for hotels, car hire and petrol?', title: 'A crypto card for hotels and petrol',
      description: 'Yes, with some extra balance. Hotels, car hire desks and petrol pumps hold more than the price at first. How a hold works on a PiggyBank card and when it ends.',
      answer: 'Yes. A PiggyBank card works where cards are accepted, but these three hold more than the price before they serve you. The held money cannot be spent until the final amount is charged, and the rest then comes back. Keep extra on the card, or the payment can be declined.',
      parts: [
        { heading: 'How to avoid a decline', points: ['Petrol: pay inside, so that only the real price is asked.', 'Hotel: ask at booking how much the desk holds, and top up for it.', 'Car hire: ask first whether the desk takes a prepaid card. Some take only credit cards.'] },
        { heading: 'When a hold ends', text: 'The hotel, the desk or the station collects the final amount, and what it does not collect is released. How long that takes is up to them and their bank. A request that is never collected drops off by itself.' },
        ...(first && top ? [{ heading: 'Check your limits', text: `One payment can be up to ${usd(first.tx_cents)} on ${first.name} and ${usd(top.tx_cents)} on ${top.name}. A hold counts like a payment of its full size.` }] : [])],
      links: [['See the limits of each tier', '/tiers'], ['Every decline reason and its fix', '/guides/why-a-card-payment-is-declined'], ['Ask the concierge about a stay', '/concierge']] },
    { slug: 'what-if-a-crypto-card-closes', question: 'What happens to my money if a crypto card closes?', title: 'If a crypto card company closes',
      description: 'The questions to ask about any crypto card before you top it up: who holds the balance, how much notice you get and how long you can take your money out.',
      answer: s('It depends on who holds the balance, so ask that before you top up any card.', d ? `PiggyBank gives ${num(d.wind_down_days)} days' notice, and balances can be taken out for ${num(d.wind_down_months)} months after that.` : 'PiggyBank gives notice first, and balances can be taken out for months after that.', d?.custody),
      parts: [
        { heading: 'Ask any card company', points: ['Who holds the balance, and in whose name?', 'Is a balance ever lent out or invested?', 'How much notice do you give, and where is that written?', 'How do I take my money out after that?'] },
        { heading: 'A sensible habit', text: 'Top up what you plan to spend soon and keep the rest in your own wallet. A card is for paying, not for saving.' },
        ...(people.length ? [{ heading: 'If you are worried today', text: `Write to a person in the bot. The first reply comes within ${joinWords([...new Set(people)].map(hours), 'or')}, depending on your tier. The status page shows card payments, top-ups and the bot live.` }] : [])],
      links: [['See our numbers, month by month', '/transparency'], ['Service status, live', '/status'], ['The cardholder terms', '/cardholder-terms']] }
  ];
}
