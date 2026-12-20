// v2.2 unit tests (additions; the original 57 unit tests are untouched in unit.test.mjs and v3.unit.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as C from '../assets/js/core.js';
import * as V from '../assets/js/v22.js';
import * as CH from '../assets/js/channel.js';
import * as J from '../assets/js/journey.js';
import * as FC from '../assets/js/fiverr-config.js';
import { DEMOS } from '../assets/js/demos.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const BASE = JSON.parse(read('tests/fixtures/demo-baseline.json'));
const client = (name, findings) => C.sanitizeAudit({ id: `c-${name}`, name, url: `https://${name}.example.org`, findings });
const F = (id, effort = 2, extra = {}) => ({ id, title: `Fix ${id}`, detail: `Do ${id}`, category: 'conversion', severity: 'medium', impact: 3, effort, ...extra });

/* ---------- 01 snapshots ---------- */
test('01 snapshot: valid, deep-frozen, binds receipts, findings, recipient, mode and channel', () => {
  const a = client('alpha', [F('a1'), F('a2')]);
  const s = V.makeSnapshot(a, { revision: 3, channel: 'direct', type: 'png' });
  assert.deepEqual(V.validateSnapshot(s, { reportId: a.id, revision: 3, channel: 'direct' }), { ok: true, errors: [] });
  assert.equal(s.recipient, 'alpha'); assert.equal(s.kind, 'client'); assert.equal(s.demo, false);
  assert.ok(s.receipts.length && s.receipts.every((r) => r.reportId === a.id));
  assert.ok(Object.isFrozen(s) && Object.isFrozen(s.audit) && Object.isFrozen(s.audit.findings[0]) && Object.isFrozen(s.receipts));
  assert.throws(() => { 'use strict'; s.audit.name = 'x'; });
  a.name = 'changed later';
  assert.equal(s.audit.name, 'alpha', 'snapshot is a copy, not a view');
});
test('01 snapshot: incomplete, unknown channel and fiverr channel are blocked', () => {
  const a = client('alpha', [F('a1')]);
  const codes = (s, act) => V.validateSnapshot(s, act).errors.map((e) => e.code);
  assert.ok(codes(null).includes('incomplete'));
  assert.ok(codes({ ...V.makeSnapshot(a, { revision: 1 }), revision: undefined }).includes('incomplete'));
  assert.ok(codes({ ...V.makeSnapshot(a, { revision: 1 }), reportId: '' }).includes('incomplete'));
  assert.ok(codes(V.makeSnapshot(a, { revision: 1, channel: 'sms' })).includes('unknown-channel'));
  assert.ok(codes(V.makeSnapshot(a, { revision: 1, channel: 'fiverr' })).includes('channel'));
});
test('01 snapshot: stale report, stale revision and changed channel are rejected at handoff', () => {
  const a = client('alpha', [F('a1')]); const b = client('beta', [F('b1')]);
  const s = V.makeSnapshot(a, { revision: 1 });
  const codes = (act) => V.validateSnapshot(s, act).errors.map((e) => e.code);
  assert.deepEqual(codes({ reportId: b.id, revision: 1, channel: 'direct' }), ['stale']);
  assert.deepEqual(codes({ reportId: a.id, revision: 2, channel: 'direct' }), ['stale']);
  assert.deepEqual(codes({ reportId: a.id, revision: 1, channel: 'fiverr' }), ['stale']);
});
test('01 snapshot: a mixed child (foreign finding, foreign receipt, duplicate ID, wrong demo marker, wrong recipient) blocks output', () => {
  const a = client('alpha', [F('a1'), F('a2')]); const b = client('beta', [F('b1')]);
  const s = V.makeSnapshot(a, { revision: 1 }); const sb = V.makeSnapshot(b, { revision: 1 });
  const codes = (x) => V.validateSnapshot(x).errors.map((e) => e.code);
  assert.ok(codes({ ...s, findings: [...s.findings, sb.findings[0]] }).includes('mixed-child'));
  assert.ok(codes({ ...s, receipts: [...s.receipts, sb.receipts[sb.receipts.length - 1]] }).includes('mixed-child'));
  assert.ok(codes({ ...s, receipts: s.receipts.map((r, i) => (i === 0 ? { ...r, demo: true } : r)) }).includes('mixed-child'));
  assert.ok(codes({ ...s, recipient: 'beta' }).includes('mismatch'));
  assert.ok(codes({ ...s, kind: 'demo', demo: true }).includes('mismatch'));
  const dup = C.sanitizeAudit({ id: 'c-dup', name: 'dup', url: 'https://dup.example.org', findings: [F('x1'), F('x1')] });
  assert.ok(codes(V.makeSnapshot(dup, { revision: 1 })).includes('mixed-child'));
});
test('01 snapshot: demo → client A → client B carries no earlier value or demo marker', () => {
  const demo = C.sanitizeAudit({ ...DEMOS[0], name: 'EDITED DEMO NAME', edited: true });
  const A = client('alpha', [F('a1')]); const B = client('beta', [F('b1')]);
  const sd = V.makeSnapshot(demo, { revision: 2 }); const sa = V.makeSnapshot(A, { revision: 1 }); const sbb = V.makeSnapshot(B, { revision: 1 });
  const act = { reportId: B.id, revision: 1, channel: 'direct' };
  assert.equal(V.validateSnapshot(sd, act).ok, false); assert.equal(V.validateSnapshot(sa, act).ok, false); assert.equal(V.validateSnapshot(sbb, act).ok, true);
  for (const out of [C.summaryText(sbb.audit), C.verdictText(sbb.audit), C.exportJson(sbb.audit), JSON.stringify(C.cardSpec(sbb.audit)), C.mailtoFor(sbb.audit)]) {
    assert.ok(!/EDITED DEMO NAME|alpha|Fix a1|FICTIONAL|fictional demo/i.test(decodeURIComponent(out)), out.slice(0, 80));
  }
  assert.equal(sbb.demo, false); assert.ok(sbb.receipts.every((r) => r.demo === false));
});

/* ---------- 02 Fiverr isolation ---------- */
const FORBIDDEN = /mailto:|@[a-z0-9-]+\.[a-z]{2,}|wa\.me|whatsapp|\bINR\b|₹|\bQR\b|anuragtyagi|tel:|US\$|\$\d|\bRs\.?\b/i;
test('02 Fiverr: no file the variant loads contains email, WhatsApp, QR, INR, a price or a direct-site link', () => {
  const files = ['fiverr/index.html', 'fiverr/fiverr.js', 'fiverr/fiverr.css', 'assets/js/fiverr-config.js', 'assets/js/demos.js', 'assets/css/app.css'];
  for (const f of files) { const m = FORBIDDEN.exec(read(f)); assert.equal(m, null, `${f}: ${m && m[0]}`); }
  const html = read('fiverr/index.html');
  assert.ok(!/href="\.\.\/?(index\.html)?"|href="\.\.\/#|href="\/"/.test(html), 'no navigation to the direct site');
  assert.ok(!/<a\s/i.test(html), 'static page ships with no link at all');
  assert.deepEqual([...read('fiverr/fiverr.js').matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort(), ['../assets/js/demos.js', '../assets/js/fiverr-config.js']);
  assert.ok(/noindex/.test(html) && /connect-src 'none'/.test(html));
});
test('02 Fiverr: gig URL is unset, so promotion is disabled; only an https fiverr.com page counts as verified', () => {
  assert.equal(FC.FIVERR_GIG_URL, '');
  assert.deepEqual(CH.contactPolicy('fiverr'), { channel: 'fiverr', email: false, whatsapp: false, gig: false, promote: false });
  for (const bad of ['', 'http://www.fiverr.com/x/y', 'https://fiverr.com.evil.example/x', 'https://example.com/fiverr.com', 'javascript:alert(1)', 'https://www.fiverr.com/', 'https://a@www.fiverr.com/x']) assert.equal(FC.cleanGigUrl(bad), '', bad);
  assert.equal(FC.cleanGigUrl('https://www.fiverr.com/seller/gig'), 'https://www.fiverr.com/seller/gig');
  assert.equal(CH.contactPolicy('fiverr', { fiverrGigUrl: 'https://www.fiverr.com/seller/gig' }).promote, true);
  assert.equal(CH.contactPolicy('fiverr', { fiverrGigUrl: 'https://www.fiverr.com/seller/gig', whatsappNumber: '919999999999' }).whatsapp, false);
  assert.deepEqual(CH.contactPolicy('carrier-pigeon'), { channel: 'unknown', email: false, whatsapp: false, gig: false, promote: false });
});
test('02 Fiverr: the direct build never links to or mentions the Fiverr variant', () => {
  for (const f of ['index.html', 'assets/js/app.js', 'clinics/index.html', 'interiors/index.html']) assert.ok(!/fiverr\//i.test(read(f)), f);
});

/* ---------- 03 sector pages ---------- */
test('03 sector pages: exact section-1 copy, bound to existing demo IDs, no seventh demo', () => {
  const { clinics, interiors } = CH.AUDIENCES;
  assert.equal(clinics.h1, 'Can patients book from their phone?');
  assert.equal(interiors.h1, 'What happens after the last project photo?');
  assert.equal(clinics.eyebrow, 'Clinic website audit'); assert.equal(interiors.eyebrow, 'Interior design website audit');
  assert.equal(clinics.sample, 'See a clinic sample'); assert.equal(interiors.sample, 'See a studio sample');
  assert.equal(clinics.final, 'Let’s check the booking process.'); assert.equal(interiors.final, 'Let’s check the route to an enquiry.');
  assert.equal(DEMOS.length, 6);
  for (const a of [clinics, interiors]) assert.ok(DEMOS.some((d) => d.id === a.demoId), a.demoId);
  assert.ok(!/clinic|patient/i.test(JSON.stringify(interiors)), 'no clinic text on interiors');
  for (const f of ['clinics', 'interiors']) assert.ok(read(`${f}/index.html`).includes(`url=../#/${f}`));
});

/* ---------- 04 WhatsApp ---------- */
test('04 WhatsApp: no number anywhere in the shipped build; unset number renders nothing', () => {
  assert.equal(CH.CONFIG.whatsappNumber, '');
  assert.equal(CH.whatsappUrl(CH.CONFIG.whatsappNumber, 'hi'), null);
  assert.equal(CH.contactPolicy('direct').whatsapp, false); assert.equal(CH.contactPolicy('direct').email, true);
  const shipped = ['index.html', 'clinics/index.html', 'interiors/index.html', 'fiverr/index.html', 'fiverr/fiverr.js', ...readdirSync(new URL('assets/js/', ROOT)).map((f) => `assets/js/${f}`), ...readdirSync(new URL('assets/css/', ROOT)).map((f) => `assets/css/${f}`)];
  for (const f of shipped) { const s = read(f); assert.ok(!/wa\.me\/\d|\+91[\s-]?\d|\b91\d{10}\b|tel:\+?\d/.test(s), f); }
});
test('04 WhatsApp: digits-only target; each draft decodes exactly once to the exact message', () => {
  for (const bad of ['', '+919999999999', '09999999999', '91 99999 99999', '91-9999999999', '123', 'abc', null]) assert.equal(CH.whatsappUrl(bad, 'x'), null, String(bad));
  const n = '910000000000';
  for (const aud of Object.values(CH.AUDIENCES)) {
    for (const msg of [aud.draft, ...CH.PACKAGES.map((p) => CH.planDraft(aud.draft, p.name))]) {
      const u = CH.whatsappUrl(n, msg);
      assert.ok(u.startsWith(`https://wa.me/${n}?text=`));
      const enc = u.split('?text=')[1];
      assert.equal(decodeURIComponent(enc), msg);
      assert.ok(!/%25/.test(enc) && !/[ '&\n+]/.test(enc), 'encoded once; spaces are %20');
      assert.equal(new URL(u).searchParams.get('text'), msg);
    }
  }
  assert.equal(CH.planDraft('Hi.', 'Audit + fix'), 'Hi. I’m interested in Audit + fix.');
  assert.equal(CH.whatsappUrl(n, 'a & b\n+c’d'), `https://wa.me/${n}?text=a%20%26%20b%0A%2Bc%E2%80%99d`);
});
test('04 email fallback: audience mailtos carry the spec subject and the draft, encoded once', () => {
  for (const [aud, subj] of [[CH.AUDIENCES.clinics, 'AuditLoop · Clinic audit'], [CH.AUDIENCES.interiors, 'AuditLoop · Studio audit']]) {
    const u = new URL(V.audienceMailto(aud));
    assert.equal(u.pathname, 'work@anuragtyagi.tech');
    assert.equal(u.searchParams.get('subject'), subj); assert.equal(u.searchParams.get('body'), aud.draft);
  }
});
test('04 existing tier mailto subjects and bodies are byte-identical to the v3 build', () => {
  const want = JSON.parse(read('tests/fixtures/mailto-baseline.json'));
  const got = {};
  for (const d of DEMOS) { const a = C.sanitizeAudit(d); got[a.id] = { main: C.mailtoFor(a), tiers: Object.fromEntries(C.TIERS.map((t) => [t.id, C.mailtoForTier(a, t.id)])) }; }
  got.none = C.mailtoFor(null);
  assert.deepEqual(got, want);
  assert.ok(Object.values(want).every((x) => (typeof x === 'string' ? x : x.main).startsWith('mailto:work@anuragtyagi.tech?')));
});
test('04 tracking: off by default, never a request, tallies only when approved, no sensitive values', () => {
  const m = C.memoryStorage();
  const ev = { channel: 'direct', audience: 'clinics', placement: 'hero', destination: 'email' };
  assert.equal(CH.bumpCount(m, ev), false); assert.equal(m.length, 0);
  const on = { localCounts: true };
  assert.equal(CH.bumpCount(m, ev, on), true); assert.equal(CH.bumpCount(m, ev, on), true);
  assert.equal(CH.bumpCount(m, { ...ev, placement: 'https://x.example/?id=1' }, on), false);
  assert.equal(CH.bumpCount(m, { ...ev, channel: 'x' }, on), false);
  assert.deepEqual(JSON.parse(m.getItem(CH.COUNT_KEY)), { 'contact_click|direct|clinics|hero|email': 2 });
  assert.equal(CH.bumpCount({ getItem() { throw new Error('blocked'); }, setItem() {} }, ev, on), false, 'a blocked counter never throws');
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|new Image|WebSocket/.test(read('assets/js/channel.js')));
});

/* ---------- 05 scope ---------- */
test('05 scope: one S, three S and one L give one-fix, three-fix and separate-quote states', () => {
  const a = client('alpha', [F('s1', 1), F('s2', 2), F('s3', 2), F('s4', 1), F('m1', 3), F('l1', 5)]);
  const st = (ids, o) => V.scopeSummary(a, ids, o);
  assert.equal(st([]).state, 'none');
  assert.deepEqual([st(['s1']).state, st(['s1']).plan.name, st(['s1']).label], ['one-fix', 'Audit + fix', 'Fits Audit + fix']);
  assert.deepEqual([st(['s1', 's2', 's3']).state, st(['s1', 's2', 's3']).plan.name], ['three-fix', 'Audit + three fixes']);
  assert.deepEqual([st(['l1']).state, st(['l1']).plan, st(['l1']).label], ['quote', null, 'Needs a separate quote']);
  assert.equal(st(['m1']).state, 'quote'); assert.equal(st(['s1', 's2', 's3', 's4']).state, 'quote'); assert.equal(st(['s1', 'l1']).state, 'quote');
  assert.equal(st(['s1'], { packagesApproved: false }).state, 'quote', 'no approved plan: separate quote');
  assert.deepEqual(st(['s1', 'm1', 'l1']).mix, { S: 1, M: 1, L: 1 }); assert.equal(st(['s1', 'm1', 'l1']).effortText, '1 S · 1 M · 1 L');
  assert.equal(st(['gone', 's1']).count, 1, 'stale IDs are ignored');
});
test('05 scope: selecting never changes score, rank, provenance or evidence', () => {
  const a = client('alpha', [F('s1', 1), F('l1', 5, { severity: 'critical' })]);
  const before = JSON.stringify([C.tracks(a), C.orderedFixes(a), C.allReceipts(a), a]);
  V.scopeSummary(a, ['s1', 'l1']); V.scopeMailto(a, ['s1', 'l1']);
  assert.equal(JSON.stringify([C.tracks(a), C.orderedFixes(a), C.allReceipts(a), a]), before);
});
test('05 scope: client request lists selected titles; a simulated demo selection never does', () => {
  const a = client('alpha', [F('s1', 1), F('s2', 1)]);
  const body = (u) => new URL(u).searchParams.get('body');
  const u = V.scopeMailto(a, ['s2']);
  assert.ok(u.startsWith('mailto:work@anuragtyagi.tech?')); assert.equal(new URL(u).searchParams.get('subject'), 'AuditLoop · Scope request');
  assert.ok(body(u).includes('Fix s2') && !body(u).includes('Fix s1'));
  assert.ok(body(u).includes('Scope request only. Work starts after written approval.'));
  const d = C.sanitizeAudit(DEMOS[1]);
  const db = body(V.scopeMailto(d, d.findings.map((f) => f.id)));
  for (const f of d.findings) assert.ok(!db.includes(f.title), f.title);
  assert.ok(!db.includes(d.name) && db.includes('fictional') && db.includes(V.SCOPE_LINE));
});

/* ---------- 06 packages ---------- */
test('06 packages: quote-only, no amount or currency, no outcome, urgency, popularity or turnaround claim', () => {
  assert.equal(CH.CONFIG.pricesApproved, false);
  const prod = ['index.html', 'clinics/index.html', 'interiors/index.html', 'fiverr/index.html', 'fiverr/fiverr.js', 'assets/js/app.js', 'assets/js/channel.js', 'assets/js/v22.js', 'assets/js/fiverr-config.js', 'assets/css/app.css', 'assets/css/print.css'];
  for (const f of prod) {
    const s = read(f);
    for (const amt of ['2,000', '3,000', '5,000', '7,000', '9,000', '13,000', '35–50', '85–120', '150–220', 'US$', '₹', '1,000–', '17–25']) assert.ok(!s.includes(amt), `${f} contains ${amt}`);
  }
  const copy = JSON.stringify([CH.PACKAGES, CH.PACKAGE_RULES, CH.AUDIENCES, CH.FAQ_ALL]);
  assert.ok(!/most popular|best value|limited time|only \d+ left|hurry|guaranteed (results|leads|sales|bookings)|trusted by|\bAI scan|instant results|\d+\s*(day|hour)s?\b|within \d|% (more|lift|increase)|double your|rank(ing)? #?1/i.test(copy));
  assert.ok(/aren’t guaranteed/.test(copy));
  assert.deepEqual(CH.PACKAGES.map((p) => [p.name, p.fixes]), [['Audit', 0], ['Audit + fix', 1], ['Audit + three fixes', 3]]);
  for (const p of CH.PACKAGES) { assert.ok(p.included.length && p.excluded); assert.ok(!('price' in p) && !('amount' in p) && !('currency' in p)); assert.ok(V.planMailto(p).startsWith('mailto:work@anuragtyagi.tech?')); }
});

/* ---------- 07 durable editing ---------- */
test('07 write guard: a stale tab cannot overwrite; a failed write is reported and can be retried', () => {
  const m = C.memoryStorage(); const s1 = V.createStore22(m); const s2 = V.createStore22(m);
  let t1 = s1.meta().wv; const t2 = s2.meta().wv;
  const r1 = s1.guardedWrite(t1, () => { m.setItem('auditloop_audits', '"tab1"'); return true; });
  assert.deepEqual([r1.ok, r1.stale, r1.wv], [true, false, 1]); t1 = r1.wv;
  let ran = false;
  const r2 = s2.guardedWrite(t2, () => { ran = true; m.setItem('auditloop_audits', '"tab2"'); return true; });
  assert.deepEqual([r2.ok, r2.stale, ran], [false, true, false]);
  assert.equal(m.getItem('auditloop_audits'), '"tab1"', 'no last-write-wins');
  const fail = s1.guardedWrite(t1, () => false);
  assert.deepEqual([fail.ok, fail.stale, s1.meta().wv], [false, false, 1]);
  assert.equal(s1.guardedWrite(t1, () => true).ok, true, 'retry persists');
});
test('07 journal: written before the save, readable after a restart, cleared on commit; forget() removes local copies', () => {
  const m = C.memoryStorage(); const s = V.createStore22(m);
  assert.equal(s.journal.read(), null);
  s.journal.write({ reportId: 'c-1', wv: 0, findings: [F('a1')], updatedAt: 1 });
  assert.equal(V.createStore22(m).journal.read().findings[0].id, 'a1');
  s.journal.clear(); assert.equal(s.journal.read(), null);
  m.setItem(V.V22_KEYS.journal, '{broken'); assert.equal(s.journal.read(), null);
  s.addRevision('c-1', { revision: 1 }); s.addRecheck('c-1', { id: 'r' }); s.setRev('c-1', 1); s.addRevision('c-2', { revision: 1 });
  s.journal.write({ reportId: 'c-1', findings: [] });
  s.forget('c-1');
  assert.deepEqual([s.revisions('c-1'), s.rechecks('c-1'), s.journal.read(), s.revisions('c-2').length], [[], [], null, 1]);
  assert.ok(Object.values(V.V22_KEYS).every((k) => k.startsWith(C.KEY_PREFIX)));
});
test('07 unknown data: a newer schema version is detected and nothing is written', () => {
  const m = C.memoryStorage();
  assert.equal(V.createStore22(m).unknownSchema(), false);
  m.setItem(C.KEYS.version, String(C.SCHEMA_VERSION)); assert.equal(V.createStore22(m).unknownSchema(), false);
  m.setItem(C.KEYS.version, String(C.SCHEMA_VERSION + 1)); assert.equal(V.createStore22(m).unknownSchema(), true);
  m.setItem(C.KEYS.version, 'banana'); assert.equal(V.createStore22(m).unknownSchema(), true);
});
test('07 undo / redo: exact restore, redo cleared by a new edit, original order restorable', () => {
  const h = V.createHistory();
  let list = [F('a'), F('b'), F('c')];
  const orig = JSON.stringify(list);
  assert.equal(h.undo(list), null);
  h.record(list); list = C.moveItem(list, 0, 2);
  h.record(list); list = list.filter((f) => f.id !== 'b');
  assert.deepEqual(list.map((f) => f.id), ['c', 'a']);
  list = h.undo(list); assert.deepEqual(list.map((f) => f.id), ['b', 'c', 'a']);
  list = h.undo(list); assert.equal(JSON.stringify(list), orig);
  assert.equal(h.canUndo(), false); assert.equal(h.canRedo(), true);
  list = h.redo(list); assert.deepEqual(list.map((f) => f.id), ['b', 'c', 'a']);
  h.record(list); list = [...list, F('d')];
  assert.equal(h.canRedo(), false, 'redo clears after a new edit'); assert.equal(h.redo(list), null);
  const order0 = ['a', 'b', 'c'];
  assert.deepEqual(V.restoreOrder(list, order0).map((f) => f.id), ['a', 'b', 'c', 'd']);
  assert.equal(V.sameOrder(V.restoreOrder(list, order0), order0), true); assert.equal(V.sameOrder(list, order0), false);
  assert.deepEqual(C.sanitizeAudit({ name: 'x', order0 }).order0, order0);
  assert.equal('order0' in C.sanitizeAudit({ name: 'x' }), false);
});

/* ---------- 08 scoring ---------- */
test('08 the six demo scores, first fixes and fix orders are unchanged from the v3 build', () => {
  const now = DEMOS.map((d) => { const a = C.sanitizeAudit(d); const t = C.tracks(a); return { id: a.id, name: a.name, industry: a.industry, auto: t.auto.score, guided: t.guided.score, cats: t.categories.map((c) => c.score), order: C.orderedFixes(a).map((r) => r.finding.id), first: C.orderedFixes(a)[0].finding.title }; });
  assert.deepEqual(now, BASE);
  assert.equal(now.length, 6); assert.ok(DEMOS.every((d) => d.demo === true));
});
test('08 how scoring works: the written arithmetic reproduces each track score', () => {
  for (const d of DEMOS) {
    const a = C.sanitizeAudit(d); const t = C.tracks(a); const m = V.scoringMethod(a);
    for (const [line, track] of [[m.lines[0], t.auto], [m.lines[1], t.guided]]) {
      if (track.score == null) { assert.ok(/no score/.test(line)); continue; }
      const mm = /\((.+)\) ÷ (\d+) = (\d+)$/.exec(line);
      const sum = mm[1].split(' + ').reduce((n, part) => { const x = /(\d+) × (\d+)$/.exec(part); return n + Number(x[1]) * Number(x[2]); }, 0);
      assert.equal(Math.round(sum / Number(mm[2])), track.score); assert.equal(Number(mm[3]), track.score);
    }
    assert.ok(m.limits.length >= 3 && m.rules.some((r) => /never combined/.test(r)));
  }
});
test('08 evidence: a Measured label needs a named source; missing evidence blocks finalising', () => {
  assert.equal(C.findingBasis({ basis: 'measured', source: '' }), 'assessed');
  assert.equal(C.findingBasis({ basis: 'measured', source: 'WebPageTest run 3' }), 'measured');
  assert.equal(C.scoreCategory(C.sanitizeAudit({ measured: { performance: { value: 80, source: '' } } }), 'performance').basis, 'none');
  const has = (a, re) => V.finalizeIssues(a).some((x) => re.test(x));
  assert.ok(has(client('a', [F('x', 2, { basis: 'measured', source: '' })]), /names no source/));
  assert.ok(has(client('a', [F('x', 2, { basis: 'measured', source: 'Tool', evidence: '' })]), /no raw value/));
  assert.ok(has(client('a', [F('x', 2, { detail: '', evidence: '' })]), /gives no reason/));
  assert.ok(has(client('a', [F('x', 2, { title: '' })]), /no title/));
  assert.ok(has(client('a', []), /no findings/));
  assert.deepEqual(V.finalizeIssues(client('a', [F('x'), F('y', 2, { basis: 'measured', source: 'Tool', evidence: 'LCP 4.1 s' })])), []);
  assert.equal(V.finalizeIssues(C.sanitizeAudit(DEMOS[0])).length, 1, 'a demo can never be finalised');
});
test('08 Journey checks v2: isolated and off; when approved 5/8 = 63, 0/8 = 0, 8/8 = 100, unverified hides the score', () => {
  assert.equal(CH.CONFIG.journeyV2Approved, false);
  const all = (v) => Object.fromEntries(J.JOURNEY_CHECKS.map((c) => [c, { 390: v, 1440: v }]));
  assert.equal(J.journeyScore(all('pass')).score, null, 'not approved: no score');
  const on = { approved: true };
  assert.equal(J.journeyScore(all('pass'), on).score, 100); assert.equal(J.journeyScore(all('fail'), on).score, 0);
  const five = all('pass'); five.C2[1440] = 'fail'; five.C5[390] = 'fail'; five.C7[390] = 'fail';
  assert.equal(J.journeyScore(five, on).score, 63);
  const unk = all('pass'); delete unk.C3[1440];
  assert.deepEqual([J.journeyScore(unk, on).score, J.journeyScore(unk, on).unverified], [null, ['C3']]);
  assert.equal(J.journeyScore(all('pass'), { approved: true, isNew: false }).score, null, 'existing reports keep their method');
  for (const f of ['assets/js/app.js', 'assets/js/core.js', 'assets/js/v22.js', 'assets/js/demos.js']) assert.ok(!/journey/i.test(read(f).replace(/journeyV2Approved/g, '').replace(/one journey|visitor journey|journeys/gi, '')), `${f} must not use the Journey method`);
});
test('08 freezeRevision: frozen copy with scores as calculated then; later edits do not reach it', () => {
  const a = client('alpha', [F('a1'), F('a2', 2, { severity: 'high' })]);
  const r = V.freezeRevision(a, 1, new Date('2026-12-20T10:00:00Z'));
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.audit.findings));
  assert.deepEqual([r.revision, r.finalisedAt, r.scores.guided, r.order], [1, '2026-12-20T10:00:00.000Z', C.tracks(a).guided.score, C.orderedFixes(a).map((x) => x.finding.id)]);
  a.findings[0].title = 'changed'; a.findings.pop();
  assert.equal(r.audit.findings.length, 2); assert.equal(r.audit.findings[0].title, 'Fix a1');
});

/* ---------- 09 recheck ---------- */
test('09 JSON history comes from the frozen client snapshot and keeps the export privacy boundary', () => {
  const key = 'synthetic-test-secret';
  const a = client('alpha', [F('a1', 2, { privateNote: 'private annotation' })]);
  const b = client('beta', [F('b1')]);
  const rev = V.freezeRevision(a, 1);
  const recheck = V.makeRecheck({ findingId: 'a1', widths: { 390: 'pass' }, date: '2026-12-21', note: `Observed ${key}` }, a, { sourceRevision: 1, newRevision: 2 });
  const history = { revisions: [rev, V.freezeRevision(b, 1), { ...rev, recipient: b.name }], rechecks: [recheck, { ...recheck, reportId: b.id }, { ...recheck, findingId: 'not-ours' }] };
  a.findings = [];
  const snap = V.makeSnapshot(a, { revision: 2, type: 'json', history });
  history.rechecks.length = 0;
  const json = V.exportSnapshotJson(snap, key);
  const out = JSON.parse(json);
  assert.equal(out.audit.findings.length, 0);
  assert.equal(out.revisions.length, 1);
  assert.equal(out.revisions[0].audit.findings[0].title, 'Fix a1');
  assert.deepEqual(out.rechecks.map((r) => [r.findingId, r.note, r.outcome]), [['a1', 'Observed [key hidden]', 'unable']]);
  assert.doesNotMatch(json, /private annotation|privateNote|synthetic-test-secret|beta/);
  assert.equal(V.makeSnapshot(DEMOS[0], { revision: 1, type: 'json', history }).history, undefined);
  assert.equal(V.makeSnapshot(a, { revision: 2, type: 'share-link', history }).history, undefined);
});

test('09 recheck: the outcome is derived; a partial recheck can never be Verified', () => {
  assert.equal(V.recheckOutcome({ 390: 'pass', 1440: 'pass' }), 'verified');
  assert.equal(V.recheckOutcome({ 390: 'pass' }), 'unable'); assert.equal(V.recheckOutcome({ 390: 'pass', 1440: 'untested' }), 'unable');
  assert.equal(V.recheckOutcome({ 390: 'pass', 1440: 'fail' }), 'still-present'); assert.equal(V.recheckOutcome({ 1440: 'fail' }), 'still-present');
  assert.equal(V.recheckOutcome({}), 'unable'); assert.equal(V.recheckOutcome(null), 'unable');
  const a = client('alpha', [F('a1')]);
  const rc = V.makeRecheck({ findingId: 'a1', widths: { 390: 'pass' }, date: '2026-12-21', note: 'Checked on a phone, form opens.', reason: 'No desktop available', outcome: 'verified' }, a, { sourceRevision: 1, newRevision: 2 });
  assert.equal(rc.outcome, 'unable', 'a supplied "verified" is ignored'); assert.ok(Object.isFrozen(rc));
  assert.deepEqual([rc.widths[390], rc.widths[1440], rc.sourceRevision, rc.newRevision, rc.findingId, rc.reportId], ['pass', 'untested', 1, 2, 'a1', a.id]);
});
test('09 recheck: validation needs a finding, a date, a 10–360 character note, and a reason when unverified', () => {
  const a = client('alpha', [F('a1')]);
  const ok = { findingId: 'a1', widths: { 390: 'pass', 1440: 'pass' }, date: '2026-12-21', note: 'Form opens at both widths.' };
  assert.deepEqual(V.validateRecheck(ok, a), {});
  assert.ok(V.validateRecheck({ ...ok, findingId: 'nope' }, a).findingId);
  assert.ok(V.validateRecheck({ ...ok, date: '21/12/2026' }, a).date);
  assert.ok(V.validateRecheck({ ...ok, note: 'short' }, a).note); assert.ok(V.validateRecheck({ ...ok, note: 'x'.repeat(361) }, a).note);
  assert.ok(V.validateRecheck({ ...ok, widths: { 390: 'pass' } }, a).reason);
  assert.deepEqual(V.validateRecheck({ ...ok, widths: { 390: 'pass' }, reason: 'No desktop to hand' }, a), {});
  assert.ok(V.validateRecheck({ ...ok, widths: {} }, a).widths);
  assert.deepEqual(V.validateRecheck({ ...ok, widths: { 390: 'fail' } }, a), {}, 'an observed failure needs no reason');
});
test('09 recheck: the original finding, evidence and score stay intact', () => {
  const a = client('alpha', [F('a1', 2, { evidence: 'Blank page at 390px' })]);
  const before = JSON.stringify([a, C.tracks(a), C.findingReceipt(a, 'a1')]);
  const m = C.memoryStorage(); const s = V.createStore22(m);
  s.addRecheck(a.id, V.makeRecheck({ findingId: 'a1', widths: { 390: 'pass', 1440: 'pass' }, date: '2026-12-21', note: 'Form opens at both widths.' }, a, { sourceRevision: 1, newRevision: 2 }));
  assert.equal(JSON.stringify([a, C.tracks(a), C.findingReceipt(a, 'a1')]), before);
  const r = V.latestRecheck(s.rechecks(a.id), 'a1');
  assert.equal(r.outcome, 'verified'); assert.ok(/Verified on 2026-12-21 \(revision 1 → 2\); 390px pass, 1440px pass\./.test(V.recheckText(r)));
  assert.deepEqual(Object.keys(V.RECHECK_OUTCOMES), ['not-rechecked', 'verified', 'still-present', 'unable']);
});
