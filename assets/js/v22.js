// AuditLoop v2.2 — pure logic added on top of the v3 core (no DOM).
// Output snapshots, scope requests, revisions, rechecks, the edit journal and the write guard.
import * as C from './core.js';
import { CHANNELS, PACKAGES } from './channel.js';

export const V22_KEYS = Object.freeze({
  meta: 'auditloop_meta', // { wv, revs: { auditId: draftRevisionNumber } }
  revisions: 'auditloop_revisions', // { auditId: [frozen revision, ...] }
  rechecks: 'auditloop_rechecks', // { auditId: [recheck, ...] }
  journal: 'auditloop_journal', // one pending edit, written before the main save and removed after it
});
const str = (v) => (v == null ? '' : String(v));
const clone = (v) => JSON.parse(JSON.stringify(v));
export function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); }
  return o;
}

/* ====================== 01 · output snapshots ====================== */

export const OUTPUT_TYPES = Object.freeze(['png', 'png2x', 'print', 'summary', 'verdict-text', 'share', 'share-link', 'json', 'email']);
export const kindOf = (audit) => (audit && audit.shared ? 'shared' : audit && audit.demo ? 'demo' : 'client');

// One immutable, self-describing copy of a report at one revision. Every output is generated from
// this object and from nothing else: receipts, findings, recipient, mode and channel travel together.
export function makeSnapshot(audit, { revision, channel = 'direct', type = '', history } = {}) {
  const copy = C.sanitizeAudit(clone(audit));
  const reportId = copy.id;
  const receipts = C.allReceipts(copy).map((r) => ({ ...r, reportId }));
  return deepFreeze({
    reportId, revision, channel, type,
    kind: kindOf(copy), demo: copy.demo === true,
    recipient: copy.name,
    audit: copy,
    findings: copy.findings.map((f) => ({ id: f.id, reportId })),
    receipts,
    ...(type === 'json' && kindOf(copy) === 'client' && history ? { history: clone(history) } : {}),
    createdAt: Date.now(),
  });
}

export function exportSnapshotJson(snap, secret = '') {
  const base = C.exportJson(snap.audit, secret);
  if (!snap.history || snap.kind !== 'client') return base;
  const revisions = snap.history.revisions.filter((r) => r?.reportId === snap.reportId &&
    r.audit?.id === snap.reportId && r.kind === 'client' && kindOf(r.audit) === 'client' &&
    r.audit.name === r.recipient && Number.isInteger(r.revision) && r.revision > 0);
  const known = new Set([...snap.audit.findings, ...revisions.flatMap((r) => r.audit.findings || [])].map((f) => f.id));
  const clean = (s) => C.redactKey(str(s), secret);
  return JSON.stringify({
    ...JSON.parse(base),
    revisions: revisions.map((r) => ({
      revision: r.revision, finalisedAt: clean(r.finalisedAt), audit: C.shareState(r.audit, secret),
    })),
    rechecks: snap.history.rechecks.filter((r) => r?.reportId === snap.reportId && known.has(r.findingId)).map((r) => {
      const widths = Object.fromEntries(RECHECK_WIDTHS.map((w) => [w, ['pass', 'fail'].includes(r.widths?.[w]) ? r.widths[w] : 'untested']));
      return {
        id: clean(r.id), findingId: clean(r.findingId), findingTitle: clean(r.findingTitle),
        sourceRevision: Number(r.sourceRevision), newRevision: Number(r.newRevision),
        widths, outcome: recheckOutcome(widths), date: clean(r.date),
        reviewer: clean(r.reviewer), note: clean(r.note), reason: clean(r.reason),
      };
    }),
  }, null, 2);
}

// Checks a snapshot on its own (complete, self-consistent) and, when `active` is given, against the
// report that is on screen now (same report, same revision, same channel). Returns every reason.
export function validateSnapshot(snap, active = null) {
  const errors = [];
  const bad = (code, msg) => errors.push({ code, msg });
  if (!snap || typeof snap !== 'object') return { ok: false, errors: [{ code: 'incomplete', msg: 'No report snapshot.' }] };
  if (!str(snap.reportId)) bad('incomplete', 'The snapshot has no report ID.');
  if (!Number.isInteger(snap.revision) || snap.revision < 1) bad('incomplete', 'The snapshot has no revision.');
  if (!snap.audit || typeof snap.audit !== 'object' || !Array.isArray(snap.findings) || !Array.isArray(snap.receipts)) bad('incomplete', 'The snapshot is missing its report, findings or receipts.');
  if (!CHANNELS.includes(snap.channel)) bad('unknown-channel', 'Unknown channel. No output is made for an unknown channel.');
  else if (snap.channel !== 'direct') bad('channel', 'This build makes direct-channel outputs only. A Fiverr output must never carry direct contact details.');
  if (!['demo', 'client', 'shared'].includes(snap.kind)) bad('incomplete', 'Unknown report kind.');
  if (!errors.length) {
    const a = snap.audit;
    if (a.id !== snap.reportId) bad('mismatch', 'The report inside the snapshot is a different report.');
    if (str(snap.recipient) !== str(a.name)) bad('mismatch', 'The recipient does not match the report.');
    if (snap.kind !== kindOf(a) || snap.demo !== (a.demo === true)) bad('mismatch', 'The demo or client marker does not match the report.');
    const ids = new Set();
    for (const f of snap.findings) {
      if (f.reportId !== snap.reportId) bad('mixed-child', `Finding ${str(f.id)} belongs to another report.`);
      if (ids.has(f.id)) bad('mixed-child', `Finding ${str(f.id)} appears twice.`);
      ids.add(f.id);
    }
    const own = new Set((a.findings || []).map((f) => f.id));
    if (own.size !== ids.size || [...ids].some((id) => !own.has(id))) bad('mixed-child', 'The findings list does not match the report.');
    for (const r of snap.receipts) {
      if (!r || r.reportId !== snap.reportId) bad('mixed-child', 'A receipt belongs to another report.');
      else if (r.kind === 'finding' && !ids.has(r.id)) bad('mixed-child', `Receipt ${str(r.id)} points at a finding that is not in this report.`);
      else if (r.demo !== snap.demo) bad('mixed-child', 'A receipt carries the wrong demo marker.');
    }
  }
  if (active) {
    if (active.reportId !== snap.reportId) bad('stale', 'A different report is open now.');
    else if (active.revision !== snap.revision) bad('stale', 'The report changed after this output was started.');
    if (active.channel && active.channel !== snap.channel) bad('stale', 'The channel changed.');
  }
  return { ok: errors.length === 0, errors };
}

/* ====================== 05 · scope request ====================== */

// Effort (1–5, the existing rating) grouped into the three sizes the packages talk about.
export const sizeOf = (effort) => (effort <= 2 ? 'S' : effort === 3 ? 'M' : 'L');
export const SIZE_NOTE = 'S = effort 1–2 (minutes to hours) · M = effort 3 (days) · L = effort 4–5 (weeks or more)';
export const SCOPE_LINE = 'Scope request only. Work starts after written approval.';

// Selection is a list of finding IDs. It never touches scores, ranks, provenance or evidence.
export function scopeSummary(audit, ids, { packagesApproved = true } = {}) {
  const want = new Set(ids || []);
  const rows = C.orderedFixes(audit).filter((r) => want.has(r.finding.id));
  const mix = { S: 0, M: 0, L: 0 };
  rows.forEach((r) => { mix[sizeOf(r.finding.effort)] += 1; });
  const count = rows.length;
  let state = 'none';
  let plan = null;
  if (count) {
    const onlyS = mix.M === 0 && mix.L === 0;
    if (!packagesApproved || !onlyS || count > 3) state = 'quote';
    else if (count === 1) { state = 'one-fix'; plan = PACKAGES.find((p) => p.fixes === 1); }
    else { state = 'three-fix'; plan = PACKAGES.find((p) => p.fixes === 3); }
  }
  const label = { none: 'Nothing selected', 'one-fix': `Fits ${plan ? plan.name : ''}`, 'three-fix': `Fits ${plan ? plan.name : ''}`, quote: 'Needs a separate quote' }[state];
  return { count, mix, state, plan: plan ? { id: plan.id, name: plan.name } : null, label, rows, effortText: ['S', 'M', 'L'].filter((k) => mix[k]).map((k) => `${mix[k]} ${k}`).join(' · ') || 'none' };
}

// The email for a scope request. A simulated selection on a fictional demo never puts demo
// finding titles into a buyer's request: it only says how much was selected.
export function scopeMailto(audit, ids, opts) {
  const s = scopeSummary(audit, ids, opts);
  const demo = audit.demo === true;
  const subject = 'AuditLoop · Scope request';
  const lines = ['Hi Anurag,', ''];
  if (demo) {
    lines.push('I tried the scope selector on a fictional AuditLoop demo and would like a review like this for my own site.', '', 'My site: ', 'The page and action that matter most: ');
  } else {
    lines.push(`Scope request for ${audit.name} (${C.hostOf(audit.url)}).`, '', `Selected fixes (${s.count}; effort ${s.effortText}):`);
    s.rows.forEach((r) => lines.push(`${r.order}. ${r.finding.title} (effort ${r.finding.effort}/5, size ${sizeOf(r.finding.effort)})`));
    lines.push('', s.state === 'quote' ? 'This needs a separate quote.' : `This looks like it fits: ${s.plan.name}.`);
  }
  lines.push('', SCOPE_LINE, '');
  return `mailto:${C.CTA_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`;
}

// Audience email used on the sector pages while no WhatsApp number is approved (and as its fallback).
export const audienceMailto = (aud) => `mailto:${C.CTA_EMAIL}?subject=${encodeURIComponent(aud.emailSubject)}&body=${encodeURIComponent(aud.draft)}`;
export const planMailto = (plan) => `mailto:${C.CTA_EMAIL}?subject=${encodeURIComponent(`AuditLoop · Quote request: ${plan.name}`)}&body=${encodeURIComponent(`Hi Anurag,\n\nI’d like a quote. I’m interested in ${plan.name}.\n\nMy site: \nThe page and action that matter most: \n`)}`;

/* ====================== 07 · durable editing ====================== */

// Storage layer for the v2.2 additions. Reads tolerate missing or damaged values (they return empty),
// writes return true/false so the caller can show a recoverable failure.
export function createStore22(storage) {
  const read = (k, dflt) => { try { const v = JSON.parse(storage.getItem(k)); return v && typeof v === 'object' ? v : dflt; } catch { return dflt; } };
  const write = (k, v) => { try { storage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const meta = () => { const m = read(V22_KEYS.meta, {}); return { wv: Number.isInteger(m.wv) && m.wv >= 0 ? m.wv : 0, revs: m.revs && typeof m.revs === 'object' ? m.revs : {} }; };
  return {
    meta,
    // The schema version on disk. Anything newer than this build knows is opened read-only.
    schema() { try { const v = storage.getItem(C.KEYS.version); return v == null ? null : Number(v); } catch { return null; } },
    unknownSchema() { const v = this.schema(); return v != null && (!Number.isFinite(v) || v > C.SCHEMA_VERSION); },
    // Refuses to write when another tab has written since this tab last read (no last-write-wins).
    guardedWrite(knownWv, fn) {
      const cur = meta();
      if (cur.wv !== knownWv) return { ok: false, stale: true, wv: cur.wv };
      if (!fn()) return { ok: false, stale: false, wv: cur.wv };
      const next = { ...cur, wv: cur.wv + 1 };
      if (!write(V22_KEYS.meta, next)) return { ok: false, stale: false, wv: cur.wv };
      return { ok: true, stale: false, wv: next.wv };
    },
    setRev(id, n) { const m = meta(); m.revs[id] = n; return write(V22_KEYS.meta, m); },
    journal: {
      read: () => { const j = read(V22_KEYS.journal, null); return j && str(j.reportId) && Array.isArray(j.findings) ? j : null; },
      write: (j) => write(V22_KEYS.journal, j),
      clear: () => { try { storage.removeItem(V22_KEYS.journal); } catch { /* ignore */ } },
    },
    revisions: (id) => { const all = read(V22_KEYS.revisions, {}); return Array.isArray(all[id]) ? all[id] : []; },
    addRevision(id, rev) { const all = read(V22_KEYS.revisions, {}); all[id] = [...(Array.isArray(all[id]) ? all[id] : []), rev]; return write(V22_KEYS.revisions, all); },
    rechecks: (id) => { const all = read(V22_KEYS.rechecks, {}); return Array.isArray(all[id]) ? all[id] : []; },
    addRecheck(id, rc) { const all = read(V22_KEYS.rechecks, {}); all[id] = [...(Array.isArray(all[id]) ? all[id] : []), rc]; return write(V22_KEYS.rechecks, all); },
    // Deleting a report removes every local copy that belongs to it.
    forget(id) {
      for (const k of [V22_KEYS.revisions, V22_KEYS.rechecks]) { const all = read(k, {}); if (id in all) { delete all[id]; write(k, all); } }
      const m = meta(); if (id in m.revs) { delete m.revs[id]; write(V22_KEYS.meta, m); }
      const j = this.journal.read(); if (j && j.reportId === id) this.journal.clear();
    },
  };
}

// Undo / redo in memory only.
export function createHistory(limit = 20, capture = (current) => current) {
  let past = [];
  let future = [];
  return {
    record(before) { past.push(clone(before)); if (past.length > limit) past.shift(); future = []; },
    undo(current) { if (!past.length) return null; const last = past.pop(); future.push(clone(capture(current, last))); return last; },
    redo(current) { if (!future.length) return null; const last = future.pop(); past.push(clone(capture(current, last))); return last; },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    clear() { past = []; future = []; },
  };
}

// Puts findings back into a remembered order. Findings added since keep their place at the end;
// IDs that no longer exist are ignored. Nothing but order changes.
export function restoreOrder(findings, order) {
  const pos = new Map((order || []).map((id, i) => [id, i]));
  return findings.map((f, i) => ({ f, i })).sort((a, b) => (pos.has(a.f.id) ? pos.get(a.f.id) : 1e6 + a.i) - (pos.has(b.f.id) ? pos.get(b.f.id) : 1e6 + b.i)).map((x) => x.f);
}
export const sameOrder = (findings, order) => { const ids = findings.map((f) => f.id); const o = (order || []).filter((id) => ids.includes(id)); return o.every((id, i) => ids[i] === id); };

/* ====================== 08 · evidence requirements and finalising ====================== */

// What stops a client report being finalised. Demos and shared copies can never be finalised.
export function finalizeIssues(audit) {
  const out = [];
  if (!audit || audit.demo || audit.shared) return ['Only a client report can be finalised. A fictional demo or a shared copy cannot.'];
  if (!str(audit.name).trim()) out.push('The report has no business name.');
  if (!str(audit.url).trim()) out.push('The report has no site address.');
  if (!(audit.findings || []).length) out.push('There are no findings to finalise.');
  (audit.findings || []).forEach((f, i) => {
    const n = `Finding ${i + 1}${f.title ? ` (“${f.title}”)` : ''}`;
    if (!str(f.title).trim()) out.push(`${n} has no title.`);
    if (f.basis === 'measured' && !str(f.source).trim()) out.push(`${n} is marked Measured but names no source, so it is labelled Assessed. Name the source or mark it Assessed.`);
    if (C.findingBasis(f) === 'measured' && !str(f.evidence).trim() && !f.psi && !f.dns) out.push(`${n} is Measured but records no raw value or evidence.`);
    if (C.findingBasis(f) === 'assessed' && !str(f.detail).trim() && !str(f.evidence).trim()) out.push(`${n} is Assessed but gives no reason: add what was observed.`);
  });
  for (const c of C.CATEGORIES) {
    const m = audit.measured && audit.measured[c.id];
    if (m && m.value != null && !str(m.source).trim()) out.push(`${c.label} has a figure with no named source, so it is not shown as Measured.`);
  }
  return out;
}

// A frozen revision: the whole report as it stood, with its scores as they were calculated then.
export function freezeRevision(audit, revision, now = new Date()) {
  const copy = C.sanitizeAudit(clone(audit));
  const t = C.tracks(copy);
  return deepFreeze({
    reportId: copy.id, revision, kind: 'client', finalisedAt: now.toISOString(),
    recipient: copy.name,
    scores: { auto: t.auto.score, guided: t.guided.score, categories: t.categories.map((c) => ({ id: c.id, score: c.score, basis: c.basis })) },
    order: C.orderedFixes(copy).map((r) => r.finding.id),
    audit: copy,
  });
}

// The arithmetic behind each track, written out with the report's own numbers.
export function scoringMethod(audit) {
  const t = C.tracks(audit);
  const line = (track) => {
    const cats = t.categories.filter((c) => c.basis === track.basis && c.score != null);
    if (!cats.length) return `${track.label} track: no score. ${track.confidence.reason}`;
    const w = cats.reduce((n, c) => n + c.weight, 0);
    return `${track.label} track = (${cats.map((c) => `${c.label} ${c.score} × ${c.weight}`).join(' + ')}) ÷ ${w} = ${track.score}`;
  };
  return {
    lines: [line(t.auto), line(t.guided)],
    rules: [
      'A category is Measured only when it has a figure and a named source. Without a source the figure is not used.',
      'An Assessed category starts at 100 and loses 24, 15, 8 or 3 points per Critical, High, Medium or Low assessed finding. A measured finding never moves an assessed score.',
      `Conversion uses the ${C.CHECKS.length} guided checks when any are answered: points earned ÷ points possible, with “not applicable” left out.`,
      'Each track is the weighted mean of its own categories. The two tracks are never combined.',
      'Fix order uses impact, severity and effort. Changing them never changes a score.',
    ],
    limits: [
      'Lighthouse figures are lab data from one page load, not real-visitor data.',
      'Assessed scores are one reviewer’s judgement and can differ between reviewers.',
      'Currency figures are modelled estimates used for ordering, not forecasts.',
      'A score describes the pages reviewed on the date shown. It does not predict enquiries or sales.',
    ],
  };
}

/* ====================== 09 · recheck history ====================== */

export const RECHECK_WIDTHS = Object.freeze([390, 1440]);
export const RECHECK_OUTCOMES = Object.freeze({ 'not-rechecked': 'Not rechecked', verified: 'Verified', 'still-present': 'Still present', unable: 'Unable to verify' });
// The outcome is derived, never chosen: every width must pass to be Verified, any observed failure
// is Still present, and anything else (a width not tested) is Unable to verify.
export function recheckOutcome(widths, list = RECHECK_WIDTHS) {
  const vals = list.map((w) => (widths || {})[w]);
  if (vals.some((v) => v === 'fail')) return 'still-present';
  if (vals.every((v) => v === 'pass')) return 'verified';
  return 'unable';
}
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
export function validateRecheck(r, audit) {
  const e = {};
  const f = (audit.findings || []).find((x) => x.id === r.findingId);
  if (!f) e.findingId = 'Choose the finding that was rechecked.';
  if (!ISO_DAY.test(str(r.date))) e.date = 'Enter the date of the recheck.';
  const note = str(r.note).trim();
  if (note.length < 10 || note.length > 360) e.note = 'Describe what was observed, in 10 to 360 characters.';
  const tested = RECHECK_WIDTHS.filter((w) => ['pass', 'fail'].includes((r.widths || {})[w]));
  if (!tested.length && !str(r.reason).trim()) e.widths = 'Record a result for at least one width, or give the reason nothing could be tested.';
  if (recheckOutcome(r.widths) === 'unable' && str(r.reason).trim().length < 6) e.reason = 'Say why it could not be verified at every width.';
  return e;
}
export function makeRecheck(r, audit, { sourceRevision, newRevision }) {
  const widths = {};
  RECHECK_WIDTHS.forEach((w) => { const v = (r.widths || {})[w]; widths[w] = v === 'pass' || v === 'fail' ? v : 'untested'; });
  const f = audit.findings.find((x) => x.id === r.findingId);
  return deepFreeze({
    id: C.newId('rc'), reportId: audit.id, findingId: f.id, findingTitle: f.title,
    sourceRevision, newRevision, widths, outcome: recheckOutcome(widths),
    date: r.date, reviewer: str(r.reviewer).slice(0, 80), note: str(r.note).trim().slice(0, 360), reason: str(r.reason).trim().slice(0, 200),
  });
}
export const latestRecheck = (list, findingId) => [...(list || [])].reverse().find((r) => r.findingId === findingId) || null;
export const recheckText = (r) => `${RECHECK_OUTCOMES[r.outcome]} on ${r.date} (revision ${r.sourceRevision} → ${r.newRevision}); ${RECHECK_WIDTHS.map((w) => `${w}px ${r.widths[w]}`).join(', ')}. ${r.note}${r.reason ? ` Reason: ${r.reason}` : ''}${r.reviewer ? ` Reviewer: ${r.reviewer}.` : ''}`;
