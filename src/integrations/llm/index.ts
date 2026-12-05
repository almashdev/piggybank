// The language model adapter for chat replies: interface, the built-in test model (fake) and the live client.
// ported in shape from carmacars i/llm (types, fake, index). The fake answers only with a sentence it was given (a
// question from the FAQ or a published fact), so tests and a first trial need no outside service. The live client
// speaks the common chat-completions shape and fails closed: without its two settings on the server it throws, the
// chat hands over to a person, and nothing leaves the server.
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
/** The server's own model (REQ-732): its chat-completions address in LLM_URL and its name in LLM_MODEL. It is on the
 *  server's own network, so it needs no key and no outside service, and a slow answer is fine (no short time limit). */
export function liveLlm(env: { url?: string; model?: string } = { url: process.env.LLM_URL, model: process.env.LLM_MODEL }, fetcher: typeof fetch = fetch): Llm {
  return {
    async reply(i) {
      if (!env.url || !env.model || !/^https?:\/\//.test(env.url)) throw new Error('the live model connection is not configured yet');
      const facts = i.knowledge.map((k) => `Q: ${k.q}\nA: ${k.a}`).join('\n\n');
      const r = await fetcher(env.url, { method: 'POST', signal: AbortSignal.timeout(180_000), headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: env.model, max_tokens: 300, temperature: 0.2, messages: [{ role: 'system', content: `${i.system}\n\nWhat you know:\n${facts}` }, ...i.turns] }) });
      if (!r.ok) throw new Error(`the model answered ${r.status}`);
      const j = (await r.json()) as { choices?: Array<{ message?: { content?: string } }>; usage?: { prompt_tokens?: number; completion_tokens?: number } };
      const text = j.choices?.[0]?.message?.content?.trim() || null;
      return { text, model: env.model, tokensIn: j.usage?.prompt_tokens ?? 0, tokensOut: j.usage?.completion_tokens ?? 0 };
    }
  };
}
export const llmFor = (mode: string): Llm => (mode === 'live' ? liveLlm() : fakeLlm);
