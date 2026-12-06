// How PiggyBank renders the @almash/ledger templates (@almash/kit/ledger). One place, used by the migration writer and by the
// test that keeps the migration equal to the package. Time zone is Toronto, never UTC: an evening event must land on its own day.
export const LEDGER_PARAMS = {
  TZ: 'America/Toronto', STAFF_TABLE: 'pb.staff', PARTY_TABLE: 'pb.referral_partner', PAYABLE_CODE: '2000', PAYABLE_NAME: 'Referral commissions payable',
  CURRENCY_SQL: "coalesce(nullif(app._setting_text('ledger_currency'), ''), 'CAD')", TO_BASE_SQL: 'p_cents', ACCOUNTING_URL: '/admin/accounting',
};
export const BEGIN = '-- >>> @almash/ledger (rendered, do not edit by hand)';
export const END = '-- <<< @almash/ledger';
export async function ledgerSql() {
  const { render, LEDGER_VERSION } = await import('../node_modules/@almash/kit/bin/ledger-render.mjs');
  const opt = { only: ['tables', 'functions', 'hooks'] };
  return { version: LEDGER_VERSION, sql: `${render('core', LEDGER_PARAMS, opt)}\n${render('chart-ca', LEDGER_PARAMS, { only: ['tables'] })}` };
}
