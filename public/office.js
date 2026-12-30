// The office page: this week's order list, past lists, the parts list and settings. Needs the office PIN.
import { FIELDS, readBook, toParts } from './import.js';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const TABS = { list: 'This week', reports: 'Past lists', parts: 'Parts list', settings: 'Settings' };
let tab = 'list', parts = [], book = null, pfind = '', setup = false;
const say = (t, bad) => { $('msg').textContent = t; $('msg').className = bad ? 'err' : 'muted'; };
const date = ms => new Date(ms).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

async function call(path, body, method = body ? 'POST' : 'GET') {
  const r = await fetch('api/' + path, { method, headers: { authorization: 'Bearer ' + (localStorage.office || ''), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) })
    .catch(() => { throw new Error('No connection. Try again when you are online.'); });
  if (r.status === 401 && path !== 'signin') { door(); throw new Error('Enter the office PIN.'); }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Something went wrong.');
  return path.endsWith('.xlsx') ? r : r.json();
}
async function download(path) {
  const r = await call(path), name = r.headers.get('content-disposition').match(/"(.+)"/)[1], a = document.createElement('a');
  a.href = URL.createObjectURL(await r.blob()); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
function door() {
  $('tabs').hidden = true;
  $('app').innerHTML = setup ? `<form class="card" id="f" data-go="setup"><h2 style="margin:0">Set up the office page</h2><label>Send the Monday Excel file to<input name="email" type="email" required autocomplete="email"></label><label>Pick an office PIN (4 to 10 digits)<input name="pin" type="password" inputmode="numeric" required autocomplete="new-password"></label><button class="btn">Finish setup</button></form>`
    : `<form class="card" id="f" data-go="signin"><label>Office PIN<input name="pin" type="password" inputmode="numeric" required autocomplete="current-password"></label><button class="btn">Open</button></form>`;
}
const views = {
  async list() {
    const { order, lines } = await call('list');
    return `<h2>To order so far</h2><p class="muted">This goes out by email on Monday at 6 AM. Then a new list starts.</p>` + (!order.length ? '<p class="empty">Nothing requested since the last list.</p>' :
      `<div class="acts"><button class="btn" data-dl="list.xlsx">Download Excel</button></div><div class="rows">${order.map(o => `<div class="row"><div class="num">${o.qty}<small>${esc(o.unit)}</small></div><div class="g"><b>${esc(o.name)}</b><small>${esc([o.vendor || 'Not on the parts list', o.who.join(', '), ...o.notes].join(' · '))}</small></div></div>`).join('')}</div>
      <h2>Every request</h2><div class="rows">${[...lines].reverse().map(l => `<div class="row"><div class="g">${l.qty} ${esc(l.unit)} · ${esc(l.name)}<small>${esc([l.who, date(l.at), l.job, l.note].filter(Boolean).join(' · '))}</small></div><button class="lnk red" data-rm="${l.id}" aria-label="Remove ${esc(l.name)} from ${esc(l.who)}">Remove</button></div>`).join('')}</div>`);
  },
  async reports() {
    const r = await call('reports');
    return `<h2>Past Monday lists</h2>` + (!r.length ? '<p class="empty">The first list will be here on Monday.</p>' : `<div class="rows">${r.map(x => `<div class="row"><div class="g"><b>${date(x.at)}</b><small>${x.n ? `${x.n} request line${x.n === 1 ? '' : 's'}` : 'Nothing requested'} · ${x.emailed ? 'Emailed' : 'Not emailed'}</small>${x.error ? `<small class="err">${esc(x.error)}</small>` : ''}</div>${x.n ? `<button class="lnk" data-dl="reports/${x.id}.xlsx">Excel</button>` : ''}<button class="lnk" data-mail="${x.id}">${x.emailed ? 'Email again' : 'Email now'}</button></div>`).join('')}</div>`);
  },
  async parts() {
    parts = await call('parts');
    return `<h2>Parts list</h2><p class="muted">This is what the crew picks from. Hidden parts stay here but are not on the form.</p><div class="acts"><button class="btn" data-edit="">Add a part</button><button class="btn ghost" data-file>Upload Excel file</button><input id="file" type="file" accept=".xlsx,.xls,.csv" hidden></div><div id="ed"></div><label style="margin-bottom:12px">Find a part<input id="pfind" type="search" value="${esc(pfind)}"></label><div id="plist"></div>`;
  },
  async settings() {
    const s = await call('settings');
    return `<h2>Settings</h2>${s.emailReady ? '' : '<p class="note">Email sending is not set up yet. Until it is, download the Excel file from Past lists on Monday.</p>'}<form class="card" id="f" data-go="settings"><label>Send the Monday Excel file to (separate with commas)<input name="emails" required value="${esc(s.emails.join(', '))}"></label><label>New office PIN, 4 to 10 digits (leave blank to keep it)<input name="pin" type="password" inputmode="numeric" autocomplete="new-password"></label><button class="btn">Save</button></form><div class="acts"><button class="btn ghost" data-test>Send a test email</button><button class="lnk" data-out>Lock this page</button></div><h2>Claude list key</h2><p class="muted">Lets a scheduled Claude task read the order list. It can't change anything or open this page. Making a new key turns off the old one.</p><div id="key"></div><div class="acts"><button class="btn ghost" data-key>Make a new key</button></div>`;
  },
};
function partList() {
  const w = pfind.toLowerCase().split(/\s+/).filter(Boolean);
  const l = parts.filter(p => w.every(x => `${p.name} ${p.number} ${p.category} ${p.vendor}`.toLowerCase().includes(x))).sort((a, b) => b.active - a.active);
  $('plist').innerHTML = !l.length ? '<p class="empty">No parts match.</p>' : `<p class="muted">${l.length} part${l.length === 1 ? '' : 's'}${l.length > 200 ? '. Showing the first 200; type above to find others' : ''}</p><div class="rows">${l.slice(0, 200).map(p => `<div class="row"><div class="g">${esc(p.name)}${p.active ? '' : ' <b>(hidden)</b>'}<small>${esc([p.category, p.unit, p.vendor, p.number].filter(Boolean).join(' · '))}</small></div><button class="lnk" data-edit="${esc(p.id)}" aria-label="Edit ${esc(p.name)}">Edit</button></div>`).join('')}</div>`;
}
let xl;
const excelTool = () => xl ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/xlsx.full.min.js'; s.onload = () => ok(window.XLSX); s.onerror = () => { xl = null; no(new Error('The Excel reader could not load. Try again.')); }; document.head.append(s); });
// Shows what will be loaded, before anything changes.
function preview() {
  const { parts: ps, skipped: k } = toParts(book.rows, book.map);
  const skip = [[k.blank, 'with no part name'], [k.inactive, 'inactive'], [k.repeat, 'repeated']].filter(x => x[0]).map(x => `${x[0]} ${x[1]}`).join(', ');
  $('ed').innerHTML = `<div class="card" style="max-width:none;margin-bottom:16px"><h2 style="margin:0">Check the parts before loading</h2><p class="muted">Match each item to a column in your file.</p><div class="two">${FIELDS.map(([f, l]) => `<label>${l}<select data-map="${f}"><option value="-1">Not in the file</option>${book.headers.map((h, i) => `<option value="${i}" ${book.map[f] === i ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></label>`).join('')}</div>
    <p><b>${ps.length} part${ps.length === 1 ? '' : 's'} will be loaded.</b>${skip ? ` Rows left out: ${skip}.` : ''}${book.left.length ? ` Sheets left out: ${esc(book.left.join(', '))}.` : ''}</p>
    ${ps.length > 10000 ? '<p class="err">That is more than 10,000 parts, the most this app can load.</p>' : ''}
    <div class="rows">${ps.slice(0, 5).map(p => `<div class="row"><div class="g">${esc(p.name)}<small>${esc([p.category, p.unit, p.vendor, p.number].filter(Boolean).join(' · '))}</small></div></div>`).join('')}</div>
    <p class="muted">This replaces the crew's parts list. Parts that are not in the file are hidden, and you can show them again with Edit.</p>
    <div class="acts"><button class="btn" data-load ${ps.length && ps.length <= 10000 ? '' : 'disabled'}>Replace the parts list</button><button class="btn ghost" data-cancel>Cancel</button></div></div>`;
}
document.addEventListener('input', e => { if (e.target.id === 'pfind') { pfind = e.target.value; partList(); } });
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.map) { book.map[t.dataset.map] = +t.value; preview(); }
  if (t.id === 'file' && t.files[0]) {
    say('Reading the file…');
    try { const f = t.files[0], X = await excelTool(); book = readBook(X, new Uint8Array(await f.arrayBuffer())); preview(); say(''); } catch (x) { say(x.message || 'That file could not be read.', true); }
    t.value = '';
  }
});
async function show(t = tab) {
  tab = t;
  try {
    const html = await views[t](); if (tab !== t) return;
    $('tabs').hidden = false; $('tabs').innerHTML = Object.entries(TABS).map(([k, v]) => `<button class="chip" data-tab="${k}" ${k === t ? 'aria-current="page"' : ''}>${v}</button>`).join('');
    $('app').innerHTML = html; if (t === 'parts') partList();
  } catch (e) { say(e.message, true); }
}
function editor(id) {
  const p = parts.find(x => x.id === id) || { category: '', name: '', unit: 'each', vendor: 'Central Pro Supply', number: '', active: 1 }, opts = k => [...new Set(parts.map(x => x[k]).filter(Boolean))].map(v => `<option value="${esc(v)}">`).join('');
  const inp = (l, k, req) => `<label>${l}<input name="${k}" value="${esc(p[k])}" ${req ? 'required' : ''} list="l-${k}"><datalist id="l-${k}">${k === 'name' || k === 'number' ? '' : opts(k)}</datalist></label>`;
  $('ed').innerHTML = `<form class="card" id="f" data-go="parts" data-id="${esc(id)}" style="margin-bottom:16px">${inp('Part', 'name', 1)}${inp('Category', 'category', 1)}${inp('Unit', 'unit', 1)}${inp('Vendor', 'vendor')}${inp('Part number', 'number')}${id ? `<label>On the crew form<select name="active"><option value="1">Show</option><option value="0" ${p.active ? '' : 'selected'}>Hide</option></select></label>` : ''}<button class="btn">Save part</button></form>`;
  $('ed').scrollIntoView({ block: 'center' }); $('ed').querySelector('input').focus();
}
document.addEventListener('click', async e => {
  const b = e.target.closest('button'), d = b?.dataset; if (!d) return;
  try {
    if (d.tab) { say(''); await show(d.tab); }
    else if (d.dl) await download(d.dl);
    else if ('file' in d) $('file').click();
    else if ('cancel' in d) { book = null; $('ed').innerHTML = ''; }
    else if ('load' in d) { b.disabled = true; say('Loading…'); try { const r = await call('parts/import', { parts: toParts(book.rows, book.map).parts }); book = null; pfind = ''; await show(); say(`Parts list replaced: ${r.added} new, ${r.updated} already on the list, ${r.hidden} hidden.`); } finally { b.disabled = false; } }
    else if ('edit' in d) editor(d.edit);
    else if (d.rm) { if (confirm('Remove this line from the list?')) { await call('lines/' + d.rm, null, 'DELETE'); await show(); } }
    else if (d.mail) { b.disabled = true; say('Sending…'); try { await call(`reports/${d.mail}/email`, {}); say('Email sent.'); } finally { await show(); } }
    else if ('test' in d) { say('Sending…'); await call('test-email', {}); say('Test email sent. Check your inbox.'); }
    else if ('key' in d) {
      if (!confirm('Make a new key? Any old key stops working.')) return;
      const r = await call('list-key', {});
      $('key').innerHTML = `<label>Copy this now. It is shown only once.<input id="kv" readonly value="${esc(r.key)}"></label>`; $('kv').select();
    }
    else if ('out' in d) { localStorage.removeItem('office'); say(''); door(); }
  } catch (x) { say(x.message, true); }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, go = f.dataset.go, v = Object.fromEntries(new FormData(f));
  try {
    if (go === 'settings') v.emails = v.emails.split(/[,;\s]+/);
    if (go === 'parts') { v.id = f.dataset.id; v.active = v.active !== '0'; }
    const r = await call(go, v);
    if (r.token) localStorage.office = r.token;
    if (go === 'setup') setup = false;
    say(go === 'setup' || go === 'signin' ? '' : 'Saved.'); await show();
  } catch (x) { say(x.message, true); }
});
try { const s = await call('office'); setup = s.setup; if (s.signedIn) await show(); else door(); } catch (e) { $('app').innerHTML = ''; say(e.message, true); }
