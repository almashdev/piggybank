// The chat reply adapter: interface and the plain-code answerer (fakeLlm).
// ported in shape from carmacars i/llm (types, fake, index). The fake answers only with a sentence it was given (a
// question from the FAQ or a published fact), so tests and a first trial need no outside service.
// There is no live client (REQ-086): plain code answers, a person takes the rest.
export interface LlmTurn { role: 'user' | 'assistant'; content: string }
export interface LlmInput { system: string; knowledge: ReadonlyArray<{ q: string; a: string }>; turns: LlmTurn[] }
export interface LlmReply { text: string | null; model: string; tokensIn: number; tokensOut: number }
export interface Llm { reply(i: LlmInput): Promise<LlmReply> }

const words = (s: string) => new Set((s.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !STOP.has(w)));
const STOP = new Set(['the', 'and', 'for', 'you', 'your', 'with', 'what', 'how', 'can', 'does', 'this', 'that', 'are', 'have', 'from', 'about', 'card', 'piggybank']);
/** The best matching answer for a question, or null when nothing matches well enough (then a person answers). */
export function bestAnswer(knowledge: LlmInput['knowledge'], question: string): string | null {
  const q = words(question);
  if (!q.size) return null;
  let best: { a: string; score: number } | null = null;
  for (const k of knowledge) {
    const kw = words(`${k.q} ${k.a}`), title = words(k.q);
    let score = 0;
    for (const w of q) score += title.has(w) ? 2 : kw.has(w) ? 1 : 0;
    if (score > (best?.score ?? 0)) best = { a: k.a, score };
  }
  return best && best.score >= 2 ? best.a : null;
}
export const fakeLlm: Llm = {
  async reply(i) {
    const last = [...i.turns].reverse().find((t) => t.role === 'user')?.content ?? '';
    const text = bestAnswer(i.knowledge, last);
    return { text, model: 'test-model', tokensIn: Math.ceil((i.system.length + last.length) / 4), tokensOut: Math.ceil((text?.length ?? 0) / 4) };
  }
};
