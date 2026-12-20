// v3 unit tests: PageSpeed parsing and mapping, error mapping, provenance rules, verdict blend, cache and comparison.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../assets/js/core.js';

const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const URL1 = 'https://www.w3.org/WAI/demos/bad/before/home.html';
const run1 = () => C.parsePsi(fx('psi-success'), { requestedUrl: URL1, strategy: 'mobile' }).run;
const blank = () => C.sanitizeAudit({ name: 'T', url: URL1 });
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i], get length() { return m.size; }, _m: m }; };

test('request URL: endpoint, four categories, strategy, encoded url, no key', () => {
  const u = new URL(C.psiRequestUrl('https://example.com/a?b=1&c=2', 'desktop'));
  assert.equal(u.origin + u.pathname, 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  assert.equal(u.searchParams.get('url'), 'https://example.com/a?b=1&c=2');
  assert.equal(u.searchParams.get('strategy'), 'desktop');
  assert.deepEqual(u.searchParams.getAll('category'), ['performance', 'accessibility', 'seo', 'best-practices']);
  assert.equal(u.searchParams.has('key'), false);
  assert.equal(new URL(C.psiRequestUrl('https://example.com', 'nonsense')).searchParams.get('strategy'), 'mobile');
});

test('parsePsi maps category scores exactly as returned (0..1 -> 0..100)', () => {
  const j = fx('psi-success');
  const r = C.parsePsi(j, { requestedUrl: URL1 });
  assert.equal(r.ok, true);
  const cats = j.lighthouseResult.categories;
  assert.deepEqual(r.run.scores, {
    performance: Math.round(cats.performance.score * 100), accessibility: Math.round(cats.accessibility.score * 100),
    seo: Math.round(cats.seo.score * 100), bestpractices: Math.round(cats['best-practices'].score * 100),
  });
  assert.deepEqual(r.run.scores, { performance: 74, accessibility: 93, seo: 45, bestpractices: 96 });
  assert.equal(r.run.source, 'Google PageSpeed Insights (Lighthouse lab data)');
  assert.equal(r.run.strategy, 'mobile');
  assert.equal(r.run.measuredAt, new Date(j.analysisUTCTimestamp).toISOString());
  assert.equal(r.run.finalUrl, j.lighthouseResult.finalDisplayedUrl || j.lighthouseResult.finalUrl);
  assert.equal(r.run.lighthouseVersion, j.lighthouseResult.lighthouseVersion);
});

test('parsePsi reports only the lab metrics the response contains', () => {
  const j = fx('psi-success');
  const r = run1();
  const ids = r.metrics.map((m) => m.id);
  assert.deepEqual(ids, ['largest-contentful-paint', 'cumulative-layout-shift', 'total-blocking-time', 'first-contentful-paint', 'speed-index']);
  assert.equal(ids.includes('interaction-to-next-paint'), false, 'INP is not in a lab run, so it is not shown');
  for (const m of r.metrics) {
    assert.equal(m.value, j.lighthouseResult.audits[m.id].numericValue);
    assert.equal(m.display, j.lighthouseResult.audits[m.id].displayValue.replace(/\s+/g, ' '));
  }
});

test('failing audits become findings with defaults derived from audit data', () => {
  const j = fx('psi-success');
  const r = run1();
  assert.ok(r.issues.length > 0 && r.issues.length <= C.PSI_MAX_FINDINGS);
  for (const i of r.issues) {
    const a = j.lighthouseResult.audits[i.auditId];
    assert.ok(a && a.score < 0.9, `${i.auditId} is a failing audit in the response`);
    assert.equal(i.title, a.title.replace(/`/g, ''));
    assert.ok(i.why.length > 20 && i.evidence.includes(i.auditId));
    assert.ok(i.impact >= 1 && i.impact <= 5 && i.effort >= 1 && i.effort <= 5);
  }
  const boot = r.issues.find((i) => i.auditId === 'bootup-time');
  assert.equal(boot.impact, 4, '900 ms estimated saving falls in the 800..1499 band');
  const meta = r.issues.find((i) => i.auditId === 'meta-refresh');
  assert.equal(meta.impact, 4, 'weight 10 in its category');
  const sorted = [...r.issues].sort((x, y) => y.impact - x.impact);
  assert.deepEqual(r.issues.map((i) => i.impact), sorted.map((i) => i.impact));
  assert.equal(r.issues.some((i) => ['largest-contentful-paint', 'total-blocking-time'].includes(i.auditId)), false, 'metrics are not duplicated as findings');
});

test('a clean page yields few findings and no invented ones', () => {
  const r = C.parsePsi(fx('psi-example'), {});
  assert.equal(r.ok, true);
  assert.deepEqual(r.run.scores, { performance: 100, accessibility: 100, seo: 80, bestpractices: 100 });
  assert.deepEqual(r.run.issues.map((i) => i.auditId).sort(), ['link-text', 'meta-description', 'render-blocking-resources', 'uses-long-cache-ttl']);
});

test('error mapping: recorded 429, timeout, network, invalid URL, cancel, unreachable, other HTTP', () => {
  const body = fx('psi-429-recorded');
  const q = C.mapPsiError({ kind: 'http', status: 429, body });
  assert.equal(q.code, 'quota');
  assert.equal(q.status, 429);
  assert.match(q.detail, /Quota exceeded/);
  assert.equal(C.parsePsi(body).error.code, 'quota');
  assert.equal(C.mapPsiError({ kind: 'timeout' }).code, 'timeout');
  assert.match(C.mapPsiError({ kind: 'timeout' }).message, /60 seconds/);
  assert.equal(C.mapPsiError({ kind: 'network', detail: 'Failed to fetch' }).code, 'network');
  assert.equal(C.mapPsiError({ kind: 'network', detail: 'Failed to fetch' }).detail, 'Failed to fetch');
  const inv = C.mapPsiError({ kind: 'invalid-url', detail: 'x' });
  assert.equal(inv.code, 'invalid-url');
  assert.equal(inv.retry, false);
  assert.equal(C.mapPsiError({ kind: 'cancelled' }).code, 'cancelled');
  const un = C.mapPsiError({ kind: 'http', status: 500, body: { error: { code: 500, message: 'Lighthouse returned error: FAILED_DOCUMENT_REQUEST. Lighthouse was unable to reliably load the page you requested.' } } });
  assert.equal(un.code, 'unreachable');
  const h = C.mapPsiError({ kind: 'http', status: 503, body: null });
  assert.equal(h.code, 'http');
  assert.match(h.message, /HTTP 503/);
  for (const e of [q, un, h, inv]) assert.match(e.outcome, /No scores were recorded/);
});

test('no failure path produces a score', () => {
  const rt = fx('psi-success');
  rt.lighthouseResult.runtimeError = { code: 'FAILED_DOCUMENT_REQUEST', message: 'unable to load' };
  const cases = [null, 'text', {}, { lighthouseResult: {} }, { lighthouseResult: { categories: {}, audits: {} } }, fx('psi-429-recorded'), rt];
  for (const c of cases) {
    const r = C.parsePsi(c, {});
    assert.equal(r.ok, false);
    assert.equal(r.run, undefined);
    assert.ok(r.error.title);
  }
  assert.equal(C.parsePsi(rt, {}).error.code, 'unreachable');
  assert.equal(C.parsePsi({ lighthouseResult: { categories: {}, audits: {} } }, {}).error.code, 'no-scores');
  assert.equal(C.parsePsi({}, { origin: 'file' }).error.code, 'bad-file');
});

test('partial categories: the missing one stays unscored and is named', () => {
  const j = fx('psi-success');
  delete j.lighthouseResult.categories.seo;
  j.lighthouseResult.categories.accessibility.score = null;
  const r = C.parsePsi(j, {});
  assert.equal(r.ok, true);
  assert.equal(r.run.scores.seo, null);
  assert.equal(r.run.scores.accessibility, null);
  assert.deepEqual(r.run.missing.sort(), ['accessibility', 'seo']);
  assert.match(r.warnings[0], /left unscored, not estimated/);
  const a = C.applyRun(blank(), r.run);
  assert.equal(C.scoreCategory(a, 'seo').basis, 'none');
  assert.equal(C.scoreCategory(a, 'seo').score, null);
  assert.equal(C.scoreCategory(a, 'performance').basis, 'measured');
});

test('applyRun: measured scores, measured findings, receipts carry source, time, strategy, metrics, link', () => {
  const run = run1();
  const a = C.applyRun(blank(), run);
  const s = C.scoreAudit(a);
  assert.equal(s.basis, 'measured');
  assert.equal(a.findings.length, run.issues.length);
  assert.ok(a.findings.every((f) => C.findingBasis(f) === 'measured' && f.source.includes(C.PSI_SOURCE)));
  assert.equal(C.scoreCategory(a, 'conversion').score, null, 'conversion is never measured by PageSpeed');
  const r = C.scoreReceipt(a, 'performance');
  assert.equal(r.provenance, 'measured');
  const text = JSON.stringify(r);
  for (const needle of [C.PSI_SOURCE, run.measuredAt, 'mobile', run.finalUrl, 'Largest Contentful Paint', '2.7 s', 'Total Blocking Time', 'not field data']) assert.ok(text.includes(needle), needle);
  assert.match(r.link.href, /^https:\/\/pagespeed\.web\.dev\/analysis\?url=/);
  assert.match(C.verdictText(a), /Google PageSpeed Insights \(Lighthouse lab data\)/);
});

test('provenance: rewording a measured finding makes it Assessed; rating changes do not; restoring restores', () => {
  const a = C.applyRun(blank(), run1());
  const f = a.findings[0];
  const orig = f.title;
  f.impact = 1;
  f.effort = 5;
  assert.equal(C.findingBasis(f), 'measured');
  f.title = `${orig} (my words)`;
  assert.equal(C.psiEdited(f), true);
  assert.equal(C.findingBasis(f), 'assessed');
  const rc = C.findingReceipt(a, f.id);
  assert.equal(rc.provenance, 'assessed');
  assert.match(rc.source, /Reworded by the auditor/);
  assert.ok(rc.rows.some((x) => x.label === 'Original Lighthouse wording' && x.value === orig));
  const round = C.sanitizeAudit(JSON.parse(JSON.stringify(a)));
  assert.equal(C.findingBasis(round.findings[0]), 'assessed', 'survives a storage round-trip');
  f.title = orig;
  assert.equal(C.findingBasis(f), 'measured');
  assert.equal(C.findingBasis(C.sanitizeFinding({ title: 'x', basis: 'measured', source: '' })), 'assessed', 'measured without a source is never measured');
});

test('conversion checklist: weighted score, generated findings, receipts', () => {
  assert.equal(C.checkScore({}).score, null);
  let a = blank();
  for (const k of C.CHECKS) a = C.setCheck(a, k.id, 'pass');
  assert.equal(C.scoreCategory(a, 'conversion').score, 100);
  assert.equal(a.findings.length, 0);
  a = C.setCheck(a, 'hero-clear', 'fail');
  a = C.setCheck(a, 'trust-proof', 'partial');
  a = C.setCheck(a, 'contact-route', 'na');
  const total = C.CHECKS.reduce((s, k) => s + k.weight, 0) - 2;
  const earned = total - 3 - 1;
  const c = C.scoreCategory(a, 'conversion');
  assert.equal(c.score, Math.round((earned / total) * 100));
  assert.equal(c.basis, 'assessed');
  assert.equal(a.findings.length, 2);
  assert.ok(a.findings.every((f) => f.category === 'conversion' && C.findingBasis(f) === 'assessed' && f.check));
  assert.match(C.scoreReceipt(a, 'conversion').method, /auditor's judgement, not a tool reading/);
  a = C.setCheck(a, 'hero-clear', 'pass');
  assert.equal(a.findings.length, 1, 'passing a check removes its untouched finding');
  a.findings[0].title = 'My own wording';
  a = C.setCheck(a, 'trust-proof', 'pass');
  assert.equal(a.findings.length, 1, 'a retitled finding is the auditor\'s and is kept');
});

test('dual track: measured PageSpeed categories and assessed checks are scored separately, never blended', () => {
  let a = C.applyRun(blank(), run1());
  for (const k of C.CHECKS) a = C.setCheck(a, k.id, 'fail');
  const s = C.scoreAudit(a);
  const by = Object.fromEntries(s.categories.map((c) => [c.id, c]));
  for (const id of ['performance', 'seo', 'accessibility', 'bestpractices']) assert.equal(by[id].basis, 'measured');
  const w = Object.fromEntries(C.CATEGORIES.map((c) => [c.id, c.weight]));
  const exp = Math.round((74 * w.performance + 45 * w.seo + 93 * w.accessibility + 96 * w.bestpractices) / (w.performance + w.seo + w.accessibility + w.bestpractices));
  const t = C.tracks(a);
  assert.equal(t.auto.score, exp);
  assert.equal(t.guided.score, 0);
  assert.ok(t.auto.categories.every((c) => c.basis === 'measured'));
  assert.ok(t.guided.categories.every((c) => c.basis === 'assessed'));
  // No combined number exists on any scoring object or in any text output.
  const v = C.verdict(a);
  for (const o of [s, v, t, C.cardSpec(a)]) for (const k of ['overall', 'score', 'scoreText', 'blended', 'combined']) assert.equal(k in o, false, k);
  for (const txt of [C.verdictText(a), C.summaryText(a), decodeURIComponent(C.mailtoFor(a))]) {
    assert.ok(!/overall/i.test(txt));
    assert.ok(txt.includes(`Automated track: ${exp}/100`) && txt.includes('Guided track: 0/100'));
  }
  assert.equal(C.scoreReceipt(a, 'overall'), null);
  assert.equal(C.scoreReceipt(a, 'track-auto').provenance, 'measured');
  assert.equal(C.scoreReceipt(a, 'track-guided').provenance, 'assessed');
  assert.equal(C.findingBasis(a.findings.find((f) => f.check)), 'assessed');
  assert.equal(C.findingBasis(a.findings.find((f) => f.psi)), 'measured');
  // Changing the guided answers never moves the automated score, and vice versa.
  let b = a;
  for (const k of C.CHECKS) b = C.setCheck(b, k.id, 'pass');
  assert.equal(C.tracks(b).auto.score, exp);
  assert.equal(C.tracks(b).guided.score, 100);
  assert.equal(C.tracks(C.removeRun(b)).guided.score, 100);
});

test('dual track: coverage and confidence state what ran and why', () => {
  const none = C.tracks(blank());
  assert.deepEqual([none.auto.coverage.ran, none.auto.coverage.of, none.auto.confidence.level], [0, 5, 'none']);
  assert.deepEqual([none.guided.coverage.ran, none.guided.coverage.of, none.guided.confidence.level], [0, 16, 'none']);
  const psi = C.applyRun(blank(), run1());
  const t1 = C.tracks(psi);
  assert.deepEqual([t1.auto.coverage.ran, t1.auto.confidence.level], [4, 'medium']);
  assert.match(t1.auto.confidence.reason, /4 of 5/);
  const dns = { domain: 'w3.org', checkedAt: '2026-12-20T10:00:00.000Z', checks: C.DNS_CHECKS.map((k) => C.parseDns({ Status: 0 }, k, 'www.w3.org')) };
  const full = C.tracks(C.applyDns(psi, dns));
  assert.deepEqual([full.auto.coverage.ran, full.auto.confidence.level], [5, 'high']);
  const imp = C.parsePsi(fx('psi-success'), { origin: 'file', fileName: 'r.json' }).run;
  const ti = C.tracks(C.applyDns(C.applyRun(blank(), imp), dns));
  assert.equal(ti.auto.confidence.level, 'medium');
  assert.match(ti.auto.confidence.reason, /imported/i);
  // DNS that could not be checked does not count as coverage.
  const failed = { ...dns, checks: C.DNS_CHECKS.map((k) => C.dnsFail(k, 'www.w3.org', 'x')) };
  assert.equal(C.tracks(C.applyDns(psi, failed)).auto.coverage.ran, 4);
  let g = blank();
  C.CHECKS.slice(0, 4).forEach((k) => { g = C.setCheck(g, k.id, 'pass'); });
  assert.deepEqual([C.tracks(g).guided.coverage.ran, C.tracks(g).guided.confidence.level], [4, 'low']);
  C.CHECKS.forEach((k) => { g = C.setCheck(g, k.id, 'partial'); });
  assert.deepEqual([C.tracks(g).guided.coverage.ran, C.tracks(g).guided.confidence.level], [16, 'high']);
});

test('guided checks: exactly 16, four answers, notes, findings from fail/partial, transparent score', () => {
  assert.equal(C.CHECKS.length, 16);
  assert.equal(new Set(C.CHECKS.map((k) => k.id)).size, 16);
  assert.deepEqual(Object.keys(C.CHECK_ANSWERS).sort(), ['fail', 'na', 'partial', 'pass']);
  const groups = new Set(C.CHECKS.map((k) => k.group));
  assert.ok(groups.size >= 6, [...groups].join());
  let a = blank();
  const [k1, k2, k3, k4] = C.CHECKS;
  a = C.setCheck(a, k1.id, 'pass'); a = C.setCheck(a, k2.id, 'partial'); a = C.setCheck(a, k3.id, 'fail'); a = C.setCheck(a, k4.id, 'na');
  const cs = C.checkScore(a.checks);
  assert.deepEqual([cs.answered, cs.na, cs.total], [3, 1, 16]);
  assert.equal(cs.score, Math.round(((k1.weight + 0.5 * k2.weight) / (k1.weight + k2.weight + k3.weight)) * 100));
  assert.deepEqual(a.findings.filter((f) => f.check).map((f) => f.check).sort(), [k2.id, k3.id].sort());
  a = C.setCheckNote(a, k3.id, 'Checked on a phone, 20 Dec');
  assert.equal(a.checkNotes[k3.id], 'Checked on a phone, 20 Dec');
  assert.equal(C.sanitizeAudit(JSON.parse(JSON.stringify(a))).checkNotes[k3.id], 'Checked on a phone, 20 Dec');
  assert.ok(JSON.stringify(C.allReceipts(a)).includes('Checked on a phone, 20 Dec'));
  a = C.setCheck(a, k3.id, 'pass');
  assert.equal(a.findings.some((f) => f.check === k3.id), false);
});

test('DNS: request URLs, success, no record, NXDOMAIN, failure; a failed query is never a finding', () => {
  const [spf, dmarc, mx] = C.DNS_CHECKS;
  assert.equal(C.dnsRequestUrl('acme.test', spf), 'https://dns.google/resolve?name=acme.test&type=TXT');
  assert.equal(C.dnsRequestUrl('acme.test', dmarc), 'https://dns.google/resolve?name=_dmarc.acme.test&type=TXT');
  assert.equal(C.dnsRequestUrl('acme.test', mx), 'https://dns.google/resolve?name=acme.test&type=MX');
  assert.equal(C.dnsDomain('https://www.Acme.test:8080/x?y'), 'acme.test');
  assert.equal(C.dnsDomain('https://shop.acme.test/'), 'shop.acme.test');
  assert.equal(C.dnsDomain('https://192.168.1.1/'), '');
  assert.equal(C.dnsDomain('http://localhost:3000'), '');
  const ok = C.parseDns({ Status: 0, Answer: [{ name: 'acme.test.', type: 16, data: '"google-site-verification=abc"' }, { name: 'acme.test.', type: 16, data: '"v=spf1 include:_spf.google.com" " ~all"' }] }, spf, 'acme.test');
  assert.equal(ok.status, 'found');
  assert.deepEqual(ok.records, ['v=spf1 include:_spf.google.com ~all']);
  const okMx = C.parseDns({ Status: 0, Answer: [{ type: 15, data: '10 mail.acme.test.' }, { type: 5, data: 'ignored.' }] }, mx, 'acme.test');
  assert.deepEqual([okMx.status, okMx.records], ['found', ['10 mail.acme.test.']]);
  const none = C.parseDns({ Status: 0, Answer: [{ type: 16, data: '"unrelated"' }] }, dmarc, 'acme.test');
  assert.equal(none.status, 'none');
  const nx = C.parseDns({ Status: 3 }, dmarc, 'acme.test');
  assert.equal(nx.status, 'none');
  assert.match(nx.reason, /NXDOMAIN/);
  assert.equal(C.parseDns({ Status: 2 }, spf, 'acme.test').status, 'failed');
  assert.equal(C.parseDns('garbage', spf, 'acme.test').status, 'failed');
  assert.equal(C.parseDns({}, spf, 'acme.test').status, 'failed');
  const fail = C.dnsFail(mx, 'acme.test', 'No answer within 15 seconds.');
  assert.equal(fail.status, 'failed');

  const base = C.sanitizeAudit({ name: 'Acme', url: 'https://acme.test' });
  const at = '2026-12-20T10:00:00.000Z';
  const a = C.applyDns(base, { domain: 'acme.test', checkedAt: at, checks: [ok, none, fail] });
  assert.equal(a.dns.source, 'Google Public DNS (dns.google)');
  assert.equal(a.dns.checkedAt, at);
  const gen = a.findings.filter((f) => f.dns);
  assert.deepEqual(gen.map((f) => f.dns.rule), ['dmarc-missing'], 'only the successful no-record query makes a finding');
  assert.equal(C.findingBasis(gen[0]), 'measured');
  assert.equal(gen[0].source, 'Google Public DNS (dns.google)');
  assert.equal(gen[0].category, 'email');
  const r = C.dnsReceipt(a, 'spf');
  assert.equal(r.provenance, 'measured');
  assert.ok(r.source.startsWith('Google Public DNS (dns.google)'));
  assert.deepEqual(r.raw, ['v=spf1 include:_spf.google.com ~all']);
  assert.ok(JSON.stringify(r).includes(at));
  assert.match(C.dnsStatusText(a.dns.checks[2]), /could not check/i);
  // all failed: no findings at all, and not counted as coverage
  const allFail = C.applyDns(base, { domain: 'acme.test', checkedAt: at, checks: C.DNS_CHECKS.map((k) => C.dnsFail(k, 'acme.test', 'network')) });
  assert.equal(allFail.findings.length, 0);
  assert.equal(C.tracks(allFail).auto.coverage.ran, 0);
  // editing the substance of a DNS finding makes it Assessed; re-check replaces only untouched ones
  const edited = { ...a, findings: a.findings.map((f) => (f.dns ? { ...f, title: 'My own words' } : f)) };
  assert.equal(C.findingBasis(C.sanitizeAudit(edited).findings[0]), 'assessed');
  assert.equal(C.removeDns(a).findings.length, 0);
  assert.equal(C.removeDns(a).dns, null);
  // changing the audited domain drops the DNS results
  assert.equal(C.allReceipts(a).filter((x) => x.kind === 'dns').length, 3);
});

test('findings register: owner, status and private note persist; unknown status falls back to open', () => {
  assert.deepEqual(C.STATUSES.map((s) => s.id), ['open', 'in-progress', 'done', 'wont-fix']);
  const f = C.sanitizeFinding({ title: 'X', owner: ' Priya ', status: 'done', privateNote: 'client is touchy' });
  assert.deepEqual([f.owner.trim(), f.status, f.privateNote], ['Priya', 'done', 'client is touchy']);
  assert.equal(C.sanitizeFinding({ title: 'X', status: 'bogus' }).status, 'open');
  assert.equal(C.sanitizeFinding({ title: 'X' }).status, 'open');
  const a = C.sanitizeAudit({ name: 'A', url: 'https://a.test', findings: [f] });
  const back = C.sanitizeAudit(JSON.parse(JSON.stringify(a)));
  assert.deepEqual([back.findings[0].owner.trim(), back.findings[0].status], ['Priya', 'done']);
  assert.equal(C.statusById('wont-fix').label, 'Won\'t fix');
});

const SKEY = 'AIzaSyTESTSKEY_do-not-leak_0123456789abcd';
const secretAudit = () => {
  let a = C.applyRun(C.sanitizeAudit({ name: 'Leaky', url: URL1, visitors: 43210, convRate: 2.5, aov: 87, auditor: 'Sam' }), run1());
  a = C.setCheck(a, C.CHECKS[0].id, 'fail');
  a = C.setCheckNote(a, C.CHECKS[0].id, `pasted by mistake ${SKEY}`);
  a.findings.push(C.sanitizeFinding({ title: `Has ${SKEY} in title`, evidence: `and ${SKEY} here`, owner: 'Priya', status: 'in-progress', privateNote: 'PRIVATE-NOTE-XYZ do not show' }));
  return C.sanitizeAudit(a);
};
test('scrubbing: the key and private notes never appear in share state, link, JSON export, texts, receipts or card', async () => {
  const a = secretAudit();
  const link = await C.shareLink(a, 'https://anuragtyagi-si.github.io/auditloop-app/#/audit/x', SKEY);
  const decoded = await C.decodeShare(link.url.split('#/s/')[1]);
  const artefacts = {
    shareState: JSON.stringify(C.shareState(a, SKEY)), url: link.url, decoded: JSON.stringify(decoded),
    exportJson: C.exportJson(a, SKEY),
  };
  for (const [name, text] of Object.entries(artefacts)) {
    assert.ok(!text.includes(SKEY), `${name} leaks the key`);
    assert.ok(!text.includes('PRIVATE-NOTE-XYZ'), `${name} leaks a private note`);
    assert.ok(!/43210/.test(text), `${name} leaks traffic figures`);
  }
  for (const [name, text] of Object.entries({ verdict: C.verdictText(a), summary: C.summaryText(a), mailto: decodeURIComponent(C.mailtoFor(a)), receipts: JSON.stringify(C.allReceipts(a)), card: JSON.stringify(C.cardSpec(a)) })) {
    assert.ok(!text.includes('PRIVATE-NOTE-XYZ'), `${name} leaks a private note`);
  }
  assert.ok(!JSON.stringify(a).includes('auditloop_psi_key'));
});
test('share link: round trip restores a read-only audit with both tracks intact', async () => {
  const a = secretAudit();
  const link = await C.shareLink(a, 'https://host.test/app/?x=1#/audit/abc', SKEY);
  assert.ok(link.url.startsWith('https://host.test/app/?x=1#/s/'));
  assert.equal(link.tooLong, false);
  assert.equal(link.length, link.url.length);
  const d = await C.decodeShare(link.url.split('#/s/')[1]);
  assert.equal(d.error, '');
  assert.equal(d.ok, true);
  assert.equal(d.audit.shared, true);
  assert.equal(d.audit.name, 'Leaky');
  assert.deepEqual(C.trackList(d.audit).map((t) => [t.score, t.coverage.ran]), C.trackList(a).map((t) => [t.score, t.coverage.ran]));
  assert.equal(d.audit.findings.length, a.findings.length);
  assert.deepEqual(d.audit.findings.map((f) => [f.owner, f.status]), a.findings.map((f) => [f.owner, f.status]));
  assert.ok(d.audit.findings.every((f) => !f.privateNote));
  assert.deepEqual([d.audit.visitors, d.audit.convRate, d.audit.aov], [null, null, null]);
  assert.equal(d.audit.psi.source, a.psi.source);
  for (const bad of ['', '!!!', 'AAAA', 'eyJ4IjoxfQ']) { const r = await C.decodeShare(bad); assert.ok(r.error, bad); assert.equal(r.audit, null); }
  const big = C.sanitizeAudit({ ...a, findings: Array.from({ length: 60 }, (_, i) => C.sanitizeFinding({ title: `Finding ${i} ${Math.random().toString(36).repeat(8)}`, detail: Array.from({ length: 30 }, () => Math.random().toString(36)).join(' '), evidence: Array.from({ length: 30 }, () => Math.random().toString(36)).join(' ') })) });
  const l2 = await C.shareLink(big, 'https://host.test/', SKEY);
  assert.equal(l2.tooLong, true);
  assert.ok(l2.length > C.SHARE_MAX_URL);
});

test('re-run: delta only from a real previous run; auditor findings kept; untouched generated ones replaced', () => {
  let a = C.applyRun(blank(), run1());
  assert.equal(C.runDelta(a), null, 'no previous run, no comparison');
  a.findings.push(C.sanitizeFinding({ title: 'Mine', category: 'trust' }));
  a.findings[0].title = 'Reworded';
  const keptAudit = a.findings[0].psi.auditId;
  const j = fx('psi-success');
  j.analysisUTCTimestamp = '2026-12-21T09:00:00.000Z';
  j.lighthouseResult.fetchTime = j.analysisUTCTimestamp;
  j.lighthouseResult.categories.performance.score = 0.81;
  j.lighthouseResult.categories.seo.score = 0.4;
  const run2 = C.parsePsi(j, { requestedUrl: URL1 }).run;
  const n = run2.issues.length;
  a = C.applyRun(a, run2);
  const d = C.runDelta(a);
  assert.equal(d.before, run1().measuredAt);
  assert.deepEqual(d.scores.map((x) => [x.id, x.delta, x.text]), [['performance', 7, '+7'], ['accessibility', 0, '0'], ['seo', -5, '-5'], ['bestpractices', 0, '0']]);
  assert.equal(a.findings.filter((f) => f.title === 'Mine').length, 1);
  assert.equal(a.findings.filter((f) => f.title === 'Reworded').length, 1);
  assert.equal(a.findings.filter((f) => f.psi && f.psi.auditId === keptAudit).length, 1, 'no duplicate of the reworded finding');
  assert.equal(a.findings.length, n + 1);
  assert.match(JSON.stringify(C.scoreReceipt(a, 'performance')), /change \+7/);
  // a different address or device is never compared
  const other = C.applyRun(C.sanitizeAudit({ name: 'O', url: 'https://example.org' }), { ...run2, requestedUrl: 'https://example.org' }, run1());
  assert.equal(C.runDelta(other), null);
  const desk = C.applyRun(blank(), { ...run2, strategy: 'desktop' }, run1());
  assert.equal(C.runDelta(desk), null);
});

test('removeRun and address change drop the measurement and what depended on it', () => {
  let a = C.applyRun(blank(), run1());
  a.findings[0].title = 'Reworded';
  const r = C.removeRun(a);
  assert.equal(r.psi, null);
  assert.equal(C.scoreAudit(r).categories.filter((c) => c.basis === 'measured').length, 0);
  assert.equal(r.findings.length, 1);
  const d = C.auditToDraft(a);
  assert.deepEqual(d.locked.sort(), ['accessibility', 'bestpractices', 'performance', 'seo']);
  assert.equal(C.psiBacked(C.draftToAudit(d, a), 'performance'), true, 'editing details keeps the measurement');
  d.fields.url = 'https://another.example';
  const moved = C.draftToAudit(d, a);
  assert.equal(moved.psi, null);
  assert.equal(C.scoreCategory(moved, 'performance').basis === 'measured', false);
});

test('cache: last run per address and device under auditloop_psi_cache, with age text', () => {
  const st = mem();
  const store = C.createStore(st);
  assert.deepEqual(store.loadPsiCache(), {});
  const run = run1();
  assert.equal(store.savePsiRun(run), true);
  assert.ok([...st._m.keys()].every((k) => k.startsWith('auditloop_')));
  assert.ok(st._m.has('auditloop_psi_cache'));
  const hit = store.loadPsiCache()[C.psiCacheKey(URL1, 'mobile')];
  assert.equal(hit.measuredAt, run.measuredAt);
  assert.deepEqual(hit.scores, run.scores);
  assert.equal(store.loadPsiCache()[C.psiCacheKey(URL1, 'desktop')], undefined);
  st.setItem('auditloop_psi_cache', '{"x":{"scores":{"performance":"NaN"}}}');
  assert.deepEqual(store.loadPsiCache(), {}, 'unreadable entries are dropped, not shown');
  const t = Date.parse('2026-12-20T12:00:00Z');
  assert.equal(C.ageText('2026-12-20T11:59:50Z', t), 'just now');
  assert.equal(C.ageText('2026-12-20T11:48:00Z', t), '12 min ago');
  assert.equal(C.ageText('2026-12-20T09:00:00Z', t), '3 h ago');
  assert.equal(C.ageText('2026-12-10T12:00:00Z', t), '10 days ago');
});

test('imported Lighthouse file is labelled as a file, not as a PageSpeed API result', () => {
  const lhr = fx('psi-example').lighthouseResult;
  const r = C.parsePsi(lhr, { origin: 'file' });
  assert.equal(r.ok, true);
  assert.equal(r.run.origin, 'file');
  assert.equal(r.run.source, C.LH_FILE_SOURCE);
  assert.notEqual(r.run.source, C.PSI_SOURCE);
});

test('demos stay fictional and unmeasured by PageSpeed', async () => {
  const { DEMOS } = await import('../assets/js/demos.js');
  assert.equal(DEMOS.length, 6);
  for (const d of DEMOS) { const a = C.sanitizeAudit(d); assert.equal(a.demo, true); assert.equal(a.psi, null); }
});

/* ---------- own API key, file import, 429 routes ---------- */
const KEY = 'TEST-KEY-not-real-0123456789abcdefXYZ';

test('own key: sent only as the key parameter, and only when one is given and well formed', () => {
  assert.equal(new URL(C.psiRequestUrl('https://example.com', 'mobile', KEY)).searchParams.get('key'), KEY);
  assert.equal(new URL(C.psiRequestUrl('https://example.com', 'mobile', '')).searchParams.has('key'), false);
  assert.equal(new URL(C.psiRequestUrl('https://example.com', 'mobile', 'bad key&x=1')).searchParams.has('key'), false);
  assert.equal(C.cleanKey(`  ${KEY}\n`).key, KEY);
  assert.equal(C.cleanKey('short').ok, false);
  assert.equal(C.cleanKey('').ok, false);
});

test('own key: stored under auditloop_psi_key only, cleared on request, never inside audits or cache', () => {
  const st = mem();
  const store = C.createStore(st);
  assert.equal(store.loadKey(), '');
  assert.equal(store.saveKey('nope'), false);
  assert.equal(st.getItem(C.KEYS.psiKey), null);
  assert.equal(store.saveKey(KEY), true);
  assert.equal(C.KEYS.psiKey, 'auditloop_psi_key');
  assert.equal(store.loadKey(), KEY);
  const run = run1();
  const a = C.applyRun(blank(), run, null);
  store.saveAudits([a]);
  store.savePsiRun(run);
  assert.ok(!st.getItem(C.KEYS.audits).includes(KEY));
  assert.ok(!st.getItem(C.KEYS.psiCache).includes(KEY));
  assert.ok(!JSON.stringify(C.allReceipts(a)).includes(KEY));
  assert.ok(!C.verdictText(a).includes(KEY));
  store.clearKey();
  assert.equal(store.loadKey(), '');
  assert.equal(st.getItem(C.KEYS.psiKey), null);
});

test('own key: masked for display and redacted from any error text', () => {
  assert.ok(!C.maskKey(KEY).includes(KEY.slice(0, 20)));
  assert.ok(C.maskKey(KEY).endsWith(KEY.slice(-4)));
  assert.equal(C.redactKey(`bad ${KEY} here`, KEY), 'bad [key hidden] here');
});

test('429 without a key is "quota"; with a key it is "quota-key"; a rejected key is "key-rejected"; none has a score', () => {
  const q = fx('psi-429-recorded');
  const e1 = C.mapPsiError({ kind: 'http', status: 429, body: q });
  assert.equal(e1.code, 'quota');
  assert.match(e1.message, /shared by everyone/);
  const e2 = C.mapPsiError({ kind: 'http', status: 429, body: q, keyed: true });
  assert.equal(e2.code, 'quota-key');
  const e3 = C.mapPsiError({ kind: 'http', status: 400, keyed: true, body: { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } } });
  assert.equal(e3.code, 'key-rejected');
  const e4 = C.mapPsiError({ kind: 'http', status: 403, keyed: true, body: { error: { code: 403, message: 'PageSpeed Insights API has not been used in project 1 before or it is disabled.', status: 'PERMISSION_DENIED' } } });
  assert.equal(e4.code, 'key-rejected');
  assert.equal(C.mapPsiError({ kind: 'http', status: 400, keyed: false, body: { error: { message: 'API key not valid.' } } }).code, 'http');
  for (const e of [e1, e2, e3, e4]) { assert.equal('score' in e, false); assert.equal('scores' in e, false); assert.match(e.outcome, /No scores were recorded/); }
});

test('file import: source is the file name; time and URL come from inside the JSON', () => {
  const j = fx('psi-example');
  const r = C.parsePsi(j, { origin: 'file', fileName: 'client-home.json', now: '2030-01-01T00:00:00.000Z', requestedUrl: 'https://wrong.example/' });
  assert.equal(r.ok, true);
  assert.equal(r.run.origin, 'file');
  assert.equal(r.run.source, 'Imported Lighthouse report file "client-home.json" (lab data)');
  assert.equal(r.run.fileName, 'client-home.json');
  assert.equal(r.run.measuredAt, new Date(j.analysisUTCTimestamp).toISOString());
  assert.equal(r.run.requestedUrl, j.lighthouseResult.requestedUrl);
  const again = C.sanitizeRun(JSON.parse(JSON.stringify(r.run)));
  assert.equal(again.source, r.run.source);
  const a = C.applyRun(C.sanitizeAudit({ name: 'T', url: r.run.requestedUrl }), r.run, null);
  assert.match(C.scoreReceipt(a, 'performance').source, /client-home\.json/);
  // a bare Lighthouse report (no PSI envelope) works too
  assert.equal(C.parsePsi(j.lighthouseResult, { origin: 'file', fileName: 'lhr.json' }).ok, true);
});

test('file import: anything that is not a Lighthouse report is rejected, with the reason, and yields no run', () => {
  const lhr = fx('psi-example').lighthouseResult;
  const cases = [
    [null, /not a Lighthouse report/], ['text', /not a Lighthouse report/], [[1, 2], /not a Lighthouse report/], [{ hello: 1 }, /not a Lighthouse report/],
    [{ categories: {}, audits: {} }, /not a Lighthouse report/],
    [{ ...lhr, fetchTime: undefined }, /does not say when it was run/],
    [{ ...lhr, fetchTime: 'yesterday' }, /does not say when it was run/],
    [{ ...lhr, requestedUrl: undefined, finalUrl: undefined, finalDisplayedUrl: undefined }, /does not name the page/],
  ];
  for (const [json, re] of cases) {
    const r = C.parsePsi(json, { origin: 'file', fileName: 'x.json' });
    assert.equal(r.ok, false);
    assert.equal(r.error.code, 'bad-file');
    assert.match(`${r.error.title} ${r.error.detail}`, re);
    assert.equal(r.run, undefined);
  }
});

test('file import: a category missing from the file stays missing', () => {
  const lhr = structuredClone(fx('psi-example').lighthouseResult);
  delete lhr.categories.seo;
  delete lhr.categories['best-practices'];
  const r = C.parsePsi(lhr, { origin: 'file', fileName: 'two.json' });
  assert.equal(r.ok, true);
  assert.equal(r.run.scores.seo, null);
  assert.equal(r.run.scores.bestpractices, null);
  assert.deepEqual(r.run.missing, ['seo', 'bestpractices']);
  const a = C.applyRun(C.sanitizeAudit({ name: 'T', url: r.run.requestedUrl }), r.run, null);
  const cats = Object.fromEntries(C.scoreAudit(a).categories.map((c) => [c.id, c.score]));
  assert.equal(cats.seo, null);
  assert.equal(cats.bestpractices, null);
  for (const c of Object.keys(lhr.categories)) delete lhr.categories[c];
  assert.equal(C.parsePsi(lhr, { origin: 'file', fileName: 'none.json' }).error.code, 'no-scores');
});
