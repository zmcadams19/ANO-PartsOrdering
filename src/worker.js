// Server for the AnO inventory app. The crew form needs no sign-in: anyone with the link can read the parts
// list and send a request. Everything else (order list, reports, parts, settings) needs the office PIN.
import { DurableObject } from 'cloudflare:workers';
import { STARTER } from './parts.js';
import { orderList, excel, email, reportDue, localParts } from './report.js';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DAY = 86400_000, SESSION = 90 * DAY, MAX_BODY = 200_000, MAX_IMPORT = 5_000_000, MAX_PARTS = 10_000;
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
const fail = (status, error) => json({ error }, status);
const text = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const validPin = p => typeof p === 'string' && /^\d{4,10}$/.test(p);
const validEmail = e => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(e);
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
const token = () => (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '');

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS parts (id TEXT PRIMARY KEY, category TEXT NOT NULL, name TEXT NOT NULL, unit TEXT NOT NULL, vendor TEXT NOT NULL, number TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS lines (id INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT NOT NULL, report_id INTEGER, at INTEGER NOT NULL, who TEXT NOT NULL, job TEXT NOT NULL, note TEXT NOT NULL,
        part_id TEXT, name TEXT NOT NULL, category TEXT NOT NULL, unit TEXT NOT NULL, vendor TEXT NOT NULL, number TEXT NOT NULL, qty INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS lines_report ON lines(report_id);
      CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL UNIQUE, at INTEGER NOT NULL, emailed INTEGER, error TEXT NOT NULL DEFAULT '');
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS hits (k TEXT PRIMARY KEY, n INTEGER NOT NULL, since INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);`);
    if (!this.meta('seeded')) ctx.storage.transactionSync(() => {
      for (const p of STARTER) this.savePart(crypto.randomUUID(), p, 1);
      this.setMeta('seeded', '1');
    });
  }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  meta(k) { return this.all('SELECT v FROM meta WHERE k = ?', k)[0]?.v; }
  setMeta(k, v) { this.sql.exec('INSERT OR REPLACE INTO meta VALUES (?, ?)', k, v); }
  savePart(id, p, active) { this.sql.exec('INSERT OR REPLACE INTO parts VALUES (?, ?, ?, ?, ?, ?, ?)', id, p.category, p.name, p.unit, p.vendor, p.number, active); }
  emails() { return JSON.parse(this.meta('emails') || '[]'); }
  open() { return this.all('SELECT * FROM lines WHERE report_id IS NULL ORDER BY id'); }

  // True once key k has been used more than max times inside the window.
  over(k, max, window) {
    const now = Date.now();
    this.sql.exec('DELETE FROM hits WHERE since < ?', now - DAY);
    const h = this.all('SELECT * FROM hits WHERE k = ?', k)[0], fresh = !h || now - h.since > window;
    this.sql.exec('INSERT OR REPLACE INTO hits VALUES (?, ?, ?)', k, fresh ? 1 : h.n + 1, fresh ? now : h.since);
    return !fresh && h.n >= max;
  }
  async newSession() {
    const t = token();
    this.sql.exec('DELETE FROM sessions WHERE expires < ?', Date.now());
    this.sql.exec('INSERT INTO sessions VALUES (?, ?)', await sha(t), Date.now() + SESSION);
    return t;
  }
  async setPin(pin) { const salt = token(), hash = await sha(salt + pin); this.setMeta('pin', JSON.stringify({ salt, hash })); }
  async signedIn(req) {
    const t = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
    return !!t && this.all('SELECT 1 FROM sessions WHERE hash = ? AND expires > ?', await sha(t), Date.now()).length > 0;
  }

  async send(lines, at, subjectPrefix = '') {
    const to = this.emails();
    if (!to.length) throw new Error('No email address is saved in Settings.');
    if (!this.env.FROM_EMAIL) throw new Error('Email is not set up yet (FROM_EMAIL is blank).');
    const m = email(lines, at);
    await this.env.EMAIL.send({
      from: { email: this.env.FROM_EMAIL, name: 'AnO Inventory' }, to, subject: subjectPrefix + m.subject, text: m.text, html: m.html,
      ...(lines.length ? { attachments: [{ disposition: 'attachment', filename: `irrigation-order-list-${localParts(at).date}.xlsx`, type: XLSX, content: excel(lines, at) }] } : {}),
    });
  }
  async emailReport(r) {
    try {
      await this.send(this.all('SELECT * FROM lines WHERE report_id = ? ORDER BY id', r.id), r.at);
      this.sql.exec(`UPDATE reports SET emailed = ?, error = '' WHERE id = ?`, Date.now(), r.id);
      return '';
    } catch (e) {
      const msg = String(e?.message || e).slice(0, 300);
      console.error('Report email failed', msg);
      this.sql.exec('UPDATE reports SET error = ? WHERE id = ?', msg, r.id);
      return msg;
    }
  }
  // Called hourly on Mondays. The first call at or after 6 AM Central closes the week; later ones only retry a failed email.
  async weekly(now) {
    if (!reportDue(now) || !this.meta('pin')) return;
    const { date } = localParts(now);
    this.ctx.storage.transactionSync(() => {
      if (this.all('SELECT 1 FROM reports WHERE date = ?', date).length) return;
      this.sql.exec('INSERT INTO reports (date, at) VALUES (?, ?)', date, now);
      this.sql.exec('UPDATE lines SET report_id = (SELECT id FROM reports WHERE date = ?) WHERE report_id IS NULL', date);
    });
    const r = this.all('SELECT * FROM reports WHERE date = ?', date)[0];
    if (r.emailed) return;
    await this.emailReport(r);
  }

  // Replaces the parts list. A part already on it (same part number, or same name) keeps its id, so requests waiting
  // on an iPad still match. Parts not in the new file are hidden, not deleted.
  importParts(list) {
    if (!Array.isArray(list) || !list.length || list.length > MAX_PARTS) return fail(400, `The file needs 1 to ${MAX_PARTS} parts.`);
    const fresh = list.map(p => ({ category: text(p?.category, 60) || 'Other', name: text(p?.name, 120), unit: text(p?.unit, 20) || 'each', vendor: text(p?.vendor, 80), number: text(p?.number, 60) }));
    if (fresh.some(p => !p.name)) return fail(400, 'Every part needs a name.');
    const low = s => s.toLowerCase(), byNum = new Map(), byName = new Map(), used = new Set(), old = this.all('SELECT * FROM parts ORDER BY active, rowid');
    for (const o of old) { if (o.number) byNum.set(low(o.number + '|' + o.name), o); byName.set(low(o.name), o); }
    const numOnly = new Map(old.filter(o => o.number).map(o => [low(o.number), o]));
    const find = p => [p.number && byNum.get(low(p.number + '|' + p.name)), p.number && numOnly.get(low(p.number)), byName.get(low(p.name))]
      .find((o, i) => o && !used.has(o.id) && (i < 2 || !o.number || !p.number));
    let kept = 0;
    this.ctx.storage.transactionSync(() => {
      const rows = fresh.map(p => { const o = find(p); if (o) { used.add(o.id); kept++; } return [o?.id || crypto.randomUUID(), p]; });
      this.sql.exec('DELETE FROM parts');
      for (const [id, p] of rows) this.savePart(id, p, 1);
      for (const o of old) if (!used.has(o.id)) this.savePart(o.id, o, 0);
    });
    return json({ ok: true, added: fresh.length - kept, updated: kept, hidden: old.filter(o => o.active && !used.has(o.id)).length });
  }

  async fetch(req) {
    const url = new URL(req.url), path = url.pathname.replace('/api/', ''), M = req.method, ip = req.headers.get('cf-connecting-ip') || 'local';
    let b = {};
    if (M === 'POST') {
      // JSON only: a plain web form on another site can't send this type.
      if (!(req.headers.get('content-type') || '').startsWith('application/json')) return fail(415, 'JSON only');
      const big = path === 'parts/import' && await this.signedIn(req);
      const raw = await req.text();
      if (raw.length > (big ? MAX_IMPORT : MAX_BODY)) return fail(413, 'That is too big to send.');
      try { b = JSON.parse(raw); } catch { return fail(400, 'Bad request'); }
      if (!b || typeof b !== 'object') return fail(400, 'Bad request');
    }

    // ---- Crew form, no sign-in ----
    if (path === 'form' && M === 'GET') {
      const on = {};
      for (const l of this.open()) if (l.part_id) on[l.part_id] = (on[l.part_id] || 0) + l.qty;
      return json({ parts: this.all('SELECT id, category, name, unit, number FROM parts WHERE active = 1 ORDER BY rowid'), onList: on });
    }
    if (path === 'requests' && M === 'POST') {
      if (typeof b.id !== 'string' || !/^[\w-]{8,64}$/.test(b.id)) return fail(400, 'Bad request');
      if (this.all('SELECT 1 FROM requests WHERE id = ?', b.id).length) return json({ ok: true });   // a resend after lost signal
      const who = text(b.who, 60), job = text(b.job, 120), note = text(b.note, 500), lines = [];
      if (!who) return fail(400, 'Enter your name.');
      if (!Array.isArray(b.lines) || !b.lines.length || b.lines.length > 200) return fail(400, 'Add at least one part.');
      for (const l of b.lines) {
        const qty = l?.qty;
        if (!Number.isInteger(qty) || qty < 1 || qty > 9999) return fail(400, 'Quantities must be whole numbers from 1 to 9999.');
        if (l.partId) {
          const p = this.all('SELECT * FROM parts WHERE id = ?', String(l.partId))[0];
          if (!p) return fail(400, 'A part on this form is no longer on the parts list.');
          lines.push({ ...p, qty });
        } else {
          const name = text(l.name, 120);
          if (!name) return fail(400, 'Enter what the other item is.');
          lines.push({ id: null, name, unit: text(l.unit, 20) || 'each', category: '', vendor: '', number: '', qty });
        }
      }
      if (this.over('send:' + ip, 120, 3600_000)) return fail(429, 'Too many requests right now. Try again in an hour.');
      const now = Date.now();
      this.ctx.storage.transactionSync(() => {
        this.sql.exec('INSERT INTO requests VALUES (?, ?)', b.id, now);
        for (const l of lines) this.sql.exec('INSERT INTO lines (request_id, at, who, job, note, part_id, name, category, unit, vendor, number, qty) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
          b.id, now, who, job, note, l.id, l.name, l.category, l.unit, l.vendor, l.number, l.qty);
      });
      return json({ ok: true });
    }

    // ---- Office ----
    if (path === 'office' && M === 'GET') return json({ setup: !this.meta('pin'), signedIn: await this.signedIn(req) });
    if (path === 'setup' && M === 'POST') {
      if (!validPin(b.pin)) return fail(400, 'Use a PIN of 4 to 10 digits.');
      if (!validEmail(text(b.email, 200))) return fail(400, 'Enter a valid email address.');
      return this.ctx.blockConcurrencyWhile(async () => {
        if (this.meta('pin')) return fail(409, 'The office PIN is already set.');
        await this.setPin(b.pin); this.setMeta('emails', JSON.stringify([text(b.email, 200)]));
        return json({ token: await this.newSession() });
      });
    }
    if (path === 'signin' && M === 'POST') {
      if (this.over('pin:' + ip, 10, 900_000) || this.over('pin:all', 30, 3600_000)) return fail(429, 'Too many tries. Wait a while and try again.');
      const p = JSON.parse(this.meta('pin') || 'null'), pin = String(b.pin || '');
      const backup = validPin(this.env.RESET_PIN) && pin === this.env.RESET_PIN;   // recovery, see README
      if (!backup && (!p || await sha(p.salt + pin) !== p.hash)) return fail(401, 'That PIN is not right.');
      this.sql.exec('DELETE FROM hits WHERE k = ?', 'pin:' + ip);
      return json({ token: await this.newSession() });
    }
    // ---- Read-only key, for the scheduled Claude task that emails the list ----
    if (path.startsWith('claude/') && M === 'GET') {
      const saved = this.meta('list_key'), k = (req.headers.get('x-list-key') || req.headers.get('authorization') || '').replace(/^bearer\s+/i, '').trim();
      if (!saved) return fail(401, 'No list key has been made yet (office page, Settings).');
      if (!k) return fail(401, 'No list key was sent.');
      if (await sha(k) !== saved) return fail(401, 'That list key is not the current one. Making a new key turns off the old one.');
      const r = this.all('SELECT * FROM reports ORDER BY id DESC LIMIT 1')[0];
      const last = r ? this.all('SELECT * FROM lines WHERE report_id = ? ORDER BY id', r.id) : [];
      if (path === 'claude/list') return json({ latest: r ? { date: r.date, order: orderList(last) } : null, current: { order: orderList(this.open()) } });
      if (path === 'claude/current.xlsx') return this.file(this.open(), Date.now());
      if (path === 'claude/latest.xlsx' && r) return this.file(last, r.at);
      return fail(404, 'Not found');
    }
    if (!await this.signedIn(req)) return fail(401, 'Enter the office PIN.');

    if (path === 'list' && M === 'GET') { const l = this.open(); return json({ order: orderList(l), lines: l }); }
    if (path === 'list.xlsx' && M === 'GET') return this.file(this.open(), Date.now());
    if (path === 'reports' && M === 'GET') return json(this.all('SELECT r.*, (SELECT COUNT(*) FROM lines WHERE report_id = r.id) AS n FROM reports r ORDER BY r.id DESC LIMIT 104'));
    let m = path.match(/^reports\/(\d+)\.xlsx$/);
    if (m && M === 'GET') {
      const r = this.all('SELECT * FROM reports WHERE id = ?', +m[1])[0];
      return r ? this.file(this.all('SELECT * FROM lines WHERE report_id = ? ORDER BY id', r.id), r.at) : fail(404, 'Not found');
    }
    m = path.match(/^reports\/(\d+)\/email$/);
    if (m && M === 'POST') {
      const r = this.all('SELECT * FROM reports WHERE id = ?', +m[1])[0];
      if (!r) return fail(404, 'Not found');
      const err = await this.emailReport(r);
      return err ? fail(502, err) : json({ ok: true });
    }
    m = path.match(/^lines\/(\d+)$/);
    if (m && M === 'DELETE') { this.sql.exec('DELETE FROM lines WHERE id = ? AND report_id IS NULL', +m[1]); return json({ ok: true }); }
    if (path === 'parts' && M === 'GET') return json(this.all('SELECT * FROM parts ORDER BY rowid'));
    if (path === 'parts/import' && M === 'POST') return this.importParts(b.parts);
    if (path === 'parts' && M === 'POST') {
      const p = { category: text(b.category, 60), name: text(b.name, 120), unit: text(b.unit, 20) || 'each', vendor: text(b.vendor, 80), number: text(b.number, 60) };
      if (!p.name || !p.category) return fail(400, 'A part needs a name and a category.');
      if (b.id) {
        if (!this.all('SELECT 1 FROM parts WHERE id = ?', String(b.id)).length) return fail(404, 'Not found');
        this.sql.exec('UPDATE parts SET category=?, name=?, unit=?, vendor=?, number=?, active=? WHERE id=?', p.category, p.name, p.unit, p.vendor, p.number, b.active === false ? 0 : 1, String(b.id));
      } else this.savePart(crypto.randomUUID(), p, 1);
      return json({ ok: true });
    }
    if (path === 'settings' && M === 'GET') return json({ emails: this.emails(), emailReady: !!this.env.FROM_EMAIL });
    if (path === 'settings' && M === 'POST') {
      const list = Array.isArray(b.emails) ? b.emails.map(e => text(e, 200)).filter(Boolean) : [];
      if (!list.length || list.length > 10 || !list.every(validEmail)) return fail(400, 'Enter 1 to 10 valid email addresses.');
      if (b.pin && !validPin(b.pin)) return fail(400, 'Use a PIN of 4 to 10 digits.');
      this.setMeta('emails', JSON.stringify(list));
      if (!b.pin) return json({ ok: true });
      await this.setPin(b.pin); this.sql.exec('DELETE FROM sessions');
      return json({ ok: true, token: await this.newSession() });
    }
    if (path === 'list-key' && M === 'POST') {   // a new key replaces the old one; only its hash is kept
      const key = token(); this.setMeta('list_key', await sha(key));
      return json({ key });
    }
    if (path === 'test-email' && M === 'POST') {
      try { await this.send(this.open(), Date.now(), 'TEST: '); return json({ ok: true }); } catch (e) { return fail(502, String(e?.message || e).slice(0, 300)); }
    }
    return fail(404, 'Not found');
  }
  file(lines, at) {
    return new Response(excel(lines, at), { headers: { 'content-type': XLSX, 'cache-control': 'no-store', 'content-disposition': `attachment; filename="irrigation-order-list-${localParts(at).date}.xlsx"` } });
  }
}

const store = env => env.STORE.get(env.STORE.idFromName('main'));
export default {
  fetch: (req, env) => new URL(req.url).pathname.startsWith('/api/') ? store(env).fetch(req) : env.ASSETS.fetch(req),
  scheduled: (c, env) => store(env).weekly(c.scheduledTime),
};
