// AuditLoop v3 — pure logic (no DOM). Shared by the app and the unit tests.

export const KEY_PREFIX = 'auditloop_';
export const KEYS = Object.freeze({
  audits: 'auditloop_audits',
  draft: 'auditloop_draft',
  version: 'auditloop_version',
  backup: 'auditloop_corrupt_backup',
  psiCache: 'auditloop_psi_cache',
  psiKey: 'auditloop_psi_key',
});
export const SCHEMA_VERSION = 3;
export const CTA_EMAIL = 'work@anuragtyagi.tech';

export const CATEGORIES = Object.freeze([
  { id: 'conversion', label: 'Conversion', weight: 30 },
  { id: 'performance', label: 'Performance', weight: 25 },
  { id: 'seo', label: 'SEO', weight: 20 },
  { id: 'accessibility', label: 'Accessibility', weight: 15 },
  { id: 'bestpractices', label: 'Best practices', weight: 10 },
  { id: 'trust', label: 'Trust & content', weight: 10 },
]);
export const SEVERITIES = Object.freeze([
  { id: 'critical', label: 'Critical', penalty: 24, mult: 1.25 },
  { id: 'high', label: 'High', penalty: 15, mult: 1 },
  { id: 'medium', label: 'Medium', penalty: 8, mult: 0.8 },
  { id: 'low', label: 'Low', penalty: 3, mult: 0.55 },
]);
// Model weight per impact level: the share of baseline monthly revenue the model treats as at stake.
// It only orders fixes and sizes a labelled estimate. It is never shown as a promised lift.
export const IMPACT_WEIGHT = Object.freeze({ 1: 0.004, 2: 0.01, 3: 0.025, 4: 0.05, 5: 0.08 });
export const TIERS = Object.freeze([
  { id: 'do-first', label: 'Do first', blurb: 'High impact with manageable effort, or critical severity.' },
  { id: 'plan-next', label: 'Plan next', blurb: 'Worth doing, but needs real effort. Schedule it.' },
  { id: 'tidy', label: 'Tidy', blurb: 'Small effort, modest impact. Batch these together.' },
  { id: 'monitor', label: 'Monitor', blurb: 'Modest impact for the effort. Watch it, do not prioritise it.' },
]);
export const CURRENCIES = Object.freeze(['USD', 'EUR', 'GBP', 'INR', 'AUD', 'CAD']);

// Findings from DNS checks sit in their own category. It has no score, so a measured DNS finding never moves an assessed score.
export const EMAIL_CATEGORY = Object.freeze({ id: 'email', label: 'Email & domain', weight: 0 });
export const FINDING_CATEGORIES = Object.freeze([...CATEGORIES, EMAIL_CATEGORY]);
export const STATUSES = Object.freeze([
  { id: 'open', label: 'Open' },
  { id: 'in-progress', label: 'In progress' },
  { id: 'done', label: 'Done' },
  { id: 'wont-fix', label: 'Won\'t fix' },
]);
export const statusById = (id) => STATUSES.find((x) => x.id === id) || STATUSES[0];
const CAT_IDS = CATEGORIES.map((c) => c.id);
const FCAT_IDS = FINDING_CATEGORIES.map((c) => c.id);
const SEV_IDS = SEVERITIES.map((s) => s.id);
const str = (v) => (v == null ? '' : String(v));
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const clampInt = (v, lo, hi, dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? clamp(n, lo, hi) : dflt;
};
const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

export const categoryById = (id) => FINDING_CATEGORIES.find((c) => c.id === id) || CATEGORIES[0];
export const severityById = (id) => SEVERITIES.find((s) => s.id === id) || SEVERITIES[2];

let idCounter = 0;
export function newId(prefix = 'a') {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* ---------- sanitising ---------- */

export function sanitizeFinding(r = {}) {
  return {
    id: str(r.id) || newId('f'),
    title: str(r.title).slice(0, 160),
    detail: str(r.detail).slice(0, 1200),
    evidence: str(r.evidence).slice(0, 1200),
    category: FCAT_IDS.includes(r.category) ? r.category : 'conversion',
    severity: SEV_IDS.includes(r.severity) ? r.severity : 'medium',
    impact: clampInt(r.impact, 1, 5, 3),
    effort: clampInt(r.effort, 1, 5, 3),
    basis: r.basis === 'measured' ? 'measured' : 'assessed',
    source: str(r.source).slice(0, 200),
    owner: str(r.owner).slice(0, 80),
    status: STATUSES.some((x) => x.id === r.status) ? r.status : 'open',
    // Private note: stays in this browser. Left out of share links, reports, prints, cards and emails.
    privateNote: str(r.privateNote).slice(0, 600),
    ...(r.dns && typeof r.dns === 'object' && str(r.dns.rule) ? { dns: {
      rule: str(r.dns.rule).slice(0, 40),
      title: str(r.dns.title).slice(0, 160),
      detail: str(r.dns.detail).slice(0, 1200),
      evidence: str(r.dns.evidence).slice(0, 1200),
    } } : {}),
    ...(r.psi && typeof r.psi === 'object' && str(r.psi.auditId) ? { psi: {
      auditId: str(r.psi.auditId).slice(0, 80),
      title: str(r.psi.title).slice(0, 160),
      detail: str(r.psi.detail).slice(0, 1200),
      evidence: str(r.psi.evidence).slice(0, 1200),
      impact: clampInt(r.psi.impact, 1, 5, 3),
      effort: clampInt(r.psi.effort, 1, 5, 3),
      why: str(r.psi.why).slice(0, 300),
    } } : {}),
    ...(str(r.check) ? { check: str(r.check).slice(0, 40), checkTitle: str(r.checkTitle).slice(0, 160) } : {}),
  };
}

export function sanitizeAudit(r = {}) {
  const measured = {};
  for (const id of CAT_IDS) {
    const m = (r.measured && r.measured[id]) || {};
    const v = numOrNull(m.value);
    measured[id] = { value: v == null ? null : clamp(Math.round(v), 0, 100), source: str(m.source).slice(0, 200) };
  }
  return {
    id: str(r.id) || newId('a'),
    demo: r.demo === true,
    edited: r.edited === true,
    name: str(r.name).slice(0, 120),
    url: str(r.url).slice(0, 500),
    industry: str(r.industry).slice(0, 120),
    auditor: str(r.auditor).slice(0, 120),
    date: /^\d{4}-\d{2}-\d{2}$/.test(str(r.date)) ? r.date : today(),
    currency: CURRENCIES.includes(r.currency) ? r.currency : 'USD',
    visitors: numOrNull(r.visitors),
    convRate: numOrNull(r.convRate) == null ? null : clamp(r.convRate, 0, 100),
    aov: numOrNull(r.aov),
    measured,
    psi: sanitizeRun(r.psi),
    checks: sanitizeChecks(r.checks),
    checkNotes: sanitizeCheckNotes(r.checkNotes),
    dns: sanitizeDns(r.dns),
    ...(r.shared === true ? { shared: true } : {}),
    // v2.2: the finding order as it stood before the first manual reorder, so it can be restored.
    ...(Array.isArray(r.order0) ? { order0: r.order0.map(str).slice(0, 500) } : {}),
    findings: Array.isArray(r.findings) ? r.findings.map(sanitizeFinding) : [],
    createdAt: Number(r.createdAt) || Date.now(),
    updatedAt: Number(r.updatedAt) || Date.now(),
  };
}

/* ---------- measured / assessed labelling ---------- */

// A finding only counts as Measured when the user names where the figure came from.
// A finding generated from a Lighthouse audit stays Measured only while its wording is untouched.
const reworded = (f, o) => Boolean(o && (f.title !== o.title || f.detail !== o.detail || f.evidence !== o.evidence));
export const psiEdited = (f) => Boolean(f && (reworded(f, f.psi) || reworded(f, f.dns)));
export function findingBasis(f) {
  if (psiEdited(f)) return 'assessed';
  return f && f.basis === 'measured' && str(f.source).trim() ? 'measured' : 'assessed';
}
export function basisLabel(basis) {
  return { measured: 'Measured', assessed: 'Assessed', mixed: 'Assessed + Measured', none: 'Not assessed' }[basis] || 'Assessed';
}
export const findingLabel = (f) => basisLabel(findingBasis(f));

/* ---------- scoring ---------- */

export function scoreCategory(audit, catId) {
  const m = audit.measured && audit.measured[catId];
  const all = (audit.findings || []).filter((f) => f.category === catId);
  if (m && typeof m.value === 'number' && Number.isFinite(m.value) && str(m.source).trim()) {
    return { id: catId, score: clamp(Math.round(m.value), 0, 100), basis: 'measured', source: str(m.source).trim(), count: all.length };
  }
  if (catId === 'conversion') {
    const cs = checkScore(audit.checks);
    if (cs.score != null) return { id: catId, score: cs.score, basis: 'assessed', source: '', count: all.length, checklist: cs };
  }
  // An assessed score counts assessed findings only. A measured finding never moves an assessed score.
  const findings = all.filter((f) => findingBasis(f) === 'assessed');
  if (!findings.length) return { id: catId, score: null, basis: 'none', source: '', count: all.length };
  const penalty = findings.reduce((sum, f) => sum + severityById(f.severity).penalty, 0);
  return { id: catId, score: clamp(100 - penalty, 0, 100), basis: 'assessed', source: '', count: all.length };
}

/* ---------- two tracks, never blended ---------- */

// Automated track: figures from a tool (PageSpeed Insights / Lighthouse, DNS) or a named measured source.
// Guided track: the auditor's judgement. Each has its own score, coverage and confidence.
// There is no combined number anywhere in AuditLoop.
export const AUTO_CATS = Object.freeze(['performance', 'accessibility', 'seo', 'bestpractices']);
export const AUTO_TOTAL = AUTO_CATS.length + 1;
export const TRACKS = Object.freeze([
  { id: 'auto', label: 'Automated', basis: 'measured', blurb: 'Tool readings: PageSpeed Insights or Lighthouse, and DNS.' },
  { id: 'guided', label: 'Guided', basis: 'assessed', blurb: 'The auditor\'s judgement: guided checks and assessed findings.' },
]);
const CONF = { high: 'High', medium: 'Medium', low: 'Low', none: 'None' };
const wmean = (list) => {
  const w = list.reduce((t, c) => t + c.weight, 0);
  return list.length && w ? Math.round(list.reduce((t, c) => t + c.score * c.weight, 0) / w) : null;
};
export const dnsRan = (audit) => Boolean(audit && audit.dns && audit.dns.checks.some((c) => c.status !== 'failed'));

export function tracks(audit) {
  const cats = CATEGORIES.map((c) => ({ ...scoreCategory(audit, c.id), label: c.label, weight: c.weight }));
  const demo = audit.demo === true;
  const autoCats = cats.filter((c) => c.basis === 'measured');
  const guidedCats = cats.filter((c) => c.basis === 'assessed');
  const lh = AUTO_CATS.filter((id) => cats.find((c) => c.id === id).basis === 'measured');
  const backed = AUTO_CATS.filter((id) => psiBacked(audit, id));
  const dns = dnsRan(audit);
  const ran = lh.length + (dns ? 1 : 0);
  const conf = (level, reason) => ({ level, label: CONF[level], reason });
  let ac;
  if (demo) ac = conf('none', 'Fictional demo. Nothing was measured.');
  else if (!ran && !autoCats.length) ac = conf('none', 'No automated check has run.');
  else if (backed.length < lh.length || (!lh.length && autoCats.length)) ac = conf('low', 'Figures were supplied by the auditor from a named source. AuditLoop did not run them.');
  else if (ran <= 2) ac = conf('low', `Only ${ran} of ${AUTO_TOTAL} automated checks ran.`);
  else if (audit.psi && audit.psi.origin === 'file') ac = conf('medium', `Scores come from an imported Lighthouse report, which AuditLoop read but did not run. ${ran} of ${AUTO_TOTAL} automated checks ran.`);
  else if (ran < AUTO_TOTAL) ac = conf('medium', `Partial: ${ran} of ${AUTO_TOTAL} automated checks ran.`);
  else ac = conf('high', 'Full PageSpeed Insights run and DNS checks, fetched from this browser. Lab data from one page load.');
  const cs = checkScore(audit.checks);
  const done = cs.answered + cs.na;
  let gc;
  if (demo) gc = conf('none', 'Fictional demo. No real site was assessed.');
  else if (!guidedCats.length) gc = conf('none', 'No guided check answered and no assessed finding recorded.');
  else if (!cs.answered) gc = conf('low', 'Score comes from assessed findings only. No guided check was answered.');
  else if (done >= 13) gc = conf('high', `${done} of ${cs.total} guided checks answered. Auditor judgement, not a tool reading.`);
  else if (done >= 8) gc = conf('medium', `${done} of ${cs.total} guided checks answered. Auditor judgement, not a tool reading.`);
  else gc = conf('low', `Only ${done} of ${cs.total} guided checks answered. Auditor judgement, not a tool reading.`);
  const mk = (t, list, coverage, confidence) => {
    const score = wmean(list);
    return { ...t, score, band: band(score), categories: list, coverage, confidence };
  };
  return {
    auto: mk(TRACKS[0], autoCats, { ran, of: AUTO_TOTAL, unit: 'automated checks' }, ac),
    guided: mk(TRACKS[1], guidedCats, { ran: done, of: cs.total, unit: 'guided checks' }, gc),
    categories: cats,
  };
}
export const trackList = (audit) => { const t = tracks(audit); return [t.auto, t.guided]; };
export const coverageText = (t) => `${t.coverage.ran}/${t.coverage.of} ${t.coverage.unit}`;
export const trackText = (t) => (t.score == null
  ? `${t.label} track: no score (${coverageText(t)})`
  : `${t.label} track: ${t.score}/100, ${t.band.label} [${basisLabel(t.basis)}; coverage ${coverageText(t)}; confidence ${t.confidence.label.toLowerCase()}]`);

export function scoreAudit(audit) {
  const t = tracks(audit);
  const kinds = new Set(t.categories.filter((c) => c.score != null).map((c) => c.basis));
  const basis = !kinds.size ? 'none' : kinds.size > 1 ? 'mixed' : [...kinds][0];
  return { tracks: t, basis, categories: t.categories };
}

export function band(score) {
  if (score == null) return { id: 'none', label: 'Not assessed' };
  if (score >= 85) return { id: 'strong', label: 'Strong' };
  if (score >= 70) return { id: 'solid', label: 'Solid' };
  if (score >= 50) return { id: 'leaking', label: 'Leaking' };
  return { id: 'critical', label: 'Critical' };
}

/* ---------- revenue ranking ---------- */

export function baselineRevenue(audit) {
  const { visitors, convRate, aov } = audit;
  if (![visitors, convRate, aov].every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)) return null;
  return (visitors * convRate * aov) / 100;
}

export function weight(f) {
  return (IMPACT_WEIGHT[f.impact] || 0) * severityById(f.severity).mult;
}

export function tierOf(f) {
  if (f.severity === 'critical' || (f.impact >= 4 && f.effort <= 3)) return 'do-first';
  if (f.impact >= 3) return 'plan-next';
  if (f.effort <= 2) return 'tidy';
  return 'monitor';
}
export const tierById = (id) => TIERS.find((t) => t.id === id) || TIERS[3];

// Ranked by estimated revenue impact (highest first). Ties: lower effort, then higher severity, then entry order.
export function rankFixes(audit) {
  const base = baselineRevenue(audit);
  return (audit.findings || [])
    .map((finding, index) => {
      const w = weight(finding);
      return {
        finding,
        index,
        weight: w,
        revenue: base == null ? null : Math.round(base * w),
        tier: tierOf(finding),
        basis: findingBasis(finding),
      };
    })
    .sort(
      (a, b) =>
        b.weight - a.weight ||
        a.finding.effort - b.finding.effort ||
        SEV_IDS.indexOf(a.finding.severity) - SEV_IDS.indexOf(b.finding.severity) ||
        a.index - b.index,
    )
    .map((row, i) => ({ ...row, rank: i + 1 }));
}

// Do first / Plan next / Tidy / Monitor. Inside each tier, fixes keep their revenue ranking.
export function tieredFixes(audit) {
  const ranked = rankFixes(audit);
  let order = 0;
  return TIERS.map((t) => ({
    ...t,
    items: ranked.filter((r) => r.tier === t.id).map((r) => ({ ...r, order: (order += 1) })),
  }));
}
export const orderedFixes = (audit) => tieredFixes(audit).flatMap((t) => t.items);

export function money(n, currency = 'USD') {
  if (n == null) return '';
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${currency} ${Math.round(n)}`;
  }
}

export function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return str(url);
  }
}

/* ---------- verdict ---------- */

const SENTENCES = {
  strong: (n) => `${n} is in good shape. Protect what works and polish the edges.`,
  solid: (n) => `${n} works, but it is leaving clear wins on the table.`,
  leaking: (n) => `${n} is leaking revenue through problems that can be fixed.`,
  critical: (n) => `${n} has critical problems that are costing it business now.`,
  none: (n) => `${n} has no verdict yet. Add findings to get one.`,
};

const BAND_ORDER = ['critical', 'leaking', 'solid', 'strong'];
// The verdict sentence is worded from the weaker of the two tracks. The tracks' numbers are never combined.
export function verdict(audit) {
  const s = scoreAudit(audit);
  const tl = [s.tracks.auto, s.tracks.guided];
  const scored = tl.filter((t) => t.score != null);
  const b = scored.length ? scored.map((t) => t.band).sort((x, y) => BAND_ORDER.indexOf(x.id) - BAND_ORDER.indexOf(y.id))[0] : band(null);
  const top = orderedFixes(audit).slice(0, 3);
  const name = audit.name || 'This site';
  const sentence = SENTENCES[b.id](name);
  const next = top[0] ? `Start with: ${top[0].finding.title}.` : '';
  const trackLine = tl.map((t) => (t.score == null ? `${t.label} track: not scored` : `${t.label} track: ${t.band.label.toLowerCase()} (${t.score}/100)`)).join('. ') + '.';
  return {
    tracks: tl,
    auto: s.tracks.auto,
    guided: s.tracks.guided,
    trackLine,
    band: b,
    basis: s.basis,
    basisLabel: basisLabel(s.basis),
    sentence,
    next,
    topFixes: top,
    findingCount: (audit.findings || []).length,
    demo: audit.demo === true,
    modeLabel: audit.demo === true ? 'Fictional demo' : 'Client audit',
    cta: CTA_EMAIL,
  };
}

// One honest line on where the figures came from.
export function originNote(audit, long = false) {
  if (audit.demo === true) return 'This is a fictional demo. No real site was audited.';
  if (audit.psi) return `Automated track: ${audit.psi.source}, ${audit.psi.strategy}, measured ${audit.psi.measuredAt}. Lab data from one simulated page load, not field data from real visitors. Assessed scores and findings are the auditor's judgement. Revenue figures are modelled estimates, not forecasts.`;
  return long
    ? 'Manual audit: every figure was entered by the auditor. Assessed = judgement, Measured = figure from a named source. Revenue figures are modelled estimates, not forecasts.'
    : 'Manual audit: every figure was entered by the auditor. Revenue figures are modelled estimates, not forecasts.';
}

const estText = (r, currency) => (r.revenue != null ? `est. ${money(r.revenue, currency)}/mo at stake; ` : '');

export function verdictText(audit) {
  const v = verdict(audit);
  const lines = [];
  if (v.demo) lines.push('FICTIONAL DEMO: invented business, invented figures.');
  lines.push(`AuditLoop verdict: ${audit.name || 'Untitled'} (${hostOf(audit.url)})`);
  lines.push(v.sentence);
  if (v.next) lines.push(v.next);
  v.tracks.forEach((t) => lines.push(trackText(t)));
  if (v.topFixes.length) {
    lines.push('', 'Top fixes:');
    v.topFixes.forEach((r) => {
      lines.push(`${r.order}. [${tierById(r.tier).label}] ${r.finding.title} (${estText(r, audit.currency)}impact ${r.finding.impact}/5, effort ${r.finding.effort}/5; ${basisLabel(r.basis)})`);
    });
  }
  lines.push('', originNote(audit));
  lines.push(`Want the fixes done? ${CTA_EMAIL}`);
  return lines.join('\n');
}

// mailto link with a subject and body that reference this audit's verdict.
export function mailtoFor(audit) {
  if (!audit) return `mailto:${CTA_EMAIL}?subject=${encodeURIComponent('Website audit enquiry')}`;
  const v = verdict(audit);
  const subject = v.demo
    ? `Website audit enquiry (saw the ${audit.name} fictional demo)`
    : `Website audit: ${audit.name} (${v.band.label})`;
  const body = v.demo
    ? `Hi Anurag,\n\nI looked at the fictional demo "${audit.name}" in AuditLoop and would like an audit like this for my own site.\n\nDemo verdict I read: ${v.sentence}\n\nMy site: \nWhat I want to improve: \n`
    : `Hi Anurag,\n\nI have an AuditLoop audit for ${audit.name} (${hostOf(audit.url)}).\n\nVerdict: ${v.sentence}\n${v.tracks.map(trackText).join('\n')}\n${v.next}\n\nI would like help getting these fixed.\n`;
  return `mailto:${CTA_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// mailto for one tier: names the tier, its top fixes and the verdict.
export function mailtoForTier(audit, tierId) {
  const v = verdict(audit);
  const t = tieredFixes(audit).find((x) => x.id === tierId);
  if (!t) return mailtoFor(audit);
  const top = t.items.slice(0, 3);
  const subject = `${audit.name || 'Untitled'}: "${t.label}" fixes${v.demo ? ' (fictional demo)' : ''}`;
  const body = [
    'Hi Anurag,',
    '',
    v.demo
      ? `I was reading the fictional demo "${audit.name}" in AuditLoop and would like help with fixes like the "${t.label}" ones for my own site.`
      : `I would like help with the "${t.label}" fixes from the AuditLoop audit for ${audit.name} (${hostOf(audit.url)}).`,
    '',
    `Verdict: ${v.sentence}`,
    '',
    `${t.label} (${t.items.length} fix${t.items.length === 1 ? '' : 'es'}):`,
    ...(top.length ? top.map((r) => `${r.order}. ${r.finding.title} (impact ${r.finding.impact}/5, effort ${r.finding.effort}/5; ${basisLabel(r.basis)})`) : ['Nothing in this tier yet.']),
    ...(t.items.length > top.length ? [`...and ${t.items.length - top.length} more.`] : []),
    '',
    v.demo ? 'My site: ' : 'When I would like to start: ',
    '',
  ].join('\n');
  return `mailto:${CTA_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// Plain-text summary of the whole audit: verdict, scores with provenance, top fixes per tier, CTA.
export function summaryText(audit) {
  const v = verdict(audit);
  const s = scoreAudit(audit);
  const lines = [];
  if (v.demo) lines.push('FICTIONAL DEMO: invented business, invented figures.');
  lines.push(`AuditLoop summary: ${audit.name || 'Untitled'} (${hostOf(audit.url)})`, '', `Verdict: ${v.sentence}`);
  if (v.next) lines.push(v.next);
  lines.push('', 'Two tracks, never combined into one number:');
  v.tracks.forEach((t) => { lines.push(`- ${trackText(t)}`); lines.push(`  Confidence ${t.confidence.label.toLowerCase()}: ${t.confidence.reason}`); });
  lines.push('', 'Category scores:');
  s.categories.forEach((c) => {
    lines.push(`- ${c.label}: ${c.score == null ? 'not assessed' : `${c.score}/100, ${band(c.score).label} [${basisLabel(c.basis)}]`}`);
  });
  const tiers = tieredFixes(audit).filter((t) => t.items.length);
  if (tiers.length) {
    lines.push('', 'Fixes by tier (top 3 each):');
    tiers.forEach((t) => {
      lines.push(`${t.label}:`);
      t.items.slice(0, 3).forEach((r) => lines.push(`  ${r.order}. ${r.finding.title} (${estText(r, audit.currency)}impact ${r.finding.impact}/5, effort ${r.finding.effort}/5; ${basisLabel(r.basis)})`));
      if (t.items.length > 3) lines.push(`  ...and ${t.items.length - 3} more.`);
    });
  } else lines.push('', 'No findings recorded yet.');
  if (audit.dns) { lines.push('', `DNS checks for ${audit.dns.domain} (${audit.dns.source}, ${audit.dns.checkedAt}):`); audit.dns.checks.forEach((c) => lines.push(`- ${c.label}: ${dnsStatusText(c)}`)); }
  lines.push('', originNote(audit, true));
  lines.push(`Want the fixes done? ${CTA_EMAIL}`);
  return lines.join('\n');
}

/* ---------- receipts (evidence, source, method) ---------- */

export function scoreReceipt(audit, catId) {
  const demo = audit.demo === true;
  if (catId === 'track-auto' || catId === 'track-guided') {
    const t = tracks(audit)[catId === 'track-auto' ? 'auto' : 'guided'];
    const auto = t.id === 'auto';
    return {
      kind: 'score', id: catId, title: `${t.label} track`, provenance: t.score == null ? 'none' : t.basis, demo,
      value: t.score == null ? 'No score' : `${t.score} / 100`,
      rows: [
        { label: 'Coverage', value: `${t.coverage.ran} of ${t.coverage.of} ${t.coverage.unit}` },
        { label: 'Confidence', value: `${t.confidence.label}. ${t.confidence.reason}` },
        ...t.categories.map((c) => ({ label: `${c.label} (weight ${c.weight})`, value: `${c.score} / 100, ${basisLabel(c.basis)}` })),
        ...(auto ? [{ label: 'DNS checks', value: dnsRan(audit) ? `Ran for ${audit.dns.domain}. Counted in coverage. They add findings, not points.` : 'Not run' }] : []),
      ],
      method: auto
        ? 'Weighted average of the categories that have a measured score. Categories without one are left out, not counted as perfect. This track is never combined with the Guided track.'
        : 'Weighted average of the categories scored by the auditor: Conversion from the 16 guided checks, the others from assessed findings. This track is never combined with the Automated track.',
      source: demo ? 'Fictional demo data.' : auto ? (audit.psi ? `${audit.psi.source}${dnsRan(audit) ? `; ${audit.dns.source}` : ''}` : (dnsRan(audit) ? audit.dns.source : 'Figures entered by the auditor from a named source.')) : 'Auditor judgement, entered by hand.',
    };
  }
  if (!CAT_IDS.includes(catId)) return null;
  const c = categoryById(catId);
  const r = scoreCategory(audit, catId);
  const findings = (audit.findings || []).filter((f) => f.category === catId);
  if (r.basis === 'measured' && psiBacked(audit, catId)) {
    const p = audit.psi;
    const prev = p.previous && p.previous.scores[catId] != null ? p.previous : null;
    return {
      kind: 'score', id: catId, title: `${c.label} score`, provenance: 'measured', demo, value: `${r.score} / 100`,
      evidence: `${p.source} returned ${r.score} out of 100 for ${c.label}.`,
      rows: [
        { label: 'Strategy', value: p.strategy },
        { label: 'Measured at', value: p.measuredAt },
        { label: 'Requested URL', value: p.requestedUrl },
        { label: 'Final URL after redirects', value: p.finalUrl },
        { label: 'Lighthouse version', value: p.lighthouseVersion || 'Not stated' },
        ...(prev ? [{ label: `Previous run (${prev.measuredAt})`, value: `${prev.scores[catId]} / 100, change ${signed(r.score - prev.scores[catId])}` }] : []),
        ...(catId === 'performance' ? p.metrics.map((m) => ({ label: m.label, value: `${m.display}${m.score == null ? '' : ` (metric score ${m.score} / 100)`}` })) : []),
        { label: 'Related findings', value: String(findings.length) },
      ],
      link: { href: psiReportUrl(p.requestedUrl, p.strategy), label: 'Open this page in PageSpeed Insights' },
      method: `${p.origin === 'file' ? 'Read from a Lighthouse report file the auditor imported.' : 'Returned by the Google PageSpeed Insights API when the auditor ran the measurement from this browser.'} It is Lighthouse lab data from one simulated ${p.strategy} page load, not field data from real visitors, and it varies between runs. AuditLoop shows the category score as returned (0 to 1, shown as 0 to 100) and does not adjust it. Findings do not change a measured score.`,
      source: `${p.source}, ${p.strategy}, measured ${p.measuredAt}`,
    };
  }
  if (r.basis === 'measured') {
    return {
      kind: 'score', id: catId, title: `${c.label} score`, provenance: 'measured', demo, value: `${r.score} / 100`,
      rows: [{ label: 'Supplied figure', value: `${r.score} / 100` }, { label: 'Related findings', value: String(findings.length) }],
      method: 'A measured figure supplied by the auditor from the named source. AuditLoop did not produce or check this figure. Findings do not change a measured score.',
      source: r.source,
    };
  }
  if (r.checklist) {
    const cs = r.checklist;
    return {
      kind: 'score', id: catId, title: `${c.label} score`, provenance: 'assessed', demo, value: `${r.score} / 100`,
      evidence: `${cs.answered} of ${CHECKS.length} guided checks scored by the auditor: ${cs.passed} pass, ${cs.partial} partly, ${cs.failed} fail.`,
      rows: CHECKS.filter((k) => ['pass', 'partial', 'fail'].includes(audit.checks[k.id])).map((k) => ({ label: k.q, value: `${CHECK_ANSWERS[audit.checks[k.id]].label} (weight ${k.weight})${audit.checkNotes && audit.checkNotes[k.id] ? `. Note: ${audit.checkNotes[k.id]}` : ''}` })),
      method: 'Assessed: each answered check counts its weight in full for Pass, half for Partly and nothing for Fail. The score is the points earned out of the points available, as 0 to 100. Checks marked Not applicable or left unanswered are left out. This is the auditor\'s judgement, not a tool reading.',
      source: demo ? 'Fictional demo data.' : 'Auditor judgement, entered by hand in the guided checks.',
    };
  }
  return {
    kind: 'score', id: catId, title: `${c.label} score`, provenance: r.basis, demo,
    value: r.score == null ? 'Not assessed' : `${r.score} / 100`,
    rows: findings.filter((f) => findingBasis(f) === 'assessed').map((f) => ({ label: f.title || 'Untitled finding', value: `${severityById(f.severity).label}: minus ${severityById(f.severity).penalty}` })),
    method: r.score == null
      ? 'No findings and no measured score for this category, so it has no score.'
      : 'Assessed: starts at 100 and subtracts points for each assessed finding by severity (Critical 24, High 15, Medium 8, Low 3), never below 0. This is the auditor\'s judgement, not a tool reading.',
    source: demo ? 'Fictional demo data.' : 'Auditor judgement, entered by hand.',
  };
}

export function findingReceipt(audit, findingId) {
  const row = orderedFixes(audit).find((r) => r.finding.id === findingId);
  if (!row) return null;
  const f = row.finding;
  const base = baselineRevenue(audit);
  const sev = severityById(f.severity);
  const rows = [
    { label: 'Category', value: categoryById(f.category).label },
    { label: 'Severity', value: sev.label },
    { label: 'Impact', value: `${f.impact} of 5` },
    { label: 'Effort', value: `${f.effort} of 5` },
    { label: 'Tier', value: tierById(row.tier).label },
    { label: 'Status', value: statusById(f.status).label },
    ...(f.owner ? [{ label: 'Owner', value: f.owner }] : []),
    { label: 'Revenue rank', value: `${row.rank} of ${(audit.findings || []).length}` },
  ];
  if (row.revenue != null) rows.push({ label: 'Estimate', value: `${money(row.revenue, audit.currency)} per month at stake` });
  if (f.psi) {
    rows.push({ label: 'Lighthouse audit', value: f.psi.auditId });
    rows.push({ label: 'Impact default', value: `${f.psi.impact} of 5. ${f.psi.why}${f.impact !== f.psi.impact ? ` Changed by the auditor to ${f.impact}.` : ''}` });
    rows.push({ label: 'Effort default', value: `${f.psi.effort} of 5, from AuditLoop's lookup for this audit type. Lighthouse does not rate effort.${f.effort !== f.psi.effort ? ` Changed by the auditor to ${f.effort}.` : ''}` });
    if (psiEdited(f)) rows.push({ label: 'Original Lighthouse wording', value: f.psi.title });
  }
  if (f.dns) rows.push({ label: 'DNS rule', value: f.dns.rule });
  if (f.check) rows.push({ label: 'Guided check', value: (CHECKS.find((k) => k.id === f.check) || { q: f.check }).q });
  return {
    kind: 'finding', id: f.id, title: f.title || 'Untitled finding', provenance: row.basis, demo: audit.demo === true,
    value: tierById(row.tier).label,
    detail: f.detail,
    evidence: f.evidence,
    rows,
    method: row.revenue != null
      ? `Estimate only: baseline monthly revenue (${money(base, audit.currency)}, from the visitors, conversion rate and order value entered) multiplied by a model weight of ${f.impact >= 1 ? IMPACT_WEIGHT[f.impact] : 0} for impact ${f.impact} and a factor of ${sev.mult} for ${sev.label} severity. It orders the list. It is not a forecast and not a promise.`
      : 'No revenue estimate: visitors, conversion rate and order value were not all entered. The fix is ordered by its impact rating and severity.',
    source: psiEdited(f)
      ? `Reworded by the auditor, so it is labelled Assessed. It started from ${f.psi ? `the Lighthouse audit "${f.psi.auditId}"` : `the DNS check "${f.dns.rule}"`} (${f.source}).`
      : row.basis === 'measured' ? f.source : (audit.demo ? 'Fictional demo data.' : (f.check ? 'Auditor judgement, from the guided checks.' : 'Auditor judgement, entered by hand.')),
  };
}

export function allReceipts(audit) {
  return [
    scoreReceipt(audit, 'track-auto'),
    scoreReceipt(audit, 'track-guided'),
    ...CATEGORIES.map((c) => scoreReceipt(audit, c.id)),
    ...(audit.dns ? audit.dns.checks.map((c) => dnsReceipt(audit, c.id)) : []),
    ...orderedFixes(audit).map((r) => findingReceipt(audit, r.finding.id)),
  ];
}

/* ---------- verdict card (1200 x 630 PNG) ---------- */

export const CARD_W = 1200;
export const CARD_H = 630;
// The card is drawn on a 2x backing canvas (2400 x 1260) and exported at 1200 x 630 or at 2x.
export const CARD_SCALE = 2;
// How many category scores and findings are Measured vs Assessed; demo marks the whole audit as invented.
export function provenanceCounts(audit) {
  const kinds = [
    ...scoreAudit(audit).categories.filter((c) => c.score != null).map((c) => c.basis),
    ...(audit.findings || []).map(findingBasis),
  ];
  return {
    measured: kinds.filter((k) => k === 'measured').length,
    assessed: kinds.filter((k) => k === 'assessed').length,
    demo: audit.demo === true,
  };
}
export function cardSpec(audit) {
  const v = verdict(audit);
  return {
    width: CARD_W,
    height: CARD_H,
    stamp: v.demo ? 'FICTIONAL DEMO' : null,
    mode: v.modeLabel,
    name: audit.name || 'Untitled',
    host: hostOf(audit.url),
    sentence: v.sentence,
    tracks: v.tracks.map((t) => ({ id: t.id, label: t.label, scoreText: t.score == null ? 'N/A' : String(t.score), bandLabel: t.score == null ? 'No score' : t.band.label, basis: t.score == null ? 'none' : t.basis, coverage: `${t.coverage.ran}/${t.coverage.of}`, confidence: t.confidence.label })),
    bandLabel: v.band.label,
    basisLabel: v.basisLabel,
    basis: v.basis,
    fixes: v.topFixes.map((r) => ({
      order: r.order,
      title: r.finding.title,
      meta: `${tierById(r.tier).label} · impact ${r.finding.impact}/5 · effort ${r.finding.effort}/5 · ${basisLabel(r.basis)}`,
      basis: r.basis,
    })),
    cta: `Want the fixes done? ${CTA_EMAIL}`,
    email: CTA_EMAIL,
    scale: CARD_SCALE,
    exportWidth: CARD_W * CARD_SCALE,
    exportHeight: CARD_H * CARD_SCALE,
    prov: provenanceCounts(audit),
  };
}

/* ---------- validation ---------- */

// Forgiving number parsing: "12,400", "$64.50", "1.8%", "12k", "1.2m".
export function parseNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? { ok: true, value: v } : { ok: false, value: null };
  const s = str(v).trim();
  if (!s) return { ok: true, value: null };
  const m = s.replace(/[\s,_]/g, '').match(/^[^\d.\-]*(-?\d*\.?\d+)([kKmM]?)[^\d]*$/);
  if (!m) return { ok: false, value: null };
  const mult = { k: 1e3, m: 1e6 }[m[2].toLowerCase()] || 1;
  const value = parseFloat(m[1]) * mult;
  return Number.isFinite(value) ? { ok: true, value } : { ok: false, value: null };
}

export function normalizeUrl(input) {
  let s = str(input).trim();
  if (!s) return { ok: false, error: 'Enter the website address, for example example.com.' };
  if (/\s/.test(s)) return { ok: false, error: 'A web address cannot contain spaces.' };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s.replace(/^\/+/, '')}`;
  let u;
  try {
    u = new URL(s);
  } catch {
    return { ok: false, error: 'That does not look like a web address. Try example.com.' };
  }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, error: 'Use an http or https address.' };
  if (u.username || u.password) return { ok: false, error: 'That looks like an email address. Enter the website address instead.' };
  const host = u.hostname;
  if (!(host === 'localhost' || /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host))) {
    return { ok: false, error: 'Add the domain ending, for example example.com.' };
  }
  const bare = u.pathname === '/' && !u.search && !u.hash;
  return { ok: true, url: bare ? u.origin : u.href, host: u.host };
}

export const STEPS = Object.freeze([
  { id: 'site', label: 'Site' },
  { id: 'traffic', label: 'Traffic' },
  { id: 'measured', label: 'Measured' },
  { id: 'findings', label: 'Findings' },
  { id: 'review', label: 'Review' },
]);

export function emptyDraft() {
  return { step: 0, maxStep: 0, editingId: null, fields: { date: today(), currency: 'USD' }, findings: [] };
}

export function sanitizeDraft(r) {
  if (!r || typeof r !== 'object') return null;
  const d = emptyDraft();
  d.step = clampInt(r.step, 0, STEPS.length - 1, 0);
  d.maxStep = Math.max(d.step, clampInt(r.maxStep, 0, STEPS.length - 1, 0));
  d.editingId = r.editingId ? str(r.editingId) : null;
  if (r.fields && typeof r.fields === 'object') {
    for (const [k, v] of Object.entries(r.fields)) d.fields[k] = str(v).slice(0, 500);
  }
  if (Array.isArray(r.findings)) d.findings = r.findings.map(sanitizeFinding);
  if (Array.isArray(r.locked)) d.locked = r.locked.map(str).filter((id) => CAT_IDS.includes(id));
  return d;
}

export const isBlankFinding = (f) => !str(f.title).trim() && !str(f.detail).trim() && !str(f.source).trim();

export function draftHasContent(d) {
  if (!d) return false;
  const f = d.fields || {};
  return Object.entries(f).some(([k, v]) => k !== 'date' && k !== 'currency' && str(v).trim()) || (d.findings || []).some((x) => !isBlankFinding(x));
}

// Returns { ok, errors: {fieldKey: message}, warnings: [], values: {} }.
export function validateStep(step, draft) {
  const f = draft.fields || {};
  const errors = {};
  const warnings = [];
  const values = {};
  if (step === 0) {
    const name = str(f.name).trim();
    if (!name) errors.name = 'Enter the client or business name.';
    values.name = name;
    const u = normalizeUrl(f.url);
    if (!u.ok) errors.url = u.error;
    else values.url = u.url;
    if (str(f.date).trim() && !/^\d{4}-\d{2}-\d{2}$/.test(str(f.date).trim())) errors.date = 'Use the date picker or the format YYYY-MM-DD.';
  } else if (step === 1) {
    const v = parseNum(f.visitors);
    if (!v.ok || (v.value != null && v.value < 0)) errors.visitors = 'Enter monthly visitors as a number, for example 12000 or 12k. Leave blank if unknown.';
    else values.visitors = v.value == null ? null : Math.round(v.value);
    const c = parseNum(f.convRate);
    if (!c.ok || (c.value != null && (c.value < 0 || c.value > 100))) errors.convRate = 'Enter the conversion rate as a percentage between 0 and 100, for example 1.8.';
    else values.convRate = c.value;
    const a = parseNum(f.aov);
    if (!a.ok || (a.value != null && a.value < 0)) errors.aov = 'Enter the average order value as a number, for example 64. Leave blank if unknown.';
    else values.aov = a.value;
    const given = [values.visitors, values.convRate, values.aov].filter((n) => n != null && n > 0).length;
    if (!Object.keys(errors).length && given < 3) {
      warnings.push('Revenue estimates need all three figures. Without them, fixes are still tiered and ordered by impact rating and severity, with no currency figure.');
    }
  } else if (step === 2) {
    values.measured = {};
    for (const c of CATEGORIES) {
      if (draft.locked && draft.locked.includes(c.id)) continue;
      const n = parseNum(f[`m_${c.id}`]);
      const source = str(f[`ms_${c.id}`]).trim();
      if (!n.ok || (n.value != null && (n.value < 0 || n.value > 100))) {
        errors[`m_${c.id}`] = `Enter the ${c.label} score as a number from 0 to 100, or leave it blank.`;
      } else if (n.value != null && !source) {
        errors[`ms_${c.id}`] = `Name the tool or source for the measured ${c.label} score, or clear the score.`;
      } else {
        values.measured[c.id] = { value: n.value == null ? null : Math.round(n.value), source };
      }
    }
  } else if (step === 3) {
    const kept = (draft.findings || []).filter((x) => !isBlankFinding(x));
    for (const x of kept) {
      if (!str(x.title).trim()) errors[`finding:${x.id}:title`] = 'Give this finding a short title.';
      if (x.basis === 'measured' && !str(x.source).trim()) {
        errors[`finding:${x.id}:source`] = 'Measured findings need a named source. Add one, or switch this finding to Assessed.';
      }
    }
    if (!kept.length) warnings.push('No findings yet. You can create the audit now and add findings later.');
    values.findings = kept;
  }
  return { ok: !Object.keys(errors).length, errors, warnings, values };
}

export function validateDraft(draft) {
  for (let step = 0; step < 4; step += 1) {
    const r = validateStep(step, draft);
    if (!r.ok) return { ok: false, step, errors: r.errors };
  }
  return { ok: true, step: null, errors: {} };
}

export function validateFinding(f) {
  const errors = {};
  if (!str(f.title).trim()) errors.title = 'Give this finding a short title.';
  if (!SEV_IDS.includes(f.severity)) errors.severity = 'Choose a severity.';
  if (!CAT_IDS.includes(f.category)) errors.category = 'Choose a category.';
  if (!(Number.isInteger(f.impact) && f.impact >= 1 && f.impact <= 5)) errors.impact = 'Impact must be 1 to 5.';
  if (!(Number.isInteger(f.effort) && f.effort >= 1 && f.effort <= 5)) errors.effort = 'Effort must be 1 to 5.';
  if (f.basis === 'measured' && !str(f.source).trim()) errors.source = 'Measured findings need a named source.';
  return { ok: !Object.keys(errors).length, errors };
}

export function draftToAudit(draft, existing = null) {
  const all = {};
  for (let step = 0; step < 4; step += 1) Object.assign(all, validateStep(step, draft).values);
  const f = draft.fields || {};
  // A PageSpeed measurement belongs to one address. If the address changed, the measurement is removed.
  let base = existing;
  if (existing && existing.psi) {
    if (sameUrl(all.url, existing.psi.requestedUrl)) {
      all.findings = all.findings || [];
      for (const [id, v] of Object.entries(existing.psi.scores)) if (v != null) all.measured[id] = { value: v, source: existing.psi.source };
    } else {
      base = { ...existing, psi: null };
      all.findings = (all.findings || []).filter((x) => !x.psi || psiEdited(x));
    }
  }
  // DNS results belong to one domain. If the domain changed, they are removed with their unedited findings.
  if (existing && existing.dns && dnsDomain(all.url) !== existing.dns.domain) {
    base = { ...(base || existing), dns: null };
    all.findings = (all.findings || []).filter((x) => !x.dns || psiEdited(x));
  }
  return sanitizeAudit({
    ...(base || {}),
    id: existing ? existing.id : newId('a'),
    demo: existing ? existing.demo === true : false,
    edited: existing ? true : false,
    name: all.name,
    url: all.url,
    industry: str(f.industry).trim(),
    auditor: str(f.auditor).trim(),
    date: str(f.date).trim() || today(),
    currency: f.currency,
    visitors: all.visitors,
    convRate: all.convRate,
    aov: all.aov,
    measured: all.measured,
    findings: all.findings,
    createdAt: existing ? existing.createdAt : Date.now(),
    updatedAt: Date.now(),
  });
}

export function auditToDraft(audit) {
  const d = emptyDraft();
  d.editingId = audit.id;
  d.maxStep = STEPS.length - 1;
  const n = (v) => (v == null ? '' : String(v));
  Object.assign(d.fields, {
    name: audit.name, url: audit.url, industry: audit.industry, auditor: audit.auditor, date: audit.date, currency: audit.currency,
    visitors: n(audit.visitors), convRate: n(audit.convRate), aov: n(audit.aov),
  });
  d.locked = CATEGORIES.map((c) => c.id).filter((id) => psiBacked(audit, id));
  for (const c of CATEGORIES) {
    if (d.locked.includes(c.id)) continue;
    d.fields[`m_${c.id}`] = n(audit.measured[c.id].value);
    d.fields[`ms_${c.id}`] = audit.measured[c.id].source;
  }
  d.findings = audit.findings.map((x) => ({ ...x }));
  return d;
}

/* ---------- findings list operations ---------- */

export function moveItem(list, from, to) {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list;
  const copy = list.slice();
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

/* ---------- persistence ---------- */

export function memoryStorage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

export function createStore(storage) {
  const ownKeys = () => {
    const keys = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k && k.startsWith(KEY_PREFIX)) keys.push(k);
    }
    return keys;
  };
  const write = (key, value) => {
    if (!key.startsWith(KEY_PREFIX)) throw new Error(`Refusing to write non-AuditLoop key: ${key}`);
    try {
      storage.setItem(key, JSON.stringify(value));
      storage.setItem(KEYS.version, String(SCHEMA_VERSION));
      return true;
    } catch {
      return false;
    }
  };
  const read = (key) => {
    let raw = null;
    try {
      raw = storage.getItem(key);
    } catch {
      return { value: null, corrupt: false };
    }
    if (raw == null) return { value: null, corrupt: false };
    try {
      return { value: JSON.parse(raw), corrupt: false };
    } catch {
      try { storage.setItem(KEYS.backup, raw); storage.removeItem(key); } catch { /* ignore */ }
      return { value: null, corrupt: true };
    }
  };
  return {
    keys: ownKeys,
    load() {
      const a = read(KEYS.audits);
      const d = read(KEYS.draft);
      let audits = [];
      let corrupt = a.corrupt || d.corrupt;
      if (Array.isArray(a.value)) audits = a.value.filter((x) => x && typeof x === 'object').map(sanitizeAudit);
      else if (a.value != null) corrupt = true;
      return { audits, draft: sanitizeDraft(d.value), corrupt };
    },
    saveAudits: (list) => write(KEYS.audits, list),
    saveDraft: (draft) => write(KEYS.draft, draft),
    // The user's own Google API key. Kept in this browser only, under an auditloop_ key, apart from audits and exports.
    loadKey() { const k = cleanKey(read(KEYS.psiKey).value); return k.ok ? k.key : ''; },
    saveKey(v) { const k = cleanKey(v); return k.ok ? write(KEYS.psiKey, k.key) : false; },
    clearKey() { try { storage.removeItem(KEYS.psiKey); } catch { /* ignore */ } },
    loadPsiCache() {
      const c = read(KEYS.psiCache).value;
      const out = {};
      if (c && typeof c === 'object') for (const [k, v] of Object.entries(c)) { const run = sanitizeRun(v); if (run) out[k] = run; }
      return out;
    },
    // Keeps the latest run per address and strategy, newest 20.
    savePsiRun(run) {
      const cache = this.loadPsiCache();
      cache[psiCacheKey(run.requestedUrl, run.strategy)] = { ...run, previous: null };
      const keep = Object.entries(cache).sort((a, b) => Date.parse(b[1].measuredAt) - Date.parse(a[1].measuredAt)).slice(0, 20);
      return write(KEYS.psiCache, Object.fromEntries(keep));
    },
    clearDraft() { try { storage.removeItem(KEYS.draft); } catch { /* ignore */ } },
    // Removes AuditLoop keys only; anything else on the origin is left untouched.
    clearAll() {
      const keys = ownKeys();
      keys.forEach((k) => { try { storage.removeItem(k); } catch { /* ignore */ } });
      return keys.length;
    },
  };
}

// Always exactly the built-in demos (a stored, edited copy wins), followed by the user's own audits.
export function mergeDemos(stored, demos) {
  const byId = new Map((stored || []).map((a) => [a.id, a]));
  const demoIds = new Set(demos.map((d) => d.id));
  const demoList = demos.map((d) => {
    const s = byId.get(d.id);
    return sanitizeAudit({ ...(s || d), id: d.id, demo: true, edited: Boolean(s) });
  });
  const mine = (stored || []).filter((a) => !demoIds.has(a.id)).map((a) => sanitizeAudit({ ...a, demo: false }));
  return [...demoList, ...mine];
}

// What gets written: the user's audits plus only those demos the user has edited.
export const persistable = (audits) => audits.filter((a) => !a.demo || a.edited);

/* ====================================================================== */
/* v3: live measurement (Google PageSpeed Insights) and conversion checks  */
/* ====================================================================== */

export const PSI_ENDPOINT = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
export const PSI_SOURCE = 'Google PageSpeed Insights (Lighthouse lab data)';
export const LH_FILE_SOURCE = 'Lighthouse report file imported by the auditor (lab data)';
export const PSI_TIMEOUT_MS = 60000;
export const PSI_MAX_FINDINGS = 10;
export const STRATEGIES = Object.freeze(['mobile', 'desktop']);
// PageSpeed category id -> AuditLoop category id
export const PSI_CATEGORIES = Object.freeze([
  { psi: 'performance', id: 'performance' },
  { psi: 'accessibility', id: 'accessibility' },
  { psi: 'seo', id: 'seo' },
  { psi: 'best-practices', id: 'bestpractices' },
]);
const PSI_METRICS = [
  ['largest-contentful-paint', 'Largest Contentful Paint (LCP)'],
  ['cumulative-layout-shift', 'Cumulative Layout Shift (CLS)'],
  ['interaction-to-next-paint', 'Interaction to Next Paint (INP)'],
  ['total-blocking-time', 'Total Blocking Time (TBT)'],
  ['first-contentful-paint', 'First Contentful Paint (FCP)'],
  ['speed-index', 'Speed Index'],
];
const signed = (n) => (n > 0 ? `+${n}` : String(n));
const isoOrEmpty = (v) => (Number.isFinite(Date.parse(str(v))) ? new Date(Date.parse(str(v))).toISOString() : '');
const strategyOf = (v) => (v === 'desktop' ? 'desktop' : 'mobile');

export function sameUrl(a, b) {
  const x = normalizeUrl(a);
  const y = normalizeUrl(b);
  return x.ok && y.ok && x.url.replace(/\/$/, '') === y.url.replace(/\/$/, '');
}
// The key is optional and only ever appears here, in the request to Google. It is never stored on a run, audit or export.
export function psiRequestUrl(url, strategy, key = '') {
  const q = [`url=${encodeURIComponent(url)}`, `strategy=${strategyOf(strategy)}`, ...PSI_CATEGORIES.map((c) => `category=${c.psi}`)];
  const k = cleanKey(key);
  if (k.ok) q.push(`key=${encodeURIComponent(k.key)}`);
  return `${PSI_ENDPOINT}?${q.join('&')}`;
}
export function cleanKey(v) {
  const key = str(v).trim();
  if (!key) return { ok: false, key: '', error: 'Paste your API key first.' };
  if (!/^[A-Za-z0-9_-]{20,120}$/.test(key)) return { ok: false, key: '', error: 'That does not look like a Google API key. A key is one unbroken string of letters, digits, hyphens and underscores, usually 39 characters.' };
  return { ok: true, key, error: '' };
}
export const maskKey = (key) => (str(key).length >= 8 ? `${'•'.repeat(8)}${str(key).slice(-4)}` : '•'.repeat(8));
export const redactKey = (text, key) => (key ? str(text).split(key).join('[key hidden]') : str(text));
export const fileSource = (name) => (str(name).trim() ? `Imported Lighthouse report file "${str(name).trim().slice(0, 120)}" (lab data)` : LH_FILE_SOURCE);
export const psiReportUrl = (url, strategy) => `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(url)}&form_factor=${strategyOf(strategy)}`;
export function psiCacheKey(url, strategy) {
  const u = normalizeUrl(url);
  return `${strategyOf(strategy)}|${(u.ok ? u.url : str(url)).replace(/\/$/, '')}`;
}
// True when this category's score is the one the stored measurement returned.
export function psiBacked(audit, catId) {
  const p = audit && audit.psi;
  const m = audit && audit.measured && audit.measured[catId];
  return Boolean(p && m && p.scores[catId] != null && m.value === p.scores[catId] && m.source === p.source);
}

function sanitizeRunCore(r) {
  if (!r || typeof r !== 'object' || !r.scores || typeof r.scores !== 'object') return null;
  const measuredAt = isoOrEmpty(r.measuredAt);
  if (!measuredAt) return null;
  const scores = {};
  for (const c of PSI_CATEGORIES) {
    const v = r.scores[c.id];
    scores[c.id] = typeof v === 'number' && Number.isFinite(v) ? clamp(Math.round(v), 0, 100) : null;
  }
  if (Object.values(scores).every((v) => v == null)) return null;
  return {
    origin: r.origin === 'file' ? 'file' : 'api',
    source: r.origin === 'file' ? fileSource(r.fileName) : PSI_SOURCE,
    ...(r.origin === 'file' && str(r.fileName).trim() ? { fileName: str(r.fileName).trim().slice(0, 120) } : {}),
    strategy: strategyOf(r.strategy),
    measuredAt,
    requestedUrl: str(r.requestedUrl).slice(0, 500),
    finalUrl: str(r.finalUrl).slice(0, 500),
    lighthouseVersion: str(r.lighthouseVersion).slice(0, 40),
    scores,
    metrics: (Array.isArray(r.metrics) ? r.metrics : []).slice(0, 8).map((m) => ({
      id: str(m.id).slice(0, 60),
      label: str(m.label).slice(0, 60),
      display: str(m.display).slice(0, 40),
      value: typeof m.value === 'number' && Number.isFinite(m.value) ? m.value : null,
      unit: str(m.unit).slice(0, 20),
      score: typeof m.score === 'number' && Number.isFinite(m.score) ? clamp(Math.round(m.score), 0, 100) : null,
    })),
    missing: (Array.isArray(r.missing) ? r.missing : []).map(str).filter((id) => CAT_IDS.includes(id)),
    issues: (Array.isArray(r.issues) ? r.issues : []).slice(0, PSI_MAX_FINDINGS).map((i) => ({
      auditId: str(i.auditId).slice(0, 80),
      category: CAT_IDS.includes(i.category) ? i.category : 'performance',
      title: str(i.title).slice(0, 160),
      detail: str(i.detail).slice(0, 1200),
      evidence: str(i.evidence).slice(0, 1200),
      severity: SEV_IDS.includes(i.severity) ? i.severity : 'medium',
      impact: clampInt(i.impact, 1, 5, 3),
      effort: clampInt(i.effort, 1, 5, 3),
      why: str(i.why).slice(0, 300),
    })),
    issuesTotal: clampInt(r.issuesTotal, 0, 999, 0),
  };
}
export function sanitizeRun(r) {
  const run = sanitizeRunCore(r);
  if (!run) return null;
  const prev = sanitizeRunCore(r.previous);
  run.previous = prev ? { ...prev, issues: [], previous: null } : null;
  return run;
}

/* ---------- PSI response -> run ---------- */

// Effort is not something Lighthouse rates. These are AuditLoop's own defaults per audit type (1 minutes .. 5 months).
const EFFORT = {
  'meta-description': 1, 'document-title': 1, 'image-alt': 1, 'html-has-lang': 1, 'link-text': 1, 'meta-viewport': 1, viewport: 1, 'http-status-code': 2,
  'is-crawlable': 1, 'robots-txt': 1, canonical: 1, hreflang: 2, 'crawlable-anchors': 2, 'meta-refresh': 1, label: 2, 'link-name': 2, 'button-name': 2,
  'color-contrast': 2, 'heading-order': 2, 'tap-targets': 2, 'target-size': 2, 'font-size': 2, 'uses-text-compression': 1, 'uses-long-cache-ttl': 2, 'cache-insight': 2,
  'uses-optimized-images': 2, 'modern-image-formats': 2, 'uses-responsive-images': 3, 'offscreen-images': 2, 'unsized-images': 2, 'image-delivery-insight': 2,
  'unminified-css': 2, 'unminified-javascript': 2, 'render-blocking-resources': 3, 'render-blocking-insight': 3, redirects: 2, 'uses-rel-preconnect': 1,
  'font-display': 2, 'errors-in-console': 3, 'valid-source-maps': 2, 'is-on-https': 2, 'uses-http2': 3, 'server-response-time': 4, 'document-latency-insight': 4,
  'unused-css-rules': 4, 'unused-javascript': 4, 'legacy-javascript': 3, 'bootup-time': 4, 'mainthread-work-breakdown': 4, 'third-party-summary': 4,
  'third-parties-insight': 4, 'dom-size': 4, 'total-byte-weight': 3, 'largest-contentful-paint-element': 3, 'lcp-discovery-insight': 3, 'bf-cache': 3,
  'layout-shifts': 3, 'cls-culprits-insight': 3, 'long-tasks': 4, deprecations: 3, 'inspector-issues': 3, 'third-party-cookies': 4,
};
const plain = (s) => str(s).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/`/g, '').replace(/\s+/g, ' ').trim();

// Turns failing Lighthouse audits into issue records. Every default is derived from fields in the response and explained in `why`.
export function psiIssues(lhr) {
  const seen = new Set();
  const out = [];
  for (const c of PSI_CATEGORIES) {
    const cat = lhr.categories && lhr.categories[c.psi];
    if (!cat || !Array.isArray(cat.auditRefs)) continue;
    for (const ref of cat.auditRefs) {
      const a = lhr.audits && lhr.audits[ref.id];
      if (!a || seen.has(ref.id) || ref.group === 'metrics' || ref.group === 'hidden') continue;
      if (typeof a.score !== 'number' || a.score >= 0.9) continue;
      if (!['binary', 'numeric', 'metricSavings'].includes(a.scoreDisplayMode)) continue;
      seen.add(ref.id);
      const w = Number(ref.weight) || 0;
      const ms = a.metricSavings || {};
      const savedMs = Math.round(Math.max(Number(a.details && a.details.overallSavingsMs) || 0, Number(ms.LCP) || 0, Number(ms.FCP) || 0, Number(ms.TBT) || 0, Number(ms.INP) || 0));
      const cls = Number(ms.CLS) || 0;
      let impact;
      let why;
      if (c.id === 'performance') {
        if (savedMs > 0 || cls > 0) {
          impact = savedMs >= 1500 ? 5 : savedMs >= 800 ? 4 : savedMs >= 300 ? 3 : savedMs >= 100 ? 2 : 1;
          if (cls >= 0.1) impact = Math.max(impact, 4);
          else if (cls >= 0.02) impact = Math.max(impact, 3);
          why = `Lighthouse estimates about ${savedMs} ms saved${cls ? ` and a layout shift saving of ${cls}` : ''}. Bands: 1500 ms or more is 5, 800 is 4, 300 is 3, 100 is 2, less is 1.`;
        } else {
          impact = a.score < 0.5 ? 2 : 1;
          why = `Lighthouse gave no time saving for this audit. Its audit score is ${Math.round(a.score * 100)} of 100: under 50 is 2, otherwise 1.`;
        }
      } else {
        impact = w >= 10 ? 4 : w >= 7 ? 3 : w >= 3 ? 2 : 1;
        why = `Lighthouse gives this audit a weight of ${Math.round(w * 10) / 10} in its ${categoryById(c.id).label} category. Bands: weight 10 or more is 4, 7 is 3, 3 is 2, less is 1.`;
      }
      const evidence = [`Lighthouse audit "${ref.id}" scored ${Math.round(a.score * 100)} of 100.`, a.displayValue ? `Reported: ${plain(a.displayValue)}.` : '', savedMs ? `Estimated saving: ${savedMs} ms.` : ''].filter(Boolean).join(' ');
      out.push({
        auditId: ref.id, category: c.id, title: plain(a.title).slice(0, 160), detail: plain(a.description).slice(0, 1200), evidence,
        severity: impact >= 4 ? 'high' : impact === 3 ? 'medium' : 'low', impact, effort: EFFORT[ref.id] || 3, why, weight: w, auditScore: a.score,
      });
    }
  }
  out.sort((x, y) => y.impact - x.impact || y.weight - x.weight || x.auditScore - y.auditScore);
  return out;
}

const PSI_ERRORS = {
  'invalid-url': ['That address cannot be measured', 'No request was made.'],
  network: ['The measurement request did not get through', 'Your browser could not reach Google PageSpeed Insights, or the reply was blocked (offline, a firewall, an extension, or a cross-origin block).'],
  timeout: ['The measurement timed out', `Google PageSpeed Insights did not answer within ${PSI_TIMEOUT_MS / 1000} seconds, so the request was stopped.`],
  cancelled: ['Measurement cancelled', 'You stopped the request before Google PageSpeed Insights answered.'],
  quota: ['Google\'s shared free quota is used up', 'Google refused the request with HTTP 429. Requests without an API key all draw on one quota shared by everyone, and it is used up for now. This is a limit on Google\'s side, not a problem with the page or with AuditLoop.'],
  'quota-key': ['Your API key is over its quota', 'Google refused the request with HTTP 429 even with your own key, so that key\'s quota is used up for now.'],
  'key-rejected': ['Google did not accept your API key', 'The request was sent with the key saved in this browser and Google rejected it. Check that the key is copied in full and that the PageSpeed Insights API is enabled for its project, or clear the key.'],
  unreachable: ['Google could not load that page', 'Google PageSpeed Insights tried to open the address and failed, so there is nothing to score.'],
  http: ['Google PageSpeed Insights returned an error', 'The service answered with an error instead of a result.'],
  'bad-response': ['The reply was not a PageSpeed result', 'The response did not contain a Lighthouse result that could be read.'],
  'no-scores': ['The result contained no category scores', 'Lighthouse ran but returned no score for any category.'],
  'bad-file': ['That file is not a Lighthouse report', 'Choose the JSON file saved from PageSpeed Insights or Lighthouse.'],
};
const UNREACHABLE = /FAILED_DOCUMENT_REQUEST|ERRORED_DOCUMENT_REQUEST|DNS_FAILURE|NO_FCP|NO_DOCUMENT_REQUEST|PAGE_HUNG|NOT_HTML|INSECURE_DOCUMENT_REQUEST|CHROME_INTERSTITIAL_ERROR|Unable to resolve|Unable to process request/i;

// Every way a measurement can fail, mapped to one honest message. No path here produces a score.
export function mapPsiError({ kind, status = 0, body = null, detail = '', keyed = false } = {}) {
  const google = str(body && body.error && body.error.message).slice(0, 300);
  let code = PSI_ERRORS[kind] ? kind : 'http';
  if (kind === 'http') {
    if (status === 429 || (body && body.error && body.error.status === 'RESOURCE_EXHAUSTED')) code = keyed ? 'quota-key' : 'quota';
    else if (keyed && (status === 400 || status === 403) && /API key|API_KEY|PERMISSION_DENIED|has not been used|is disabled|are blocked|not valid/i.test(`${google} ${str(body && body.error && body.error.status)}`)) code = 'key-rejected';
    else if (UNREACHABLE.test(google)) code = 'unreachable';
  }
  const [title, message] = PSI_ERRORS[code];
  return {
    code,
    status: Number(status) || 0,
    title,
    message: `${message}${code === 'http' && status ? ` (HTTP ${status})` : ''}`,
    detail: str(detail).slice(0, 300) || google,
    outcome: 'Measurement failed. No scores were recorded, and nothing was estimated in their place.',
    keyed: Boolean(keyed),
    retry: ['network', 'timeout', 'cancelled', 'quota', 'quota-key', 'key-rejected', 'http', 'bad-response'].includes(code),
  };
}

// Parses a PageSpeed Insights v5 response (or a bare Lighthouse report) into a run. Never invents a value:
// a category with no score stays null and is listed in `missing`.
export function parsePsi(json, { requestedUrl = '', strategy = 'mobile', now = new Date().toISOString(), origin = 'api', fileName = '' } = {}) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return { ok: false, error: mapPsiError({ kind: origin === 'file' ? 'bad-file' : 'bad-response' }) };
  if (json.error) return { ok: false, error: mapPsiError({ kind: 'http', status: json.error.code, body: json }) };
  const lhr = json.lighthouseResult || (json.lighthouseVersion && json.categories ? json : null);
  if (!lhr || typeof lhr !== 'object' || !lhr.categories || !lhr.audits) return { ok: false, error: mapPsiError({ kind: origin === 'file' ? 'bad-file' : 'bad-response' }) };
  if (origin === 'file') {
    // A file must carry its own identity. Nothing about it is assumed or filled in.
    const bad = (detail) => ({ ok: false, error: mapPsiError({ kind: 'bad-file', detail }) });
    if (typeof lhr.lighthouseVersion !== 'string' || !lhr.lighthouseVersion) return bad('The file has no Lighthouse version, so it is not a Lighthouse report.');
    if (typeof lhr.categories !== 'object' || typeof lhr.audits !== 'object' || Array.isArray(lhr.categories) || Array.isArray(lhr.audits)) return bad('The file has no readable categories and audits.');
    if (!Number.isFinite(Date.parse(json.analysisUTCTimestamp || lhr.fetchTime))) return bad('The report does not say when it was run.');
    if (!normalizeUrl(lhr.requestedUrl || lhr.finalDisplayedUrl || lhr.finalUrl || json.id || '').ok) return bad('The report does not name the page it measured.');
  }
  const rt = lhr.runtimeError;
  if (rt && rt.code && rt.code !== 'NO_ERROR') return { ok: false, error: mapPsiError({ kind: 'unreachable', detail: `${rt.code}: ${str(rt.message)}` }) };
  const scores = {};
  const missing = [];
  for (const c of PSI_CATEGORIES) {
    const cat = lhr.categories[c.psi];
    if (cat && typeof cat.score === 'number' && Number.isFinite(cat.score)) scores[c.id] = Math.round(cat.score * 100);
    else { scores[c.id] = null; missing.push(c.id); }
  }
  if (missing.length === PSI_CATEGORIES.length) return { ok: false, error: mapPsiError({ kind: 'no-scores' }) };
  const metrics = [];
  for (const [id, label] of PSI_METRICS) {
    const a = lhr.audits[id];
    if (!a || a.displayValue == null || typeof a.numericValue !== 'number') continue;
    metrics.push({ id, label, display: plain(a.displayValue), value: a.numericValue, unit: str(a.numericUnit), score: typeof a.score === 'number' ? Math.round(a.score * 100) : null });
  }
  const issues = psiIssues(lhr);
  const cfg = lhr.configSettings || {};
  const run = sanitizeRun({
    origin, fileName,
    strategy: cfg.formFactor || cfg.emulatedFormFactor || strategy,
    measuredAt: json.analysisUTCTimestamp || lhr.fetchTime || now,
    requestedUrl: lhr.requestedUrl || (origin === 'file' ? (lhr.finalDisplayedUrl || lhr.finalUrl || json.id) : '') || requestedUrl,
    finalUrl: lhr.finalDisplayedUrl || lhr.finalUrl || json.id || lhr.requestedUrl || requestedUrl,
    lighthouseVersion: lhr.lighthouseVersion,
    scores, metrics, missing, issues, issuesTotal: issues.length,
  });
  if (!run) return { ok: false, error: mapPsiError({ kind: 'bad-response' }) };
  const warnings = [];
  if (missing.length) warnings.push(`No score was returned for ${missing.map((id) => categoryById(id).label).join(', ')}. ${missing.length === 1 ? 'That category is' : 'Those categories are'} left unscored, not estimated.`);
  if (Array.isArray(lhr.runWarnings)) lhr.runWarnings.slice(0, 3).forEach((w) => warnings.push(`Lighthouse warning: ${plain(w).slice(0, 240)}`));
  return { ok: true, run, warnings };
}

export function findingFromIssue(issue, run) {
  return sanitizeFinding({
    title: issue.title, detail: issue.detail, evidence: issue.evidence, category: issue.category, severity: issue.severity, impact: issue.impact, effort: issue.effort,
    basis: 'measured', source: `${run.source}, ${run.strategy}, ${run.measuredAt}`,
    psi: { auditId: issue.auditId, title: issue.title, detail: issue.detail, evidence: issue.evidence, impact: issue.impact, effort: issue.effort, why: issue.why },
  });
}

// Puts a run on an audit: measured scores, generated findings, and the previous real run (if any) for comparison.
// Findings the auditor wrote or reworded are kept. Untouched generated findings are replaced by the new run's.
export function applyRun(audit, run, previous = audit.psi) {
  const prev = previous && sameUrl(previous.requestedUrl, run.requestedUrl) && previous.strategy === run.strategy && previous.measuredAt !== run.measuredAt ? previous : null;
  const measured = { ...audit.measured };
  for (const c of PSI_CATEGORIES) {
    if (run.scores[c.id] != null) measured[c.id] = { value: run.scores[c.id], source: run.source };
    else if (psiBacked(audit, c.id)) measured[c.id] = { value: null, source: '' };
  }
  const kept = (audit.findings || []).filter((f) => !f.psi || psiEdited(f));
  const keptIds = new Set(kept.filter((f) => f.psi).map((f) => f.psi.auditId));
  const fresh = run.issues.filter((i) => !keptIds.has(i.auditId)).map((i) => findingFromIssue(i, run));
  return sanitizeAudit({ ...audit, measured, psi: { ...run, previous: prev ? { ...prev, previous: null } : null }, findings: [...kept, ...fresh], updatedAt: Date.now() });
}

// Removes a measurement and everything that depended on it being true.
export function removeRun(audit) {
  const measured = { ...audit.measured };
  for (const c of PSI_CATEGORIES) if (psiBacked(audit, c.id)) measured[c.id] = { value: null, source: '' };
  return sanitizeAudit({ ...audit, measured, psi: null, findings: (audit.findings || []).filter((f) => !f.psi || psiEdited(f)), updatedAt: Date.now() });
}

// Change since the previous stored run for the same address and strategy. Null when there is no real previous run.
export function runDelta(audit) {
  const p = audit && audit.psi;
  if (!p || !p.previous) return null;
  const b = p.previous;
  return {
    before: b.measuredAt,
    after: p.measuredAt,
    scores: PSI_CATEGORIES.filter((c) => p.scores[c.id] != null && b.scores[c.id] != null).map((c) => ({ id: c.id, label: categoryById(c.id).label, before: b.scores[c.id], after: p.scores[c.id], delta: p.scores[c.id] - b.scores[c.id], text: signed(p.scores[c.id] - b.scores[c.id]) })),
    metrics: p.metrics.map((m) => {
      const o = b.metrics.find((x) => x.id === m.id);
      return o ? { id: m.id, label: m.label, before: o.display, after: m.display, better: m.value === o.value ? null : m.value < o.value } : null;
    }).filter(Boolean),
  };
}

export function ageText(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

/* ---------- guided conversion checks (Assessed) ---------- */

export const CHECK_ANSWERS = Object.freeze({
  pass: { label: 'Pass', points: 1 },
  partial: { label: 'Partly', points: 0.5 },
  fail: { label: 'Fail', points: 0 },
  na: { label: 'Not applicable', points: null },
});
const K = (id, group, weight, q, title, detail, impact, effort) => ({ id, group, weight, q, fail: { title, detail, impact, effort } });
export const CHECKS = Object.freeze([
  K('hero-clear', 'First screen', 3, 'The first screen says what is offered and who it is for.', 'First screen does not say what is offered', 'Rewrite the headline and opening line so a new visitor can tell what is sold and who it is for without scrolling.', 5, 2),
  K('cta-primary', 'First screen', 3, 'One primary call to action is visible without scrolling.', 'No clear primary call to action on the first screen', 'Put one primary button on the first screen and make every other action visually quieter.', 5, 1),
  K('cta-wording', 'First screen', 2, 'Button wording says what happens next.', 'Button wording does not say what happens next', 'Replace vague labels with the action and its result, for example "Get a quote by email".', 3, 1),
  K('trust-proof', 'Trust', 2, 'Proof of trust (reviews, clients, guarantees) is near the main action.', 'No proof of trust near the main action', 'Place real reviews, client names or a guarantee beside the main button. Use only proof the business can stand behind.', 4, 2),
  K('trust-price', 'Trust', 2, 'Prices, delivery costs or terms are clear before commitment.', 'Costs or terms are unclear before commitment', 'Show the full price, delivery cost and key terms before the visitor has to commit or enter details.', 4, 2),
  K('trust-policy', 'Trust', 1, 'Privacy, returns and business details are easy to find.', 'Policies and business details are hard to find', 'Link privacy, returns and company details from the footer and from checkout or forms.', 2, 1),
  K('form-short', 'Forms', 2, 'Forms ask only for what is needed.', 'Forms ask for more than is needed', 'Remove optional fields or move them to after the enquiry or order is placed.', 4, 2),
  K('form-errors', 'Forms', 2, 'Form errors are clear and do not wipe what was typed.', 'Form errors are unclear or wipe entered data', 'Show each error beside its field in plain words, and keep everything the visitor already typed.', 3, 3),
  K('checkout-guest', 'Checkout or enquiry', 3, 'A visitor can buy or enquire without creating an account.', 'Buying or enquiring requires an account', 'Offer guest checkout or a direct enquiry as the default path. Offer the account afterwards.', 5, 3),
  K('checkout-steps', 'Checkout or enquiry', 2, 'The path to buy or enquire is short and shows progress.', 'The path to buy or enquire is long or unclear', 'Cut steps that are not needed and show where the visitor is in the process.', 4, 3),
  K('mobile-tap', 'Mobile', 2, 'On a phone, the main action and menu are easy to tap and read.', 'Main actions are hard to use on a phone', 'Make tap targets at least 44 px, keep the main action in reach, and check the page at phone width.', 4, 2),
  K('mobile-layout', 'Mobile', 2, 'On a phone, nothing is cut off and no sideways scrolling is needed.', 'Page layout breaks on a phone', 'Fix content that overflows the screen or overlaps at phone width, and recheck every key page.', 4, 2),
  K('ux-nav', 'Navigation', 2, 'The menu uses plain labels and a visitor can reach any key page in two taps or clicks.', 'Navigation makes key pages hard to reach', 'Rename menu items in the visitor\'s words and link the key pages directly from the menu.', 3, 2),
  K('content-benefit', 'Content', 2, 'The copy explains the benefit to the customer, not only the features.', 'Copy lists features without the customer benefit', 'For each main feature, add what it does for the customer in plain words.', 3, 2),
  K('content-current', 'Content', 1, 'Content is current: no out-of-date offers, dates, prices or broken links.', 'Out-of-date content is visible', 'Remove or update expired offers, old dates and broken links, and set a regular review.', 2, 1),
  K('contact-route', 'Contact', 2, 'A phone number, email or chat is easy to find on every page.', 'No easy way to contact the business', 'Put a contact route in the header or footer of every page, and say when replies can be expected.', 3, 1),
]);

export function sanitizeChecks(r) {
  const out = {};
  if (r && typeof r === 'object') for (const k of CHECKS) if (CHECK_ANSWERS[r[k.id]]) out[k.id] = r[k.id];
  return out;
}

export function sanitizeCheckNotes(r) {
  const out = {};
  if (r && typeof r === 'object') for (const k of CHECKS) { const v = str(r[k.id]).trim().slice(0, 300); if (v) out[k.id] = v; }
  return out;
}
export function setCheckNote(audit, checkId, note) {
  if (!CHECKS.some((k) => k.id === checkId)) return audit;
  return sanitizeAudit({ ...audit, checkNotes: { ...(audit.checkNotes || {}), [checkId]: note }, updatedAt: Date.now() });
}

export function checkScore(checks) {
  const c = checks || {};
  let earned = 0;
  let possible = 0;
  const n = { passed: 0, partial: 0, failed: 0, na: 0 };
  for (const k of CHECKS) {
    const ans = CHECK_ANSWERS[c[k.id]];
    if (!ans) continue;
    if (ans.points == null) { n.na += 1; continue; }
    possible += k.weight;
    earned += k.weight * ans.points;
    n[c[k.id] === 'pass' ? 'passed' : c[k.id] === 'partial' ? 'partial' : 'failed'] += 1;
  }
  const answered = n.passed + n.partial + n.failed;
  return { score: possible ? Math.round((earned / possible) * 100) : null, answered, ...n, total: CHECKS.length };
}

function checkFinding(k, answer) {
  const part = answer === 'partial';
  const impact = Math.max(1, k.fail.impact - (part ? 1 : 0));
  const title = part ? `${k.fail.title} (partly)` : k.fail.title;
  return sanitizeFinding({
    title, detail: k.fail.detail, evidence: `Guided check "${k.q}" was marked ${CHECK_ANSWERS[answer].label} by the auditor.`,
    category: 'conversion', severity: impact >= 5 ? 'high' : impact >= 3 ? 'medium' : 'low', impact, effort: k.fail.effort, basis: 'assessed', source: '', check: k.id, checkTitle: title,
  });
}
// Sets one answer and keeps the generated findings in step: a failed or partly-met check has a finding,
// a passed one does not. A generated finding the auditor has retitled is left alone.
export function setCheck(audit, checkId, answer) {
  const k = CHECKS.find((x) => x.id === checkId);
  if (!k) return audit;
  const checks = { ...(audit.checks || {}) };
  if (CHECK_ANSWERS[answer]) checks[checkId] = answer;
  else delete checks[checkId];
  const untouched = (f) => f.check === checkId && f.title === f.checkTitle;
  let findings = (audit.findings || []).filter((f) => !untouched(f));
  const custom = findings.some((f) => f.check === checkId);
  if ((answer === 'fail' || answer === 'partial') && !custom) findings = [...findings, checkFinding(k, answer)];
  return sanitizeAudit({ ...audit, checks, findings, updatedAt: Date.now() });
}

/* ---------- DNS checks over HTTPS (Google Public DNS) ---------- */

export const DNS_ENDPOINT = 'https://dns.google/resolve';
export const DNS_SOURCE = 'Google Public DNS (dns.google)';
export const DNS_TIMEOUT_MS = 15000;
export const DNS_CHECKS = Object.freeze([
  { id: 'spf', label: 'SPF record', type: 'TXT', rr: 16, prefix: '', match: /^v=spf1(\s|$)/i, what: 'Says which servers may send email for the domain.' },
  { id: 'dmarc', label: 'DMARC record', type: 'TXT', rr: 16, prefix: '_dmarc.', match: /^v=DMARC1(\s*;|\s|$)/i, what: 'Tells receiving servers what to do with email that fails SPF or DKIM.' },
  { id: 'mx', label: 'MX records', type: 'MX', rr: 15, prefix: '', match: null, what: 'Says which servers receive email for the domain.' },
]);
const DNS_STATUS = ['found', 'none', 'nxdomain', 'failed'];
const RCODES = { 1: 'FORMERR (malformed query)', 2: 'SERVFAIL (the name servers failed to answer)', 4: 'NOTIMP', 5: 'REFUSED (the name servers refused the query)' };

// The domain checked is the host of the audited address without a leading "www.".
// AuditLoop has no public-suffix list, so it cannot work out an organisational domain for a subdomain.
export function dnsDomain(url) {
  const n = normalizeUrl(url);
  if (!n.ok) return '';
  let h = '';
  try { h = new URL(n.url).hostname.toLowerCase().replace(/\.$/, ''); } catch { return ''; }
  if (!h.includes('.') || /^[\d.]+$/.test(h) || h.includes(':') || h.includes('[')) return '';
  return h.replace(/^www\./, '');
}
export const dnsRequestUrl = (domain, check) => `${DNS_ENDPOINT}?name=${encodeURIComponent(`${check.prefix}${domain}`)}&type=${check.type}`;

const txtOf = (data) => {
  const d = str(data).trim();
  const parts = d.match(/"((?:[^"\\]|\\.)*)"/g);
  return parts ? parts.map((x) => x.slice(1, -1).replace(/\\(.)/g, '$1')).join('') : d;
};

// Turns one dns.google JSON answer into a check result. "none" is only ever reported when the query succeeded.
export function parseDns(json, check, domain) {
  const base = { id: check.id, label: check.label, name: `${check.prefix}${domain}`, type: check.type, records: [], reason: '' };
  if (!json || typeof json !== 'object' || Array.isArray(json) || typeof json.Status !== 'number') {
    return { ...base, status: 'failed', reason: 'The reply was not a DNS answer in the documented format.' };
  }
  if (json.Status === 3) {
    return check.prefix
      ? { ...base, status: 'none', reason: `The query succeeded and the name ${base.name} does not exist (NXDOMAIN), so there is no ${check.label}.` }
      : { ...base, status: 'nxdomain', reason: `The query succeeded and the domain ${domain} does not exist in DNS (NXDOMAIN).` };
  }
  if (json.Status !== 0) {
    return { ...base, status: 'failed', reason: `DNS answered with status ${json.Status}${RCODES[json.Status] ? `, ${RCODES[json.Status]}` : ''}. That is a failed lookup, not a missing record.` };
  }
  const answers = (Array.isArray(json.Answer) ? json.Answer : []).filter((a) => a && a.type === check.rr && typeof a.data === 'string');
  let records = check.rr === 16 ? answers.map((a) => txtOf(a.data)).filter((t) => check.match.test(t)) : answers.map((a) => a.data.trim());
  records = records.map((r) => r.slice(0, 600)).slice(0, 12);
  if (check.id === 'mx' && records.length && records.every((r) => /^0\s+\.$/.test(r))) {
    return { ...base, status: 'none', records, reason: 'The domain publishes a "null MX" (0 .), which states that it accepts no email.' };
  }
  return records.length
    ? { ...base, status: 'found', records }
    : { ...base, status: 'none', reason: `The query succeeded and returned no ${check.label}.` };
}

export const dnsFail = (check, domain, why) => ({ id: check.id, label: check.label, name: `${check.prefix}${domain}`, type: check.type, records: [], status: 'failed', reason: str(why).slice(0, 300) });

export function sanitizeDns(r) {
  if (!r || typeof r !== 'object' || !str(r.domain) || !Array.isArray(r.checks)) return null;
  const checks = DNS_CHECKS.map((k) => {
    const c = r.checks.find((x) => x && x.id === k.id);
    if (!c || !DNS_STATUS.includes(c.status)) return null;
    return {
      id: k.id, label: k.label, name: str(c.name).slice(0, 260), type: k.type, status: c.status,
      records: Array.isArray(c.records) ? c.records.map((x) => str(x).slice(0, 600)).slice(0, 12) : [],
      reason: str(c.reason).slice(0, 400),
    };
  }).filter(Boolean);
  if (!checks.length) return null;
  return { domain: str(r.domain).slice(0, 253), checkedAt: str(r.checkedAt).slice(0, 40), source: DNS_SOURCE, checks };
}

export function dnsStatusText(c) {
  if (c.status === 'found') return `found (${c.records.length} record${c.records.length === 1 ? '' : 's'})`;
  if (c.status === 'none') return 'no record found (the query succeeded)';
  if (c.status === 'nxdomain') return 'the domain does not exist in DNS';
  return 'could not check';
}

const dmarcPolicy = (rec) => { const m = /(?:^|;)\s*p\s*=\s*([a-z]+)/i.exec(rec); return m ? m[1].toLowerCase() : ''; };

// Findings come only from queries that succeeded. A failed query produces no finding at all.
export function dnsIssues(dns) {
  if (!dns) return [];
  const by = Object.fromEntries(dns.checks.map((c) => [c.id, c]));
  const out = [];
  const add = (rule, c, title, detail, severity, impact, effort) => out.push({
    rule, title, detail, severity, impact, effort,
    evidence: `${DNS_SOURCE} was asked for ${c.type} records of ${c.name} at ${dns.checkedAt}. ${c.status === 'found' ? `Answer: ${c.records.join(' | ')}` : c.reason}`,
  });
  const { spf, dmarc, mx } = by;
  if (spf && spf.status === 'none') add('spf-missing', spf, 'No SPF record found', `Publish a TXT record starting "v=spf1" on ${dns.domain} that lists the services allowed to send email for it. Without one, receiving servers cannot check that email claiming to be from the domain is genuine.`, 'medium', 3, 2);
  if (spf && spf.status === 'found' && spf.records.length > 1) add('spf-multiple', spf, 'More than one SPF record is published', 'A domain must publish exactly one SPF record. With several, receiving servers treat SPF as a permanent error. Merge them into one.', 'medium', 3, 1);
  if (dmarc && dmarc.status === 'none') add('dmarc-missing', dmarc, 'No DMARC record found', `Publish a TXT record starting "v=DMARC1" on _dmarc.${dns.domain}. Start with p=none to collect reports, then move to quarantine or reject. Without DMARC, anyone can send email that appears to come from the domain and receivers have no policy to apply.`, 'medium', 3, 2);
  if (dmarc && dmarc.status === 'found' && dmarc.records.length === 1 && dmarcPolicy(dmarc.records[0]) === 'none') add('dmarc-none', dmarc, 'DMARC policy is "none" (monitor only)', 'The DMARC record asks receivers to take no action on email that fails the checks. Once the reports show legitimate senders pass, move the policy to quarantine or reject.', 'low', 2, 2);
  if (mx && mx.status === 'none') add('mx-missing', mx, 'The domain publishes no mail servers', `No usable MX record was returned for ${dns.domain}, so email sent to addresses at this domain is unlikely to arrive. This is correct only if the business does not use the domain for email.`, 'low', 2, 1);
  return out;
}

export function findingFromDns(i) {
  const snap = { rule: i.rule, title: i.title, detail: i.detail, evidence: i.evidence };
  return sanitizeFinding({ ...i, category: 'email', basis: 'measured', source: DNS_SOURCE, dns: snap });
}

// Stores a DNS result and regenerates its findings. Reworded DNS findings (now Assessed) are kept.
export function applyDns(audit, dns) {
  const clean = sanitizeDns(dns);
  const kept = (audit.findings || []).filter((f) => !f.dns || psiEdited(f));
  if (!clean) return sanitizeAudit({ ...audit, dns: null, findings: kept, updatedAt: Date.now() });
  const keptRules = new Set(kept.filter((f) => f.dns).map((f) => f.dns.rule));
  const fresh = dnsIssues(clean).filter((i) => !keptRules.has(i.rule)).map(findingFromDns);
  return sanitizeAudit({ ...audit, dns: clean, findings: [...kept, ...fresh], updatedAt: Date.now() });
}
export const removeDns = (audit) => applyDns(audit, null);

export function dnsReceipt(audit, checkId) {
  const d = audit && audit.dns;
  const c = d && d.checks.find((x) => x.id === checkId);
  if (!c) return null;
  const k = DNS_CHECKS.find((x) => x.id === checkId);
  const ok = c.status !== 'failed';
  return {
    kind: 'dns', id: checkId, title: `${c.label} for ${d.domain}`, provenance: ok ? 'measured' : 'none', demo: false,
    value: ok ? dnsStatusText(c) : 'Could not check',
    evidence: c.status === 'found' ? '' : c.reason,
    raw: c.records,
    rows: [
      { label: 'What it is', value: k.what },
      { label: 'Name queried', value: c.name },
      { label: 'Record type', value: c.type },
      { label: 'Checked at', value: d.checkedAt },
      { label: 'Result', value: dnsStatusText(c) },
    ],
    link: { href: dnsRequestUrl(d.domain, k), label: 'Open this DNS query at dns.google' },
    method: ok
      ? 'Fetched from this browser with one DNS-over-HTTPS query to Google Public DNS. "No record found" is reported only when the query itself succeeded. DNS answers can be cached and can differ between resolvers. AuditLoop checks whether the record exists, not whether every mechanism in it is correct, and it does not check DKIM.'
      : 'The query did not complete, so nothing is known about this record. It is not counted as missing and produces no finding.',
    source: `${d.source}, checked ${d.checkedAt}`,
  };
}

/* ---------- share link (sanitised, read-only) ---------- */

export const SHARE_PREFIX = '#/s/';
export const SHARE_MAX_URL = 8000;
export const SHARE_STRIPPED = Object.freeze(['your Google API key', 'private notes on findings', 'visitor, conversion-rate and order-value figures (and so every revenue estimate)', 'the previous measurement run']);

// What leaves the browser in a share link or a JSON export. Private notes, traffic and revenue inputs,
// the run history and anything not listed here are dropped. The API key is never part of an audit;
// "secret" is scrubbed from the result anyway as a second guard.
export function shareState(audit, secret = '') {
  const a = sanitizeAudit(audit);
  const out = {
    v: SCHEMA_VERSION,
    demo: a.demo, name: a.name, url: a.url, industry: a.industry, auditor: a.auditor, date: a.date, currency: a.currency,
    measured: Object.fromEntries(Object.entries(a.measured).filter(([, m]) => m.value != null)),
    psi: a.psi ? { ...a.psi, previous: null, issues: [] } : null,
    dns: a.dns,
    checks: a.checks,
    checkNotes: a.checkNotes,
    findings: a.findings.map((f) => { const { privateNote, ...rest } = f; return rest; }),
  };
  return secret ? JSON.parse(redactKey(JSON.stringify(out), secret)) : out;
}
export const exportJson = (audit, secret = '') => JSON.stringify({ app: 'AuditLoop', kind: 'audit-export', exportedAt: new Date().toISOString(), stripped: SHARE_STRIPPED, audit: shareState(audit, secret) }, null, 2);

const b64u = (bytes) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64u = (text) => {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
};
async function pipe(bytes, stream) {
  const w = stream.writable.getWriter();
  w.write(bytes).catch(() => {}); w.close().catch(() => {});
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}
// "1." = deflate-raw + base64url. "0." = plain base64url, for browsers without CompressionStream.
export async function encodeShare(state) {
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  if (typeof CompressionStream === 'function') return `1.${b64u(await pipe(bytes, new CompressionStream('deflate-raw')))}`;
  return `0.${b64u(bytes)}`;
}
export async function decodeShare(payload) {
  const bad = (error) => ({ ok: false, audit: null, error });
  const m = /^([01])\.([A-Za-z0-9_-]+)$/.exec(str(payload));
  if (!m) return bad('This share link is incomplete or was changed after it was copied.');
  try {
    let bytes = unb64u(m[2]);
    if (m[1] === '1') {
      if (typeof DecompressionStream !== 'function') return bad('This browser cannot open compressed share links.');
      bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    }
    if (bytes.length > 2_000_000) return bad('This share link is too large to open.');
    const raw = JSON.parse(new TextDecoder().decode(bytes));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.findings) || typeof raw.name !== 'string') return bad('This link does not contain an AuditLoop audit.');
    const { privateNote, visitors, convRate, aov, ...rest } = raw;
    const audit = sanitizeAudit({ ...rest, id: 'shared', shared: true, visitors: null, convRate: null, aov: null, findings: raw.findings.map((f) => ({ ...f, privateNote: '' })) });
    return { ok: true, audit, error: '' };
  } catch {
    return bad('This share link could not be read. It may have been cut short when it was copied.');
  }
}
export async function shareLink(audit, base, secret = '') {
  const payload = await encodeShare(shareState(audit, secret));
  const url = `${str(base).split('#')[0]}${SHARE_PREFIX}${payload}`;
  return { url, length: url.length, tooLong: url.length > SHARE_MAX_URL };
}
