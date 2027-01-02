import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdFor, HOLD, notAgain, planReply, safeReply, turnsBefore, wantsPerson } from './guardrails.ts';
import { bestAnswer, fakeLlm } from '../../integrations/llm/index.ts';

const K = [{ q: 'How do I get a card?', a: 'Open the Telegram bot and press Start.' }, { q: 'Which coins can I top up with?', a: 'The Coins and networks page lists them.' }];
test('a visitor who asks for a person, or writes about lost money, goes to a person', () => {
  for (const t of ['Can I talk to a human?', 'my card is blocked', 'I think this is fraud', 'I want a refund']) assert.equal(wantsPerson(t), true, t);
  assert.equal(wantsPerson('How do I get a card?'), false);
});
test('a reply with a claim this brand may not make, a long number, an outside link or the hand-over word is dropped', () => {
  for (const t of ['It is legal in every country.', 'No KYC is needed.', 'Your money is guaranteed.', 'Send it to 4111 1111 1111 1111', 'See https://example.test/x', 'HANDOFF', '', 'x'.repeat(601), 'You should buy more.'])
    assert.equal(safeReply(t), null, t);
  assert.equal(safeReply('Open the Telegram bot and press Start.'), 'Open the Telegram bot and press Start.');
  assert.equal(safeReply('See https://piggybank.cards/fees for the schedule.'), 'See https://piggybank.cards/fees for the schedule.');
  assert.doesNotMatch(safeReply('Open the bot \u2014 then press Start.')!, /\u2014/);
});
test('the test model answers only with a sentence it was given, or nothing', async () => {
  assert.equal(bestAnswer(K, 'how can I get the card'), K[0]!.a);
  assert.equal(bestAnswer(K, 'what is the weather'), null);
  const r = await fakeLlm.reply({ system: 's', knowledge: K, turns: [{ role: 'user', content: 'Which coins do you take for top up?' }] });
  assert.equal(r.text, K[1]!.a);
  assert.equal((await fakeLlm.reply({ system: 's', knowledge: K, turns: [{ role: 'user', content: 'tell me a joke' }] })).text, null);
});

test('REQ-103: a card at risk or a refund gets a fixed answer at once, other questions do not', () => {
  assert.match(holdFor('my card was stolen')!, /\/lost/);
  assert.match(holdFor('I think this is fraud')!, /Freeze now/);
  assert.match(holdFor('I want a refund')!, /check this on our side/);
  assert.equal(holdFor('Can I talk to a human?'), null);
  assert.equal(holdFor('my card is blocked'), null);
  for (const l of Object.values(HOLD)) assert.ok(!/\$\d|@|\d{3}[- ]\d{4}/.test(l));
});

test('REQ-103: a held topic skips the FAQ and the model and goes to a person with the fixed answer', async () => {
  const boom = async () => { throw new Error('the model must not be asked'); };
  assert.deepEqual(await planReply('my card was stolen', boom), { body: HOLD.atRisk, handoff: true });
  assert.deepEqual(await planReply('I want a refund', boom), { body: HOLD.moneyBack, handoff: true });
  assert.deepEqual(await planReply('How do I get a card?', async () => 'Open the bot.'), { body: 'Open the bot.', handoff: false });
  assert.deepEqual(await planReply('Can I talk to a human?', boom), { body: null, handoff: true });
  assert.deepEqual(await planReply('How do I get a card?', async () => null), { body: null, handoff: true });
  // one question of two is answered: the other one goes on, under the answer
  assert.deepEqual(await planReply('How do I get a card, and can I use it in Peru?', async (q) => (/get a card/.test(q) ? 'Open the bot.' : null)), { body: 'Open the bot.', handoff: true });
});
test('the same answer is not given twice in a row: the next step answers', () => {
  const a = 'Open the Telegram bot and press Start.', talk = (last: string) => turnsBefore([{ sender: 'visitor', body: 'How do I get a card?' }, { sender: 'ai', body: last }, { sender: 'visitor', body: 'But how do I get one?' }]);
  assert.deepEqual(talk(a).map((t) => t.sender), ['visitor', 'ai']);
  assert.equal(notAgain(talk(a), a), null);
  assert.equal(notAgain(talk(`Good question. ${a}`), a), null);
  assert.equal(notAgain(talk('The Coins and networks page lists them.'), a), a);
  assert.equal(notAgain([], a), a);
});
