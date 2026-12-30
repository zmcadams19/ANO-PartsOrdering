// Reads a parts list from Excel or CSV for the office page: finds the heading row, guesses which column is which
// and turns the rows into parts. Office page only; the crew's form never loads this.
export const FIELDS = [['name', 'Part name'], ['number', 'Part number'], ['category', 'Category'], ['unit', 'Unit'], ['vendor', 'Vendor'], ['active', 'Active / status (inactive left out)']];
export const MAX = 10000;
const norm = h => String(h ?? '').toLowerCase().replace(/#/g, 'number').replace(/[^a-z0-9]/g, '');
// Heading patterns for each field, best first. A column is used for one field only.
const GUESS = {
  number: [/^(part|item|product|catalog|material|model|vendorpart|vendoritem)(number|no|num|code|sku)$/, /^(sku|partno|itemcode|catalog)$/, /(part|item|product).*(number|code|sku)/],
  vendor: [/^(preferred|primary|default)?(vendor|supplier)(name)?$/, /vendor|supplier/],
  category: [/^(item|part|product)?(category|group|class)(name)?$/, /categor/, /^(item|part|product)?type(name)?$/],
  unit: [/^(purchase|allocation|inventory|stock)?(unit|uom)(type|name|ofmeasure)?$/, /unitofmeasure|unittype|uom/],
  name: [/^(part|item|product|material|catalogitem)(name|description|desc)$/, /^(name|description|desc|part|item|product|material|parts|items|materials)$/, /name|desc/],
  active: [/^(is|item)?active$/, /^(item)?status$/],
};
export function guess(headers) {
  const n = headers.map(norm), used = new Set(), map = {};
  for (const k of Object.keys(GUESS)) for (const re of GUESS[k]) {
    const i = n.findIndex((h, j) => h && !used.has(j) && re.test(h) && !/cost|price|qty|quantity|onhand/.test(h));
    if (i >= 0) { map[k] = i; used.add(i); break; }
  }
  return map;
}
function table(XLSX, ws, name) {
  let R = 0, C = 0;
  for (const k of Object.keys(ws)) if (k[0] !== '!') {
    const at = XLSX.utils.decode_cell(k), c = ws[k]; R = Math.max(R, at.r); C = Math.max(C, at.c);
    if (c.t === 'n' && (!c.z || c.z === 'General')) c.w = String(c.v);   // long part numbers, not 1.2E+11
  }
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: R, c: C } });   // some exports state their size wrong
  const all = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, blankrows: false }).map(r => r.map(v => String(v).trim()));
  let head = 0, best = 0;   // a title may sit above the headings
  all.slice(0, 15).forEach((r, i) => { const n = Object.keys(guess(r)).length; if (n > best) { best = n; head = i; } });
  return { name, headers: (all[head] || []).map((h, i) => h || `Column ${i + 1}`), rows: all.slice(head + 1).filter(r => r.some(Boolean)) };
}
// Sheets with the same headings as the first are added on. Returns the names of any sheets left out.
export function readBook(XLSX, data) {
  const wb = XLSX.read(data, { type: 'array', raw: true, cellNF: true });
  const sheets = wb.SheetNames.map(n => table(XLSX, wb.Sheets[n], n)).filter(s => s.rows.length);
  if (!sheets.length) throw new Error('No rows were found in that file.');
  const first = sheets.find(s => guess(s.headers).name !== undefined) || sheets[0], key = s => s.headers.map(norm).join('|');
  const use = sheets.filter(s => key(s) === key(first));
  return { headers: first.headers, map: guess(first.headers), rows: use.flatMap(s => s.rows.map(r => ({ r, sheet: use.length > 1 ? s.name : '' }))), left: sheets.filter(s => !use.includes(s)).map(s => s.name) };
}
const OFF = new Set(['false', 'no', 'n', 'f', '0', 'inactive', 'notactive', 'disabled', 'discontinued', 'obsolete']);
export function toParts(rows, map) {
  const parts = [], seen = new Set(), skipped = { blank: 0, inactive: 0, repeat: 0 };
  for (const { r, sheet } of rows) {
    const v = (k, max) => map[k] === undefined || map[k] < 0 ? '' : String(r[map[k]] ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
    const p = { name: v('name', 120), number: v('number', 60), category: v('category', 60) || sheet.slice(0, 60) || 'Other', unit: v('unit', 20) || 'each', vendor: v('vendor', 80) };
    if (!p.name) { skipped.blank++; continue; }
    if (OFF.has(norm(v('active', 40)))) { skipped.inactive++; continue; }
    const k = (p.name + '|' + p.number).toLowerCase();
    if (seen.has(k)) { skipped.repeat++; continue; }
    seen.add(k); parts.push(p);
  }
  // Keep each category together, in the order the file first uses it
  const order = [...new Set(parts.map(p => p.category))];
  return { parts: order.flatMap(c => parts.filter(p => p.category === c)), skipped };
}
