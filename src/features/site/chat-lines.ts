// What the live chat says first on a public page, up to four lines in a visit (REQ-145). Each line stands on its own. It names no price, no limit
// and no coin, and it promises nothing about privacy or about what a card can do. Pages with nothing to ask about stay silent.
const QUIET = /^\/(careers|cardholder-terms|delete-account|freeze-policy|legal|play|privacy|refer|rewards-terms|status|terms|transparency|unsubscribe)(\/|$)/;
const ALL = ['Ask how the card works, or how you get one. Common questions get an answer right away.', 'Is something about the card unclear? Write it here.', 'Leave your email or Telegram name in the chat and the answer reaches you there too.'];
const LINES: [RegExp, string[]][] = [
  [/^\/(fees|spend)(\/|$)/, ['Ask which fee applies to you, and when.']],
  [/^\/(top-up|crypto|crypto-list)(\/|$)/, ['Ask how a top-up works, step by step.']],
  [/^\/tiers(\/|$)/, ['Tell us how you want to use the card, and we say which tier fits.']],
  [/^\/(physical-card|virtual-crypto-card|crypto-debit-card|non-kyc-crypto-card)(\/|$)/, ['Ask what you need to start with this card.']],
  [/^\/concierge(\/|$)/, ['Ask how a concierge request works.']],
  [/^\/licensing(\/|$)/, ['Tell us about your business, and we say how the concierge can work for you.']],
  [/^\/(faq|guide|guides|support|compare|alternatives)(\/|$)/, ['If your question is not on this page, write it here.']],
  [/^\/contact(\/|$)/, ['You can write to us here instead of the form.']],
];
export const chatLines = (path: string): readonly string[] | null => (QUIET.test(path) ? null : [...(LINES.find(([re]) => re.test(path))?.[1] ?? []), ...ALL].slice(0, 4));
