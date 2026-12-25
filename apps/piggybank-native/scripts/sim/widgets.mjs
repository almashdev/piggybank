// What the kit's widget check (scripts/native-widgets.mjs in the kit's repository) asks of an app: whose day the phone shows, and the words that
// must stand on the widget, the Lock Screen card and the icon menu. The demo stack (stack.mjs) is up on this Mac; the words come from
// its own answer to the app, so the check holds whatever the sample people have waiting.
const STACK = 'http://127.0.0.1:3133', API = 'http://127.0.0.1:3131/api/m/v1';
const ask = async (path) => { const r = await fetch(`${STACK}${path}`); if (!r.ok) throw new Error(`the demo stack said ${r.status} to ${path}`); return r.json(); };
async function day(who) {
  const { store } = await ask(`/person?who=${who}`), own = store['piggybank.token'];
  const r = await (await fetch(`${API}${own ? '/glance' : '/staff/glance'}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pb-build': '1', authorization: `Bearer ${own ?? store['piggybank.staff']}` }, body: '{"platform":"ios","app":"1.1.0"}' })).json();
  if (!r.ok || !r.data.view.board) throw new Error(`no widget for ${who}: ${JSON.stringify(r)}`);
  return { who, home: r.data.view.board.lead.label, live: r.data.view.live[0]?.step ?? null };
}
await ask('/topup');   // a top-up of the cardholder that is confirming now, for the Lock Screen card and the Dynamic Island
export const people = [];
for (const who of ['cardholder', 'admin', 'support', 'growth']) people.push(await day(who));
if (!people[0].live) throw new Error('the top-up of the cardholder has no Lock Screen card');
console.log(people.map((p) => `${p.who}: ${p.home}${p.live ? `, ${p.live}` : ''}`).join('\n'));
export const signIn = '';   // the app of this build reads its sign-in from the stack (index.tsx)
export const menu = 'Freeze my cards|Top up|Last payments|Support';
export const serve = async () => ({ show: (who) => { ask(`/person?who=${who}`).catch((e) => console.error(e.message)); }, close: async () => {} });
