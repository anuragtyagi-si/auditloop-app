// AuditLoop v2 — pure logic (no DOM). Shared by the app and the unit tests.

export const KEY_PREFIX = 'auditloop_';
export const KEYS = Object.freeze({
  audits: 'auditloop_audits',
  draft: 'auditloop_draft',
  version: 'auditloop_version',
  backup: 'auditloop_corrupt_backup',
});
export const SCHEMA_VERSION = 2;
export const CTA_EMAIL = 'work@anuragtyagi.tech';

export const CATEGORIES = Object.freeze([
  { id: 'conversion', label: 'Conversion', weight: 30 },
  { id: 'performance', label: 'Performance', weight: 25 },
  { id: 'seo', label: 'SEO', weight: 20 },
  { id: 'accessibility', label: 'Accessibility', weight: 15 },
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

const CAT_IDS = CATEGORIES.map((c) => c.id);
const SEV_IDS = SEVERITIES.map((s) => s.id);
const str = (v) => (v == null ? '' : String(v));
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const clampInt = (v, lo, hi, dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? clamp(n, lo, hi) : dflt;
};
const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

export const categoryById = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[0];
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
    category: CAT_IDS.includes(r.category) ? r.category : 'conversion',
    severity: SEV_IDS.includes(r.severity) ? r.severity : 'medium',
    impact: clampInt(r.impact, 1, 5, 3),
    effort: clampInt(r.effort, 1, 5, 3),
    basis: r.basis === 'measured' ? 'measured' : 'assessed',
    source: str(r.source).slice(0, 200),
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
    findings: Array.isArray(r.findings) ? r.findings.map(sanitizeFinding) : [],
    createdAt: Number(r.createdAt) || Date.now(),
    updatedAt: Number(r.updatedAt) || Date.now(),
  };
}

/* ---------- measured / assessed labelling ---------- */

// A finding only counts as Measured when the user names where the figure came from.
export function findingBasis(f) {
  return f && f.basis === 'measured' && str(f.source).trim() ? 'measured' : 'assessed';
}
export function basisLabel(basis) {
  return { measured: 'Measured', assessed: 'Assessed', mixed: 'Assessed + Measured', none: 'Not assessed' }[basis] || 'Assessed';
}
export const findingLabel = (f) => basisLabel(findingBasis(f));

/* ---------- scoring ---------- */

export function scoreCategory(audit, catId) {
  const m = audit.measured && audit.measured[catId];
  const findings = (audit.findings || []).filter((f) => f.category === catId);
  if (m && typeof m.value === 'number' && Number.isFinite(m.value) && str(m.source).trim()) {
    return { id: catId, score: clamp(Math.round(m.value), 0, 100), basis: 'measured', source: str(m.source).trim(), count: findings.length };
  }
  if (!findings.length) return { id: catId, score: null, basis: 'none', source: '', count: 0 };
  const penalty = findings.reduce((sum, f) => sum + severityById(f.severity).penalty, 0);
  return { id: catId, score: clamp(100 - penalty, 0, 100), basis: 'assessed', source: '', count: findings.length };
}

export function scoreAudit(audit) {
  const categories = CATEGORIES.map((c) => ({ ...scoreCategory(audit, c.id), label: c.label, weight: c.weight }));
  const scored = categories.filter((c) => c.score != null);
  if (!scored.length) return { overall: null, basis: 'none', categories };
  const totalWeight = scored.reduce((s, c) => s + c.weight, 0);
  const overall = Math.round(scored.reduce((s, c) => s + c.score * c.weight, 0) / totalWeight);
  const kinds = new Set(scored.map((c) => c.basis));
  const basis = kinds.size > 1 ? 'mixed' : [...kinds][0];
  return { overall, basis, categories };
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

export function verdict(audit) {
  const s = scoreAudit(audit);
  const b = band(s.overall);
  const top = orderedFixes(audit).slice(0, 3);
  const name = audit.name || 'This site';
  const sentence = SENTENCES[b.id](name);
  const next = top[0] ? `Start with: ${top[0].finding.title}.` : '';
  return {
    score: s.overall,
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

const estText = (r, currency) => (r.revenue != null ? `est. ${money(r.revenue, currency)}/mo at stake; ` : '');

export function verdictText(audit) {
  const v = verdict(audit);
  const lines = [];
  if (v.demo) lines.push('FICTIONAL DEMO: invented business, invented figures.');
  lines.push(`AuditLoop verdict: ${audit.name || 'Untitled'} (${hostOf(audit.url)})`);
  lines.push(v.sentence);
  if (v.next) lines.push(v.next);
  lines.push(v.score == null ? 'Score: not assessed' : `Score: ${v.score}/100, ${v.band.label} [${v.basisLabel}]`);
  if (v.topFixes.length) {
    lines.push('', 'Top fixes:');
    v.topFixes.forEach((r) => {
      lines.push(`${r.order}. [${tierById(r.tier).label}] ${r.finding.title} (${estText(r, audit.currency)}impact ${r.finding.impact}/5, effort ${r.finding.effort}/5; ${basisLabel(r.basis)})`);
    });
  }
  lines.push('', v.demo ? 'This is a fictional demo. No real site was audited.' : 'Manual audit: every figure was entered by the auditor. Revenue figures are modelled estimates, not forecasts.');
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
    : `Hi Anurag,\n\nI have an AuditLoop audit for ${audit.name} (${hostOf(audit.url)}).\n\nVerdict: ${v.sentence}\n${v.score == null ? 'Score: not assessed' : `Score: ${v.score}/100, ${v.band.label} [${v.basisLabel}]`}\n${v.next}\n\nI would like help getting these fixed.\n`;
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
  lines.push('', 'Scores:');
  lines.push(`- Overall: ${v.score == null ? 'not assessed' : `${v.score}/100, ${v.band.label} [${v.basisLabel}]`}`);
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
  lines.push('', v.demo ? 'This is a fictional demo. No real site was audited.' : 'Manual audit: every figure was entered by the auditor. Assessed = judgement, Measured = figure from a named source. Revenue figures are modelled estimates, not forecasts.');
  lines.push(`Want the fixes done? ${CTA_EMAIL}`);
  return lines.join('\n');
}

/* ---------- receipts (evidence, source, method) ---------- */

export function scoreReceipt(audit, catId) {
  const demo = audit.demo === true;
  if (catId === 'overall') {
    const s = scoreAudit(audit);
    const scored = s.categories.filter((c) => c.score != null);
    return {
      kind: 'score', id: 'overall', title: 'Overall score', provenance: s.basis, demo,
      value: s.overall == null ? 'Not assessed' : `${s.overall} / 100`,
      rows: [
        ...scored.map((c) => ({ label: `${c.label} (weight ${c.weight})`, value: `${c.score} / 100, ${basisLabel(c.basis)}` })),
        ...s.categories.filter((c) => c.score == null).map((c) => ({ label: c.label, value: 'Not assessed, left out of the overall score' })),
      ],
      method: 'Weighted average of the categories that have a score. Categories with no findings and no measured score are left out, not counted as perfect.',
      source: demo ? 'Fictional demo data.' : 'Entered by the auditor.',
    };
  }
  const c = categoryById(catId);
  const r = scoreCategory(audit, catId);
  const findings = (audit.findings || []).filter((f) => f.category === catId);
  if (r.basis === 'measured') {
    return {
      kind: 'score', id: catId, title: `${c.label} score`, provenance: 'measured', demo, value: `${r.score} / 100`,
      rows: [{ label: 'Supplied figure', value: `${r.score} / 100` }, { label: 'Related findings', value: String(findings.length) }],
      method: 'A measured figure supplied by the auditor from the named source. AuditLoop did not produce or check this figure. Findings do not change a measured score.',
      source: r.source,
    };
  }
  return {
    kind: 'score', id: catId, title: `${c.label} score`, provenance: r.basis, demo,
    value: r.score == null ? 'Not assessed' : `${r.score} / 100`,
    rows: findings.map((f) => ({ label: f.title || 'Untitled finding', value: `${severityById(f.severity).label}: minus ${severityById(f.severity).penalty}` })),
    method: r.score == null
      ? 'No findings and no measured score for this category, so it has no score.'
      : 'Assessed: starts at 100 and subtracts points for each finding by severity (Critical 24, High 15, Medium 8, Low 3), never below 0. This is the auditor\'s judgement, not a tool reading.',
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
    { label: 'Revenue rank', value: `${row.rank} of ${(audit.findings || []).length}` },
  ];
  if (row.revenue != null) rows.push({ label: 'Estimate', value: `${money(row.revenue, audit.currency)} per month at stake` });
  return {
    kind: 'finding', id: f.id, title: f.title || 'Untitled finding', provenance: row.basis, demo: audit.demo === true,
    value: tierById(row.tier).label,
    detail: f.detail,
    evidence: f.evidence,
    rows,
    method: row.revenue != null
      ? `Estimate only: baseline monthly revenue (${money(base, audit.currency)}, from the visitors, conversion rate and order value entered) multiplied by a model weight of ${f.impact >= 1 ? IMPACT_WEIGHT[f.impact] : 0} for impact ${f.impact} and a factor of ${sev.mult} for ${sev.label} severity. It orders the list. It is not a forecast and not a promise.`
      : 'No revenue estimate: visitors, conversion rate and order value were not all entered. The fix is ordered by its impact rating and severity.',
    source: row.basis === 'measured' ? f.source : (audit.demo ? 'Fictional demo data.' : 'Auditor judgement, entered by hand.'),
  };
}

export function allReceipts(audit) {
  return [
    scoreReceipt(audit, 'overall'),
    ...CATEGORIES.map((c) => scoreReceipt(audit, c.id)),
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
    scoreText: v.score == null ? 'N/A' : String(v.score),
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
  return sanitizeAudit({
    ...(existing || {}),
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
  for (const c of CATEGORIES) {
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
