import { amountsIn, percentsIn, type BrandChat } from '@almash/kit/chat';
import type { Fact } from '@/server/public';
import { words } from '@/integrations/llm';
import { asks } from './asks';
import type { Q } from '../site/faq';
import { CLAIM } from './guardrails';

// What this business says about itself, for the website's AI (REQ-142, server/site-ai.ts). It says only what stands here.
export function piggyChat(faq: Q[], own: Fact[]): BrandChat {
  const facts = [
    ...faq.map((x) => `Q: ${x.question} A: ${x.answer}`),
    ...own.map((x) => `${x.label}: ${x.value}`)
  ].join('\n');
  return { brand: 'PiggyBank', about: 'the assistant in the live chat of piggybank.cards, a crypto card brand.', facts: () => facts,
    allowed: () => ({ cents: amountsIn(facts), percents: percentsIn(facts) }), faqs: faq.filter((x) => words(x.question).size > 1).map((x) => ({ topic: x.question, test: asks(x.question), reply: () => x.answer })), tools: {}, blocked: CLAIM, emailOnly: true, lead: async () => ({ ok: false }) };
}
