// The fixed dimensions of the PiggyBank page grid (REQ-071): merchant category and use case. Coins, networks and cards come from the
// database (pb.seo_coin, pb.seo_pair, pb.seo_card) and places from the shared kit world-places set. These texts describe how to plan
// a top-up for a kind of spending. None of them says that a card is accepted somewhere, that a feature exists in a country, or states
// a fee, a limit or a rule: those are fact rows with a source (Admin) or issuer-approved text, and a page shows them only when they exist.
export interface Category { slug: string; name: string; phrase: string; check: string }
export interface UseCase { slug: string; name: string; phrase: string; plan: string[] }

export const CATEGORIES: readonly Category[] = [
  { slug: 'groceries', name: 'Groceries', phrase: 'groceries and supermarkets', check: 'Supermarkets often place a temporary hold on a card at the till or at pick-up, so keep a little more on the card than the basket costs.' },
  { slug: 'restaurants', name: 'Restaurants and cafes', phrase: 'restaurants and cafes', check: 'A tip added after you sign can be charged on top of the bill, so leave room on the card for it.' },
  { slug: 'food-delivery', name: 'Food delivery', phrase: 'food delivery apps', check: 'Delivery apps often authorise the order total first and settle later, so the balance can look lower for a short time.' },
  { slug: 'streaming', name: 'Streaming services', phrase: 'streaming subscriptions', check: 'A subscription renews on a date you set once, so top up before that date and keep the renewal amount on the card.' },
  { slug: 'software', name: 'Software and cloud', phrase: 'software and cloud subscriptions', check: 'Cloud and software plans bill on a cycle and sometimes in a different currency, so check the amount in the currency the provider shows.' },
  { slug: 'airlines', name: 'Airlines', phrase: 'airline tickets', check: 'Airlines may authorise a larger amount than the fare and then settle, so check the balance after you book.' },
  { slug: 'hotels', name: 'Hotels', phrase: 'hotel stays', check: 'Hotels often hold an amount at check-in on top of the room price, so keep a margin on the card for the stay.' },
  { slug: 'car-rental', name: 'Car rental', phrase: 'car rental', check: 'Rental companies often place a deposit hold at pick-up, so read the rental terms for the amount before you rely on one card.' },
  { slug: 'ride-hailing', name: 'Ride hailing', phrase: 'ride-hailing apps', check: 'Ride apps may authorise an estimate first and settle on the final fare, so the balance can move twice.' },
  { slug: 'public-transit', name: 'Public transit', phrase: 'public transit', check: 'Transit systems differ on whether a bank card is read at the gate, so check the transit operator before you travel.' },
  { slug: 'online-marketplaces', name: 'Online marketplaces', phrase: 'online marketplaces', check: 'On a marketplace the seller sets the price and the currency, so check the final total at the payment step.' },
  { slug: 'electronics', name: 'Electronics', phrase: 'electronics stores', check: 'Large purchases are more likely to be reviewed by the store or the network, so keep your order and receipt.' },
  { slug: 'gaming', name: 'Games and in-app purchases', phrase: 'games and in-app purchases', check: 'Game platforms store a card for repeat purchases, so check the stored card before a child or a friend uses the account.' },
  { slug: 'education', name: 'Courses and education', phrase: 'courses and education', check: 'Course fees can bill in instalments, so check the schedule and keep each instalment on the card on its date.' },
  { slug: 'telecom', name: 'Mobile and internet plans', phrase: 'mobile and internet plans', check: 'A plan bills on a date each month, so top up before it and set the amount to cover the plan and any extras.' },
  { slug: 'utilities', name: 'Utilities', phrase: 'utility bills', check: 'Many utility providers only take certain payment methods, so check the provider\'s payment page for the methods it lists.' },
  { slug: 'charity', name: 'Donations', phrase: 'donations', check: 'Keep the receipt a charity sends, since it is the record of the gift.' },
  { slug: 'events', name: 'Tickets and events', phrase: 'tickets and events', check: 'Ticket sellers hold seats for a few minutes during checkout, so top up before you start the purchase.' },
  { slug: 'health', name: 'Health and wellness', phrase: 'health and wellness', check: 'Providers may bill after a visit rather than at it, so keep the balance in place until the bill arrives.' },
  { slug: 'pets', name: 'Pet supplies', phrase: 'pet supplies', check: 'A regular order is easy to repeat, so set a reminder to top up before it ships.' }
];
export const USES: readonly UseCase[] = [
  { slug: 'travel', name: 'Travel', phrase: 'travel', plan: ['Top up before you leave, not at the airport, since a transfer waits for the network to confirm it.', 'Keep a second way to pay in case a payment is declined.', 'Check the fees and limits page for what applies when you pay in another currency.'] },
  { slug: 'online-shopping', name: 'Online shopping', phrase: 'online shopping', plan: ['Check the total in the checkout currency before you pay.', 'Top up for the order total plus a margin for any hold.', 'Keep the order confirmation until the payment settles.'] },
  { slug: 'subscriptions', name: 'Subscriptions', phrase: 'subscriptions', plan: ['List each renewal date and amount, then top up before the first one.', 'Keep the renewal amount on the card, since a failed renewal can end the plan.', 'Cancel a plan you no longer use from the provider, not from the card.'] },
  { slug: 'atm', name: 'ATM withdrawals', phrase: 'ATM withdrawals', plan: ['Whether the card can be used at an ATM, and any fee or limit, is set by the issuer: this page shows such a figure only when a sourced fact exists.', 'Ask in the bot before you rely on a withdrawal.', 'Keep another way to pay in case a machine does not take the card.'] },
  { slug: 'daily-spend', name: 'Daily spending', phrase: 'daily spending', plan: ['Top up in amounts that match a week or a month of spending, so network fees are paid less often.', 'Check your balance in the bot before a larger payment.', 'Keep a note of the network and coin you used for each top-up.'] }
];
export const catBySlug = (s: string | null | undefined): Category | null => CATEGORIES.find((x) => x.slug === s) ?? null;
export const usageBySlug = (s: string | null | undefined): UseCase | null => USES.find((x) => x.slug === s) ?? null;

// What may be indexed (the long-tail gate for a financial product; docs/handoff/SEO_PAGES.md).
// Categories: decided by the database (app.seo_evidenced_categories: 3 or more settled card payments in 90 days, settings
// seo_category_min_payments and seo_category_days), never listed here.
// Places: the owner stated "Piggybank is worldwide" on 2026-12-05 (the owner, in the project chat). That covers every country, so every
// country is reviewed and indexable. Canadian neighbourhoods with a census population join them (standing rule: every brand covers
// every Canadian neighbourhood). Other regions and cities carry no facts of their own: those pages are served (noindex, follow) but not indexed or listed. Narrow this rule if the issuer's list ever excludes a country.
export const OWNER_STATEMENT = { text: 'Piggybank is worldwide', by: 'owner', on: '2026-12-05', covers: 'country' as const };
