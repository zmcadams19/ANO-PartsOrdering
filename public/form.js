// The crew's form. No sign-in. Works with no signal: the parts list and the half-filled form stay on the
// device, and a finished request waits here until it can be sent.
import { index, match } from './match.js';
const MINE = 'My request';
const $ = id => document.getElementById(id);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const blank = () => ({ qty: {}, other: [], job: '', note: '' });
let data = load('form', null), draft = load('draft', null) || blank(), names = load('names', []), who = load('who', ''), cat = MINE, hits = [], at = 0, idx = index(data?.parts || []), sending = false;

const keep = () => { save('draft', draft); save('who', who); };
const queue = () => load('queue', []);
const chosen = () => Object.values(draft.qty).filter(q => q > 0).length + draft.other.filter(o => o.name.trim() && o.qty > 0).length;

function bar() {
  const n = chosen();
  $('count').textContent = n ? `${n} item${n === 1 ? '' : 's'} on this request` : 'Nothing picked yet';
  $('send').disabled = !n || sending;
}
function waiting() {
  const q = queue(), el = $('wait'); if (!el) return;
  const bad = q.filter(r => r.error), n = q.length - bad.length;
  el.hidden = !q.length;
  el.innerHTML = (n ? `<p>${n} request${n === 1 ? ' is' : 's are'} waiting for signal. Open this page when you have signal and it will send.</p>` : '')
    + bad.map(r => `<p class="err">A request could not be sent: ${esc(r.error)} <button class="lnk" data-fix="${esc(r.id)}">Fix it</button></p>`).join('');
}
function partRows() {
  const list = data.parts.filter(p => cat === MINE ? draft.qty[p.id] > 0 : p.category === cat);
  let last = '';
  const shown = list.slice(0, 200), more = list.length - shown.length;   // a huge category would be slow to draw
  $('parts').innerHTML = shown.map(p => {
    const q = draft.qty[p.id] || '', on = data.onList[p.id];
    const head = p.category !== last ? `${last ? '</div>' : ''}<h2>${esc(last = p.category)}</h2><div class="rows">` : '';
    return `${head}<div class="row${q ? ' on' : ''}" data-id="${esc(p.id)}"><div class="g">${esc(p.name)}<small>${esc(p.unit)}${on ? ` · ${on} already on this week's list` : ''}</small></div>
      <div class="qty"><button type="button" data-d="-1" aria-label="One less ${esc(p.name)}">−</button><input inputmode="numeric" maxlength="4" value="${q}" placeholder="0" aria-label="Quantity of ${esc(p.name)}"><button type="button" data-d="1" aria-label="One more ${esc(p.name)}">+</button></div></div>`;
  }).join('') + (list.length ? `</div>${more ? `<p class="muted">${more} more in this category. Type above to find them.</p>` : ''}` : '<p class="empty">Nothing picked yet. Type a part above, or tap a category to browse.</p>');
}
function chips() {
  $('chips').innerHTML = [MINE, ...new Set(data.parts.map(p => p.category))].map(c => `<button type="button" class="chip" aria-pressed="${c === cat}" data-c="${esc(c)}">${esc(c)}</button>`).join('');
}
// The list that drops down while typing. The last choice adds what was typed as an item not on the list.
function suggest() {
  const typed = $('find').value.trim(), el = $('sug');
  hits = typed ? match(idx, typed) : []; at = 0;
  el.hidden = !typed; $('find').setAttribute('aria-expanded', String(!!typed));
  el.innerHTML = !typed ? '' : hits.map((p, i) => `<div role="option" id="s${i}" data-s="${i}"><b>${esc(p.name)}</b><small>${esc([p.category, p.number, p.unit].filter(Boolean).join(' · '))}${draft.qty[p.id] ? ` · ${draft.qty[p.id]} on your request` : ''}</small></div>`).join('')
    + `<div role="option" id="s${hits.length}" data-s="${hits.length}"><span>Add “${esc(typed)}” as an item not on the list</span></div>`;
  mark();
}
function mark() {
  [...$('sug').children].forEach((o, i) => o.setAttribute('aria-selected', String(i === at)));
  if ($('sug').hidden) $('find').removeAttribute('aria-activedescendant'); else { $('find').setAttribute('aria-activedescendant', 's' + at); $('s' + at)?.scrollIntoView({ block: 'nearest' }); }
}
function pick(i) {
  const p = hits[i], typed = $('find').value.trim(); let box;
  $('find').value = ''; suggest(); cat = MINE;
  if (p) draft.qty[p.id] ||= 1; else draft.other.push({ name: typed.slice(0, 120), qty: 1, unit: '' });
  keep(); chips(); partRows(); others(); bar();
  if (p) box = [...document.querySelectorAll('.row')].find(r => r.dataset.id === p.id)?.querySelector('input');
  else box = $('others').lastElementChild.querySelector('[data-k=qty]');
  box?.focus(); box?.select();   // ready to type the quantity
}
function others() {
  $('others').innerHTML = draft.other.map((o, i) => `<div class="other" data-i="${i}"><label>Item<input data-k="name" maxlength="120" value="${esc(o.name)}"></label><label>Quantity<input data-k="qty" inputmode="numeric" maxlength="4" value="${o.qty || ''}"></label><label>Unit<input data-k="unit" maxlength="20" placeholder="each" value="${esc(o.unit)}"></label><button type="button" class="lnk red" data-x="${i}">Remove</button></div>`).join('');
  $('others').hidden = !draft.other.length;
}
function show() {
  if (!data) { $('app').innerHTML = '<p class="empty">The parts list could not be loaded. Connect to the internet and open this page again.</p>'; return; }
  $('app').innerHTML = `<div id="wait" class="note" hidden></div>
    <div class="two"><label>Your name<input id="who" list="names" maxlength="60" autocomplete="off" value="${esc(who)}"><datalist id="names">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
    <label>Truck or job (optional)<input id="job" maxlength="120" value="${esc(draft.job)}"></label></div>
    <p id="err" class="err" role="alert"></p>
    <div class="tools"><div class="ac"><input id="find" type="text" role="combobox" aria-expanded="false" aria-controls="sug" aria-autocomplete="list" placeholder="Start typing a part or part number" aria-label="Find a part" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"><div id="sug" role="listbox" aria-label="Matching parts" hidden></div></div><div class="chips" id="chips"></div></div>
    <div id="parts"></div>
    <h2>Not on the list</h2><div class="rows" id="others"></div><div class="acts"><button type="button" class="btn ghost" id="add">Add another item</button></div>
    <label>Notes (optional)<input id="note" maxlength="500" value="${esc(draft.note)}"></label>`;
  chips(); partRows(); others(); waiting(); bar(); $('bar').hidden = false;
}
const setQty = (row, q) => {
  q = Math.max(0, Math.min(9999, q || 0));
  if (q) draft.qty[row.dataset.id] = q; else delete draft.qty[row.dataset.id];
  row.classList.toggle('on', q > 0); keep(); bar(); return q;
};
const num = v => parseInt(v.replace(/\D/g, ''), 10) || 0;

$('app').addEventListener('click', e => {
  const o = e.target.closest('[data-s]'); if (o) return pick(+o.dataset.s);
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.d) { const row = t.closest('.row'), i = row.querySelector('input'); i.value = setQty(row, num(i.value) + +t.dataset.d) || ''; }
  else if (t.dataset.c) { cat = t.dataset.c; chips(); partRows(); }
  else if (t.dataset.x) { draft.other.splice(+t.dataset.x, 1); keep(); others(); bar(); }
  else if (t.id === 'add') { draft.other.push({ name: '', qty: 1, unit: '' }); keep(); others(); bar(); $('others').lastElementChild.querySelector('input').focus(); }
  else if (t.id === 'again') show();
  else if (t.dataset.fix) {   // put a refused request back on the form
    if (chosen() && !confirm('This replaces what is on the form now. Go on?')) return;
    const r = queue().find(x => x.id === t.dataset.fix); if (!r) return;
    draft = blank(); who = r.who; draft.job = r.job; draft.note = r.note;
    for (const l of r.lines) if (!l.partId) draft.other.push({ name: l.name, qty: l.qty, unit: l.unit }); else if (data.parts.some(p => p.id === l.partId)) draft.qty[l.partId] = l.qty; else draft.other.push({ name: l.label || '', qty: l.qty, unit: '' });
    save('queue', queue().filter(x => x.id !== r.id)); keep(); show();
  }
});
$('app').addEventListener('input', e => {
  const t = e.target; $('err').textContent = '';
  if (t.id === 'find') { suggest(); return; }
  if (t.id === 'who') who = t.value; else if (t.id === 'job') draft.job = t.value; else if (t.id === 'note') draft.note = t.value;
  else if (t.dataset.k) { draft.other[t.closest('.other').dataset.i][t.dataset.k] = t.dataset.k === 'qty' ? num(t.value) : t.value; bar(); }
  else if (t.closest('.qty')) { setQty(t.closest('.row'), num(t.value)); return; }
  keep();
});
$('app').addEventListener('keydown', e => {
  if (e.target.id !== 'find') { if (e.key === 'Enter' && e.target.closest('.qty')) { e.preventDefault(); $('find').focus(); } return; }
  if ($('sug').hidden || e.isComposing) return;
  const n = hits.length + 1;
  if (e.key === 'ArrowDown') at = (at + 1) % n; else if (e.key === 'ArrowUp') at = (at + n - 1) % n;
  else if (e.key === 'Enter') { e.preventDefault(); return pick(at); }
  else if (e.key === 'Escape') { $('find').value = ''; return suggest(); } else return;
  e.preventDefault(); mark();
});
$('send').addEventListener('click', async () => {
  const stop = (m, el) => { $('err').textContent = m; el?.focus(); (el || $('err')).scrollIntoView({ block: 'center' }); };
  if (!who.trim()) return stop('Enter your name so the office knows who asked.', $('who'));
  const i = draft.other.findIndex(o => (o.name.trim() && !o.qty));
  if (i >= 0) return stop('Enter a quantity for the item that is not on the list.', $('others').children[i].querySelector('[data-k=qty]'));
  const label = Object.fromEntries(data.parts.map(p => [p.id, p.name]));
  // Quantities for a part since taken off the list go in as typed items, so nothing is dropped without a word.
  const lines = [...Object.entries(draft.qty).filter(([id]) => label[id]).map(([partId, qty]) => ({ partId, qty, label: label[partId] })),
    ...draft.other.filter(o => o.name.trim()).map(o => ({ name: o.name.trim(), qty: o.qty, unit: o.unit.trim() }))];
  if (!lines.length) return stop('Add at least one part.');
  const id = crypto.randomUUID();
  if (!save('queue', [...queue(), { id, who: who.trim(), job: draft.job, note: draft.note, lines }])) return stop('This iPad is out of storage, so the request was not saved.');
  names = [who.trim(), ...names.filter(n => n.toLowerCase() !== who.trim().toLowerCase())].slice(0, 12); save('names', names);
  draft = blank(); cat = MINE; keep();
  sending = true; bar(); await flush(); sending = false;
  const left = queue().find(r => r.id === id);
  if (left?.error) { show(); return; }
  $('bar').hidden = true;
  $('app').innerHTML = `<div class="done"><h2>${left ? 'Saved on this iPad' : 'Request sent'}</h2><p>${left ? 'There is no signal right now. Open this page when you have signal and it will send.' : 'The office will see it on Monday’s order list.'}</p><p><button class="btn" id="again" type="button">Start another request</button></p></div>`;
  scrollTo(0, 0);
});

let busy = null;
const flush = () => busy ? busy.then(flush) : (busy = run().finally(() => { busy = null; }));
async function run() {
  for (const r of queue().filter(x => !x.error)) {
    let res; try { res = await fetch('api/requests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(r) }); } catch { break; }
    if (res.ok) save('queue', queue().filter(x => x.id !== r.id));
    else if (res.status === 400) { const m = (await res.json().catch(() => ({}))).error || 'Something is wrong with it.'; save('queue', queue().map(x => x.id === r.id ? { ...x, error: m } : x)); }
    else break;   // busy or down: keep it and try again later
  }
  waiting();
}
async function refresh() {
  try {
    const r = await fetch('api/form'); if (!r.ok) throw 0;
    data = await r.json(); save('form', data); idx = index(data.parts);
    // Parts taken off the list while a form was half filled
    for (const id of Object.keys(draft.qty)) if (!data.parts.some(p => p.id === id)) delete draft.qty[id];
  } catch { /* offline: use the saved list */ }
}
if (data) show();
const wake = async () => {
  await flush(); await refresh();
  if ($('again')) return;                       // leave the "sent" screen up
  if (!$('parts')) return show();
  if (!$('app').contains(document.activeElement)) { chips(); partRows(); bar(); }
};
wake();
addEventListener('online', wake);
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
setInterval(() => { if (queue().some(r => !r.error)) flush(); }, 60_000);
navigator.serviceWorker?.register('sw.js');
