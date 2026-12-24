import { test } from 'node:test';
import assert from 'node:assert/strict';
import { salesByMonth } from './sales.ts';
test('sales are summed by Toronto month and token, newest first', () => {
  const r = salesByMonth([{ issued_at: '2026-12-01T03:00:00Z', total: '10', token: 'USDT' }, { issued_at: '2026-12-05T12:00:00Z', total: '5.5', token: 'USDT' }, { issued_at: '2026-12-06T12:00:00Z', total: '1', token: 'USDC' }]);
  assert.deepEqual(r.map((m) => [m.month, m.orders, m.totals]), [['2026-12', 2, '5.50 USDT, 1.00 USDC'], ['2026-11', 1, '10.00 USDT']]);
});
