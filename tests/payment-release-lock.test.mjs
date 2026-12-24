import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

test('admin payout views have no payout execution controls or fake successes', () => {
  const finance = read('src/views/Module09Financials.jsx');
  const workers = read('src/views/Module04Workers.jsx');
  assert.doesNotMatch(finance, /settleBatchPayout\(|Batch Payout Processed Successfully/);
  assert.doesNotMatch(workers, /settleBatchPayout\(|handleSettlePayout\(|successfully settled/);
  assert.match(finance, /Bank payouts are disabled/);
  assert.match(workers, /Bank payouts disabled/);
});

test('legacy admin payout API helper rejects instead of sending a request', () => {
  const api = read('src/api/adminApi.js');
  assert.match(api, /export const settleBatchPayout = async \(\) => \{\s*throw new Error\('Bank payouts are disabled/);
  assert.doesNotMatch(api, /request\('\/ops\/payouts\/batch-settle'/);
});
