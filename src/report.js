// Turns the crew's request lines into the order list, the Excel file and the email.
import { workbook } from './xlsx.js';
const TZ = 'America/Chicago';
export const localParts = ms => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', hourCycle: 'h23' }).formatToParts(ms).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, weekday: p.weekday, hour: +p.hour };
};
export const reportDue = ms => { const p = localParts(ms); return p.weekday === 'Mon' && p.hour >= 6; };
const day = ms => new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'numeric', day: 'numeric', year: 'numeric' }).format(ms);

// Same part (or the same typed-in item and unit) asked for by several people becomes one row.
export function orderList(lines) {
  const by = new Map();
  for (const l of lines) {
    const k = l.part_id || 'other:' + l.name.toLowerCase().replace(/\s+/g, ' ') + '|' + l.unit.toLowerCase();
    let o = by.get(k);
    if (!o) by.set(k, o = { part_id: l.part_id, name: l.name, category: l.category, vendor: l.vendor, number: l.number, unit: l.unit, qty: 0, who: [], notes: [] });
    o.qty += l.qty;
    if (!o.who.includes(l.who)) o.who.push(l.who);
    const note = [l.job, l.note].filter(Boolean).join(': ');
    if (note && !o.notes.includes(note)) o.notes.push(note);
  }
  const s = (a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b);   // blanks last
  return [...by.values()].sort((a, b) => s(a.vendor, b.vendor) || s(a.category, b.category) || a.name.localeCompare(b.name, 'en', { numeric: true }));
}
export function excel(lines, at) {
  const list = orderList(lines);
  return workbook([
    { name: 'Order list', title: 'Irrigation materials to order', sub: `${day(at)} · ${list.length} item${list.length === 1 ? '' : 's'}`,
      cols: [{ h: 'Vendor', w: 24 }, { h: 'Category', w: 20 }, { h: 'Part', w: 38, bold: true }, { h: 'Part number', w: 16 }, { h: 'Quantity', w: 11, bold: true }, { h: 'Unit', w: 9 }, { h: 'Requested by', w: 24 }, { h: 'Notes', w: 36 }],
      rows: list.map(o => [o.vendor || 'Pick a vendor', o.category || 'Not on parts list', o.name, o.number, o.qty, o.unit, o.who.join(', '), o.notes.join('; ')]) },
    { name: 'Every request', title: 'Every request', sub: 'What each person sent, in order',
      cols: [{ h: 'Date', w: 12 }, { h: 'Name', w: 22 }, { h: 'Part', w: 38 }, { h: 'Quantity', w: 11, bold: true }, { h: 'Unit', w: 9 }, { h: 'Truck or job', w: 26 }, { h: 'Notes', w: 40 }],
      rows: [...lines].sort((a, b) => a.at - b.at).map(l => [day(l.at), l.who, l.name, l.qty, l.unit, l.job, l.note]) },
  ]);
}
const h = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function email(lines, at) {
  const list = orderList(lines), n = list.length;
  if (!n) return { subject: `Irrigation order list ${day(at)}: nothing requested`, text: 'No materials were requested since the last list.', html: '<p>No materials were requested since the last list.</p>' };
  return {
    subject: `Irrigation order list ${day(at)}: ${n} item${n === 1 ? '' : 's'}`,
    text: `Materials to order (the Excel file is attached):\n\n${list.map(o => `${o.qty} ${o.unit}  ${o.name}`).join('\n')}`,
    html: `<p>Materials to order. The Excel file is attached.</p><table cellpadding="6" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px"><tr style="background:#00703c;color:#fff;text-align:left"><th>Quantity</th><th>Part</th><th>Vendor</th></tr>${list.map(o => `<tr style="border-bottom:1px solid #d6e0d8"><td><b>${o.qty}</b> ${h(o.unit)}</td><td>${h(o.name)}</td><td>${h(o.vendor || 'Pick a vendor')}</td></tr>`).join('')}</table>`,
  };
}
