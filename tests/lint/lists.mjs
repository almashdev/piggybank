// The tools above a list (REQ-112), at 375 and 1440: find, filter, show the rest, and an order that is there on the next visit.
// The list is the email catalogue of Admin, Emails: always more than 60 rows.
export async function lists({ browser, base, cookies }) {
  const faults = [];
  for (const width of [375, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await ctx.addCookies(cookies.map(([name, value]) => ({ name, value, url: base })));
    const pg = await ctx.newPage(), list = pg.locator('[data-list="code-goes-to-kind-sent-when"]'), rows = list.locator('tbody > tr:visible'), t = (id) => list.getByTestId(id);
    const must = (ok, what) => { if (!ok) throw new Error(what); };
    try {
      await pg.goto(`${base}/admin/emails`, { waitUntil: 'networkidle' });
      must(await rows.count() === 50, `50 rows first, not ${await rows.count()}`);
      await t('list-more').click(); const all = await rows.count(); must(all > 60, 'the rest did not come');
      await t('list-find').fill('deletion asked'); must(await rows.count() === 1, `one row was expected, not ${await rows.count()}`);
      must((await t('list-count').innerText()).startsWith(`1 of ${all}`), 'the count is wrong'); await t('list-clear').click();
      const kind = list.getByRole('combobox', { name: 'Kind' }); await kind.selectOption('Marketing'); const some = await rows.count(); must(some > 0 && some < all, 'the filter kept every row');
      await pg.reload({ waitUntil: 'networkidle' }); must(await rows.count() === some, 'the filter was not kept on this device'); await t('list-clear').click();
      const sort = width === 375 ? 'az' : 'usual', saved = pg.waitForResponse((r) => r.url().endsWith('/api/list-sort'));
      await t('list-sort').selectOption(sort); must((await saved).status() === 204, 'the order was not saved'); const first = await rows.first().innerText();
      await pg.reload({ waitUntil: 'networkidle' }); must(await t('list-sort').inputValue() === sort && await rows.first().innerText() === first, 'the order was not there on the next visit');
      must(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page scrolls sideways');
    } catch (e) { faults.push(`at ${width}: ${String(e.message).split('\n')[0]}`); }
    await ctx.close();
  }
  return faults;
}
