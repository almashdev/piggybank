// What an AI chat reply may and may not say. The model is told to
// answer only from the published facts and questions; this module is the check after it: a reply that makes a claim
// this brand may not make, shows a long number, links off the site or runs long is dropped and a person answers.
import { answerEach, saidAlready, type Turn } from '@almash/kit/chat';

export const SYSTEM = [
  'You answer visitors of the PiggyBank website in one to three short, plain sentences.',
  'Use only the questions and answers you are given. If they do not cover the question, reply with exactly: HANDOFF',
  'Never state a fee, a limit, a country, a coin or a date that is not in what you are given.',
  'Never give legal, tax or investment advice, never promise anonymity or a guarantee, never ask for a card number, a code or a document.',
  'If the visitor asks for a person, is upset, or writes about lost money, fraud or a blocked card, reply with exactly: HANDOFF'
].join(' ');

const PERSON = /\b(human|person|agent|someone|somebody|staff|manager|complain|complaint|refund|chargeback|stolen|lost|fraud|scam|hack|hacked|blocked|frozen|urgent|lawyer|police)\b/i;
/** Words this brand may not say. */
export const CLAIM = /\b(legal in|no id (required|needed)|no kyc|without (id|kyc|verification)|guarantee|guaranteed|100% (safe|secure|anonymous)|fully anonymous|untraceable|tax[- ]free|risk[- ]free|you should (buy|sell|hold|invest))\b/i;

/** Instant reply (REQ-103; kit chat topics): what the visitor reads at once when the message goes to a person for a card at
 *  risk or a refund. Fixed text from the cardholder guide (/lost in the bot, Freeze now); no amount, no promise, no contact. */
const AT_RISK = /\b(lost|stolen|fraud|scam|hack|hacked)\b/i;
const MONEY_BACK = /\b(refund|chargeback)\b/i;
export const HOLD = {
  atRisk: 'If your card is lost or stolen, tap /lost in the Telegram bot, or open the card and press Freeze now. A team member will reply here shortly.',
  moneyBack: 'We will check this on our side. A team member will reply here shortly.'
} as const;
export const holdFor = (text: string): string | null => (AT_RISK.test(text) ? HOLD.atRisk : MONEY_BACK.test(text) ? HOLD.moneyBack : null);

/** What the chat does with a visitor message: a held topic (card at risk, refund) or a request for a person skips the
 *  FAQ and the model, reads the fixed answer and goes to a person; otherwise `ask` answers each question of the message. One that gets
 *  null goes on to an agent or a person, under the answers we have. */
export async function planReply(body: string, ask: (question: string, whole: string) => Promise<string | null>): Promise<{ body: string | null; handoff: boolean }> {
  const hold = holdFor(body);
  if (hold) return { body: hold, handoff: true };
  if (wantsPerson(body)) return { body: null, handoff: true };
  const { reply, open } = await answerEach(body, ask);
  return { body: reply, handoff: open.length > 0 };
}

/** The visitor wants, or needs, a person: the AI does not try. */
export const wantsPerson = (text: string): boolean => PERSON.test(text);

/** The reply as it may be shown, or null when it must not be (then the chat is handed to a person). */
export function safeReply(text: string | null | undefined): string | null {
  const t = (text ?? '').trim();
  if (!t || t.length > 600 || /^handoff\b/i.test(t) || /\bHANDOFF\b/.test(t)) return null;
  if (CLAIM.test(t)) return null;
  if (/\d[\d -]{11,}\d/.test(t)) return null;                              // anything shaped like a card number
  if (/https?:\/\/(?!piggybank\.cards\b)/i.test(t)) return null;           // no links off the site
  if (/[\u2014\u2013]/.test(t)) return t.replace(/\s*[\u2014\u2013]\s*/g, ', ');
  return t;
}

/** The conversation before the message in hand, as the kit reads it. */
export const turnsBefore = (lines: ReadonlyArray<{ sender: string; body: string }>): Turn[] =>
  lines.slice(0, lines.at(-1)?.sender === 'visitor' ? -1 : undefined).map((m) => ({ sender: m.sender === 'visitor' || m.sender === 'staff' ? m.sender : 'ai', body: m.body }));
/** An answer we have just given is no answer: null, and the next step takes the question. */
export const notAgain = (history: Turn[], answer: string | null): string | null => (answer && saidAlready(history, answer) ? null : answer);
