import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { readBook, toParts, guess } from '../public/import.js';
const m = { exports: {} };
new Function('module', 'exports', 'require', readFileSync(new URL('../public/vendor/xlsx.full.min.js', import.meta.url), 'utf8'))(m, m.exports, createRequire(import.meta.url));
const XLSX = m.exports.read ? m.exports : globalThis.XLSX;
const book = sheets => { const wb = XLSX.utils.book_new(); for (const [n, a] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a), n); return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }); };
test('title row, odd column order, inactive, blank and repeated rows', () => {
  const b = readBook(XLSX, book({ S: [['Inventory 2027'], [], ['Vendor', 'Item Code', 'Item Name', 'Unit Cost', 'UOM', 'Category', 'Active'],
    ['Central', 123456789012, 'Rotor 4"', 9.5, 'Each', 'Rotors', 'Yes'], ['Central', 'X', 'Old one', 1, 'Each', 'Rotors', 'No'], ['Central', 123456789012, 'Rotor 4"', 9.5, 'Each', 'Rotors', 'Yes'], ['Central', 'Y', '', 1, '', '', '']] }));
  const { parts, skipped } = toParts(b.rows, b.map);
  assert.deepEqual(parts, [{ name: 'Rotor 4"', number: '123456789012', category: 'Rotors', unit: 'Each', vendor: 'Central' }]);
  assert.deepEqual(skipped, { blank: 1, inactive: 1, repeat: 1 });
});
test('one sheet per category uses the sheet name; other sheets are reported', () => {
  const b = readBook(XLSX, book({ Valves: [['Part', 'Part #'], ['Valve 1"', 'V1']], Pipe: [['Part', 'Part #'], ['Poly 1"', 'P1']], Notes: [['x', 'y'], ['a', 'b']] }));
  assert.deepEqual(toParts(b.rows, b.map).parts.map(p => p.category), ['Valves', 'Pipe']); assert.deepEqual(b.left, ['Notes']);
});
test('CSV keeps part numbers that look like dates or have leading zeros', () => {
  const b = readBook(XLSX, new TextEncoder().encode('Description,Part Number\nNozzle,5-10\nCap,00420\n'));
  assert.deepEqual(toParts(b.rows, b.map).parts.map(p => p.number), ['5-10', '00420']);
});
test('cost and quantity columns are never taken for a field', () => assert.deepEqual(guess(['Unit Cost', 'Item Qty', 'Item']), { name: 2 }));
test('"#" headings are part numbers', () => { for (const h of ['Item #', 'Part #', 'Part No.', 'SKU']) assert.equal(guess(['Item', h]).number, 1, h); });
