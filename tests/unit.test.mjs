// Unit tests for the pure logic in assets/js/core.js. Run: node --test tests/unit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../assets/js/core.js';
import { DEMOS } from '../assets/js/demos.js';

const F = (o = {}) => C.sanitizeFinding({ title: 'T', category: 'conversion', severity: 'medium', impact: 3, effort: 3, ...o });
const A = (o = {}) => C.sanitizeAudit({ name: 'Acme', url: 'https://acme.test', findings: [], ...o });
const FAKE_LIFT = /[+][0-9]+(\.[0-9]+)?\s?%|[0-9]+(\.[0-9]+)?\s?%\s*(lift|uplift|increase|more|boost|growth)|(lift|uplift|boost)\s+of\s+[0-9]/i;

test('scoring: assessed category starts at 100 and subtracts by severity', () => {
  const a = A({ findings: [F({ severity: 'critical' }), F({ severity: 'high' }), F({ severity: 'medium' }), F({ severity: 'low' })] });
  const c = C.scoreCategory(a, 'conversion');
  assert.equal(c.score, 100 - 24 - 15 - 8 - 3);
  assert.equal(c.basis, 'assessed');
});
test('scoring: never below 0, and unassessed categories are null and excluded', () => {
  const a = A({ findings: Array.from({ length: 9 }, () => F({ severity: 'critical' })) });
  assert.equal(C.scoreCategory(a, 'conversion').score, 0);
  assert.equal(C.scoreCategory(a, 'seo').score, null);
  assert.equal(C.scoreCategory(a, 'seo').basis, 'none');
  assert.equal(C.tracks(a).guided.score, 0);
  assert.equal(C.tracks(a).auto.score, null);
  assert.equal(C.tracks(A()).guided.score, null);
  assert.equal('overall' in C.scoreAudit(a), false);
});
test('scoring: each track is the weighted average of its own categories, never of the other track', () => {
  const a = A({ findings: [F({ category: 'conversion', severity: 'critical' }), F({ category: 'seo', severity: 'low' })] });
  const s = C.scoreAudit(a);
  const w = (id) => C.categoryById(id).weight;
  assert.equal(s.tracks.guided.score, Math.round((76 * w('conversion') + 97 * w('seo')) / (w('conversion') + w('seo'))));
  const m = C.scoreAudit(A({ measured: { performance: { value: 10, source: 'Lab run' } }, findings: [F({ category: 'conversion', severity: 'critical' })] }));
  assert.deepEqual([m.tracks.auto.score, m.tracks.guided.score], [10, 76]);
  assert.equal('overall' in m, false);
});
test('scoring: bands', () => {
  assert.equal(C.band(null).id, 'none');
  assert.equal(C.band(95).id, 'strong');
  assert.equal(C.band(10).id, 'critical');
});

test('measured/assessed: a measured score needs a number and a named source', () => {
  const withSource = A({ measured: { performance: { value: 41, source: 'Lab run, 2 May' } } });
  assert.deepEqual([C.scoreCategory(withSource, 'performance').score, C.scoreCategory(withSource, 'performance').basis], [41, 'measured']);
  const noSource = A({ measured: { performance: { value: 41, source: '  ' } } });
  assert.equal(C.scoreCategory(noSource, 'performance').basis, 'none');
});
test('measured/assessed: finding labels and overall basis', () => {
  assert.equal(C.findingLabel(F()), 'Assessed');
  assert.equal(C.findingLabel(F({ basis: 'measured', source: 'Tool X' })), 'Measured');
  assert.equal(C.findingLabel(F({ basis: 'measured', source: '' })), 'Assessed');
  assert.equal(C.scoreAudit(A({ findings: [F()] })).basis, 'assessed');
  assert.equal(C.scoreAudit(A({ measured: { seo: { value: 80, source: 'Tool' } } })).basis, 'measured');
  assert.equal(C.scoreAudit(A({ findings: [F()], measured: { seo: { value: 80, source: 'Tool' } } })).basis, 'mixed');
  assert.equal(C.basisLabel('mixed'), 'Assessed + Measured');
});
test('measured/assessed: a real-client audit is never a demo and never gains a measured score by itself', () => {
  const d = C.emptyDraft();
  Object.assign(d.fields, { name: 'Real Co', url: 'realco.com' });
  d.findings = [F({ title: 'Slow checkout' })];
  const a = C.draftToAudit(d);
  assert.equal(a.demo, false);
  assert.ok(C.scoreAudit(a).categories.every((c) => c.basis !== 'measured'));
  assert.equal(C.verdict(a).modeLabel, 'Client audit');
});

test('revenue ranking: baseline and ordering by estimated revenue', () => {
  const a = A({ visitors: 10000, convRate: 2, aov: 50, findings: [F({ id: 'lo', impact: 1 }), F({ id: 'hi', impact: 5, severity: 'critical' }), F({ id: 'mid', impact: 3 })] });
  assert.equal(C.baselineRevenue(a), 10000);
  const r = C.rankFixes(a);
  assert.deepEqual(r.map((x) => x.finding.id), ['hi', 'mid', 'lo']);
  assert.deepEqual(r.map((x) => x.rank), [1, 2, 3]);
  assert.ok(r[0].revenue > r[1].revenue && r[1].revenue > r[2].revenue);
});
test('revenue ranking: without figures there is no currency estimate but order still holds; ties go to lower effort', () => {
  const a = A({ findings: [F({ id: 'hard', impact: 4, effort: 5 }), F({ id: 'easy', impact: 4, effort: 1 })] });
  assert.equal(C.baselineRevenue(a), null);
  const r = C.rankFixes(a);
  assert.ok(r.every((x) => x.revenue === null));
  assert.deepEqual(r.map((x) => x.finding.id), ['easy', 'hard']);
});
test('tiers: Do first / Plan next / Tidy / Monitor, revenue-ranked inside each tier', () => {
  assert.equal(C.tierOf(F({ impact: 5, effort: 2 })), 'do-first');
  assert.equal(C.tierOf(F({ impact: 1, effort: 5, severity: 'critical' })), 'do-first');
  assert.equal(C.tierOf(F({ impact: 4, effort: 5 })), 'plan-next');
  assert.equal(C.tierOf(F({ impact: 3, effort: 2 })), 'plan-next');
  assert.equal(C.tierOf(F({ impact: 2, effort: 1 })), 'tidy');
  assert.equal(C.tierOf(F({ impact: 2, effort: 4 })), 'monitor');
  assert.deepEqual(C.TIERS.map((t) => t.label), ['Do first', 'Plan next', 'Tidy', 'Monitor']);
  for (const d of DEMOS) {
    const a = C.sanitizeAudit(d);
    const tiers = C.tieredFixes(a);
    assert.equal(tiers.flatMap((t) => t.items).length, a.findings.length);
    tiers.forEach((t) => t.items.forEach((x, i) => { if (i) assert.ok(t.items[i - 1].weight >= x.weight, `${d.name} ${t.label}`); }));
    assert.deepEqual(C.orderedFixes(a).map((x) => x.order), a.findings.map((_, i) => i + 1));
  }
});

test('validation: URL is forgiving and strict where it matters', () => {
  assert.equal(C.normalizeUrl('example.com').url, 'https://example.com');
  assert.equal(C.normalizeUrl('  HTTP://Example.com/shop ').ok, true);
  for (const bad of ['', 'not a url', 'javascript:alert(1)', 'ftp://x.com']) assert.equal(C.normalizeUrl(bad).ok, false, bad);
});
test('validation: numbers accept common formats and reject junk', () => {
  assert.equal(C.parseNum('12k').value, 12000);
  assert.equal(C.parseNum('1,250').value, 1250);
  assert.equal(C.parseNum('$64').value, 64);
  assert.equal(C.parseNum('1.8%').value, 1.8);
  assert.equal(C.parseNum('').value, null);
  assert.equal(C.parseNum('abc').ok, false);
});
test('validation: steps report errors without discarding input', () => {
  const d = C.emptyDraft();
  d.fields.name = '';
  d.fields.url = 'nope';
  const r0 = C.validateStep(0, d);
  assert.equal(r0.ok, false);
  assert.ok(r0.errors.name && r0.errors.url);
  assert.equal(d.fields.url, 'nope');
  d.fields.convRate = '140';
  assert.ok(C.validateStep(1, d).errors.convRate);
  d.fields.m_seo = '88';
  assert.ok(C.validateStep(2, d).errors.ms_seo, 'measured score without a source is rejected');
  d.fields.ms_seo = 'Tool, 1 May';
  assert.equal(C.validateStep(2, d).ok, true);
  assert.equal(C.validateDraft(d).step, 0);
});
test('validation: findings', () => {
  assert.equal(C.validateFinding(F()).ok, true);
  assert.ok(C.validateFinding({ ...F(), title: ' ' }).errors.title);
  assert.ok(C.validateFinding({ ...F(), basis: 'measured', source: '' }).errors.source);
  assert.ok(C.validateFinding({ ...F(), impact: 9 }).errors.impact);
});

test('verdict: sentence, score, top fixes, CTA and labels', () => {
  const demo = C.sanitizeAudit(DEMOS[0]);
  const v = C.verdict(demo);
  assert.equal(v.demo, true);
  assert.equal(v.modeLabel, 'Fictional demo');
  assert.ok(v.sentence.startsWith(demo.name));
  assert.ok(!/\d/.test(v.sentence), 'verdict sentence carries no numbers');
  assert.equal(v.topFixes.length, 3);
  assert.equal(v.cta, 'work@anuragtyagi.tech');
  const text = C.verdictText(demo);
  assert.ok(text.startsWith('FICTIONAL DEMO'));
  assert.ok(text.indexOf(v.sentence) < text.indexOf('Automated track:'), 'verdict comes before the scores');
  assert.ok(text.includes('Guided track:'));
  assert.ok(!/Overall|Score:/.test(text), 'no combined score line');
  assert.ok(text.includes('work@anuragtyagi.tech'));
  const empty = C.verdict(A());
  assert.equal('score' in empty, false);
  assert.deepEqual(empty.tracks.map((t) => t.score), [null, null]);
  assert.equal(empty.band.id, 'none');
  assert.ok(!C.verdictText(A()).includes('FICTIONAL'));
});
test('verdict: mailto is prefilled with the verdict', () => {
  const a = A({ findings: [F({ severity: 'critical', title: 'Broken checkout' })] });
  const m = C.mailtoFor(a);
  assert.ok(m.startsWith('mailto:work@anuragtyagi.tech?subject='));
  const q = new URLSearchParams(m.split('?')[1]);
  assert.ok(q.get('subject').includes('Acme'));
  assert.ok(q.get('body').includes(C.verdict(a).sentence));
  assert.ok(new URLSearchParams(C.mailtoFor(C.sanitizeAudit(DEMOS[1])).split('?')[1]).get('subject').includes('fictional demo'));
});
test('verdict card spec: 1200 x 630, demo stamp only for demos', () => {
  const demo = C.cardSpec(C.sanitizeAudit(DEMOS[2]));
  assert.deepEqual([demo.width, demo.height], [1200, 630]);
  assert.equal(demo.stamp, 'FICTIONAL DEMO');
  assert.equal(C.cardSpec(A({ findings: [F()] })).stamp, null);
});

test('receipts: every score and every finding has evidence/source/method', () => {
  for (const d of DEMOS) {
    const a = C.sanitizeAudit(d);
    const all = C.allReceipts(a);
    assert.equal(all.length, 2 + C.CATEGORIES.length + a.findings.length);
    assert.deepEqual(all.slice(0, 2).map((r) => r.id), ['track-auto', 'track-guided']);
    all.forEach((r) => { assert.ok(r.title && r.method && r.source, `${d.name}: ${r.title}`); assert.equal(r.demo, true); });
  }
  const a = A({ measured: { performance: { value: 55, source: 'Lab run' } }, findings: [F({ id: 'x', basis: 'measured', source: 'Server log' })] });
  assert.equal(C.scoreReceipt(a, 'performance').provenance, 'measured');
  assert.equal(C.scoreReceipt(a, 'performance').source, 'Lab run');
  assert.equal(C.findingReceipt(a, 'x').source, 'Server log');
  assert.equal(C.findingReceipt(a, 'missing'), null);
});

test('demos: exactly six, all fictional, on reserved .example domains', () => {
  assert.equal(DEMOS.length, 6);
  assert.equal(new Set(DEMOS.map((d) => d.id)).size, 6);
  DEMOS.forEach((d) => { assert.equal(d.demo, true); assert.match(d.url, /\.example$/); });
  assert.equal(C.mergeDemos([], DEMOS).filter((a) => a.demo).length, 6);
});

test('honesty: no fake percentage-lift strings in any generated output', () => {
  const audits = [...DEMOS.map(C.sanitizeAudit), A({ findings: [F(), F({ impact: 5 })] }), A({ visitors: 5000, convRate: 2, aov: 40, findings: [F({ impact: 5 })] })];
  for (const a of audits) {
    const out = [C.verdictText(a), JSON.stringify(C.verdict(a)), JSON.stringify(C.allReceipts(a)), JSON.stringify(C.cardSpec(a)), decodeURIComponent(C.mailtoFor(a))].join('\n');
    assert.ok(!FAKE_LIFT.test(out), `${a.name}: ${(out.match(FAKE_LIFT) || [])[0]}`);
  }
});
test('honesty: source files make no scanning claims and no percentage-lift claims', () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const ui = ['index.html', 'assets/js/app.js', 'assets/js/core.js', 'assets/js/demos.js'].map(read).join('\n');
  assert.ok(!FAKE_LIFT.test(ui), (ui.match(FAKE_LIFT) || [])[0]);
  const claims = ui.match(/\b(we|auditloop)\s+(scanned|crawled|fetched|analysed|analyzed)\b|\b(scanning|crawling|fetching) (your|the) (site|page)/gi);
  assert.equal(claims, null);
});

test('localStorage: round trip, prefix guard, corrupt data, clear', () => {
  const mem = C.memoryStorage();
  mem.setItem('someone_else', 'keep me');
  const store = C.createStore(mem);
  const audit = A({ visitors: 1000, convRate: 2, aov: 30, findings: [F({ title: 'Round trip', evidence: 'Seen on 1 May' })] });
  assert.equal(store.saveAudits([audit]), true);
  const d = C.emptyDraft();
  d.fields.name = 'Draft Co';
  d.step = 2;
  store.saveDraft(d);
  const back = C.createStore(mem).load();
  assert.deepEqual(back.audits, [audit]);
  assert.equal(back.draft.fields.name, 'Draft Co');
  assert.equal(back.draft.step, 2);
  const keys = Array.from({ length: mem.length }, (_, i) => mem.key(i));
  assert.ok(keys.filter((k) => k !== 'someone_else').every((k) => k.startsWith('auditloop_')), keys.join());
  store.clearAll();
  assert.equal(mem.getItem('someone_else'), 'keep me');
  assert.equal(Array.from({ length: mem.length }, (_, i) => mem.key(i)).filter((k) => k.startsWith('auditloop_')).length, 0);
  mem.setItem(C.KEYS.audits, '{broken');
  const bad = C.createStore(mem).load();
  assert.equal(bad.corrupt, true);
  assert.deepEqual(bad.audits, []);
  assert.equal(mem.getItem(C.KEYS.corruptBackup ?? 'auditloop_corrupt_backup') != null, true);
});
test('localStorage: demos are only persisted once edited; edits survive a merge', () => {
  const all = C.mergeDemos([], DEMOS);
  assert.equal(C.persistable(all).length, 0);
  all[0].edited = true;
  all[0].findings = [];
  const merged = C.mergeDemos(C.persistable(all), DEMOS);
  assert.equal(merged.filter((a) => a.demo).length, 6);
  assert.equal(merged.find((a) => a.id === all[0].id).findings.length, 0);
});
test('editing: reorder keeps every finding', () => {
  assert.deepEqual(C.moveItem(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
  assert.deepEqual(C.moveItem(['a', 'b', 'c'], 2, 5), ['a', 'b', 'c']);
});

/* ---------- v2.1 ---------- */
const q = (href) => { const p = new URLSearchParams(href.split('?')[1]); return { to: href.split('?')[0], subject: p.get('subject'), body: p.get('body') }; };
test('v2.1 tier CTA: mailto names the tier, its top fixes and the verdict', () => {
  for (const d of DEMOS) {
    const a = C.sanitizeAudit(d);
    const v = C.verdict(a);
    for (const t of C.tieredFixes(a)) {
      const m = q(C.mailtoForTier(a, t.id));
      assert.equal(m.to, 'mailto:work@anuragtyagi.tech');
      assert.ok(m.subject.includes(`"${t.label}"`), m.subject);
      assert.ok(m.subject.includes('fictional demo'));
      assert.ok(m.body.includes(v.sentence));
      t.items.slice(0, 3).forEach((r) => assert.ok(m.body.includes(r.finding.title), r.finding.title));
      if (t.items[3]) assert.ok(!m.body.includes(t.items[3].finding.title));
      assert.doesNotMatch(m.body, /[+]\d+(\.\d+)?\s?%|\d\s?%\s*(lift|uplift|increase|boost|growth)/i);
    }
  }
  const client = C.sanitizeAudit({ name: 'Real Co', url: 'https://real.test', findings: [{ title: 'Slow checkout', severity: 'critical', impact: 5, effort: 2 }] });
  const m = q(C.mailtoForTier(client, 'do-first'));
  assert.ok(m.subject.startsWith('Real Co: "Do first" fixes') && !m.subject.includes('demo'));
  assert.ok(m.body.includes('Slow checkout') && m.body.includes('real.test'));
  assert.equal(q(C.mailtoForTier(client, 'nope')).to, 'mailto:work@anuragtyagi.tech');
});
test('v2.1 copy summary: verdict, every score with provenance, tiered fixes, CTA, no % lift', () => {
  const a = C.sanitizeAudit({ name: 'Real Co', url: 'https://real.test', visitors: 1000, convRate: 2, aov: 50,
    measured: { performance: { value: 40, source: 'Lab run' } },
    findings: [{ title: 'Slow checkout', severity: 'critical', impact: 5, effort: 2 }, { title: 'Typos', severity: 'low', impact: 1, effort: 1, category: 'trust' }] });
  const s = C.summaryText(a);
  assert.ok(s.includes(C.verdict(a).sentence));
  assert.match(s, /- Performance: 40\/100, Critical \[Measured\]/);
  assert.match(s, /- Conversion: \d+\/100, \w+ \[Assessed\]/);
  assert.match(s, /- SEO: not assessed/);
  assert.match(s, /Do first:\n {2}1\. Slow checkout/);
  assert.match(s, /Tidy:\n {2}\d\. Typos/);
  assert.ok(s.includes('work@anuragtyagi.tech'));
  assert.ok(!s.includes('FICTIONAL DEMO'));
  assert.doesNotMatch(s, /[+]\d+(\.\d+)?\s?%|\d\s?%\s*(lift|uplift|increase|boost|growth)/i);
  assert.ok(C.summaryText(C.sanitizeAudit(DEMOS[0])).startsWith('FICTIONAL DEMO'));
  assert.match(C.summaryText(C.sanitizeAudit({ name: 'Empty', url: 'https://e.test' })), /No findings recorded yet/);
});
test('v2.1 verdict card spec: 1200 x 630 layout on a 2x backing canvas, provenance counts', () => {
  const spec = C.cardSpec(C.sanitizeAudit(DEMOS[0]));
  assert.deepEqual([spec.width, spec.height, spec.scale, spec.exportWidth, spec.exportHeight], [1200, 630, 2, 2400, 1260]);
  assert.equal(spec.prov.demo, true);
  const a = C.sanitizeAudit({ name: 'Real Co', url: 'https://real.test', measured: { seo: { value: 80, source: 'x' } },
    findings: [{ title: 'A' }, { title: 'B', basis: 'measured', source: 'stopwatch' }] });
  assert.deepEqual(C.provenanceCounts(a), { measured: 2, assessed: 2, demo: false });
  assert.deepEqual(C.provenanceCounts(C.sanitizeAudit({ name: 'E', url: 'https://e.test' })), { measured: 0, assessed: 0, demo: false });
});
