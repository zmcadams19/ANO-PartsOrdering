import test from 'node:test';
import assert from 'node:assert/strict';
import { orderList, reportDue, email } from '../src/report.js';
const line = o => ({ part_id: 'a', name: 'Rotor 4"', unit: 'each', category: 'Rotors', vendor: 'Central', number: '', who: 'Sam', job: '', note: '', at: 1, qty: 1, ...o });
test('same part from two people is added together', () => {
  const [o, ...rest] = orderList([line({ qty: 5 }), line({ qty: 7, who: 'Lee' })]);
  assert.equal(o.qty, 12); assert.deepEqual(o.who, ['Sam', 'Lee']); assert.equal(rest.length, 0);
});
test('typed-in items match on name and unit, and sort last', () => {
  const t = q => line({ part_id: null, vendor: '', category: '', ...q });
  const l = orderList([t({ name: 'Big  Widget' }), t({ name: 'big widget', qty: 2 }), t({ name: 'big widget', unit: 'box' }), line({})]);
  assert.deepEqual(l.map(o => o.qty), [1, 3, 1]);
});
test('due from 6 AM Central on Monday, summer and winter', () => {
  const due = s => reportDue(Date.parse(s));
  assert.equal(due('2026-12-28T11:00Z'), false); assert.equal(due('2026-12-28T12:00Z'), true);
  assert.equal(due('2027-07-05T11:00Z'), true); assert.equal(due('2027-07-06T12:00Z'), false);
});
test('typed text is escaped in the email', () => assert.match(email([line({ name: '<b>x' })], 1).html, /&lt;b&gt;x/));
