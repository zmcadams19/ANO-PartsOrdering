import test from 'node:test';
import assert from 'node:assert/strict';
import { index, match } from '../public/match.js';
const idx = index([['Poly coupling 1"', 'A-10'], ['Poly coupling 1-1/4"', ''], ['PVC coupling 1"', ''], ['Rotor 4"', '5004-PC'], ['Spray body 4"', '']].map(([name, number], id) => ({ id, name, number, category: 'Parts' })));
const names = q => match(idx, q).map(p => p.name);
test('words in any order, unfinished words, sizes with or without a dash', () => {
  assert.deepEqual(names('1 1/4 coup'), ['Poly coupling 1-1/4"']); assert.deepEqual(names('coup poly 1-1/4'), ['Poly coupling 1-1/4"']);
  assert.equal(names('poly coup 1')[0], 'Poly coupling 1"');
});
test('part numbers with or without the dash', () => { assert.deepEqual(names('5004pc'), ['Rotor 4"']); assert.deepEqual(names('5004-p'), ['Rotor 4"']); });
test('nothing typed or no match', () => { assert.deepEqual(names(' "'), []); assert.deepEqual(names('zzz'), []); });
test('stays quick with 5,000 parts', () => {
  const big = index(Array.from({ length: 5000 }, (_, i) => ({ id: i, name: `Fitting ${i} elbow 1"`, category: 'Fittings', number: 'X' + i }))), t = performance.now();
  assert.equal(match(big, 'elb 4').length, 10); assert.ok(performance.now() - t < 300);
});
