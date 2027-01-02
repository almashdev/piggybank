// The staff tools in a browser, each used by a person of the role it is for: the inbox, the leads, documents to sign, the
// prize game, the townhall and an interview. The result is checked on the screen and in the database. The smoke run proves the
// same tools as the super admin, and that growth is sent away from the inbox and the leads.
const DUMMY = 'XXXX.DUMMY.TOKEN.XXXX';
export async function staffTools({ browser, base, cookies, sql, telegram, chat, lead }) {
  const faults = [], staff = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }), guest = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  await staff.addCookies(cookies.map(([name, value]) => ({ name, value, url: base })));
  const pg = await staff.newPage(), out = await guest.newPage();
  await guest.route('https://challenges.cloudflare.com/**', (r) => r.abort());   // the visitor's form gets the test token by hand, with or without a network
  const must = (ok, what) => { if (!ok) throw new Error(what); }, role = (r) => sql(`update pb.staff set role = '${r}' where email = 'owner@example.test'`);
  const open = (path, p = pg) => p.goto(base + path, { waitUntil: 'networkidle' }), see = (text, p = pg) => p.getByText(text).first().waitFor({ timeout: 10_000 });
  const step = async (name, run) => { try { await run(); } catch (e) { faults.push(`${name}: ${String(e.message).split('\n').slice(0, 4).join(' ')}`); } };
  const reply = async (path, words) => { await open(path); await pg.locator('[data-reply]').fill(words); await pg.locator('[data-guide="desk-send"]').click(); await see('Sent.'); };

  role('support');
  await step('support answers a Telegram message', async () => {
    await reply(`/staff/inbox?show=all&open=telegram:${telegram}`, 'Support here: the top up is in the bot menu.');
    must(sql(`select send_status from pb.tg_message where chat_id = ${telegram} and staff_id is not null and body like 'Support here%'`) === 'sent', 'the answer did not reach the bot');
  });
  await step('support takes the hottest lead', async () => {
    sql(`update pb.lead set score = 999, level = 'hot', status = 'new', owner_id = null, created_at = now() - interval '9 days' where id = '${lead}'`);
    await open('/staff/leads');
    const rows = pg.locator('.main table tbody > tr, main table tbody > tr'), first = rows.first(), scores = (await rows.locator('td:nth-child(3), td:nth-child(2)').allInnerTexts()).map((t) => Number(/(?:hot|warm|cold)\s+(\d+)/i.exec(t)?.[1] ?? NaN)).filter((n) => !Number.isNaN(n));
    must(scores.length > 1 && scores.every((n, i) => !i || n <= scores[i - 1]), `the open leads are not hottest first: ${scores.slice(0, 8)}`);
    must(await first.locator(`a[href="/staff/leads/${lead}"]`).count() > 0, 'the hottest lead is not the first row');
    await first.getByRole('button', { name: 'Claim', exact: true }).click(); await pg.waitForFunction((id) => !document.querySelector(`a[href="/staff/leads/${id}"]`)?.closest('tr')?.querySelector('[data-guide="lead-claim"]'), lead);
    must(sql(`select s.email from pb.lead l join pb.staff s on s.id = l.owner_id where l.id = '${lead}'`) === 'owner@example.test', 'the lead has no owner');
  });
  await step('support is kept out of the documents, the game and the interviews', async () => {
    for (const p of ['/admin/documents', '/admin/games', '/admin/careers']) { await open(p); must(!new URL(pg.url()).pathname.startsWith('/admin'), `${p} opened`); }
  });

  role('admin');
  await step('an Admin answers the website chat', async () => {
    await reply(`/staff/inbox?show=all&open=chat:${chat}`, 'An Admin here: your question is answered.');
    must(sql(`select count(*) from pb.chat_message where chat_id = '${chat}' and sender = 'staff' and body like 'An Admin here%'`) === '1', 'the answer is not in the chat');
  });
  await step('an Admin sends a document and the person signs it', async () => {
    await open('/admin/documents'); await pg.locator('#sd-kind').selectOption('welcome_letter');
    for (const [id, v] of [['name', 'Sam Signer'], ['email', 'sam.signer@example.test'], ['start_date', 'February 1'], ['role', 'Support agent']]) await pg.locator(`#sd-${id}`).fill(v);
    await pg.getByRole('button', { name: 'Send to sign' }).click(); await see('Sam Signer');
    let link; for (let i = 0; i < 20 && !link; i++) { link = /\/sign\/[A-Za-z0-9_-]{20,}/.exec(sql(`select html from pb.notification_outbox where code = 'sign_request' and to_address = 'sam.signer@example.test' limit 1`))?.[0]; if (!link) await pg.waitForTimeout(250); }
    must(link, 'no private link was emailed'); await open(link, out); await see('February 1', out);
    await out.locator('#signed_name').fill('Sam Signer'); await out.locator('input[name="consent"]').check(); await out.getByRole('button', { name: 'Sign the document' }).click(); await see('You signed this document', out);
    must(sql(`select count(*) from app.signature where signed_name = 'Sam Signer'`) === '1', 'no signature was kept');
    await open('/admin/documents'); must(/signed/i.test(await pg.locator('tr, article, li', { hasText: 'Sam Signer' }).first().innerText()), 'the Admin does not see it as signed');
  });
  await step('an Admin adds a prize, a visitor wins one, the Admin finds the lead and marks the code as used', async () => {
    await open('/admin/games'); await pg.getByLabel('Prize', { exact: true }).fill('Test sticker'); await pg.getByLabel('How to use it').fill('Show the code in the bot.'); await pg.getByRole('button', { name: 'Add prize' }).click();
    const row = pg.locator('tr', { hasText: 'Test sticker' }).first(); await row.waitFor();
    for (const [press, then] of [['Switch off', 'Switch on'], ['Switch on', 'Switch off']]) { await row.getByRole('button', { name: press }).click(); await row.getByRole('button', { name: then }).waitFor(); await pg.waitForTimeout(700); }   // the same button pressed twice within half a second counts once
    must(sql(`select detail || active from pb.game_prize where label = 'Test sticker'`) === 'Show the code in the bot.true', 'switching a prize off and on lost how to use it');
    await open('/play', out); await out.locator('#g-email').fill('pat.player@example.test');
    const form = out.locator('form', { has: out.locator('#g-email') });
    await form.evaluate((f, v) => { const i = document.createElement('input'); i.type = 'hidden'; i.name = 'cf-turnstile-response'; i.value = v; f.append(i); }, DUMMY);
    await form.getByRole('button', { name: 'Play', exact: true }).click(); await out.getByTestId('game-action').click({ timeout: 20_000 });
    const won = sql(`select g.code || '|' || g.lead_id from pb.game_play g join pb.lead l on l.id = g.lead_id where l.email = 'pat.player@example.test'`), [code, id] = won.split('|');
    must(/^PB-/.test(code), 'no prize was drawn'); await out.getByTestId('play-reveal').getByText(code).first().waitFor({ timeout: 20_000 });
    await open('/admin/games'); must(await pg.locator('tr', { hasText: code }).locator(`a[href="/staff/leads/${id}"]`).count() === 1, 'the play does not lead to its lead');
    await pg.locator('input[name="code"]').fill(code); await pg.getByRole('button', { name: 'Mark as used' }).click(); await see('Marked as used.');
    must(sql(`select redeemed_at is not null from pb.game_play where code = '${code}'`) === 't', 'the code still counts as unused');
  });
  await step('an Admin keeps the result of an interview', async () => {
    await open('/admin/careers'); const id = sql(`select id from pb.interview where status = 'planned' order by starts_at limit 1`);
    await pg.locator(`#in-${id}`).fill('Calm and clear.'); await pg.locator(`#ir-${id}`).selectOption('yes'); await pg.getByRole('button', { name: 'Save the result' }).first().click();
    await see(/Earlier interviews/); must(sql(`select result || ':' || notes from pb.interview where id = '${id}'`) === 'yes:Calm and clear.', 'the result was not kept');
  });
  await step('an Admin plans a townhall, support and growth read it and cannot change it', async () => {
    await open('/staff/townhall'); await pg.getByText('Plan a townhall', { exact: true }).click();
    await pg.locator('#tt-new').fill('Spring townhall'); await pg.locator('#ta-new').fill(`${new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10)}T11:00`); await pg.locator('#tl-new').fill('https://meet.example.test/spring'); await pg.locator('#tg-new').fill('Where we stand\nYour questions');
    await pg.getByRole('button', { name: 'Plan it' }).click(); await pg.getByRole('heading', { name: 'Spring townhall' }).waitFor();
    must(sql(`select count(*) from pb.townhall where title = 'Spring townhall' and status = 'planned'`) === '1', 'it was not saved');
    for (const r of ['support', 'growth']) {
      role(r); await open('/staff/townhall'); const t = pg.locator('article', { has: pg.getByRole('heading', { name: 'Spring townhall' }) });
      must(await t.getByText('Your questions').isVisible() && await t.getByRole('link', { name: 'Join the call' }).getAttribute('href') === 'https://meet.example.test/spring', `${r} does not see the agenda and the link`);
      must(await pg.locator('#tt-new, [name="title"]').count() === 0, `${r} is offered the form`);
    }
  });
  role('super_admin'); await staff.close(); await guest.close();
  return faults;
}
