// AuditLoop v2 — UI. Vanilla ES module, no dependencies, CSP self-only (no inline script/style).
import * as C from './core.js';
import { DEMOS } from './demos.js';
import * as V from './v22.js';
import * as CH from './channel.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad2 = (n) => String(n).padStart(2, '0');
const root = document.documentElement;
const app = $('#app');
const reduceMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const motionOK = () => !reduceMq.matches;

/* ---------- storage ---------- */
let volatile = false;
function pickStorage() {
  try {
    const ls = window.localStorage;
    ls.setItem('auditloop_probe', '1');
    ls.removeItem('auditloop_probe');
    return ls;
  } catch {
    volatile = true;
    return C.memoryStorage();
  }
}
const storage = pickStorage();
const store = C.createStore(storage);
const store22 = V.createStore22(storage);
// v2.2 write guard. unknown: saved data is from a newer schema; stale: another tab wrote after this
// tab loaded; failed: the last save did not reach storage. unknown and stale make this tab read-only.
const LOCK = { unknown: store22.unknownSchema(), stale: false, failed: false, journal: null };
const locked = () => LOCK.unknown || LOCK.stale;
for (const k of ['saveAudits', 'saveDraft', 'savePsiRun', 'saveKey']) { const fn = store[k].bind(store); store[k] = (...args) => (locked() ? false : fn(...args)); }
// Unknown data is shown as far as it can be read and is never rewritten, moved or replaced.
function readOnlyLoad() {
  let audits = [];
  try { const v = JSON.parse(storage.getItem(C.KEYS.audits)); if (Array.isArray(v)) audits = v.filter((x) => x && typeof x === 'object').map(C.sanitizeAudit); } catch { /* unreadable: left untouched */ }
  return { audits, draft: null, corrupt: false };
}
const loaded = LOCK.unknown ? readOnlyLoad() : store.load();
const W = { wv: store22.meta().wv, edit: {} };
const editRev = (id) => (W.edit[id] || 0) + 1;
const S = {
  audits: C.mergeDemos(loaded.audits, DEMOS),
  draft: loaded.draft,
  corrupt: loaded.corrupt,
  errors: {},
  warnings: [],
  first: true,
  printAfter: false,
};
W.savedAudits = structuredClone(S.audits);
// Every change bumps the report's in-memory edit revision and cancels outputs that were in flight.
function touch(id) { if (id) W.edit[id] = (W.edit[id] || 0) + 1; cancelOutputs(); }
const sameJournal = (j) => j && JSON.stringify(j) === JSON.stringify(store22.journal.read());
const persist = ({ journal, recovered } = {}) => {
  const cur = currentAudit();
  touch(cur && cur.id);
  if (locked()) { syncLock(); return false; }
  const pending = journal ? { ...journal, wv: W.wv } : recovered;
  const res = store22.guardedWrite(W.wv, () => {
    if (journal) store22.journal.write(pending);
    return store.saveAudits(C.persistable(S.audits));
  });
  if (res.stale) { LOCK.stale = true; syncLock(); return false; }
  if (!res.ok) { LOCK.failed = true; toast('Could not save. Browser storage is full or blocked.'); syncLock(); return false; }
  W.wv = res.wv;
  W.savedAudits = structuredClone(S.audits);
  LOCK.failed = false;
  if (sameJournal(pending)) store22.journal.clear();
  syncLock();
  return true;
};
const find = (id) => S.audits.find((a) => a.id === id);
const demos = () => S.audits.filter((a) => a.demo);
const mine = () => S.audits.filter((a) => !a.demo);

/* ---------- routing ---------- */
function route() {
  const p = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (!p.length) return { name: 'home' };
  if (p[0] === 'new') return { name: 'new' };
  if (CH.AUDIENCES[p[0]] && p.length === 1) return { name: 'audience', id: p[0] };
  if (p[0] === 's' && p[1]) return { name: 'shared', payload: p[1] };
  if (p[0] === 'audit' && p[1]) return { name: 'audit', id: decodeURIComponent(p[1]), tab: p[2] || 'overview' };
  return { name: 'notfound' };
}
const go = (hash) => {
  saveScroll();
  if (location.hash === hash) render();
  else location.hash = hash;
};
const currentAudit = () => {
  const r = route();
  if (r.name === 'shared') return S.shared && S.shared.payload === r.payload ? S.shared.audit : null;
  return r.name === 'audit' ? find(r.id) : null;
};

/* ---------- shared fragments ---------- */
const TAGS = { measured: 'Measured', assessed: 'Assessed', none: 'Not assessed' };
const tag = (kind) => `<span class="tag tag--${kind}" data-prov="${kind}"><span class="tag__g" aria-hidden="true"></span>${TAGS[kind]}</span>`;
const provTags = (basis) => (basis === 'mixed' ? tag('assessed') + tag('measured') : tag(basis === 'measured' || basis === 'assessed' ? basis : 'none'));
const demoStamp = () => '<span class="stamp" data-prov="demo">Fictional demo</span>';
const modeBadge = (a) => (a.demo ? demoStamp() : '<span class="tag tag--none">Client audit</span>');
const estTag = '<span class="tag tag--est">Estimate</span>';
const brandHTML = `<span class="brand"><svg class="brand__mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path class="brand__ring" d="M16 4.2A11.8 11.8 0 1 0 27.8 16"/><path class="brand__tick" d="M10.6 16.4l4.2 4.2L27.4 6.6"/></svg><span class="brand__name">Audit<i>Loop</i></span></span>`;
const pips = (n, label) => `<span class="pips" role="img" aria-label="${label} ${n} of 5">${[1, 2, 3, 4, 5].map((i) => `<i${i <= n ? ' class="on"' : ''}></i>`).join('')}</span><span aria-hidden="true">${n}/5</span>`;
const sevChip = (id) => `<span class="chip sev sev--${id}">${C.severityById(id).label}</span>`;
const rbtn = (kind, id, what) => `<button type="button" class="rbtn no-print" data-action="receipt" data-kind="${kind}" data-id="${esc(id)}" aria-haspopup="dialog" aria-label="Receipt for ${esc(what)}">Receipt</button>`;

const TICKS = 48;
function dialHTML(score, { size = 'md', anim = true, label = '', basis = 'none' } = {}) {
  const lit = score == null ? 0 : Math.round((score / 100) * TICKS);
  let base = '';
  let on = '';
  for (let i = 0; i < TICKS; i += 1) {
    const ln = `<line x1="60" y1="6" x2="60" y2="${i % 4 === 0 ? 18 : 15}" transform="rotate(${((i * 360) / TICKS).toFixed(1)} 60 60)"/>`;
    base += ln;
    if (i < lit) on += ln;
  }
  return `<div class="dial dial--${size} prov-ring-${basis}${anim ? ' dial--anim' : ''}" role="img" aria-label="${esc(label)}" data-score="${score == null ? '' : score}"><svg viewBox="0 0 120 120" aria-hidden="true" focusable="false"><circle class="dial__prov" cx="60" cy="60" r="58.6"/><g class="dial__base">${base}</g><g class="dial__lit">${on}</g></svg><div class="dial__c" aria-hidden="true"><span class="dial__num"${score != null && anim ? ` data-count="${score}"` : ''}>${score == null ? 'N/A' : score}</span>${size !== 'sm' ? '<span class="dial__of">/ 100</span>' : ''}</div></div>`;
}
const scoreLabel = (title, score, basis) => (score == null ? `${title}: not assessed` : `${title}: ${score} out of 100, ${C.band(score).label}, ${C.basisLabel(basis)}`);

// Two tracks, side by side, each with its own score, coverage and confidence. Never one combined number.
function trackHTML(t, { size = 'md', anim = true, receipts = false, demo = false, why = true, mini = false } = {}) {
  const basis = t.score == null ? 'none' : t.basis;
  const dial = dialHTML(t.score, { size, anim, basis, label: scoreLabel(`${t.label} track`, t.score, basis) });
  if (mini) return `<div class="track track--mini" data-track="${t.id}" data-score="${t.score ?? ''}">${dial}<span class="track__mini">${t.label}</span></div>`;
  return `<div class="track prov-${basis}" data-track="${t.id}" data-score="${t.score ?? ''}">
    ${dial}
    <div class="track__meta">
      <p class="track__name">${t.label} track</p>
      <span class="bandword">${t.score == null ? 'No score' : t.band.label}</span>
      <div class="over__meta">${provTags(basis)}${demo ? demoStamp() : ''}</div>
      <p class="track__cov small">Coverage <b class="num" data-coverage>${t.coverage.ran}/${t.coverage.of}</b> ${t.coverage.unit} · Confidence <b data-confidence="${t.confidence.level}">${t.confidence.label}</b></p>
      ${why ? `<p class="track__why small">${esc(t.confidence.reason)}</p>` : ''}
      ${receipts ? rbtn('score', `track-${t.id}`, `${t.label} track`) : ''}
    </div>
  </div>`;
}
const tracksHTML = (a, o = {}) => `<div class="tracks${o.mini ? ' tracks--mini' : ''}" data-tracks role="group" aria-label="Two separate scores: Automated track and Guided track">${C.trackList(a).map((t) => trackHTML(t, { ...o, demo: a.demo && !o.mini })).join('')}</div>`;
const NOBLEND = 'The two tracks are never combined into one number.';

function activateDials() {
  const dials = $$('.dial--anim:not(.is-on)');
  if (!dials.length) return;
  const onNow = () => dials.forEach((d) => d.classList.add('is-on'));
  if (!motionOK()) { onNow(); return; }
  dials.forEach((d) => {
    $$('.dial__lit line', d).forEach((ln, i) => { ln.style.transitionDelay = `${i * 14}ms`; });
    const num = $('.dial__num[data-count]', d);
    if (num) countUp(num, Number(num.dataset.count));
  });
  requestAnimationFrame(() => requestAnimationFrame(onNow));
  setTimeout(onNow, 250); // fail-safe if rAF is throttled
}
function countUp(el, to) {
  const t0 = performance.now();
  const dur = 700;
  const dial = el.closest('.dial');
  const done = () => { el.textContent = String(to); if (dial) dial.removeAttribute('data-animating'); };
  if (dial) dial.setAttribute('data-animating', '');
  const tick = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
    if (k < 1 && el.isConnected) requestAnimationFrame(tick);
    else done();
  };
  requestAnimationFrame(tick);
  setTimeout(done, dur + 400);
}

/* ---------- reveal: fail-safe, content is never left hidden ---------- */
let io = null;
let revealTimer = 0;
function initReveal() {
  const els = $$('.reveal:not(.is-in)');
  if (!els.length) return;
  const showAll = () => $$('.reveal:not(.is-in)').forEach((e) => e.classList.add('is-in'));
  if (!motionOK() || !('IntersectionObserver' in window)) { root.classList.remove('js-reveal'); showAll(); return; }
  try {
    if (!io) {
      io = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
        });
      }, { threshold: 0 });
    }
    root.classList.add('js-reveal');
    els.forEach((e) => io.observe(e));
    clearTimeout(revealTimer);
    revealTimer = setTimeout(showAll, 1600);
  } catch {
    root.classList.remove('js-reveal');
    showAll();
  }
}

/* ---------- toasts & live region ---------- */
function toast(msg, action) {
  const t = document.createElement('div');
  t.className = 'toast toast--ok';
  const sp = document.createElement('span');
  sp.textContent = msg;
  t.append(sp);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = action.label;
    b.addEventListener('click', () => { action.fn(); t.remove(); });
    t.append(b);
  }
  $('#toasts').append(t);
  setTimeout(() => t.remove(), action ? 8000 : 4000);
}
let liveTimer = 0;
const announce = (msg) => {
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => { $('#live').textContent = msg; }, 700);
};

/* ---------- dialogs ---------- */
function trap(dlg) {
  dlg.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const f = $$('a[href], button:not([disabled]), input, select, textarea', dlg).filter((el) => el.getClientRects().length);
    if (!f.length) { e.preventDefault(); return; }
    const first = f[0];
    const last = f[f.length - 1];
    const act = document.activeElement;
    if (e.shiftKey && (act === first || !f.includes(act))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (act === last || !f.includes(act))) { e.preventDefault(); first.focus(); }
  });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
}
const confirmDlg = $('#confirm');
function confirmDialog({ title, body, ok = 'Confirm' }) {
  return new Promise((resolve) => {
    const opener = document.activeElement;
    $('#confirm-title').textContent = title;
    $('#confirm-body').textContent = body;
    $('#confirm-ok').textContent = ok;
    confirmDlg.returnValue = 'cancel';
    confirmDlg.addEventListener('close', () => {
      const yes = confirmDlg.returnValue === 'ok';
      if (!yes && opener && opener.isConnected) opener.focus();
      resolve(yes);
    }, { once: true });
    confirmDlg.showModal();
    $('#confirm-cancel').focus();
  });
}

/* receipts drawer */
const drawer = $('#drawer');
let drawerOpener = null;
function receiptHTML(r, { titled = false } = {}) {
  const prov = r.provenance === 'mixed' ? 'mixed' : r.provenance;
  return `<article class="rcpt prov-${prov}" data-receipt="${esc(r.kind)}:${esc(r.id)}">
    ${titled ? `<h3 class="rcpt__title">${esc(r.title)}</h3>` : ''}
    <div class="rcpt__tags">${provTags(r.provenance)}${r.demo ? demoStamp() : ''}</div>
    <p class="rcpt__value">${esc(r.value)}</p>
    ${r.detail ? `<div><h4>Finding</h4><p>${esc(r.detail)}</p></div>` : ''}
    <div class="rcpt__block"><h4>Evidence</h4><p>${esc(r.evidence || (r.kind === 'finding' ? 'No evidence note was added for this finding.' : 'See the breakdown below.'))}</p></div>
    <div class="rcpt__block"><h4>Source</h4><p>${esc(r.source || 'Not stated.')}</p></div>
    ${r.raw && r.raw.length ? `<div class="rcpt__block"><h4>Raw record${r.raw.length === 1 ? '' : 's'} as returned</h4>${r.raw.map((x) => `<pre class="rcpt__raw">${esc(x)}</pre>`).join('')}</div>` : ''}
    ${r.rows.length ? `<dl>${r.rows.map((x) => `<div><dt>${esc(x.label)}</dt><dd>${esc(x.value)}</dd></div>`).join('')}</dl>` : ''}
    <div class="rcpt__block"><h4>Method</h4><p>${esc(r.method)}</p></div>
    ${r.link ? `<p class="rcpt__link"><a href="${esc(r.link.href)}" target="_blank" rel="noopener noreferrer" data-ext>${esc(r.link.label)} ↗</a><span class="small mono"> ${esc(r.link.href)}</span></p>` : ''}
  </article>`;
}
function openReceipt(kind, id, opener) {
  const a = currentAudit();
  if (!a) return;
  const r0 = kind === 'score' ? C.scoreReceipt(a, id) : kind === 'dns' ? C.dnsReceipt(a, id) : C.findingReceipt(a, id);
  if (!r0) return;
  const r = withRechecks(a, r0);
  drawerOpener = opener || document.activeElement;
  $('#drawer-title').textContent = r.title;
  $('#drawer-body').innerHTML = `${receiptHTML(r)}<div class="btnrow">${kind === 'finding' && !a.shared ? `<button type="button" class="btn btn--ink" data-action="goto-fix" data-id="${esc(id)}">Show this fix in the list</button><a class="btn btn--ghost" href="#/audit/${esc(a.id)}/findings" data-action="drawer-close">Edit findings</a>` : ''}<a class="btn btn--ghost" href="${esc(C.mailtoFor(a))}">Ask about this</a></div>`;
  if (!drawer.open) drawer.showModal();
  root.classList.add('is-locked');
  $('#drawer-body').scrollTop = 0;
  $('[data-action="drawer-close"]', drawer).focus();
}
drawer.addEventListener('cancel', () => root.classList.remove('is-locked'));
drawer.addEventListener('close', () => {
  root.classList.remove('is-locked');
  if (drawerOpener && drawerOpener.isConnected) drawerOpener.focus();
  drawerOpener = null;
});
// Receipt -> fix crosslink: close the receipt, go to the fix in the list, focus and briefly mark it.
let flashTimer = 0;
function showFix(id) {
  const el = document.getElementById(`fix-${id}`);
  if (!el) return false;
  el.classList.add('is-in');
  $$('.fix.is-hit').forEach((x) => x.classList.remove('is-hit'));
  el.scrollIntoView({ block: 'center', behavior: 'auto' });
  el.focus({ preventScroll: true });
  el.classList.add('is-hit');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.classList.remove('is-hit'), 2400);
  announce(`Showing ${el.getAttribute('aria-label')}`);
  return true;
}
function gotoFix(id) {
  const a = currentAudit();
  if (!a) return;
  drawerOpener = null;
  if (drawer.open) drawer.close();
  const r = route();
  if (r.name === 'audit' && (r.tab === 'overview' || r.tab === 'report') && showFix(id)) return;
  S.pendingFix = id;
  go(`#/audit/${a.id}`);
}

/* command palette */
const pal = $('#palette');
const palInput = $('#pal-input');
const palList = $('#pal-list');
let palItems = [];
let palIdx = 0;
let palOpener = null;
let palRestore = true;
function commands() {
  const a = currentAudit();
  const base = a ? `#/audit/${a.id}` : '';
  const list = [
    { label: 'Go to dashboard', hint: 'Navigate', run: () => go('#/') },
    { label: 'New client audit', hint: 'Create', run: () => go('#/new') },
    { label: 'Measure a live page (PageSpeed Insights)', hint: 'Measure', run: () => { go('#/'); setTimeout(() => { const i = $('#m-url'); if (i) i.focus(); }, 60); } },
  ];
  if (a) {
    list.push(
      { label: `Overview: ${a.name}`, hint: 'This audit', run: () => go(base) },
      { label: 'Guided checks', hint: 'This audit', run: () => go(`${base}/checks`) },
      ...(a.demo ? [] : [{ label: a.psi ? 'Re-run measurement (PageSpeed Insights)' : 'Measure this page (PageSpeed Insights)', hint: 'This audit', run: () => { if (route().tab !== 'overview') go(base); setTimeout(() => { const b = $('#m-go'); if (b) b.focus(); }, 60); } }]),
      { label: 'Edit findings', hint: 'This audit', run: () => go(`${base}/findings`) },
      { label: 'Report preview', hint: 'This audit', run: () => go(`${base}/report`) },
      { label: 'Print report / save as PDF', hint: 'This audit', run: () => printReport(a) },
      { label: 'Verdict card', hint: 'This audit', run: () => go(`${base}/verdict`) },
      { label: 'Copy verdict text', hint: 'This audit', run: () => copyVerdict(a) },
      { label: 'Download verdict card (PNG)', hint: 'This audit', run: () => downloadCard(a) },
      { label: 'Share verdict', hint: 'This audit', run: () => shareVerdict(a) },
      { label: 'Copy audit summary', hint: 'This audit', run: () => copySummary(a) },
      { label: 'Open receipt: Automated track', hint: 'This audit', run: () => { if (route().tab !== 'overview') go(base); setTimeout(() => openReceipt('score', 'track-auto', $('#main')), 60); } },
      { label: 'Open receipt: Guided track', hint: 'This audit', run: () => { if (route().tab !== 'overview') go(base); setTimeout(() => openReceipt('score', 'track-guided', $('#main')), 60); } },
    );
  }
  demos().forEach((d) => list.push({ label: `Open demo: ${d.name}`, hint: 'Fictional demo', run: () => go(`#/audit/${d.id}`) }));
  mine().forEach((m) => list.push({ label: `Open audit: ${m.name}`, hint: 'Client audit', run: () => go(`#/audit/${m.id}`) }));
  list.push(
    { label: `Email ${C.CTA_EMAIL}`, hint: 'Contact', run: () => { const l = document.createElement('a'); l.href = C.mailtoFor(a); l.hidden = true; document.body.append(l); l.click(); l.remove(); toast(`Opening an email to ${C.CTA_EMAIL}`); } },
    { label: 'Clear saved data', hint: 'Danger', run: () => clearData() },
  );
  return list;
}
function renderPal() {
  const q = palInput.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  palItems = commands().filter((c) => q.every((t) => `${c.label} ${c.hint}`.toLowerCase().includes(t)));
  palIdx = Math.max(0, Math.min(palIdx, palItems.length - 1));
  palList.innerHTML = palItems.length
    ? palItems.map((c, i) => `<li role="option" id="pal-o-${i}" data-i="${i}" aria-selected="${i === palIdx}"><span>${esc(c.label)}</span><span class="h">${esc(c.hint)}</span></li>`).join('')
    : '<li class="pal__none" role="option" aria-disabled="true" aria-selected="false">No commands match. Press Esc to close.</li>';
  if (palItems.length) palInput.setAttribute('aria-activedescendant', `pal-o-${palIdx}`);
  else palInput.removeAttribute('aria-activedescendant');
  const sel = $('[aria-selected="true"]', palList);
  if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
}
function openPalette() {
  if (pal.open) return;
  if (confirmDlg.open) return;
  palOpener = drawer.open ? drawerOpener : document.activeElement;
  if (drawer.open) { drawerOpener = null; drawer.close(); }
  palRestore = true;
  palInput.value = '';
  palIdx = 0;
  renderPal();
  pal.showModal();
  palInput.focus();
}
function runPal(i) {
  const c = palItems[i];
  if (!c) return;
  palRestore = false;
  pal.close();
  c.run();
}
pal.addEventListener('close', () => {
  if (palRestore && palOpener && palOpener.isConnected) palOpener.focus();
  palOpener = null;
});
palInput.addEventListener('input', () => { palIdx = 0; renderPal(); });
palInput.addEventListener('keydown', (e) => {
  const n = palItems.length;
  if (e.key === 'ArrowDown') { e.preventDefault(); if (n) { palIdx = (palIdx + 1) % n; renderPal(); } }
  else if (e.key === 'ArrowUp') { e.preventDefault(); if (n) { palIdx = (palIdx - 1 + n) % n; renderPal(); } }
  else if (e.key === 'Home') { e.preventDefault(); palIdx = 0; renderPal(); }
  else if (e.key === 'End') { e.preventDefault(); palIdx = Math.max(0, n - 1); renderPal(); }
  else if (e.key === 'Enter') { e.preventDefault(); runPal(palIdx); }
});
palList.addEventListener('click', (e) => {
  const li = e.target.closest('li[data-i]');
  if (li) runPal(Number(li.dataset.i));
});
[pal, confirmDlg, drawer].forEach(trap);

/* ---------- views: home ---------- */
function auditCard(a) {
  const v = C.verdict(a);
  return `<a class="acard reveal${a.demo ? ' is-demo' : ''}" href="#/audit/${esc(a.id)}">
    <div class="acard__body"><h3>${esc(a.name)}</h3><p class="acard__host">${esc(C.hostOf(a.url))}</p><p class="small">${esc(v.sentence.replace(`${a.name} `, '').replace(/^./, (c) => c.toUpperCase()))}</p></div>
    ${tracksHTML(a, { size: 'sm', anim: false, mini: true })}
    <div class="acard__foot">${modeBadge(a)}${provTags(v.basis)}<span class="small">${v.findingCount} finding${v.findingCount === 1 ? '' : 's'}</span></div>
  </a>`;
}
function viewHome() {
  const d0 = demos()[0];
  const v0 = C.verdict(d0);
  const my = mine();
  const resume = C.draftHasContent(S.draft);
  return `<div class="wrap">
  ${S.corrupt ? '<div class="notice notice--error" role="alert"><h2>Some saved data could not be read</h2><p>The unreadable data was set aside under auditloop_corrupt_backup and AuditLoop started clean. Your demos are intact.</p></div>' : ''}
  ${volatile ? '<div class="notice notice--warn" role="status"><h2>Storage is unavailable</h2><p>This browser is blocking local storage, so audits will not be kept after you close the tab. Print or export before leaving.</p></div>' : ''}
  <section class="hero">
    <div>
      <p class="eyebrow">Measured where a tool can, assessed where it cannot</p>
      <h1 tabindex="-1">The audit your client will <em>actually read.</em></h1>
      <p class="hero__lede">Measure a live page with Google PageSpeed Insights, check its DNS records, answer 16 guided checks, and AuditLoop turns it into a verdict in plain English, two separate scores with receipts, and a fix list ordered by the revenue at stake.</p>
      ${measureHTML(null)}
      <p class="small hero__or">Or skip the measurement and score the site yourself:</p>
      <div class="btnrow">
        <a class="btn btn--ink btn--lg" href="#/new">${resume ? 'Resume your audit' : 'Start a client audit'}</a>
        <a class="btn btn--ghost btn--lg" href="#/audit/${esc(d0.id)}">See a fictional demo</a>
      </div>
      <ul class="hero__facts"><li>Real measurements or none, nothing invented</li><li>Measured vs Assessed, always labelled</li><li>Prints to an A4 dossier</li></ul>
    </div>
    <div class="specimen">
      <a class="specimen__card" href="#/audit/${esc(d0.id)}" aria-label="Open fictional demo: ${esc(d0.name)}">
        <div class="specimen__top">${brandHTML}${demoStamp()}</div>
        <p class="eyebrow">Verdict</p>
        <p class="vfirst__sentence">${esc(v0.sentence)}</p>
        <div class="specimen__row">${tracksHTML(d0, { size: 'sm', mini: true })}<div class="over__meta"><span class="bandword">${v0.band.label}</span>${provTags(v0.basis)}</div></div>
        ${v0.topFixes.slice(0, 2).map((r) => `<div class="specimen__fix"><b>${pad2(r.order)}</b><span>${esc(r.finding.title)}</span><span class="small">${C.tierById(r.tier).label}</span></div>`).join('')}
      </a>
    </div>
  </section>

  <section class="sec" aria-labelledby="h-mine">
    <div class="sec__head"><h2 id="h-mine">Your audits</h2><p class="eyebrow">${my.length} saved in this browser</p></div>
    ${my.length ? `<div class="grid">${my.map(auditCard).join('')}</div>` : `<div class="empty reveal">
      <svg class="empty__glyph" viewBox="0 0 56 56" aria-hidden="true">${Array.from({ length: 16 }, (_, i) => `<line x1="28" y1="4" x2="28" y2="11" transform="rotate(${i * 22.5} 28 28)"/>`).join('')}</svg>
      <h3>No client audits yet</h3>
      <p class="muted">Start one with a site address and your own findings. It is saved in this browser as you type, so nothing is lost if you close the tab.</p>
      <a class="btn btn--ink" href="#/new">${resume ? 'Resume your audit' : 'Start a client audit'}</a>
    </div>`}
  </section>

  <section class="sec" aria-labelledby="h-demos">
    <div class="sec__head"><h2 id="h-demos">Fictional demos</h2><p class="eyebrow">${demos().length} demos · invented businesses and figures</p></div>
    <p class="sec__sub">Six made-up audits to show how a finished report reads. None of these businesses exist, and every figure in them is invented.</p>
    <div class="grid" id="demo-grid">${demos().map(auditCard).join('')}</div>
  </section>

  <section class="sec" aria-labelledby="h-how">
    <div class="sec__head"><h2 id="h-how">How it works</h2><p class="eyebrow">Three steps</p></div>
    <ol class="steps3">
      <li class="reveal"><h3>Enter what you know</h3><p>The site, its traffic figures if you have them, any measured scores from tools you ran, and your findings.</p></li>
      <li class="reveal"><h3>Get a verdict with receipts</h3><p>A plain-English verdict first. Every score and finding carries a receipt: its evidence, source and method.</p></li>
      <li class="reveal"><h3>Hand over the dossier</h3><p>A tiered fix list, an A4 report with a receipts appendix, and a shareable verdict card.</p></li>
    </ol>
  </section>

  <section class="sec" aria-labelledby="h-who">
    <div class="sec__head"><h2 id="h-who">Want a review done for you?</h2><p class="eyebrow">Two starting points</p></div>
    <div class="grid who">${Object.values(CH.AUDIENCES).map((x) => `<a class="card who__card reveal" href="#/${x.id}" data-who="${x.id}"><p class="eyebrow">${x.eyebrow}</p><h3>${x.h1}</h3><p class="small">${x.positioning}</p></a>`).join('')}</div>
  </section>

  ${packagesHTML(null)}

  <section class="sec" aria-labelledby="h-prov">
    <div class="sec__head"><h2 id="h-prov">How to read the labels</h2><p class="eyebrow">Provenance</p></div>
    <div class="grid">
      <div class="card prov-measured reveal">${tag('measured')}<p class="small">Teal, solid. A figure you supplied from a named source, such as a lab tool you ran yourself.</p></div>
      <div class="card prov-assessed reveal">${tag('assessed')}<p class="small">Indigo, dashed. Your professional judgement, entered by hand.</p></div>
      <div class="card is-demo reveal">${demoStamp()}<p class="small">Ochre, dotted. Invented data in a fictional demo. Never a real business.</p></div>
    </div>
  </section>
  </div>`;
}

/* ---------- views: guided wizard ---------- */
const draft = () => {
  if (!S.draft) S.draft = C.emptyDraft();
  return S.draft;
};
const saveDraft = () => { if (!store.saveDraft(S.draft)) toast('Could not save your draft. Browser storage is full or blocked.'); };

function fld(name, label, o = {}) {
  const v = draft().fields[name] ?? '';
  const err = S.errors[name];
  const id = `f-${name}`;
  const desc = [o.hint ? `${id}-h` : '', err ? `${id}-e` : ''].filter(Boolean).join(' ');
  const common = `id="${id}" name="${name}" data-draft="${name}"${desc ? ` aria-describedby="${desc}"` : ''}${err ? ' aria-invalid="true"' : ''}${o.required ? ' aria-required="true"' : ''}`;
  const control = o.options
    ? `<select ${common}>${o.options.map((val) => `<option value="${esc(val)}"${val === v ? ' selected' : ''}>${esc(val)}</option>`).join('')}</select>`
    : `<input type="${o.type || 'text'}" ${common} value="${esc(v)}"${o.inputmode ? ` inputmode="${o.inputmode}"` : ''}${o.placeholder ? ` placeholder="${esc(o.placeholder)}"` : ''} autocomplete="${o.autocomplete || 'off'}">`;
  return `<div class="field${o.wide ? ' field--wide' : ''}"><label for="${id}">${esc(label)}${o.required ? '' : ' <span class="opt">(optional)</span>'}</label>${control}${o.hint ? `<p class="hint" id="${id}-h">${esc(o.hint)}</p>` : ''}${err ? `<p class="err" id="${id}-e">${esc(err)}</p>` : ''}</div>`;
}
const errTargetId = (key) => (key.startsWith('finding:') ? `ff-${key.split(':')[1]}-${key.split(':')[2]}` : `f-${key}`);
function errSummary() {
  const keys = Object.keys(S.errors);
  if (!keys.length) return '';
  return `<div class="errsum" id="errsum" role="alert" tabindex="-1"><h3>${keys.length === 1 ? 'One thing needs' : `${keys.length} things need`} attention. Nothing you entered was lost.</h3><ul>${keys.map((k) => `<li><a href="#/new" data-action="focus-field" data-target="${esc(errTargetId(k))}">${esc(S.errors[k])}</a></li>`).join('')}</ul></div>`;
}

const opt = (val, label, cur) => `<option value="${esc(val)}"${String(val) === String(cur) ? ' selected' : ''}>${esc(label)}</option>`;
const SCALE = { impact: ['1 Minimal', '2 Small', '3 Moderate', '4 Large', '5 Major'], effort: ['1 Minutes', '2 Hours', '3 Days', '4 Weeks', '5 Months'] };
function fedItem(f, i, n) {
  const id = esc(f.id);
  const e = (k) => S.errors[`finding:${f.id}:${k}`];
  const fid = (k) => `ff-${id}-${k}`;
  const errP = (k) => (e(k) ? `<p class="err" id="${fid(k)}-e">${esc(e(k))}</p>` : '');
  const inv = (k) => (e(k) ? ` aria-invalid="true" aria-describedby="${fid(k)}-e"` : '');
  const sel = (k, label, options) => `<div class="field"><label for="${fid(k)}">${label}</label><select id="${fid(k)}" data-ff="${k}">${options}</select></div>`;
  return `<li class="fed__item" data-fid="${id}">
    <div class="fed__bar"><span class="fed__n">Finding ${pad2(i + 1)}</span><div class="fed__tools">
      <button type="button" class="btn btn--ghost btn--icon" data-action="f-up" aria-label="Move finding ${i + 1} up"${i === 0 ? ' disabled' : ''}>↑</button>
      <button type="button" class="btn btn--ghost btn--icon" data-action="f-down" aria-label="Move finding ${i + 1} down"${i === n - 1 ? ' disabled' : ''}>↓</button>
      <button type="button" class="btn btn--ghost btn--icon" data-action="f-del" aria-label="Delete finding ${i + 1}">✕</button>
    </div></div>
    ${findingNote(f)}
    <div class="field"><label for="${fid('title')}">Title</label><input type="text" id="${fid('title')}" data-ff="title" value="${esc(f.title)}" maxlength="160" autocomplete="off" placeholder="What is wrong, in a few words"${inv('title')}>${errP('title')}</div>
    <div class="field"><label for="${fid('detail')}">What to do <span class="opt">(optional)</span></label><textarea id="${fid('detail')}" data-ff="detail" maxlength="1200" rows="2">${esc(f.detail)}</textarea></div>
    <div class="fed__grid">
      ${sel('category', 'Category', C.FINDING_CATEGORIES.map((c) => opt(c.id, c.label, f.category)).join(''))}
      ${sel('severity', 'Severity', C.SEVERITIES.map((s) => opt(s.id, s.label, f.severity)).join(''))}
      ${sel('impact', 'Impact', SCALE.impact.map((l, k) => opt(k + 1, l, f.impact)).join(''))}
      ${sel('effort', 'Effort', SCALE.effort.map((l, k) => opt(k + 1, l, f.effort)).join(''))}
    </div>
    <div class="fed__grid">
      ${sel('basis', 'Provenance', opt('assessed', 'Assessed: my judgement', f.basis) + opt('measured', 'Measured: from a named source', f.basis))}
      <div class="field"><label for="${fid('source')}">Source <span class="opt">(needed if Measured)</span></label><input type="text" id="${fid('source')}" data-ff="source" value="${esc(f.source)}" maxlength="200" autocomplete="off" placeholder="Tool and date, e.g. my lab test, 12 May"${inv('source')}>${errP('source')}</div>
    </div>
    <div class="fed__grid">
      <div class="field"><label for="${fid('owner')}">Owner <span class="opt">(optional)</span></label><input type="text" id="${fid('owner')}" data-ff="owner" value="${esc(f.owner || '')}" maxlength="80" autocomplete="off" placeholder="Who will fix it"></div>
      ${sel('status', 'Status', C.STATUSES.map((x) => opt(x.id, x.label, f.status || 'open')).join(''))}
    </div>
    <div class="field"><label for="${fid('evidence')}">Evidence note <span class="opt">(optional, shown on the receipt)</span></label><textarea id="${fid('evidence')}" data-ff="evidence" maxlength="1200" rows="2" placeholder="What you saw, where and when">${esc(f.evidence)}</textarea></div>
    <div class="field field--private"><label for="${fid('privateNote')}">Private note <span class="opt">(optional, stays in this browser: never in reports, share links, cards or emails)</span></label><textarea id="${fid('privateNote')}" data-ff="privateNote" data-private maxlength="600" rows="2">${esc(f.privateNote || '')}</textarea></div>
  </li>`;
}
const fedHTML = (list) => `<ol class="fed" id="fed">${list.map((f, i) => fedItem(f, i, list.length)).join('')}</ol>
  ${list.length ? '' : '<div class="empty" id="fed-empty"><h3>No findings yet</h3><p class="muted">A finding is one problem you observed, with how severe it is, how much it matters and how hard it is to fix.</p></div>'}
  <button type="button" class="btn btn--ink fed__add" data-action="f-add">Add a finding</button>`;

function viewNew() {
  const d = draft();
  const step = C.STEPS[d.step];
  const editing = d.editingId ? find(d.editingId) : null;
  let body = '';
  if (step.id === 'site') {
    body = `<h2 tabindex="-1">Which site is this audit for?</h2>
      <div class="notice notice--truth"><p><b>Guided assessed audit.</b> In this flow AuditLoop does not visit this address. It is only printed on the report. To measure the page with Google PageSpeed Insights, use Measure on the home screen or on the audit once it is created. Every score comes from what you enter, and is labelled Measured or Assessed.</p></div>
      <div class="fields">
        ${fld('name', 'Client or business name', { required: true, autocomplete: 'organization', wide: true })}
        ${fld('url', 'Website address', { required: true, hint: 'A bare domain is fine: example.com', inputmode: 'url', wide: true })}
        ${fld('industry', 'Industry')}
        ${fld('auditor', 'Audited by', { autocomplete: 'name' })}
        ${fld('date', 'Audit date', { type: 'date' })}
      </div>`;
  } else if (step.id === 'traffic') {
    body = `<h2 tabindex="-1">Traffic and revenue figures</h2>
      <p class="muted">All optional. With all three, each fix gets a revenue estimate in currency. Without them, fixes are still tiered and ordered, with no currency figure.</p>
      <div class="fields">
        ${fld('visitors', 'Monthly visitors', { inputmode: 'decimal', hint: 'For example 12000 or 12k' })}
        ${fld('convRate', 'Conversion rate (%)', { inputmode: 'decimal', hint: 'For example 1.8' })}
        ${fld('aov', 'Average order or lead value', { inputmode: 'decimal', hint: 'For example 64' })}
        ${fld('currency', 'Currency', { options: C.CURRENCIES, required: true })}
      </div>`;
  } else if (step.id === 'measured') {
    body = `<h2 tabindex="-1">Measured scores you already have</h2>
      <p class="muted">Optional. If you ran a tool yourself and have a 0 to 100 score, enter it with its source and it will be labelled ${tag('measured')}. Leave a row blank and that category is scored from your findings, labelled ${tag('assessed')}.</p>
      <div>${C.CATEGORIES.map((c) => (d.locked || []).includes(c.id) ? `<div class="mrow" data-locked="${c.id}"><p class="mrow__t">${c.label}</p><p class="small">${tag('measured')} Set by the stored PageSpeed measurement. Re-run or remove it from the audit overview.</p></div>` : `<div class="mrow"><p class="mrow__t">${c.label}</p>${fld(`m_${c.id}`, `${c.label} score`, { inputmode: 'numeric', placeholder: '0 to 100' })}${fld(`ms_${c.id}`, `${c.label} source`, { placeholder: 'Tool and date' })}</div>`).join('')}</div>`;
  } else if (step.id === 'findings') {
    body = `<h2 tabindex="-1">Your findings</h2>
      <p class="muted">Add what you observed. You can edit, reorder and add more after the audit is created.</p>
      ${fedHTML(d.findings)}`;
  } else {
    const chk = C.validateDraft(d);
    const preview = C.draftToAudit(d, editing);
    const v = C.verdict(preview);
    const base = C.baselineRevenue(preview);
    body = `<h2 tabindex="-1">Review</h2>
      ${chk.ok ? '' : '<div class="notice notice--error"><p>A previous step still needs attention. Choose Create and AuditLoop will take you to it. Nothing is lost.</p></div>'}
      <div class="card prov-${v.basis === 'mixed' ? 'mixed' : v.basis}"><p class="eyebrow">Verdict preview</p><p class="vfirst__sentence">${esc(v.sentence)}</p>
        <p class="small" id="review-tracks">${esc(v.trackLine)} ${NOBLEND}</p><div class="over__meta">${provTags(v.basis)}</div></div>
      <dl class="review">
        <dt>Client</dt><dd>${esc(preview.name) || 'Not set'}</dd>
        <dt>Site</dt><dd>${esc(preview.url) || 'Not set'}</dd>
        <dt>Baseline</dt><dd>${base == null ? 'Not enough figures for a revenue estimate' : `${C.money(base, preview.currency)} per month (from your figures)`}</dd>
        <dt>Measured</dt><dd>${C.CATEGORIES.filter((c) => C.scoreCategory(preview, c.id).basis === 'measured').map((c) => c.label).join(', ') || 'None supplied'}</dd>
        <dt>Findings</dt><dd>${preview.findings.length}</dd>
      </dl>`;
  }
  const last = d.step === C.STEPS.length - 1;
  return `<div class="wrap wiz">
    <div class="wiz__head">
      <p class="eyebrow">${editing ? `Editing ${esc(editing.name)}` : 'New client audit'} · step ${d.step + 1} of ${C.STEPS.length}</p>
      <h1 tabindex="-1">${editing ? 'Edit audit details' : 'Guided audit'}</h1>
    </div>
    <ol class="stepper" aria-label="Steps">${C.STEPS.map((s, i) => `<li class="${i < d.step ? 'is-done' : ''}"><button type="button" data-action="wiz-goto" data-step="${i}"${i === d.step ? ' aria-current="step"' : ''}${i > d.maxStep ? ' disabled' : ''}><span class="n">${pad2(i + 1)}</span><span class="l">${s.label}</span></button></li>`).join('')}</ol>
    <form id="wiz" novalidate>
      <div class="panel">
        ${errSummary()}
        ${body}
        ${S.warnings.length ? S.warnings.map((w) => `<div class="notice notice--warn"><p>${esc(w)}</p></div>`).join('') : ''}
        <div class="wiz__nav">
          <div class="btnrow">
            ${d.step > 0 ? '<button type="button" class="btn btn--ghost" data-action="wiz-back">Back</button>' : ''}
            <button type="button" class="btn btn--quiet" data-action="wiz-discard">${editing ? 'Cancel editing' : 'Start over'}</button>
          </div>
          <div class="btnrow"><span class="saved">Saved in this browser as you type</span>
            <button type="submit" class="btn btn--accent btn--lg" id="wiz-next">${last ? (editing ? 'Save changes' : 'Create audit') : 'Continue'}</button>
          </div>
        </div>
      </div>
    </form>
  </div>`;
}
function wizFocus() {
  const sum = $('#errsum');
  if (sum) sum.focus();
  else { const h = $('.panel > h2'); if (h) h.focus(); }
  window.scrollTo(0, 0);
}
function wizGoto(step) {
  const d = draft();
  d.step = Math.max(0, Math.min(step, C.STEPS.length - 1));
  d.maxStep = Math.max(d.maxStep, d.step);
  S.errors = {};
  S.warnings = d.step < 4 ? C.validateStep(d.step, d).warnings.filter(() => d.maxStep > d.step) : [];
  saveDraft();
  render({ focus: false });
  wizFocus();
}
function wizNext() {
  const d = draft();
  if (d.step === C.STEPS.length - 1) { wizCreate(); return; }
  const r = C.validateStep(d.step, d);
  if (!r.ok) {
    S.errors = r.errors;
    S.warnings = [];
    render({ focus: false });
    wizFocus();
    return;
  }
  if (d.step === 0) d.fields.url = r.values.url;
  if (d.step === 3) d.findings = r.values.findings;
  wizGoto(d.step + 1);
}
function wizCreate() {
  const d = draft();
  const chk = C.validateDraft(d);
  if (!chk.ok) {
    d.step = chk.step;
    S.errors = chk.errors;
    S.warnings = [];
    saveDraft();
    render({ focus: false });
    wizFocus();
    return;
  }
  const existing = d.editingId ? find(d.editingId) : null;
  const audit = C.draftToAudit(d, existing);
  if (existing) {
    histChanges(existing, audit);
    S.audits = S.audits.map((a) => (a.id === existing.id ? audit : a));
  }
  else S.audits.push(audit);
  persist();
  S.draft = null;
  S.errors = {};
  S.warnings = [];
  store.clearDraft();
  go(`#/audit/${audit.id}`);
  toast(existing ? 'Changes saved' : 'Audit created');
}

/* ---------- views: audit workspace ---------- */
const TABS = [['overview', 'Overview'], ['checks', 'Checks'], ['findings', 'Findings'], ['report', 'Report'], ['verdict', 'Verdict card']];
function shell(a, tab, inner) {
  const base = `#/audit/${esc(a.id)}`;
  return `<div class="wrap">
    <nav class="crumb" aria-label="Breadcrumb"><a href="#/">Audits</a><span aria-hidden="true">/</span><span>${esc(a.name)}</span></nav>
    <header class="ahead">
      <div class="ahead__top">${modeBadge(a)}</div>
      <h1 tabindex="-1">${esc(a.name)}</h1>
      <p class="ahead__url">${esc(C.hostOf(a.url))}${a.industry ? ` · ${esc(a.industry)}` : ''}</p>
      <p class="ahead__mode">${a.demo ? 'Fictional demo. This business does not exist and every figure here is invented to show how a report reads.' : (a.psi ? `Measured and assessed. Measured scores come from ${esc(a.psi.source)}, ${esc(a.psi.strategy)}, ${esc(utc(a.psi.measuredAt))}. Assessed scores are the auditor's judgement.` : 'Manual audit. Every figure here was entered by the auditor: Assessed means judgement, Measured means a figure from a named source.')}</p>
      <div class="btnrow no-print">
        <button type="button" class="btn btn--ghost" data-action="edit-details">Edit details</button>
        ${a.demo ? (a.edited ? '<button type="button" class="btn btn--ghost" data-action="restore-demo">Restore demo</button>' : '') : '<button type="button" class="btn btn--quiet" data-action="delete-audit">Delete audit</button>'}
      </div>
    </header>
    <nav class="tabs" aria-label="Audit sections">${TABS.map(([id, label]) => `<a href="${base}${id === 'overview' ? '' : `/${id}`}"${id === tab ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
    ${inner}
  </div>`;
}
function verdictFirst(a, { size = 'lg', anim = true, receipts = true } = {}) {
  const v = C.verdict(a);
  return `<section class="vfirst prov-${v.basis === 'mixed' ? 'mixed' : v.basis}" aria-labelledby="verdict-sentence">
    <div class="vfirst__say">
      <p class="eyebrow">Verdict</p>
      <h2 class="vfirst__sentence" id="verdict-sentence">${esc(v.sentence)}</h2>
      <p class="vfirst__tracks" id="verdict-tracks">${esc(v.trackLine)}</p>
      ${v.next ? `<p class="vfirst__next">${esc(v.next)}</p>` : ''}
    </div>
    <div class="vfirst__score">
      ${tracksHTML(a, { size: size === 'lg' ? 'md' : size, anim, receipts })}
      <p class="small noblend">${NOBLEND}</p>
    </div>
  </section>`;
}
function scoreNote(c) {
  if (c.basis === 'measured') return `Source: ${esc(c.source)}`;
  if (c.checklist) return `From ${c.checklist.answered} guided check${c.checklist.answered === 1 ? '' : 's'}`;
  if (c.basis === 'assessed') return 'From assessed findings';
  return 'No findings, no measured score';
}
const scoresGrid = (a, anim = true) => `<div class="scores">${C.scoreAudit(a).categories.map((c) => `<div class="score prov-${c.basis} reveal">
    ${dialHTML(c.score, { size: 'md', anim, basis: c.basis, label: scoreLabel(c.label, c.score, c.basis) })}
    <p class="score__name">${c.label}</p>
    <div class="score__meta"><span class="bandword">${C.band(c.score).label}</span>${provTags(c.basis)}</div>
    <p class="score__note">${scoreNote(c)}</p>
    ${rbtn('score', c.id, `${c.label} score`)}
  </div>`).join('')}</div>`;

function baselineNote(a) {
  const base = C.baselineRevenue(a);
  if (base == null) return `<p class="basis-note">No currency estimates: visitors, conversion rate and order value were not all entered. Fixes are still tiered and ordered by impact rating and severity. <a href="#/new" data-action="edit-details" class="no-print">Add figures</a></p>`;
  return `<p class="basis-note">Estimates use the figures entered for this audit: ${a.visitors.toLocaleString('en')} monthly visitors, a conversion rate of ${a.convRate}% and ${C.money(a.aov, a.currency)} per order give a baseline of ${C.money(base, a.currency)} per month. Each figure marked Estimate is modelled from that baseline to order the list. It is not a forecast.</p>`;
}
function fixItem(r, a, { receipts = true } = {}) {
  const f = r.finding;
  return `<li class="fix prov-${r.basis} reveal" data-fix="${esc(f.id)}" id="fix-${esc(f.id)}" tabindex="-1" aria-label="Fix ${r.order}: ${esc(f.title)}">
    <div class="fix__rank" aria-hidden="true">${pad2(r.order)}</div>
    <div class="fix__main"><h4 class="fix__title">${esc(f.title)}</h4>${f.detail ? `<p class="fix__detail">${esc(f.detail)}</p>` : ''}
      <div class="fix__meta"><span class="chip">${C.categoryById(f.category).label}</span>${sevChip(f.severity)}${tag(r.basis)}${a.demo ? demoStamp() : ''}</div>
      ${receipts ? `<div class="fix__tools">${rbtn('finding', f.id, f.title)}${scopePick(a, f)}</div>` : ''}</div>
    <dl class="fix__nums">
      <div><dt>At stake / month</dt><dd>${r.revenue != null ? `<span class="fix__rev">${C.money(r.revenue, a.currency)}</span>${estTag}` : '<span class="small">Not estimated</span>'}</dd></div>
      <div><dt>Impact</dt><dd>${pips(f.impact, 'Impact')}</dd></div>
      <div><dt>Effort</dt><dd>${pips(f.effort, 'Effort')}</dd></div>
    </dl>
  </li>`;
}
const tiersHTML = (a, o) => C.tieredFixes(a).map((t) => `<section class="tier tier--${t.id}" data-tier="${t.id}" aria-label="${t.label}">
    <div class="tier__head"><h3 class="tier__name">${t.label}</h3><span class="tier__count">${t.items.length} fix${t.items.length === 1 ? '' : 'es'}</span><p class="tier__blurb">${t.blurb}</p>${t.items.length ? `<a class="rbtn tier__cta no-print" data-tier-cta="${t.id}" href="${esc(C.mailtoForTier(a, t.id))}" aria-label="Email ${C.CTA_EMAIL} about the ${t.label} fixes">Get “${t.label}” done</a>` : ''}</div>
    ${t.items.length ? `<ol class="fixes">${t.items.map((r) => fixItem(r, a, o)).join('')}</ol>` : '<p class="tier__empty">Nothing in this tier.</p>'}
  </section>`).join('');
function colophon(a, id) {
  return `<section class="colophon" data-colophon aria-labelledby="${id}">
    <h2 class="colophon__h" id="${id}">How to read the labels</h2>
    <dl class="colophon__list">
      <div class="prov-measured"><dt>${tag('measured')}</dt><dd>Teal, solid line. A figure from a named source: PageSpeed Insights or Lighthouse, Google Public DNS, or one the auditor supplied. Feeds the Automated track only.</dd></div>
      <div class="prov-assessed"><dt>${tag('assessed')}</dt><dd>Indigo, dashed line. The auditor's professional judgement. Feeds the Guided track only.</dd></div>
      ${a.demo ? `<div class="prov-demo"><dt>${demoStamp()}</dt><dd>Ochre, dotted line. Invented data: this business does not exist.</dd></div>` : ''}
      <div class="prov-est"><dt>${estTag}</dt><dd>A modelled currency figure used to order fixes. Not a forecast.</dd></div>
    </dl>
  </section>`;
}
// The three primary actions, always in the same order: email, share, print.
function actionBar(a, { extra = '' } = {}) {
  return `<div class="actions no-print" role="group" aria-label="Audit actions">
    <a class="btn btn--accent" data-cta data-act="email" href="${esc(C.mailtoFor(a))}">Get these fixed</a>
    <button type="button" class="btn btn--ink" data-action="share" data-act="share">Share verdict</button>
    <button type="button" class="btn btn--ghost" data-action="print" data-act="print">Print / PDF</button>
    ${extra}
  </div>`;
}
const copySummaryBtn = '<button type="button" class="btn btn--quiet" data-action="copy-summary">Copy summary</button><button type="button" class="btn btn--quiet" data-action="share-link">Copy share link</button><button type="button" class="btn btn--quiet" data-action="export-json">Export JSON</button>';
function nextStep(a, { id = 'next', heading = 'Want these fixed, in this order?' } = {}) {
  return `<section class="next" data-next="${id}" aria-labelledby="${id}-h">
    <div class="next__lead">
      <p class="eyebrow">Next step</p>
      <h2 class="next__h" id="${id}-h">${heading}</h2>
      <a class="btn btn--accent next__btn" data-cta href="${esc(C.mailtoFor(a))}">Email ${C.CTA_EMAIL}</a>
      <p class="small next__addr">Or write to <b>${C.CTA_EMAIL}</b> and mention ${esc(a.name)}.</p>
    </div>
    <div class="next__how">
      <h3 class="eyebrow">What happens next</h3>
      <ol class="next__steps">
        <li>Your email app opens with ${a.demo ? 'the demo verdict' : 'this verdict'} already written in. Nothing is sent until you press send.</li>
        <li>Anurag reads ${a.demo ? 'your note' : 'the verdict and the fix list'} and replies by email.</li>
        <li>You choose which fixes to hand over. Sending the email commits you to nothing.</li>
      </ol>
      <p class="next__trust">${a.demo ? `${demoStamp()}<span class="small">This business and its figures are invented to show the format.</span>` : `${tag('assessed')}${tag('measured')}<span class="small">Every figure is labelled: Assessed is the auditor's judgement, Measured has a named source.</span>`}</p>
    </div>
  </section>`;
}
const noFindings = (a) => `<div class="empty"><h3>No findings yet</h3><p class="muted">The verdict, scores and fix list are built from your findings. Add the first one to see them.</p><a class="btn btn--ink no-print" href="#/audit/${esc(a.id)}/findings">Add findings</a></div>`;

function viewOverview(a) {
  const base = `#/audit/${esc(a.id)}`;
  return shell(a, 'overview', `
    <div class="sec">
      ${verdictFirst(a)}
      ${actionBar(a, { extra: copySummaryBtn })}
      ${hist(a.id).canUndo() || hist(a.id).canRedo() ? `<div id="histbar">${histBar(a, false)}</div>` : ''}
      <p class="small ctahint" id="act-status" role="status">Get these fixed opens an email to ${C.CTA_EMAIL} with this verdict filled in. Nothing is sent until you press send.</p>
    </div>
    <section class="sec" aria-labelledby="h-scores">
      <div class="sec__head"><h2 id="h-scores">Scores</h2><p class="eyebrow">Each with a receipt</p></div>
      ${scoresGrid(a)}
    </section>
    ${measureSection(a)}
    <section class="sec" aria-labelledby="h-fixes">
      <div class="sec__head"><h2 id="h-fixes">Fix list</h2><p class="eyebrow">Tiered · revenue-ranked inside each tier</p></div>
      ${a.findings.length ? baselineNote(a) + tiersHTML(a) : noFindings(a)}
    </section>
    ${a.findings.length && !a.shared ? `<section class="sec scope no-print" id="scope" aria-labelledby="h-scope">${scopeHTML(a)}</section>` : ''}
    ${a.findings.length ? `<div class="sec">${nextStep(a, { id: 'next-fixes' })}</div>` : ''}`);
}
function liveBarHTML(a) {
  const v = C.verdict(a);
  const top = v.topFixes[0];
  return `${v.tracks.map((t) => `<div><p class="eyebrow">${t.label} track</p><p class="livebar__score" id="live-${t.id}" data-score="${t.score ?? ''}">${t.score == null ? 'N/A' : t.score} <small>/ 100</small></p></div>`).join('')}
    <div class="over__meta"><span class="bandword">${v.band.label}</span>${provTags(v.basis)}</div>
    <div class="livebar__top"><p class="eyebrow">First fix</p><b id="live-top">${top ? esc(top.finding.title) : 'None yet'}</b></div>`;
}
// Findings register: one row per finding, with owner and status. Filters narrow the rows; they never delete anything.
const REG = { status: 'all', tier: 'all', prov: 'all' };
function registerRows(a) {
  return C.orderedFixes(a).filter((r) => (REG.status === 'all' || (r.finding.status || 'open') === REG.status) && (REG.tier === 'all' || r.tier === REG.tier) && (REG.prov === 'all' || r.basis === REG.prov));
}
function registerHTML(a, { controls = true } = {}) {
  const all = C.orderedFixes(a);
  const rows = controls ? registerRows(a) : all;
  const counts = C.STATUSES.map((x) => `${all.filter((r) => (r.finding.status || 'open') === x.id).length} ${x.label.toLowerCase()}`).join(' · ');
  const fsel = (k, label, options) => `<div class="field"><label for="reg-${k}">${label}</label><select id="reg-${k}" data-reg="${k}">${opt('all', 'All', REG[k])}${options}</select></div>`;
  return `<section class="register" aria-labelledby="h-register">
    <div class="register__head"><h3 id="h-register">Findings register</h3><p class="small" id="reg-count" role="status">${controls ? `Showing ${rows.length} of ${all.length}. ` : ''}${counts}</p></div>
    ${controls ? `<div class="register__filters no-print" role="group" aria-label="Filter the register">
      ${fsel('status', 'Status', C.STATUSES.map((x) => opt(x.id, x.label, REG.status)).join(''))}
      ${fsel('tier', 'Tier', C.TIERS.map((x) => opt(x.id, x.label, REG.tier)).join(''))}
      ${fsel('prov', 'Provenance', opt('measured', 'Measured', REG.prov) + opt('assessed', 'Assessed', REG.prov))}
    </div>` : ''}
    ${rows.length ? `<div class="register__scroll" tabindex="0" role="region" aria-labelledby="h-register"><table class="rtable regtable">
      <thead><tr><th scope="col">#</th><th scope="col">Finding</th><th scope="col">Tier</th><th scope="col">Category</th><th scope="col">Impact</th><th scope="col">Effort</th><th scope="col">Provenance</th><th scope="col">Source</th><th scope="col">Owner</th><th scope="col">Status</th></tr></thead>
      <tbody>${rows.map((r) => { const f = r.finding; return `<tr data-reg-row="${esc(f.id)}" data-status="${f.status || 'open'}">
        <td class="num">${pad2(r.order)}</td>
        <th scope="row">${controls ? `<a href="#/audit/${esc(a.id)}/findings" data-action="reg-edit" data-id="${esc(f.id)}">${esc(f.title || 'Untitled finding')}</a>` : esc(f.title || 'Untitled finding')}</th>
        <td>${C.tierById(r.tier).label}</td><td>${C.categoryById(f.category).label}</td><td class="num">${f.impact}/5</td><td class="num">${f.effort}/5</td>
        <td>${tag(r.basis)}</td><td class="small">${esc(r.basis === 'measured' ? f.source : (f.check ? 'Guided check' : 'Auditor judgement'))}</td>
        <td>${esc(f.owner) || '<span class="muted">Unassigned</span>'}</td>
        <td>${controls ? `<label class="sr-only" for="reg-st-${esc(f.id)}">Status of ${esc(f.title || 'finding')}</label><select id="reg-st-${esc(f.id)}" data-reg-status="${esc(f.id)}">${C.STATUSES.map((x) => opt(x.id, x.label, f.status || 'open')).join('')}</select>${scopePick(a, f, 'reg')}` : C.statusById(f.status).label}</td>
      </tr>`; }).join('')}</tbody></table></div>` : `<p class="tier__empty">${all.length ? 'No finding matches these filters.' : 'No findings yet.'}</p>`}
  </section>`;
}
function refreshRegister(a, focusSel) {
  const el = $('#register');
  if (!el || !a) return;
  el.innerHTML = registerHTML(a);
  if (focusSel) { const f = $(focusSel); if (f) f.focus(); }
}
function viewFindings(a) {
  return shell(a, 'findings', `
    <section class="sec" aria-labelledby="h-edit">
      <div class="sec__head"><h2 id="h-edit">Findings</h2><p class="eyebrow">Edits save and re-score as you type</p></div>
      <div class="livebar on-dark" id="livebar">${liveBarHTML(a)}</div>
      <div id="register">${registerHTML(a)}</div>
      <h3 class="fed__h" id="h-fed">Edit findings</h3>
      <div id="histbar">${histBar(a)}</div>
      ${fedHTML(a.findings)}
      ${a.demo ? '' : `<div id="recheck">${recheckHTML(a)}</div>`}
    </section>`);
}
function viewReport(a) {
  const v = C.verdict(a);
  const s = C.scoreAudit(a);
  const base = `#/audit/${esc(a.id)}`;
  return shell(a, 'report', `
    <div class="toolbar no-print">
      <p class="small">Preview of the A4 dossier. Print uses a dedicated print stylesheet.</p>
      ${actionBar(a, { extra: copySummaryBtn })}
      <p class="small" id="act-status" role="status"></p>
    </div>
    ${a.demo ? '' : `<div id="revbox">${revisionHTML(a)}</div>`}
    ${sheetHTML(a)}`);
}
function sheetHTML(a) {
  const v = C.verdict(a);
  const s = C.scoreAudit(a);
  const rv = a.demo || a.shared ? null : revState(a);
  return `<article class="sheet" id="sheet" data-report-id="${esc(a.id)}" data-kind="${V.kindOf(a)}">
      <header class="sheet__head">
        <div class="sheet__brand">${brandHTML}${modeBadge(a)}</div>
        <p class="eyebrow">Website audit</p>
        <h1>${esc(a.name)}</h1>
        <dl class="sheet__facts">
          <div><dt>Site</dt><dd>${esc(C.hostOf(a.url))}</dd></div>
          <div><dt>Date</dt><dd>${esc(a.date)}</dd></div>
          ${a.auditor ? `<div><dt>Audited by</dt><dd>${esc(a.auditor)}</dd></div>` : ''}
          ${a.industry ? `<div><dt>Industry</dt><dd>${esc(a.industry)}</dd></div>` : ''}
          ${rv ? `<div><dt>Revision</dt><dd data-sheet-rev>${rv.final ? 'Final' : 'Draft'} · revision ${rv.number}</dd></div>` : ''}
          <div><dt>Type</dt><dd>${a.demo ? 'Fictional demo' : a.psi ? 'Measured and assessed client audit' : 'Manual client audit'}</dd></div>
        </dl>
        <div class="notice ${a.demo ? 'notice--warn' : 'notice--truth'}"><p>${a.demo ? '<b>Fictional demo.</b> This business does not exist. Every score, finding and figure in this document is invented to show how a report reads.' : a.psi ? `<b>How this audit was made.</b> Scores labelled Measured were returned by ${esc(a.psi.source)} for one simulated ${esc(a.psi.strategy)} page load on ${esc(utc(a.psi.measuredAt))}. They are lab data, not field data from real visitors. Everything labelled Assessed is the auditor's professional judgement, entered by hand.` : '<b>How this audit was made.</b> A person reviewed the site and entered every figure by hand. Assessed figures are professional judgement. Measured figures were supplied by the auditor from the source named on their receipt.'}</p></div>
      </header>

      <section aria-labelledby="r-verdict">
        <h2 id="r-verdict">Verdict</h2>
        <p class="vfirst__sentence" id="report-sentence">${esc(v.sentence)}</p>
        ${v.next ? `<p class="vfirst__next">${esc(v.next)}</p>` : ''}
      </section>

      <section aria-labelledby="r-scores">
        <h2 id="r-scores">Scores</h2>
        <p class="small" id="report-tracks">${esc(v.trackLine)} ${NOBLEND} Receipts A1 and A2 in the appendix.</p>
        <div class="sheet__overall">${tracksHTML(a, { size: 'md', anim: false })}</div>
        <table class="rtable">
          <thead><tr><th scope="col">Category</th><th scope="col">Score</th><th scope="col">Reading</th><th scope="col">Provenance</th><th scope="col">Basis</th></tr></thead>
          <tbody>${s.categories.map((c) => `<tr><th scope="row">${c.label}</th><td class="sc" data-score="${c.score ?? ''}">${c.score == null ? 'N/A' : c.score}</td><td>${C.band(c.score).label}</td><td>${provTags(c.basis)}</td><td>${scoreNote(c)}</td></tr>`).join('')}</tbody>
        </table>
      </section>

      ${methodHTML(a)}

      ${a.psi ? `<section aria-labelledby="r-measure"><h2 id="r-measure">Measurement</h2>${psiBlock(a, { controls: false })}</section>` : ''}

      ${a.dns ? `<section aria-labelledby="r-dns" id="r-dns-sec"><h2 id="r-dns">DNS checks</h2>
        <p class="small">${tag('measured')} ${esc(a.dns.source)} · ${esc(a.dns.domain)} · checked ${esc(utc(a.dns.checkedAt))}. A record that could not be checked is not counted as missing.</p>
        <table class="rtable"><thead><tr><th scope="col">Check</th><th scope="col">Name queried</th><th scope="col">Result</th><th scope="col">Raw record</th></tr></thead>
        <tbody>${a.dns.checks.map((c) => `<tr data-dns="${c.id}" data-status="${c.status}"><th scope="row">${esc(c.label)}</th><td class="mono small">${esc(c.name)} ${c.type}</td><td>${esc(C.dnsStatusText(c))}</td><td class="mono small">${c.records.length ? c.records.map(esc).join('<br>') : esc(c.reason)}</td></tr>`).join('')}</tbody></table></section>` : ''}

      <section aria-labelledby="r-fixes">
        <h2 id="r-fixes">Fix list</h2>
        ${a.findings.length ? baselineNote(a).replace(/ <a [^>]*>Add figures<\/a>/, '') + tiersHTML(a, { receipts: false }) : '<p class="small">No findings were recorded.</p>'}
      </section>

      ${a.findings.length ? `<section aria-labelledby="h-register-r" id="r-register">${registerHTML(a, { controls: false }).replace(/h-register/g, 'h-register-r')}</section>` : ''}

      ${colophon(a, 'r-legend')}

      ${nextStep(a, { id: 'next-report' })}

      <section class="appendix" aria-labelledby="r-receipts">
        <h2 id="r-receipts">Appendix: receipts</h2>
        <p class="small">The evidence, source and method behind both track scores, every category score, every DNS check and every finding in this report.</p>
        <div class="rcpt-list">${C.allReceipts(a).map((r) => withRechecks(a, r)).map((r, i) => receiptHTML({ ...r, title: `A${i + 1}. ${r.title}` }, { titled: true })).join('')}</div>
      </section>
    </article>`;
}
/* ---------- shared, read-only view (opened from a share link) ---------- */
async function openShared(payload) {
  const d = await C.decodeShare(payload);
  S.shared = { payload, audit: d.audit, error: d.error };
  const r = route();
  if (r.name === 'shared' && r.payload === payload) render();
}
function viewShared(r) {
  if (!S.shared || S.shared.payload !== r.payload) {
    openShared(r.payload);
    return '<div class="wrap"><section class="sec"><h1 tabindex="-1">Opening shared audit</h1><p role="status" class="muted">Reading the link. Nothing is being downloaded: the audit is inside the link itself.</p></section></div>';
  }
  if (S.shared.error) return `<div class="wrap"><section class="sec"><div class="notice notice--error" role="alert" id="shared-error"><h1 tabindex="-1">This share link could not be opened</h1><p>${esc(S.shared.error)}</p><p>Ask the sender for a fresh link or for the JSON export.</p><div class="btnrow"><a class="btn btn--ink" href="#/">AuditLoop home</a></div></div></section></div>`;
  const a = S.shared.audit;
  return `<div class="wrap">
    <div class="notice notice--truth shared" id="shared-banner">
      <p class="eyebrow">Shared copy · read-only</p>
      <h1 tabindex="-1">${esc(a.name || 'Untitled audit')}</h1>
      <p><b>This is a read-only copy opened from a share link.</b> It is not saved in this browser and nothing here can be edited. Before the link was made, AuditLoop removed the sender's API key, private notes, and traffic and revenue figures, so no revenue estimates appear.</p>
      <p class="small">Anyone who has the link can read this audit. AuditLoop cannot verify who made the link or whether its contents were changed after it was created.</p>
      <div class="btnrow no-print">
        <button type="button" class="btn btn--ink" data-action="shared-save">Save an editable copy in this browser</button>
        <button type="button" class="btn btn--ghost" data-action="print" data-act="print">Print / PDF</button>
        <a class="btn btn--quiet" href="#/">AuditLoop home</a>
      </div>
      <p class="small" id="act-status" role="status"></p>
    </div>
    ${sheetHTML(a)}
  </div>`;
}
function saveShared() {
  if (!S.shared || !S.shared.audit) return;
  const { shared, ...rest } = S.shared.audit;
  const copy = C.sanitizeAudit({ ...rest, id: C.newId('a'), demo: false, name: `${rest.name || 'Untitled'} (from a share link)`, createdAt: Date.now(), updatedAt: Date.now() });
  S.audits = [copy, ...S.audits];
  persist();
  go(`#/audit/${copy.id}`);
  toast('Saved an editable copy in this browser');
}
const shareLinkFor = (a) => C.shareLink(a, location.href, store.loadKey());
async function copyShareLink(a0) {
  const snap = snapshotFor(a0, 'share-link');
  if (!snap) return;
  const a = snap.audit;
  let msg;
  try {
    const l = await shareLinkFor(a);
    if (!handoffOK(snap)) return;
    if (l.tooLong) msg = `This audit makes a link of ${l.length} characters, which is more than the ${C.SHARE_MAX_URL} that browsers and chat apps reliably carry. No link was copied. Use Export JSON instead.`;
    else msg = (await copyText(l.url)) ? `Share link copied (${l.length} characters). It opens a read-only copy. Your API key, private notes and traffic and revenue figures are not in it.` : 'Copy was blocked by the browser. No link was copied.';
  } catch { msg = 'A share link could not be made in this browser. Use Export JSON instead.'; }
  toast(msg); status(msg);
}
function exportAudit(a0) {
  const snap = snapshotFor(a0, 'json');
  if (!snap) return;
  const a = snap.audit;
  const json = V.exportSnapshotJson(snap, store.loadKey());
  if (!handoffOK(snap)) return;
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `auditloop-${(a.name || 'audit').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'audit'}.json`;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  G.urls.add(url);
  setTimeout(() => { URL.revokeObjectURL(url); G.urls.delete(url); }, 4000);
  const msg = `Saved ${link.download}. Your API key, private notes and traffic and revenue figures are not in the file.`;
  toast(msg); status(msg);
}

/* ---------- DNS checks (Google Public DNS over HTTPS) ---------- */
const D = { busy: false };
function dnsBlock(a) {
  const d = a.dns;
  const domain = C.dnsDomain(a.url);
  const row = (c) => `<li class="dns__row prov-${c.status === 'failed' ? 'none' : 'measured'}" data-dns="${c.id}" data-status="${c.status}">
      <div><b>${esc(c.label)}</b> <span class="dns__res">${esc(C.dnsStatusText(c))}</span>${c.status === 'failed' ? `<p class="small">Could not check: ${esc(c.reason)} Nothing is assumed about this record.</p>` : ''}${c.records.length ? c.records.map((x) => `<pre class="rcpt__raw">${esc(x)}</pre>`).join('') : ''}</div>
      ${rbtn('dns', c.id, c.label)}</li>`;
  return `<div class="dns" id="dns" role="group" aria-labelledby="h-dns">
    <h3 id="h-dns">DNS checks: SPF, DMARC and MX</h3>
    ${d ? `<p class="small">${tag('measured')} Source: ${esc(d.source)} · ${esc(d.domain)} · checked ${esc(utc(d.checkedAt))} (${esc(C.ageText(d.checkedAt))})</p><ul class="dns__list">${d.checks.map(row).join('')}</ul>`
      : '<p class="small">Not checked yet. These three records show whether the domain is set up to send and receive email that other servers can trust.</p>'}
    ${domain ? `<p class="small" id="d-privacy"><b>Privacy:</b> pressing the button sends the domain name <b>${esc(domain)}</b> to Google Public DNS (dns.google) in three queries. Nothing else is sent. A record that cannot be checked is reported as "could not check", never as missing.</p>
    <div class="btnrow no-print"><button type="button" class="btn btn--ink" id="d-go" data-action="d-go"${D.busy ? ' disabled' : ''}>${d ? 'Re-check DNS records' : 'Check DNS records'}</button>${d ? '<button type="button" class="btn btn--quiet" data-action="d-remove">Remove DNS results</button>' : ''}</div>`
      : '<p class="small">This audit\'s address has no domain name that DNS can be asked about, so these checks are not available.</p>'}
    <p class="small" id="d-status" role="status">${D.busy ? 'Asking Google Public DNS…' : ''}</p>
  </div>`;
}
async function runDns(a) {
  const domain = C.dnsDomain(a.url);
  if (!domain || D.busy) return;
  D.busy = true;
  const go0 = $('#d-go'); if (go0) go0.disabled = true;
  const st = $('#d-status'); if (st) st.textContent = 'Asking Google Public DNS…';
  const checks = await Promise.all(C.DNS_CHECKS.map(async (k) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), C.DNS_TIMEOUT_MS);
    try {
      const res = await fetch(C.dnsRequestUrl(domain, k), { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
      if (!res.ok) return C.dnsFail(k, domain, `Google Public DNS answered with HTTP ${res.status}.`);
      let json;
      try { json = await res.json(); } catch { return C.dnsFail(k, domain, 'The reply from Google Public DNS was not readable JSON.'); }
      return C.parseDns(json, k, domain);
    } catch {
      return C.dnsFail(k, domain, ctl.signal.aborted ? `No answer within ${C.DNS_TIMEOUT_MS / 1000} seconds.` : 'The request did not reach Google Public DNS (network failure or blocked request).');
    } finally { clearTimeout(timer); }
  }));
  D.busy = false;
  const cur = find(a.id);
  if (!cur) return;
  const next = C.applyDns(cur, { domain, checkedAt: new Date().toISOString(), checks });
  next.edited = true;
  S.audits = S.audits.map((x) => (x.id === a.id ? next : x));
  persist();
  const failed = checks.filter((c) => c.status === 'failed').length;
  const msg = failed === checks.length ? 'DNS could not be checked. No result was recorded as missing.' : `DNS checked: ${checks.map((c) => `${c.label} ${C.dnsStatusText(c)}`).join('; ')}.`;
  const r = route();
  if (r.name === 'audit' && r.id === a.id && r.tab === 'overview') { render({ focus: false }); const b = $('#d-go'); if (b) b.focus(); const s2 = $('#d-status'); if (s2) s2.textContent = msg; }
  announce(msg);
}
function removeDnsResults(a) {
  const next = C.removeDns(a);
  next.edited = true;
  S.audits = S.audits.map((x) => (x.id === a.id ? next : x));
  persist();
  render({ focus: false });
  const b = $('#d-go'); if (b) b.focus();
  toast('DNS results and their unedited findings removed');
}

function viewVerdict(a) {
  const v = C.verdict(a);
  const base = `#/audit/${esc(a.id)}`;
  return shell(a, 'verdict', `
    <div class="vwrap">
      <article class="vcard on-dark" id="vcard" aria-label="Verdict card">
        <div class="vcard__top">${brandHTML}${modeBadge(a)}</div>
        <div class="vcard__main">
          <div><p class="eyebrow">Verdict</p><h2 id="vcard-sentence">${esc(v.sentence)}</h2><p class="small">${esc(a.name)} · ${esc(C.hostOf(a.url))}</p></div>
          <div class="vfirst__score">${tracksHTML(a, { size: 'sm', why: false })}</div>
        </div>
        ${v.topFixes.length ? `<ol class="vcard__fixes" aria-label="Top fixes">${v.topFixes.map((r) => `<li><span class="r">${pad2(r.order)}</span><b>${esc(r.finding.title)}</b><span class="m">${C.tierById(r.tier).label} · impact ${r.finding.impact}/5 · effort ${r.finding.effort}/5 · ${C.basisLabel(r.basis)}${r.revenue != null ? ` · est. ${C.money(r.revenue, a.currency)}/mo` : ''}</span></li>`).join('')}</ol>` : '<p class="small">No findings yet.</p>'}
        <div class="vcard__cta"><span>Want the fixes done?</span><a href="${esc(C.mailtoFor(a))}" data-cta>${C.CTA_EMAIL}</a></div>
      </article>
      <div class="vside no-print">
        <div class="btnrow">
          <button type="button" class="btn btn--ink" data-action="card-png">Download PNG (1200 × 630)</button>
          <button type="button" class="btn btn--ghost" data-action="card-png2x">Download 2× PNG (2400 × 1260)</button>
          <button type="button" class="btn btn--ghost" data-action="card-copy">Copy text</button>
        </div>
        ${actionBar(a, { extra: copySummaryBtn })}
        <p class="small" id="card-status" role="status"></p>
        <div class="field"><label for="verdict-text">Text version</label><textarea id="verdict-text" readonly rows="12">${esc(C.verdictText(a))}</textarea></div>
        ${nextStep(a, { id: 'next-card', heading: 'Send the verdict, get the fixes.' })}
        ${colophon(a, 'v-legend')}
      </div>
    </div>`);
}
const viewMissing = (what) => `<div class="wrap"><section class="sec"><div class="notice notice--error" role="alert"><h1 tabindex="-1">${what} not found</h1><p>It may have been deleted, or the link is wrong. Your other audits are safe.</p><div class="btnrow"><a class="btn btn--ink" href="#/">Back to audits</a></div></div></section></div>`;

/* ====================================================================== */
/* v3: live measurement (Google PageSpeed Insights) and conversion checks  */
/* ====================================================================== */
const M = { status: 'idle', url: '', strategy: 'mobile', error: null, started: 0, cached: null, ctl: null, timer: 0, reason: '', auditId: null, keyOpen: false, keyMsg: '', keyErr: '', keyed: false };
const PRIVACY = 'Privacy: the URL you enter is sent to Google PageSpeed Insights, which loads the page and returns the result to this browser. Nothing else leaves your browser: no account, no tracking. No API key is sent unless you save your own below; if you do, it goes to Google with that request and nowhere else.';
const utc = (iso) => `${String(iso).slice(0, 16).replace('T', ' ')} UTC`;
const mScope = () => { const a = currentAudit(); return a && !a.demo ? a : null; };

function measureHTML(a) {
  const mine_ = M.auditId === (a ? a.id : null);
  const st = mine_ ? M.status : 'idle';
  const strategy = mine_ ? M.strategy : (a && a.psi ? a.psi.strategy : 'mobile');
  const url = a ? a.url : M.url;
  let body;
  if (st === 'loading') {
    body = `<div class="measure__run" role="status" aria-live="polite">
        <p class="measure__now"><span class="spin" aria-hidden="true"></span><b>Measuring ${esc(C.hostOf(M.url))}</b> with Google PageSpeed Insights (${esc(M.strategy)}).</p>
        <p class="small" id="m-keyed">${M.keyed ? 'Google refused the request without a key (shared quota used up), so it is being sent again with your own API key.' : 'Sent without an API key first.'}</p>
        <p class="small">Elapsed <span id="m-elapsed" class="mono">0</span> s. A run usually takes 10 to 40 seconds and is stopped at ${C.PSI_TIMEOUT_MS / 1000} s. No score is shown until Google answers.</p>
        <div class="mbar" aria-hidden="true"><i></i></div>
        <div class="btnrow"><button type="button" class="btn btn--ghost" data-action="m-cancel">Cancel measurement</button></div>
      </div>`;
  } else {
    const E = st === 'error' ? M.error : null;
    const hasKey = Boolean(store.loadKey());
    const quota = E && (E.code === 'quota' || E.code === 'quota-key');
    const err = !E ? '' : quota ? `<div class="notice notice--quota" id="m-error" role="alert" tabindex="-1" data-code="${esc(E.code)}">
        <h3>Not measured: ${esc(E.title)}</h3>
        <p>${esc(E.message)}</p>
        <p><b>No scores were recorded, and nothing was estimated in their place.</b> You have four ways forward, none of which invents a number:</p>
        <ol class="routes">
          <li data-route="retry"><div><b>Try again later.</b> <span class="small">The quota refills on Google's side. AuditLoop cannot see when.</span></div><button type="button" class="btn btn--ghost" data-action="m-retry">Try again now</button></li>
          <li data-route="key"><div><b>${E.code === 'quota-key' ? 'Use a different API key.' : (hasKey ? 'Use your saved API key.' : 'Add your own free Google API key.')}</b> <span class="small">${E.code === 'quota-key' ? 'The key saved in this browser was used and refused.' : (hasKey ? 'A key is saved in this browser. Press Try again now: the request goes without a key first, then with your key if Google refuses again.' : 'Your own key has its own quota. It stays in this browser and is sent only to Google.')}</span></div><button type="button" class="btn btn--ghost" data-action="m-key-open">${hasKey ? 'Change key' : 'Add a key'}</button></li>
          <li data-route="import"><div><b>Import a PageSpeed or Lighthouse JSON report.</b> <span class="small">Run Lighthouse in Chrome DevTools, save the report as JSON, and import it. It is read here, not uploaded.</span></div><button type="button" class="btn btn--ghost" data-action="m-import-open">Choose a JSON file</button></li>
          <li data-route="assessed"><div><b>Continue with the guided assessed audit.</b> <span class="small">You score the site yourself and every figure is labelled Assessed.</span></div><button type="button" class="btn btn--ink" data-action="m-fallback">Continue with the guided assessed audit</button></li>
        </ol>
        ${E.detail ? `<p class="small mono">Google's reply: ${esc(E.detail)}</p>` : ''}
      </div>` : `<div class="notice notice--error" id="m-error" role="alert" tabindex="-1" data-code="${esc(E.code)}">
        <h3>${E.code === 'cancelled' ? '' : 'Measurement failed: '}${esc(E.title)}</h3>
        <p>${esc(E.message)}</p>
        ${E.detail ? `<p class="small mono">Reported: ${esc(E.detail)}</p>` : ''}
        <p><b>${esc(E.outcome)}</b></p>
        <div class="btnrow">
          ${E.retry ? '<button type="button" class="btn btn--ghost" data-action="m-retry">Try again</button>' : ''}
          ${E.code === 'key-rejected' ? '<button type="button" class="btn btn--ghost" data-action="m-key-open">Change key</button>' : ''}
          <button type="button" class="btn btn--ink" data-action="m-fallback">Continue with the guided assessed audit</button>
        </div>
        <p class="small">The guided audit needs no measurement: you score the site yourself and every figure is labelled Assessed.</p>
      </div>`;
    const cached = st === 'cached' && M.cached ? `<div class="notice notice--measured" id="m-cached" role="status" tabindex="-1">
        <h3>A stored result exists for this address</h3>
        <p>${esc(M.cached.source)}, ${esc(M.cached.strategy)}, measured ${esc(utc(M.cached.measuredAt))} (${esc(C.ageText(M.cached.measuredAt))}). It is kept in this browser.</p>
        <div class="btnrow"><button type="button" class="btn btn--ink" data-action="m-use-cached">Use stored result</button><button type="button" class="btn btn--ghost" data-action="m-fresh">Measure again now</button></div>
      </div>` : '';
    body = `${err}${cached}<form id="mform" class="measure__form" novalidate>
        ${a ? '' : `<div class="field"><label for="m-url">Page address</label><input type="text" id="m-url" name="m-url" inputmode="url" autocomplete="off" value="${esc(url)}" placeholder="example.com" aria-describedby="m-privacy"></div>`}
        <fieldset class="seg"><legend>Device</legend>
          ${C.STRATEGIES.map((s) => `<label><input type="radio" name="m-strategy" value="${s}"${s === strategy ? ' checked' : ''}><span>${s === 'mobile' ? 'Mobile' : 'Desktop'}</span></label>`).join('')}
        </fieldset>
        <p class="small measure__privacy" id="m-privacy">${PRIVACY}</p>
        <div class="btnrow">
          <button type="submit" class="btn btn--accent${a ? '' : ' btn--lg'}" id="m-go">${a && a.psi ? 'Re-run measurement' : 'Measure this page'}</button>
        </div>
        <p class="small">Sent without a key first. Google's shared keyless quota can refuse a request; if it does, AuditLoop says so and shows no score.</p>
      </form>
      <div class="drop" id="m-drop">
        <p><b>Or import a report file.</b> Drop a PageSpeed Insights or Lighthouse JSON file here, or choose one.</p>
        <label class="btn btn--ghost filebtn">Import a Lighthouse report (JSON)<input type="file" id="m-file" accept=".json,application/json"></label>
        <p class="small">The file is read in this browser and not uploaded. Its scores are labelled Measured, with the file name, the run time and the address taken from inside the file.</p>
      </div>
      ${keyBox()}`;
  }
  return `<section class="measure" id="measure" aria-labelledby="m-h" data-state="${st}">
      <h2 id="m-h">${a ? (a.psi ? 'Measure again' : 'Measure this page') : 'Measure a live page'}</h2>
      ${a ? `<p class="small">Address: <span class="mono">${esc(a.url)}</span></p>` : ''}
      ${body}
    </section>`;
}
function keyBox() {
  const k = store.loadKey();
  return `<details class="keybox" id="m-keybox"${M.keyOpen ? ' open' : ''}>
      <summary>${k ? 'Your own Google API key is saved in this browser' : 'Use your own Google API key (optional)'}</summary>
      <div class="keybox__body">
        <p class="small">A measurement is always tried without a key first. If Google refuses it because the shared quota is used up, a key saved here is used for a second attempt. To get a free key: open Google Cloud Console, enable the "PageSpeed Insights API" for a project, then create an API key under Credentials.</p>
        <div class="field"><label for="m-key">Google API key</label>
          <div class="keybox__row"><input type="password" id="m-key" autocomplete="off" placeholder="${k ? 'Paste a new key to replace the saved one' : 'Paste your key'}" autocapitalize="off" spellcheck="false" aria-describedby="m-key-status m-key-warn"${M.keyErr ? ' aria-invalid="true"' : ''}><button type="button" class="btn btn--ghost" data-action="m-key-show" aria-pressed="false" aria-controls="m-key">Show</button></div>
        </div>
        <p class="small${M.keyErr ? ' err' : ''}" id="m-key-status" role="status">${esc(M.keyErr || M.keyMsg || (k ? `Saved key: ${C.maskKey(k)}` : 'No key saved.'))}</p>
        <div class="btnrow"><button type="button" class="btn btn--ink" data-action="m-key-save">Save key</button>${k ? '<button type="button" class="btn btn--quiet" data-action="m-key-clear">Clear key</button>' : ''}</div>
        <p class="small keybox__warn" id="m-key-warn"><b>Do not share this key.</b> It is stored only in this browser (localStorage item auditloop_psi_key) and sent only to Google PageSpeed Insights as the key of a measurement request. It is never put in an audit, report, export, verdict card or email. Anyone using this browser profile can read it, so clear it on a shared computer.</p>
      </div>
    </details>`;
}
function mKeySave() {
  const k = C.cleanKey(($('#m-key') || {}).value);
  M.keyOpen = true;
  M.keyMsg = '';
  M.keyErr = k.ok ? '' : k.error;
  if (k.ok) {
    if (store.saveKey(k.key)) M.keyMsg = `Key saved in this browser: ${C.maskKey(k.key)}. It is used only if Google refuses the request without a key.`;
    else M.keyErr = 'The key could not be saved: this browser is blocking storage.';
  }
  refreshMeasure(M.keyErr ? '#m-key' : '[data-action="m-key-clear"]');
  announce(M.keyErr || 'API key saved in this browser.');
}
function mKeyClear() {
  store.clearKey();
  M.keyOpen = true;
  M.keyErr = '';
  M.keyMsg = 'Key cleared from this browser.';
  refreshMeasure('#m-key');
  announce('API key cleared.');
}
function mKeyOpen() {
  M.keyOpen = true;
  const d = $('#m-keybox');
  if (!d) return;
  d.open = true;
  const i = $('#m-key');
  i.focus();
  i.scrollIntoView({ block: 'center' });
}
function mKeyShow(btn) {
  const i = $('#m-key');
  const show = i.type === 'password';
  i.type = show ? 'text' : 'password';
  btn.textContent = show ? 'Hide' : 'Show';
  btn.setAttribute('aria-pressed', String(show));
}
function refreshMeasure(focusSel) {
  const el = $('#measure');
  if (!el) return;
  el.outerHTML = measureHTML(mScope());
  if (focusSel) { const t = $(focusSel); if (t) t.focus(); }
}
function mStop() {
  clearInterval(M.timer);
  M.timer = 0;
  M.ctl = null;
}
function mFail(error, focus = '#m-error') {
  mStop();
  M.status = 'error';
  M.error = error;
  refreshMeasure(focus);
  announce(`Measurement failed. ${error.title}. No scores were recorded.`);
}
function mDone(parsed, a) {
  mStop();
  const run = parsed.run;
  const cache = store.loadPsiCache();
  const prior = cache[C.psiCacheKey(run.requestedUrl, run.strategy)] || null;
  let audit = a || C.sanitizeAudit({ name: C.hostOf(run.requestedUrl), url: run.requestedUrl, date: C.today(), createdAt: Date.now() });
  audit = C.applyRun(audit, run, a && a.psi ? a.psi : prior);
  store.savePsiRun(run);
  if (a) S.audits = S.audits.map((x) => (x.id === a.id ? audit : x));
  else S.audits = [...S.audits, audit];
  persist();
  M.status = 'idle';
  M.error = null;
  M.cached = null;
  S.mWarnings = parsed.warnings || [];
  toast(`Measured: ${run.issues.length} finding${run.issues.length === 1 ? '' : 's'} added from Lighthouse`);
  go(`#/audit/${audit.id}`);
}
async function measure({ fresh = false } = {}) {
  const a = mScope();
  const raw = a ? a.url : M.url;
  const n = C.normalizeUrl(raw);
  M.auditId = a ? a.id : null;
  if (!n.ok || /^https?:\/\/localhost\b/i.test(n.url || '')) {
    mFail(C.mapPsiError({ kind: 'invalid-url', detail: n.ok ? 'Google cannot reach an address on your own computer.' : n.error }));
    return;
  }
  const url = n.url;
  M.url = url;
  if (!fresh) {
    const hit = store.loadPsiCache()[C.psiCacheKey(url, M.strategy)];
    if (hit && !(a && a.psi && a.psi.measuredAt === hit.measuredAt)) {
      M.status = 'cached';
      M.cached = hit;
      M.error = null;
      refreshMeasure('#m-cached');
      return;
    }
  }
  const ctl = new AbortController();
  M.ctl = ctl;
  M.reason = '';
  M.status = 'loading';
  M.keyed = false;
  M.error = null;
  M.started = Date.now();
  refreshMeasure('[data-action="m-cancel"]');
  announce('Measuring with Google PageSpeed Insights.');
  M.timer = setInterval(() => {
    const s = Math.floor((Date.now() - M.started) / 1000);
    const el = $('#m-elapsed');
    if (el) el.textContent = String(s);
    if (Date.now() - M.started >= C.PSI_TIMEOUT_MS && M.ctl === ctl) { M.reason = 'timeout'; ctl.abort(); }
  }, 250);
  // Always tried without a key first. A saved key is used for one second attempt, and only after a quota refusal.
  const key = store.loadKey();
  let res;
  let json = null;
  let keyed = false;
  for (;;) {
    try {
      res = await fetch(C.psiRequestUrl(url, M.strategy, keyed ? key : ''), { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    } catch (e) {
      if (M.ctl !== ctl && M.reason !== 'cancelled') return;
      mFail(C.mapPsiError({ kind: M.reason || 'network', detail: M.reason ? '' : C.redactKey(String((e && e.message) || ''), key), keyed }), M.reason === 'cancelled' ? '#m-go' : '#m-error');
      return;
    }
    json = null;
    try { json = await res.json(); } catch { json = null; }
    if (M.ctl !== ctl) return;
    if (res.ok) break;
    const error = C.mapPsiError({ kind: 'http', status: res.status, body: json, keyed });
    if (error.code === 'quota' && key && !keyed) {
      keyed = true;
      M.keyed = true;
      const note = $('#m-keyed');
      if (note) note.textContent = 'Google refused the request without a key (shared quota used up), so it is being sent again with your own API key.';
      continue;
    }
    error.detail = C.redactKey(error.detail, key);
    mFail(error);
    return;
  }
  const parsed = C.parsePsi(json, { requestedUrl: url, strategy: M.strategy });
  if (!parsed.ok) { mFail(parsed.error); return; }
  mDone(parsed, a);
}
function mCancel() {
  if (!M.ctl) return;
  M.reason = 'cancelled';
  M.ctl.abort();
}
function mUseCached() {
  const a = mScope();
  if (!M.cached) return;
  mDone({ run: M.cached, warnings: [] }, a);
}
function mFallback() {
  const a = mScope();
  M.status = 'idle';
  M.error = null;
  if (a) { go(`#/audit/${a.id}/checks`); return; }
  const d = draft();
  if (!C.draftHasContent(d)) {
    const n = C.normalizeUrl(M.url);
    d.fields.url = n.ok ? n.url : M.url;
    if (n.ok) d.fields.name = C.hostOf(n.url);
    saveDraft();
  }
  go('#/new');
}
async function mImport(file) {
  const a = mScope();
  M.auditId = a ? a.id : null;
  const name = String(file.name || '').slice(0, 120);
  if (file.size > 30 * 1024 * 1024) { mFail(C.mapPsiError({ kind: 'bad-file', detail: `"${name}" is larger than 30 MB, which is bigger than any Lighthouse report.` })); return; }
  let json;
  try { json = JSON.parse(await file.text()); } catch { mFail(C.mapPsiError({ kind: 'bad-file', detail: `"${name}" is not valid JSON.` })); return; }
  const parsed = C.parsePsi(json, { origin: 'file', fileName: name });
  if (!parsed.ok) { mFail(parsed.error); return; }
  if (!C.normalizeUrl(parsed.run.requestedUrl).ok) { mFail(C.mapPsiError({ kind: 'bad-file', detail: 'The report does not name the page it measured.' })); return; }
  if (a && !C.sameUrl(a.url, parsed.run.requestedUrl) && !C.sameUrl(a.url, parsed.run.finalUrl)) {
    mFail(C.mapPsiError({ kind: 'bad-file', detail: `This report is for ${parsed.run.requestedUrl}, not for this audit's address.` }));
    return;
  }
  if (a) parsed.run.requestedUrl = C.normalizeUrl(a.url).url;
  mDone(parsed, a);
}
function removeMeasurement(a) {
  confirmDialog({ title: 'Remove this measurement?', body: 'The measured scores and the unedited findings generated from it are removed from this audit. Findings you wrote or reworded are kept.', ok: 'Remove measurement' }).then((yes) => {
    if (!yes) return;
    const next = C.removeRun(a);
    S.audits = S.audits.map((x) => (x.id === a.id ? next : x));
    persist();
    render();
    toast('Measurement removed');
  });
}

/* measured result block: overview and report */
function psiBlock(a, { controls = true } = {}) {
  const p = a.psi;
  if (!p) return '';
  const d = C.runDelta(a);
  const arrow = (n) => (n > 0 ? 'up' : n < 0 ? 'down' : 'no change');
  return `<div class="psi prov-measured" id="psi" data-origin="${p.origin}">
      <div class="psi__head">${tag('measured')}<b>${esc(p.source)}</b></div>
      <dl class="psi__facts">
        <div><dt>Device</dt><dd id="psi-strategy">${esc(p.strategy)}</dd></div>
        <div><dt>Measured at</dt><dd id="psi-at">${esc(utc(p.measuredAt))}${controls ? ` <span class="small" id="psi-age">(${esc(C.ageText(p.measuredAt))})</span>` : ''}</dd></div>
        <div><dt>Requested URL</dt><dd class="mono">${esc(p.requestedUrl)}</dd></div>
        <div><dt>Final URL after redirects</dt><dd class="mono" id="psi-final">${esc(p.finalUrl)}</dd></div>
      </dl>
      ${p.metrics.length ? `<ul class="psi__metrics" aria-label="Lab metrics">${p.metrics.map((m) => `<li><span class="psi__ml">${esc(m.label)}</span><b>${esc(m.display)}</b></li>`).join('')}</ul>` : '<p class="small">No lab metrics were returned.</p>'}
      <p class="small">Lab data: one simulated ${esc(p.strategy)} page load run by Lighthouse. It is not field data from real visitors and it changes from run to run.${p.metrics.some((m) => m.id === 'interaction-to-next-paint') ? '' : ' INP needs real interactions, so a lab run reports Total Blocking Time instead.'}</p>
      ${p.missing.length ? `<p class="small" id="psi-missing"><b>Not returned:</b> ${p.missing.map((id) => C.categoryById(id).label).join(', ')}. Left unscored, not estimated.</p>` : ''}
      ${d ? `<div class="psi__delta" id="psi-delta"><p class="eyebrow">Change since the previous stored run (${esc(utc(d.before))})</p>
        <table class="rtable"><thead><tr><th scope="col">Category</th><th scope="col">Before</th><th scope="col">Now</th><th scope="col">Change</th></tr></thead>
        <tbody>${d.scores.map((s) => `<tr><th scope="row">${s.label}</th><td>${s.before}</td><td>${s.after}</td><td data-delta="${s.delta}">${s.text} (${arrow(s.delta)})</td></tr>`).join('')}
        ${d.metrics.map((m) => `<tr><th scope="row">${esc(m.label)}</th><td>${esc(m.before)}</td><td>${esc(m.after)}</td><td>${m.better == null ? 'no change' : m.better ? 'lower (better)' : 'higher (worse)'}</td></tr>`).join('')}</tbody></table>
        <p class="small">Both runs are real stored measurements of the same address and device. Lab scores move a few points between runs on their own.</p></div>`
    : `<p class="small" id="psi-nodelta">No earlier stored run for this address and device, so no comparison is shown.</p>`}
      ${p.issuesTotal > p.issues.length ? `<p class="small">Lighthouse flagged ${p.issuesTotal} audits. The ${p.issues.length} with the highest derived impact became findings.</p>` : ''}
      <div class="btnrow${controls ? ' no-print' : ''}">
        <a class="btn btn--ghost" href="${esc(C.psiReportUrl(p.requestedUrl, p.strategy))}" target="_blank" rel="noopener noreferrer" data-ext>Open in PageSpeed Insights ↗</a>
        ${controls ? '<button type="button" class="btn btn--quiet" data-action="m-remove">Remove measurement</button>' : ''}
      </div>
    </div>`;
}
function measureSection(a) {
  if (a.demo) return '';
  const cs = C.checkScore(a.checks);
  const warn = (S.mWarnings || []).map((w) => `<div class="notice notice--warn" role="status"><p>${esc(w)}</p></div>`).join('');
  S.mWarnings = [];
  return `<section class="sec" aria-labelledby="h-measure">
      <div class="sec__head"><h2 id="h-measure">Measurement</h2><p class="eyebrow">${a.psi ? 'Measured · lab data' : 'Not measured'}</p></div>
      ${warn}
      ${a.psi ? psiBlock(a) : '<p class="sec__sub">No tool has measured this page for this audit. Scores below come from your own findings and checks unless you measure it.</p>'}
      ${measureHTML(a)}
      ${dnsBlock(a)}
      ${cs.answered ? '' : `<div class="notice notice--truth" id="checks-prompt"><p><b>Next: guided checks.</b> A tool cannot judge whether the page persuades. Answer ${C.CHECKS.length} short checks to score the Guided track.</p><div class="btnrow"><a class="btn btn--ink" href="#/audit/${esc(a.id)}/checks">Answer guided checks</a></div></div>`}
    </section>`;
}

/* conversion checks tab */
function checksBar(a) {
  const cs = C.checkScore(a.checks);
  return `<div><p class="eyebrow">Guided checks score</p><p class="livebar__score" id="ck-score" data-score="${cs.score ?? ''}">${cs.score == null ? 'N/A' : cs.score} <small>/ 100</small></p></div>
    <div class="over__meta">${tag('assessed')}</div>
    <div class="livebar__top"><p class="eyebrow">Answered</p><b id="ck-count" data-coverage>${cs.answered + cs.na} of ${cs.total}</b></div>`;
}
function viewChecks(a) {
  const groups = [...new Set(C.CHECKS.map((k) => k.group))];
  return shell(a, 'checks', `
    <section class="sec" aria-labelledby="h-checks">
      <div class="sec__head"><h2 id="h-checks">Guided checks</h2><p class="eyebrow">Your judgement · labelled Assessed</p></div>
      <p class="sec__sub">Look at the site yourself and answer each of the ${C.CHECKS.length} checks: Pass, Partly, Fail or Not applicable. The score is the points earned out of the points available for the checks you scored. It feeds the Guided track only. Each Fail or Partly adds an editable finding. Nothing here is measured by a tool.</p>
      <div class="livebar on-dark" id="ckbar" role="status">${checksBar(a)}</div>
      <div id="histbar">${histBar(a, false)}</div>
      <form id="ckform" class="checks" novalidate>
        ${groups.map((g) => `<div class="checks__group"><h3>${esc(g)}</h3>${C.CHECKS.filter((k) => k.group === g).map((k) => `<fieldset class="check" data-check="${k.id}"><legend>${esc(k.q)}</legend><div class="check__opts">${Object.entries(C.CHECK_ANSWERS).map(([id, an]) => `<label><input type="radio" name="ck-${k.id}" value="${id}"${a.checks[k.id] === id ? ' checked' : ''}><span>${an.label}</span></label>`).join('')}</div><div class="field check__note"><label for="ckn-${k.id}">Note <span class="opt">(optional, shown on the receipt)</span></label><input type="text" id="ckn-${k.id}" data-cknote="${k.id}" maxlength="300" autocomplete="off" value="${esc((a.checkNotes || {})[k.id] || '')}"></div></fieldset>`).join('')}</div>`).join('')}
      </form>
      <div class="btnrow"><a class="btn btn--ink" href="#/audit/${esc(a.id)}">See the verdict</a><a class="btn btn--ghost" href="#/audit/${esc(a.id)}/findings">Edit findings</a><button type="button" class="btn btn--quiet" data-action="ck-clear">Clear answers</button></div>
    </section>`);
}
function onCheck(t) {
  const a = currentAudit();
  if (!a) return;
  const next = C.setCheck(a, t.name.slice(3), t.value);
  histChanges(a, next);
  HK = null;
  next.edited = true;
  S.audits = S.audits.map((x) => (x.id === a.id ? next : x));
  persist();
  const bar = $('#ckbar');
  if (bar) bar.innerHTML = checksBar(next);
  refreshHist(next);
  $$('[data-cta]').forEach((el) => { el.href = C.mailtoFor(next); });
}
function clearChecks(a) {
  let next = a;
  for (const k of C.CHECKS) next = C.setCheck(next, k.id, null);
  histChanges(a, next);
  HK = null;
  next.edited = true;
  S.audits = S.audits.map((x) => (x.id === a.id ? next : x));
  persist();
  render({ focus: false });
  const b = $('[data-action="ck-clear"]');
  if (b) b.focus();
  toast('Guided check answers cleared');
}
const findingNote = (f) => (f.psi
  ? `<p class="small fed__src" data-src="psi">${tag('measured')} Generated from the Lighthouse audit "${esc(f.psi.auditId)}". It stays Measured while its title, action and evidence are unchanged. Reword any of them and it is labelled Assessed, because the words are then yours. Impact and effort are yours to adjust.</p>`
  : f.dns ? `<p class="small fed__src" data-src="dns">${tag('measured')} Generated from the DNS check "${esc(f.dns.rule)}" (${esc(C.DNS_SOURCE)}). It stays Measured while its title, action and evidence are unchanged. Reword any of them and it is labelled Assessed.</p>`
  : f.check ? `<p class="small fed__src" data-src="check">${tag('assessed')} Generated from a guided check you answered.</p>` : '');

/* ---------- render ---------- */
function render({ focus = true } = {}) {
  const r = route();
  let html;
  let title = 'AuditLoop: client-ready website audits';
  scopeSync(r.name === 'audit' ? find(r.id) : null);
  if (r.name === 'home') html = viewHome();
  else if (r.name === 'audience') { html = viewAudience(r.id); title = `${CH.AUDIENCES[r.id].eyebrow} · AuditLoop`; }
  else if (r.name === 'new') { html = viewNew(); title = 'New audit · AuditLoop'; }
  else if (r.name === 'audit') {
    const a = find(r.id);
    if (!a) html = viewMissing('Audit');
    else {
      const view = { overview: viewOverview, checks: viewChecks, findings: viewFindings, report: viewReport, verdict: viewVerdict }[r.tab];
      html = view ? view(a) : viewMissing('Page');
      title = `${a.name}${a.demo ? ' (fictional demo)' : ''} · AuditLoop`;
    }
  } else if (r.name === 'shared') { html = viewShared(r); title = 'Shared audit (read-only) · AuditLoop'; }
  else html = viewMissing('Page');
  app.innerHTML = html;
  app.removeAttribute('aria-busy');
  document.title = title;
  const a = currentAudit();
  $$('[data-cta]').forEach((el) => { el.href = C.mailtoFor(a); });
  if (S.restoreY != null && !S.first) {
    // Back / Forward to the home or a sector page: return to where the visitor was.
    const y = S.restoreY; S.restoreY = null;
    window.scrollTo(0, y);
  } else if (focus && !S.first) {
    window.scrollTo(0, 0);
    const h = $('h1', app);
    if (h) h.focus({ preventScroll: true });
  }
  S.first = false;
  activateDials();
  initReveal();
  if (S.pendingFix) { const id = S.pendingFix; S.pendingFix = null; showFix(id); }
  syncMcta(r.name === 'audit' ? find(r.id) : r.name === 'shared' ? currentAudit() : null);
  syncLock();
  if (S.scrollTo) { const el = document.getElementById(S.scrollTo); S.scrollTo = null; if (el) { el.scrollIntoView({ block: 'start' }); el.focus({ preventScroll: true }); } }
  if (S.printAfter) {
    // Print only the report and revision the request was made for. Anything else is dropped.
    const pf = S.printFor;
    S.printAfter = false; S.printFor = null;
    if (pf && r.name === 'audit' && r.tab === 'report' && pf.reportId === r.id && pf.revision === editRev(r.id)) setTimeout(() => { if (sheetMatches(pf)) window.print(); }, 80);
  }
}

/* ---------- actions ---------- */
const status = (msg) => { const st = $('#act-status') || $('#card-status'); if (st) st.textContent = msg; };
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.className = 'sr-only';
  document.body.append(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}
async function copySummary(a) {
  const snap = snapshotFor(a, 'summary');
  if (!snap) return;
  const ok = await copyText(C.summaryText(snap.audit));
  const msg = ok ? 'Audit summary copied to the clipboard.' : 'Copy was blocked by the browser. Open the verdict card and copy the text version.';
  toast(msg); status(msg);
}
// Native share sheet where the browser has one; otherwise copy the verdict text. Cancelling is not an error.
async function shareVerdict(a0) {
  const snap = snapshotFor(a0, 'share');
  if (!snap) return;
  const a = snap.audit;
  const data = { title: `AuditLoop verdict: ${a.name}`, text: C.verdictText(a) };
  try { const l = await shareLinkFor(a); if (!l.tooLong) data.url = l.url; } catch { /* text only */ }
  if (!handoffOK(snap)) return;
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share(data);
      status('Shared.');
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') { status('Share cancelled. Nothing was sent.'); return; }
    }
  }
  const ok = await copyText(data.text);
  const msg = ok ? 'Verdict text copied, ready to paste. The PNG is on the Verdict card tab.' : 'Sharing and copying are blocked here. Use the text version on the Verdict card tab.';
  toast(msg); status(msg);
}
function syncMcta(a) {
  const bar = $('#mcta');
  if (!bar) return;
  // Sector pages on phones: one WhatsApp link, and only when a number has been approved.
  const rt = route();
  const wa = !a && rt.name === 'audience' ? waUrl(CH.AUDIENCES[rt.id].draft) : null;
  if (wa) {
    if (bar.dataset.for !== `wa:${rt.id}`) { bar.dataset.for = `wa:${rt.id}`; bar.innerHTML = `<a class="btn btn--accent" data-wa="sticky" href="${esc(wa)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Chat on WhatsApp</a>`; }
    syncStickyWhatsApp();
    return;
  }
  bar.classList.remove('mcta--wa-visible');
  const key = a ? `a:${a.id}` : 'none';
  const href = C.mailtoFor(a || null);
  if (bar.dataset.for !== key) {
    bar.dataset.for = key;
    bar.innerHTML = a
      ? `<a class="btn btn--accent" data-cta data-act="email" href="${esc(href)}" aria-label="Email ${C.CTA_EMAIL} to get these fixed">Get fixed</a><button type="button" class="btn btn--ink" data-action="share" data-act="share" aria-label="Share verdict">Share</button><button type="button" class="btn btn--ghost" data-action="print" data-act="print" aria-label="Print or save as PDF">Print</button>`
      : `<a class="btn btn--accent" data-cta data-act="email" href="${esc(href)}">Email ${C.CTA_EMAIL}</a>`;
  } else $('[data-cta]', bar).href = href;
}
function syncStickyWhatsApp() {
  const bar = $('#mcta');
  const hero = $('[data-wa="hero"]', app);
  if (!bar?.dataset.for?.startsWith('wa:') || !hero) return;
  const height = window.visualViewport?.height ?? window.innerHeight;
  const top = $('.top')?.getBoundingClientRect().bottom ?? 0;
  const visible = (el) => { const b = el.getBoundingClientRect(); return b.bottom > top && b.top < height; };
  bar.classList.toggle('mcta--wa-visible', matchMedia('(max-width: 767px)').matches &&
    height >= 520 && window.innerHeight - height < 140 && hero.getBoundingClientRect().bottom <= top &&
    !$('dialog[open]') && !$$('.aud__final, [data-wa="plan"]', app).some(visible));
}
window.addEventListener('scroll', syncStickyWhatsApp, { passive: true });
window.addEventListener('resize', syncStickyWhatsApp);
window.visualViewport?.addEventListener('resize', syncStickyWhatsApp);
const stickyDialogObserver = new MutationObserver(syncStickyWhatsApp);
$$('dialog').forEach((el) => stickyDialogObserver.observe(el, { attributes: true, attributeFilter: ['open'] }));
function printReport(a) {
  const r = route();
  const snap = snapshotFor(a, 'print');
  if (!snap) return;
  const pf = { reportId: snap.reportId, revision: snap.revision };
  if (r.name === 'shared' || (r.name === 'audit' && r.tab === 'report')) { if (sheetMatches(pf)) window.print(); return; }
  S.printAfter = true;
  S.printFor = pf;
  go(`#/audit/${a.id}/report`);
}
async function copyVerdict(a) {
  const snap = snapshotFor(a, 'verdict-text');
  if (!snap) return;
  const text = C.verdictText(snap.audit);
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    const ta = $('#verdict-text');
    if (ta) {
      ta.focus();
      ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
    }
  }
  toast(ok ? 'Verdict text copied' : 'Copy was blocked. Select the text version and copy it manually.');
  const st = $('#card-status'); if (st) st.textContent = ok ? 'Verdict text copied to the clipboard.' : 'Copy was blocked. The text version below is selected: copy it manually.';
}

function wrapText(ctx, text, maxW) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  words.forEach((w) => {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxW && line) { lines.push(line); line = w; }
    else line = next;
  });
  if (line) lines.push(line);
  return lines;
}
function fitText(ctx, text, maxW) {
  let t = String(text);
  if (ctx.measureText(t).width <= maxW) return t;
  while (t.length > 4 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}
// Wraps text to at most maxLines lines of maxW; over-long words are cut and the last line gets an ellipsis.
function clampLines(ctx, text, maxW, maxLines) {
  const lines = wrapText(ctx, text, maxW).map((ln) => fitText(ctx, ln, maxW));
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1].replace(/…$/, '');
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last.trimEnd()}…`;
  return kept;
}
// Draws the verdict card with the Canvas 2D API only (no images, no libraries).
// Layout is in 1200 x 630 units on a backing canvas `scale` times larger (2x by default: 2400 x 1260).
function drawCard(a, scale = C.CARD_SCALE) {
  const spec = C.cardSpec(a);
  const cv = document.createElement('canvas');
  cv.width = spec.width * scale;
  cv.height = spec.height * scale;
  const x = cv.getContext('2d');
  x.scale(scale, scale);
  const SANS = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const MONO = '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
  const INK = '#111315'; const PAPER = '#F7F6F2'; const MUTE = '#C9C7C0'; const COBALT = '#9DB7FF'; const RULE = '#3A3E46';
  const TEAL = '#5FD4C4'; const INDIGO = '#B9B5FF'; const OCHRE = '#F2C261';
  const L = 64; const R = 1136;
  const DASH = { measured: [], assessed: [9, 6], demo: [2, 6], mixed: [18, 6, 4, 6], none: [1, 8] };
  const HUE = { measured: TEAL, assessed: INDIGO, demo: OCHRE, mixed: PAPER, none: MUTE };
  const rule = (x0, x1, y, kind, w = 3) => { x.save(); x.strokeStyle = HUE[kind] || RULE; x.lineWidth = w; x.lineCap = 'butt'; x.setLineDash(DASH[kind] || []); x.beginPath(); x.moveTo(x0, y); x.lineTo(x1, y); x.stroke(); x.restore(); };
  const hair = (y) => { x.save(); x.strokeStyle = RULE; x.lineWidth = 1; x.beginPath(); x.moveTo(L, y); x.lineTo(R, y); x.stroke(); x.restore(); };
  x.fillStyle = INK;
  x.fillRect(0, 0, spec.width, spec.height);
  x.textBaseline = 'alphabetic';
  // brand
  x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round';
  x.strokeStyle = PAPER;
  x.beginPath(); x.arc(84, 74, 20, -Math.PI / 2, 0, true); x.stroke();
  x.strokeStyle = COBALT;
  x.beginPath(); x.moveTo(75, 75); x.lineTo(82, 82); x.lineTo(104, 58); x.stroke();
  x.fillStyle = PAPER; x.font = `700 30px ${SANS}`;
  x.fillText('Audit', 120, 85);
  const aw = x.measureText('Audit').width;
  x.fillStyle = COBALT; x.font = `400 30px ${SANS}`;
  x.fillText('Loop', 120 + aw, 85);
  // mode / demo stamp (dotted ochre)
  x.font = `600 20px ${MONO}`;
  const modeText = spec.stamp || 'CLIENT AUDIT';
  const mw = x.measureText(modeText).width;
  if (spec.stamp) {
    x.strokeStyle = OCHRE; x.lineWidth = 3; x.lineCap = 'butt'; x.setLineDash([2, 7]);
    x.strokeRect(R - mw - 36, 50, mw + 36, 48);
    x.setLineDash([]);
    x.fillStyle = OCHRE;
  } else x.fillStyle = MUTE;
  x.fillText(modeText, R - mw - 18, 81);
  // verdict sentence first: at most 3 lines, shrunk then clamped
  x.fillStyle = MUTE; x.font = `600 18px ${MONO}`;
  x.fillText('VERDICT', L, 148);
  const TEXT_W = 660;
  let size = 50;
  x.font = `700 ${size}px ${SANS}`;
  while (wrapText(x, spec.sentence, TEXT_W).length > 3 && size > 34) { size -= 2; x.font = `700 ${size}px ${SANS}`; }
  const lines = clampLines(x, spec.sentence, TEXT_W, 3);
  const lh = Math.round(size * 1.14);
  x.fillStyle = PAPER;
  lines.forEach((ln, i) => x.fillText(ln, L, 200 + i * lh));
  x.fillStyle = MUTE; x.font = `400 19px ${MONO}`;
  x.fillText(fitText(x, `${spec.name} · ${spec.host}`, TEXT_W), L, 356);
  // two track dials, side by side, never one combined number. Labels end at y 372; rule at 400.
  spec.tracks.forEach((t, ti) => {
    const cx = 880 + ti * 176; const cy = 196;
    const lit = t.scoreText === 'N/A' ? 0 : Math.round((Number(t.scoreText) / 100) * TICKS);
    x.lineCap = 'round';
    for (let i = 0; i < TICKS; i += 1) {
      const ang = (i / TICKS) * Math.PI * 2 - Math.PI / 2;
      const r1 = 62; const r2 = i % 4 === 0 ? 48 : 52;
      x.strokeStyle = i < lit ? COBALT : '#4A4F57';
      x.lineWidth = 4; x.setLineDash([]);
      x.beginPath(); x.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1); x.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2); x.stroke();
    }
    x.lineCap = 'butt';
    x.lineWidth = 3; x.strokeStyle = HUE[t.basis] || MUTE; x.setLineDash(DASH[t.basis] || DASH.none);
    x.beginPath(); x.arc(cx, cy, 71, 0, Math.PI * 2); x.stroke();
    x.setLineDash([]);
    x.textAlign = 'center';
    x.fillStyle = PAPER; x.font = `700 ${t.scoreText === 'N/A' ? 34 : 46}px ${SANS}`;
    x.fillText(t.scoreText, cx, cy + 12);
    x.fillStyle = MUTE; x.font = `600 12px ${MONO}`;
    x.fillText('/ 100', cx, cy + 32);
    x.fillStyle = HUE[t.basis] || MUTE; x.font = `600 15px ${MONO}`;
    x.fillText(fitText(x, `${t.label.toUpperCase()} TRACK`, 166), cx, 300);
    x.fillStyle = PAPER; x.font = `600 17px ${MONO}`;
    x.fillText(fitText(x, t.bandLabel.toUpperCase(), 166), cx, 324);
    x.fillStyle = MUTE; x.font = `600 12px ${MONO}`;
    x.fillText(fitText(x, `COVERAGE ${t.coverage}`, 166), cx, 346);
    x.fillText(fitText(x, `CONFIDENCE ${t.confidence.toUpperCase()}`, 166), cx, 364);
    x.textAlign = 'left';
  });
  // top fixes
  hair(400);
  let y = 438;
  spec.fixes.forEach((f) => {
    x.fillStyle = COBALT; x.font = `600 19px ${MONO}`;
    x.fillText(pad2(f.order), L, y);
    x.font = `400 16px ${MONO}`;
    const meta = fitText(x, f.meta, 440);
    const mwid = x.measureText(meta).width;
    x.fillStyle = MUTE; x.fillText(meta, R - mwid, y - 1);
    rule(R - mwid - 36, R - mwid - 10, y - 6, f.basis === 'measured' ? 'measured' : 'assessed');
    x.fillStyle = PAPER; x.font = `600 22px ${SANS}`;
    x.fillText(fitText(x, f.title, R - mwid - 36 - 24 - 108), 108, y);
    y += 36;
  });
  if (!spec.fixes.length) { x.fillStyle = MUTE; x.font = `400 20px ${SANS}`; x.fillText('No findings recorded yet.', L, y); }
  // provenance bar: one segment per kind, sized by how many scores and findings carry it
  const segs = [
    { kind: 'measured', n: spec.prov.measured, label: `MEASURED · ${spec.prov.measured}` },
    { kind: 'assessed', n: spec.prov.assessed, label: `ASSESSED · ${spec.prov.assessed}` },
  ].filter((g) => g.n > 0);
  if (spec.prov.demo) segs.push({ kind: 'demo', n: 0, label: 'DEMO · INVENTED DATA' });
  if (!segs.length) segs.push({ kind: 'none', n: 1, label: 'NOT ASSESSED YET' });
  x.font = `600 14px ${MONO}`;
  const GAP = 16; const total = R - L - GAP * (segs.length - 1);
  const need = segs.map((g) => x.measureText(g.label).width + 8);
  const counted = segs.reduce((t, g) => t + g.n, 0) || 1;
  const demoW = spec.prov.demo ? Math.max(need[segs.length - 1], total * 0.22) : 0;
  let widths = segs.map((g, i) => (g.kind === 'demo' ? demoW : Math.max(need[i], ((total - demoW) * g.n) / counted)));
  const over = widths.reduce((t, w) => t + w, 0) - total;
  if (over > 0) { const big = widths.indexOf(Math.max(...widths)); widths[big] -= over; }
  else if (over < 0) widths[0] -= over;
  let sx = L;
  segs.forEach((g, i) => {
    rule(sx, sx + widths[i], 548, g.kind, 6);
    x.fillStyle = HUE[g.kind]; x.font = `600 14px ${MONO}`;
    x.fillText(fitText(x, g.label, widths[i]), sx, 572);
    sx += widths[i] + GAP;
  });
  // CTA
  x.fillStyle = PAPER; x.font = `400 21px ${SANS}`;
  x.fillText('Want the fixes done?', L, 606);
  const qw = x.measureText('Want the fixes done? ').width;
  x.fillStyle = COBALT; x.font = `700 21px ${SANS}`;
  x.fillText(spec.email, L + qw, 606);
  if (spec.stamp) { x.fillStyle = OCHRE; x.font = `600 14px ${MONO}`; x.textAlign = 'right'; x.fillText('FICTIONAL DEMO · NOT A REAL BUSINESS', R, 606); x.textAlign = 'left'; }
  return cv;
}
// Renders at 2x, then exports either the 2x canvas (2400 x 1260) or a 1200 x 630 downsample of it.
async function renderCard(a, scale = 1) {
  if (document.fonts && document.fonts.load) {
    await Promise.all([document.fonts.load('700 50px Inter'), document.fonts.load('600 20px "IBM Plex Mono"'), document.fonts.load('400 20px "IBM Plex Mono"'), document.fonts.ready]).catch(() => {});
  }
  const big = drawCard(a, C.CARD_SCALE);
  if (scale === C.CARD_SCALE) return big;
  const out = document.createElement('canvas');
  out.width = C.CARD_W * scale;
  out.height = C.CARD_H * scale;
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(big, 0, 0, out.width, out.height);
  return out;
}
async function downloadCard(a0, { scale = 1 } = {}) {
  const snap = snapshotFor(a0, scale === 2 ? 'png2x' : 'png');
  if (!snap) return;
  const a = snap.audit;
  try {
    const cv = await renderCard(a, scale);
    const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
    if (!blob) throw new Error('no blob');
    // The report may have been switched or edited while the image was being made: drop it if so.
    if (!handoffOK(snap)) { cv.width = 0; cv.height = 0; return; }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `auditloop-verdict-${(a.name || 'audit').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'audit'}-${cv.width}x${cv.height}.png`;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    G.urls.add(url);
    setTimeout(() => { URL.revokeObjectURL(url); G.urls.delete(url); }, 4000);
    toast(`Verdict card downloaded (${cv.width} × ${cv.height} PNG)`);
    const st = $('#card-status'); if (st) st.textContent = `Saved ${link.download} (${cv.width} × ${cv.height} PNG).`;
  } catch {
    toast('Could not create the image in this browser. Use the text version instead.');
  }
}
async function clearData() {
  const yes = await confirmDialog({ title: 'Clear all saved data?', body: 'This removes your client audits, any unfinished draft and your edits to demos from this browser. It only touches AuditLoop data. This cannot be undone.', ok: 'Clear data' });
  if (!yes) return;
  if (locked()) { lockedNotice(); return; }
  store.clearAll();
  W.wv = store22.meta().wv;
  LOCK.failed = false; LOCK.journal = null;
  Object.keys(HIST).forEach((k) => delete HIST[k]);
  S.audits = C.mergeDemos([], DEMOS);
  W.savedAudits = structuredClone(S.audits);
  S.draft = null;
  S.errors = {};
  S.corrupt = false;
  go('#/');
  toast('Saved data cleared');
}
async function startEdit(a) {
  if (C.draftHasContent(S.draft) && S.draft.editingId !== a.id) {
    const yes = await confirmDialog({ title: 'Replace your unfinished draft?', body: 'You have an unfinished audit draft. Editing these details will replace it.', ok: 'Replace draft' });
    if (!yes) return;
  }
  S.draft = C.auditToDraft(a);
  S.draft.step = 0;
  S.errors = {};
  S.warnings = [];
  saveDraft();
  go('#/new');
}

/* findings editing: shared by the wizard and the Findings tab */
function fctx() {
  const r = route();
  if (r.name === 'new') {
    const d = draft();
    return { get: () => d.findings, set: (l) => { d.findings = l; }, save: saveDraft, audit: null };
  }
  const a = currentAudit();
  if (!a) return null;
  return {
    get: () => a.findings,
    set: (l) => { a.findings = l; },
    save: () => {
      a.updatedAt = Date.now(); a.edited = true;
      // Journal first: if the tab dies between here and the save, the edit can be recovered.
      persist({ journal: a.demo ? null : { reportId: a.id, findings: a.findings, updatedAt: a.updatedAt } });
    },
    audit: a,
  };
}
function refreshLive(ctx) {
  if (!ctx.audit) return;
  const bar = $('#livebar');
  if (bar) bar.innerHTML = liveBarHTML(ctx.audit);
  const v = C.verdict(ctx.audit);
  announce(v.tracks.every((t) => t.score == null) ? 'No score yet.' : `${v.trackLine}${v.topFixes[0] ? ` First fix: ${v.topFixes[0].finding.title}.` : ''}`);
  $$('[data-cta]').forEach((el) => { el.href = C.mailtoFor(ctx.audit); });
}
function rerenderFed(ctx, focusSel) {
  const fed = $('#fed');
  if (!fed) return;
  if (ctx.audit) { refreshRegister(ctx.audit); refreshHist(ctx.audit); refreshRecheck(ctx.audit); }
  const list = ctx.get();
  fed.innerHTML = list.map((f, i) => fedItem(f, i, list.length)).join('');
  const empty = $('#fed-empty');
  if (empty && list.length) empty.remove();
  if (!list.length && !empty) fed.insertAdjacentHTML('afterend', '<div class="empty" id="fed-empty"><h3>No findings yet</h3><p class="muted">A finding is one problem you observed, with how severe it is, how much it matters and how hard it is to fix.</p></div>');
  refreshLive(ctx);
  if (focusSel) {
    const el = $(focusSel);
    if (el) {
      el.focus();
      const item = el.closest('.fed__item');
      if (item) item.classList.add('is-flash');
    }
  }
}
function findingAction(action, btn) {
  const ctx = fctx();
  if (!ctx) return;
  const list = ctx.get();
  if (ctx.audit) { hist(ctx.audit.id).record({ findings: list }); HK = null; if ((action === 'f-up' || action === 'f-down') && !ctx.audit.order0) ctx.audit.order0 = list.map((f) => f.id); }
  if (action === 'f-add') {
    const f = C.sanitizeFinding({});
    ctx.set([...list, f]);
    ctx.save();
    rerenderFed(ctx, `#ff-${f.id}-title`);
    return;
  }
  const li = btn.closest('[data-fid]');
  const idx = list.findIndex((f) => f.id === li.dataset.fid);
  if (idx < 0) return;
  const id = list[idx].id;
  if (action === 'f-up' || action === 'f-down') {
    const to = action === 'f-up' ? idx - 1 : idx + 1;
    ctx.set(C.moveItem(list, idx, to));
    ctx.save();
    const sel = `[data-fid="${id}"] [data-action="${action}"]:not([disabled])`;
    rerenderFed(ctx, $(sel) ? sel : `[data-fid="${id}"] [data-action="${action === 'f-up' ? 'f-down' : 'f-up'}"]`);
    if (!document.activeElement || !document.activeElement.closest(`[data-fid="${id}"]`)) {
      const alt = $(`[data-fid="${id}"] button:not([disabled])`);
      if (alt) alt.focus();
    }
    announce(`Finding moved to position ${to + 1} of ${list.length}.`);
  } else if (action === 'f-del') {
    const removed = list[idx];
    ctx.set(list.filter((f) => f.id !== id));
    ctx.save();
    rerenderFed(ctx, null);
    const rest = ctx.get();
    const nextFocus = rest.length ? `#ff-${rest[Math.min(idx, rest.length - 1)].id}-title` : '[data-action="f-add"]';
    const el = $(nextFocus);
    if (el) el.focus();
    toast('Finding deleted', {
      label: 'Undo',
      fn: () => {
        const cur = ctx.get().slice();
        cur.splice(Math.min(idx, cur.length), 0, removed);
        ctx.set(cur);
        ctx.save();
        if ($('#fed')) rerenderFed(ctx, `#ff-${removed.id}-title`);
      },
    });
  }
}

/* ====================================================================== */
/* v2.2 additions                                                          */
/* ====================================================================== */

/* ---------- 01 · every output is made from one validated snapshot ---------- */
const G = { token: 0, urls: new Set() };
// Called on every report switch, edit and delete: nothing that was in flight may be handed over.
function cancelOutputs() {
  G.token += 1;
  G.urls.forEach((u) => { try { URL.revokeObjectURL(u); } catch { /* ignore */ } });
  G.urls.clear();
}
const activeRef = () => { const a = currentAudit(); return a ? { reportId: a.id, revision: editRev(a.id), channel: 'direct' } : null; };
function blockedOutput(v) {
  const stale = v.errors.every((x) => x.code === 'stale');
  const msg = stale ? 'Output cancelled: the report on screen changed before it was ready. Nothing was shared or saved.' : `Output blocked: ${v.errors[0].msg} Nothing was shared or saved.`;
  toast(msg); status(msg);
  const st = $('#act-status') || $('#card-status');
  if (st) st.dataset.blocked = stale ? 'stale' : v.errors[0].code;
  return null;
}
function snapshotFor(a, type) {
  const history = type === 'json' && V.kindOf(a) === 'client'
    ? { revisions: store22.revisions(a.id), rechecks: store22.rechecks(a.id) }
    : undefined;
  const snap = V.makeSnapshot(a, { revision: editRev(a.id), channel: 'direct', type, history });
  const v = V.validateSnapshot(snap, activeRef());
  return v.ok ? snap : blockedOutput(v);
}
// Checked again at the last moment before anything leaves the page.
function handoffOK(snap) {
  const v = V.validateSnapshot(snap, activeRef());
  if (!v.ok) blockedOutput(v);
  return v.ok;
}
const sheetMatches = (pf) => { const sh = $('#sheet'); const cur = activeRef(); return Boolean(sh && cur && sh.dataset.reportId === pf.reportId && cur.reportId === pf.reportId && cur.revision === pf.revision); };

/* ---------- 07 · write guard, journal, undo and redo ---------- */
const MUTATING = new Set(['f-add', 'f-up', 'f-down', 'f-del', 'restore-demo', 'delete-audit', 'clear-data', 'ck-clear', 'm-remove', 'd-remove', 'd-go', 'shared-save', 'undo', 'redo', 'order-reset', 'finalise', 'rc-add', 'journal-restore', 'journal-discard', 'm-key-save', 'm-key-clear', 'edit-details', 'm-use-cached', 'm-fallback']);
const lockbar = document.createElement('div');
lockbar.id = 'lockbar';
lockbar.className = 'wrap lockbar no-print';
app.before(lockbar);
function lockHTML() {
  const out = [];
  if (LOCK.unknown) out.push(`<div class="notice notice--warn" role="alert" data-lock="unknown"><h2>Saved data from a newer AuditLoop: opened read-only</h2><p>The data in this browser was written by schema version ${esc(String(store22.schema()))}; this build understands version ${C.SCHEMA_VERSION}. It is shown as far as it can be read and nothing will be changed, moved or overwritten. Open it with the newer build to edit.</p></div>`);
  if (LOCK.stale) out.push(`<div class="notice notice--warn" role="alert" data-lock="stale"><h2>Changed in another tab: this tab is now read-only</h2><p>Another AuditLoop tab saved after this one loaded. To avoid overwriting that work, nothing more is saved from here. Review before reloading: reloading discards any unsaved edits in this tab.</p>
    <details><summary class="btn btn--ghost">Review my changes</summary>${staleChangesHTML()}</details>
    <div class="btnrow"><button type="button" class="btn btn--ink" data-action="reload-tab">Reload and review</button></div></div>`);
  if (LOCK.failed && !locked()) out.push('<div class="notice notice--error" role="alert" data-lock="failed"><h2>Not saved</h2><p>The last change did not reach browser storage (it may be full or blocked). Your changes are still on this page. Keep the tab open and retry, or export the report.</p><div class="btnrow"><button type="button" class="btn btn--ink" data-action="save-retry">Retry save</button></div></div>');
  if (LOCK.journal) {
    const j = LOCK.journal;
    const stale = j.wv !== W.wv || LOCK.stale;
    out.push(`<div class="notice notice--truth" role="alert" data-lock="journal"><h2>An unsaved edit was recovered</h2><p>The last session ended before an edit to “${esc((find(j.reportId) || { name: 'a report' }).name)}” was saved. The saved report has not been changed.</p>
      ${stale ? `<p>A newer save exists. This edit can be reviewed but cannot overwrite the saved report.</p><details><summary class="btn btn--ghost">Review recovered findings</summary><pre class="rcpt__raw">${esc(JSON.stringify(j.findings, null, 2))}</pre></details>` : ''}
      <div class="btnrow">${stale ? '' : '<button type="button" class="btn btn--ink" data-action="journal-restore">Restore the edit</button>'}<button type="button" class="btn btn--ghost" data-action="journal-discard">Discard it</button></div></div>`);
  }
  return out.join('');
}
function staleChangesHTML() {
  const before = new Map(W.savedAudits.map((a) => [a.id, a]));
  const after = new Map(S.audits.map((a) => [a.id, a]));
  const items = [];
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(id);
    const now = after.get(id);
    if (JSON.stringify(old) === JSON.stringify(now)) continue;
    const title = now?.name || old?.name || 'Untitled audit';
    const changed = now && Object.fromEntries(Object.entries(now).filter(([k, v]) => !['updatedAt', 'edited'].includes(k) && JSON.stringify(old?.[k]) !== JSON.stringify(v)));
    items.push(`<h3>${esc(title)}${(now || old).demo ? ' (fictional demo)' : ''}</h3>
      ${changed ? `<pre class="rcpt__raw">${esc(JSON.stringify(changed, null, 2))}</pre>` : '<p>Removed in this tab but not saved.</p>'}`);
  }
  if (C.draftHasContent(S.draft)) items.push(`<h3>Unfinished draft in this tab</h3><pre class="rcpt__raw">${esc(JSON.stringify(S.draft, null, 2))}</pre>`);
  return `<section aria-label="Read-only local changes">${items.join('') || '<p>There are no unsaved report changes in this tab.</p>'}</section>`;
}
let lockSig = '';
function syncLock() {
  const html = lockHTML();
  if (html !== lockSig) { lockSig = html; lockbar.innerHTML = html; }
  root.classList.toggle('is-readonly', locked());
  const st = $('#savestatus');
  if (st) st.textContent = saveText();
}
const saveText = () => (LOCK.unknown ? 'Read-only: unknown data version.' : LOCK.stale ? 'Read-only: changed in another tab.' : LOCK.failed ? 'Not saved. Retry above.' : 'Saved in this browser.');
function lockedNotice() { const m = LOCK.unknown ? 'Read-only: this data is from a newer AuditLoop. Nothing was changed.' : 'Read-only: this report changed in another tab. Reload to review. Nothing was saved.'; toast(m); announce(m); }
function journalRestore() {
  const j = LOCK.journal;
  if (!j || j.wv !== W.wv || j.wv !== store22.meta().wv || !sameJournal(j)) { LOCK.stale = true; syncLock(); return; }
  const a = j && find(j.reportId);
  if (!a) return;
  hist(a.id).record({ findings: a.findings });
  a.findings = j.findings.map(C.sanitizeFinding);
  a.updatedAt = Date.now();
  touch(a.id);
  if (!persist({ recovered: j })) return;
  LOCK.journal = null;
  render();
  toast('Recovered edit restored');
}
window.addEventListener('storage', (e) => {
  if (e.key !== V.V22_KEYS.meta && e.key !== C.KEYS.audits && e.key !== null) return;
  if (store22.meta().wv !== W.wv && !LOCK.stale) { LOCK.stale = true; cancelOutputs(); syncLock(); }
});

const HIST = {};
let HK = null;
const pickFields = (a, keys) => Object.fromEntries(keys.map((k) => [k, a[k]]));
const hist = (id) => (HIST[id] || (HIST[id] = V.createHistory(20, (a, entry) => pickFields(a, Object.keys(entry)))));
function histChanges(before, after) {
  const fields = Object.keys(after).filter((k) => !['updatedAt', 'edited'].includes(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  if (fields.length) hist(before.id).record(pickFields(before, fields));
}
function histBar(a, findings = true) {
  const h = hist(a.id);
  const moved = Boolean(a.order0) && !V.sameOrder(a.findings, a.order0);
  return `<div class="histbar no-print" role="group" aria-label="Edit history">
    <button type="button" class="btn btn--ghost" data-action="undo"${h.canUndo() ? '' : ' disabled'}>Undo</button>
    <button type="button" class="btn btn--ghost" data-action="redo"${h.canRedo() ? '' : ' disabled'}>Redo</button>
    ${findings ? `<button type="button" class="btn btn--ghost" data-action="order-reset"${moved ? '' : ' disabled'}>Restore original order</button>` : ''}
    <span class="small" id="savestatus" role="status">${saveText()}</span>
  </div>`;
}
function refreshHist(a) { const el = $('#histbar'); if (el && a) el.innerHTML = histBar(a, route().tab === 'findings'); }
function histFocus(pref) { const el = $(`[data-action="${pref}"]:not([disabled])`) || $('.histbar button:not([disabled])') || $('[data-action="f-add"]'); if (el) el.focus(); }
function histStep(dir) {
  const ctx = fctx();
  if (!ctx || !ctx.audit) return;
  const h = hist(ctx.audit.id);
  const next = dir === 'undo' ? h.undo(ctx.audit) : h.redo(ctx.audit);
  if (!next) return;
  HK = null;
  Object.assign(ctx.audit, next);
  ctx.save();
  if (route().tab === 'findings') rerenderFed(ctx, null);
  else render({ focus: false });
  histFocus(dir);
  announce(dir === 'undo' ? 'Last change undone.' : 'Change redone.');
}
function orderReset() {
  const ctx = fctx();
  if (!ctx || !ctx.audit || !ctx.audit.order0) return;
  hist(ctx.audit.id).record({ findings: ctx.get() });
  HK = null;
  ctx.set(V.restoreOrder(ctx.get(), ctx.audit.order0));
  ctx.save();
  rerenderFed(ctx, null);
  histFocus('undo');
  announce('Original finding order restored.');
}

/* ---------- 05 · scope request ---------- */
const SC = { id: null, ids: new Set() };
function scopeSync(a) {
  if (!a || SC.id !== a.id) { SC.id = a ? a.id : null; SC.ids = new Set(); return; }
  const own = new Set(a.findings.map((f) => f.id));
  [...SC.ids].forEach((id) => { if (!own.has(id)) SC.ids.delete(id); });
}
function scopePick(a, f, where = 'fix') {
  if (a.shared) return '';
  return `<label class="scopepick no-print"><input type="checkbox" class="ck44" data-scope="${esc(f.id)}" data-scope-in="${where}"${SC.id === a.id && SC.ids.has(f.id) ? ' checked' : ''} aria-label="Include in scope: ${esc(f.title || 'Untitled finding')}"><span>Include in scope</span></label>`;
}
function scopeHTML(a) {
  const s = V.scopeSummary(a, [...SC.ids], { packagesApproved: CH.CONFIG.packageScopeApproved });
  return `<div class="scope__lead">
      <p class="eyebrow">Scope request${a.demo ? ' · simulated on a fictional demo' : ''}</p>
      <h2 id="h-scope">Choose the fixes you want done</h2>
      <p class="small">Tick “Include in scope” on any fix above. Selecting never changes a score, a rank or the evidence. ${V.SIZE_NOTE}.</p>
    </div>
    <dl class="scope__nums" role="status" aria-live="polite">
      <div><dt>Selected</dt><dd class="num" data-scope-count>${s.count}</dd></div>
      <div><dt>Effort</dt><dd data-scope-effort>${s.effortText}</dd></div>
      <div><dt>Result</dt><dd data-scope-state="${s.state}">${esc(s.label)}</dd></div>
    </dl>
    <div class="btnrow">${s.count
    ? `<a class="btn btn--accent" data-scope-send href="${esc(V.scopeMailto(a, [...SC.ids], { packagesApproved: CH.CONFIG.packageScopeApproved }))}">${a.demo ? 'Ask for a review like this' : 'Email this scope request'}</a><button type="button" class="btn btn--ghost" data-action="scope-clear">Clear selection</button>`
    : '<span class="small" data-scope-empty>Nothing selected yet.</span>'}</div>
    <p class="small scope__line"><b>${V.SCOPE_LINE}</b> ${a.demo ? 'This is a fictional demo, so its fix titles are never put in your email.' : 'Your email app opens with the selected fixes listed. Nothing is sent until you press send.'}</p>`;
}
function refreshScope(a, focus) {
  const el = $('#scope');
  if (el && a) el.innerHTML = scopeHTML(a);
  $$('[data-scope]').forEach((x) => { x.checked = SC.ids.has(x.dataset.scope); });
  if (focus) { const f = $('[data-scope]'); if (f) f.focus(); }
}
function scopeToggle(t) {
  const a = currentAudit();
  if (!a || a.shared) return;
  if (SC.id !== a.id) { SC.id = a.id; SC.ids = new Set(); }
  if (t.checked) SC.ids.add(t.dataset.scope); else SC.ids.delete(t.dataset.scope);
  refreshScope(a);
  const s = V.scopeSummary(a, [...SC.ids], { packagesApproved: CH.CONFIG.packageScopeApproved });
  announce(`${s.count} selected. ${s.label}.`);
}

/* ---------- 03 / 04 / 06 · sector pages, contact routes, quote-only packages ---------- */
const SCROLL = new Map();
let nextScrollEntry = 0;
let scrollEntry;
function readScrollEntry() {
  const id = history.state?.auditloopScroll;
  if (SCROLL.has(id)) return id;
  const next = ++nextScrollEntry;
  history.replaceState({ ...history.state, auditloopScroll: next }, '');
  SCROLL.set(next, 0);
  return next;
}
function saveScroll() {
  if (history.state?.auditloopScroll === scrollEntry) SCROLL.set(scrollEntry, window.scrollY);
}
try { history.scrollRestoration = 'manual'; } catch { /* older browsers */ }
scrollEntry = readScrollEntry();
window.addEventListener('scroll', saveScroll, { passive: true });
document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('a[href^="#"]')) saveScroll(); }, true);
const waUrl = (msg) => CH.whatsappUrl(CH.CONFIG.whatsappNumber, msg);
const audStatus = (msg) => { const st = $('#aud-status'); if (st) st.textContent = msg; else toast(msg); announce(msg); };
const waLink = (msg, label, cls, placement) => { const u = waUrl(msg); return u ? `<a class="${cls}" data-wa="${placement}" href="${esc(u)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${label}</a>` : ''; };
function packagesHTML(aud) {
  const head = '<div class="sec__head"><h2 id="h-pk">Choose what you need</h2><p class="eyebrow">Quote on request</p></div>';
  if (!CH.CONFIG.packageScopeApproved) {
    return `<section class="sec pk" data-packages="no-scope" aria-labelledby="h-pk">${head}<p>${CH.PACKAGE_RULES.noScope}</p><div class="btnrow"><a class="btn btn--ink" data-plan="none" href="${esc(aud ? V.audienceMailto(aud) : C.mailtoFor(null))}">Request a quote</a></div></section>`;
  }
  return `<section class="sec pk" data-packages="quote" aria-labelledby="h-pk">${head}
    <div class="pk__grid">${CH.PACKAGES.map((p) => `<article class="card pk__card${p.note ? ' pk__card--note' : ''} reveal" data-plan-card="${p.id}">
      ${p.note ? `<p class="pk__note">${p.note}</p>` : ''}
      <h3>${p.name}</h3>
      <p class="pk__price" data-price>Quote on request</p>
      <ul class="pk__list">${p.included.map((x) => `<li>${x}</li>`).join('')}</ul>
      <p class="small pk__ex"><b>Not included.</b> ${p.excluded}</p>
      <div class="pk__cta"><a class="btn btn--ink" data-plan="${p.id}" href="${esc(V.planMailto(p))}" aria-label="Request a quote for ${p.name}">Request a quote</a>${waLink(CH.planDraft(aud ? aud.draft : 'Hi, I’d like a website audit.', p.name), 'Ask on WhatsApp', 'btn btn--ghost', 'plan')}</div>
    </article>`).join('')}</div>
    <ul class="small pk__rules"><li>${CH.PACKAGE_RULES.all}</li><li>${CH.PACKAGE_RULES.edit}</li><li>${CH.PACKAGE_RULES.noFix}</li><li>${CH.PACKAGE_RULES.written}</li></ul>
  </section>`;
}
function audienceCtas(aud, place) {
  const demo = find(aud.demoId);
  const wa = waLink(aud.draft, aud.waLabel, 'btn btn--accent btn--lg', place);
  return `<div class="btnrow aud__cta">
    ${wa}
    <a class="btn ${wa ? 'btn--ink' : 'btn--accent'} btn--lg" data-aud-email="${place}" href="${esc(V.audienceMailto(aud))}">${wa ? 'Email instead' : aud.emailLabel}</a>
    ${demo && demo.demo ? `<a class="btn btn--ghost btn--lg" data-aud-sample href="#/audit/${esc(demo.id)}">${aud.sample}</a>` : '<button type="button" class="btn btn--ghost btn--lg" data-action="see-samples" data-aud-sample>See the six fictional samples</button>'}
  </div>`;
}
function viewAudience(id) {
  const aud = CH.AUDIENCES[id];
  const demo = find(aud.demoId);
  const first = demo && demo.demo ? C.orderedFixes(demo)[0] : null;
  const wa = waUrl(aud.draft);
  return `<div class="wrap aud" data-audience="${id}">
    <nav class="crumb" aria-label="Breadcrumb"><a href="#/">AuditLoop</a><span aria-hidden="true">/</span><span aria-current="page">${aud.eyebrow}</span></nav>
    <section class="hero aud__hero">
      <div>
        <p class="eyebrow">${aud.eyebrow}</p>
        <h1 tabindex="-1">${aud.h1}</h1>
        <p class="hero__lede">${aud.sub}</p>
        ${audienceCtas(aud, 'hero')}
        <p class="small aud__proof">${aud.proof} <span data-aud-privacy>${aud.privacy}</span></p>
        ${wa ? `<details class="aud__wa" data-wa-recovery><summary>WhatsApp not opening?</summary><p class="small">Copy this message and send it from WhatsApp yourself, or email instead. Nothing is sent until you send it.</p><p class="aud__msg" tabindex="0">${esc(aud.draft)}</p><p class="mono" data-wa-number>${esc(CH.cleanNumber(CH.CONFIG.whatsappNumber))}</p><div class="btnrow"><button type="button" class="btn btn--ghost" data-action="copy-wa-msg" data-msg="${esc(aud.draft)}">Copy message</button><button type="button" class="btn btn--ghost" data-action="copy-wa-num">Copy number</button><a class="btn btn--ghost" data-aud-email="fallback" href="${esc(V.audienceMailto(aud))}">Email instead</a></div></details>` : ''}
        <p class="small aud__copy"><button type="button" class="btn btn--quiet" data-action="copy-email">Copy email address</button> <span id="aud-status" role="status"></span></p>
      </div>
      <div class="specimen aud__sample">
        ${first ? `<div class="specimen__card" data-aud-finding="${esc(demo.id)}">
          <div class="specimen__top"><span class="small"><b>Fictional example</b> · ${esc(demo.name)}</span>${demoStamp()}</div>
          <dl class="aud__dl">
            <div><dt>Observed</dt><dd>${esc(first.finding.title)}</dd></div>
            <div><dt>Proposed fix</dt><dd>${esc(first.finding.detail)}</dd></div>
            <div><dt>How to check</dt><dd class="muted">Not recorded in this fictional sample. In a client report every fix carries its own recheck at phone and desktop widths.</dd></div>
          </dl>
          <p class="small">The first-ranked fix from the sample report, shown word for word. The business and every figure in it are invented.</p>
          <a class="rbtn" href="#/audit/${esc(demo.id)}" data-aud-sample>${aud.sample}</a>
        </div>` : `<div class="specimen__card"><p>No matching sample. Choose from the six fictional samples.</p><button type="button" class="btn btn--ink" data-action="see-samples">See the six fictional samples</button></div>`}
      </div>
    </section>
    <section class="sec" aria-labelledby="h-aud-what">
      <div class="sec__head"><h2 id="h-aud-what">What I check</h2><p class="eyebrow">One visitor journey</p></div>
      <p>${aud.positioning}</p>
      ${aud.addendum ? `<p class="small" data-aud-addendum>${aud.addendum}</p>` : ''}
    </section>
    ${packagesHTML(aud)}
    <section class="sec" aria-labelledby="h-aud-faq">
      <div class="sec__head"><h2 id="h-aud-faq">Questions</h2><p class="eyebrow">Before you write</p></div>
      <div class="faq">${[...aud.faq, CH.FAQ_ALL].map(([q, ans]) => `<details class="faq__item"><summary>${q}</summary><p>${ans}</p></details>`).join('')}</div>
    </section>
    <section class="sec aud__final" aria-labelledby="h-aud-final">
      <h2 id="h-aud-final">${aud.final}</h2>
      ${audienceCtas(aud, 'close')}
    </section>
  </div>`;
}
document.addEventListener('click', (e) => {
  const el = e.target.closest && e.target.closest('[data-wa],[data-aud-email],[data-plan]');
  if (!el) return;
  const r = route();
  // Device-only tally, off unless the owner approves it. It never makes a request and never blocks the link.
  CH.bumpCount(storage, { channel: 'direct', audience: r.name === 'audience' ? r.id : 'general', placement: el.dataset.wa || el.dataset.audEmail || 'plan', destination: el.dataset.wa ? 'whatsapp' : 'email' });
});

/* ---------- 08 · how scoring works, revisions and finalising ---------- */
function methodHTML(a) {
  const m = V.scoringMethod(a);
  return `<section class="method" data-method aria-labelledby="r-method">
    <h2 id="r-method">How scoring works</h2>
    <ul class="method__calc mono small">${m.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    <ul class="small">${m.rules.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    <p class="small"><b>Limits.</b> ${m.limits.map(esc).join(' ')}</p>
    ${a.demo ? '<p class="small"><b>Fictional demo.</b> The arithmetic is real; the inputs are invented.</p>' : ''}
  </section>`;
}
const sigOf = (a) => { const { updatedAt, createdAt, edited, order0, ...rest } = C.sanitizeAudit(JSON.parse(JSON.stringify(a))); return JSON.stringify(rest); };
function revState(a) {
  const revs = store22.revisions(a.id);
  const last = revs[revs.length - 1] || null;
  const rcs = store22.rechecks(a.id);
  const final = Boolean(last && sigOf(last.audit) === sigOf(a) && !rcs.some((r) => r.newRevision > last.revision));
  return { revs, last, final, number: final ? last.revision : revs.length + 1, rechecks: rcs };
}
function revisionHTML(a) {
  const st = revState(a);
  const issues = st.final ? [] : V.finalizeIssues(a);
  return `<section class="revbox no-print" aria-labelledby="h-rev">
    <div class="sec__head"><h2 id="h-rev">Revision</h2><p class="eyebrow" data-rev-state="${st.final ? 'final' : 'draft'}">${st.final ? 'Final' : 'Draft'} · revision ${st.number}</p></div>
    ${st.final
    ? `<p class="small">Revision ${st.number} was finalised ${esc(utc(st.last.finalisedAt))} and is frozen. Any edit or recheck starts draft revision ${st.number + 1}; revision ${st.number} stays as it is.</p>`
    : `${st.last ? `<p class="small">Revision ${st.last.revision} is frozen. This is a new draft: it needs its own check before it can be finalised.</p>` : ''}
      ${issues.length ? `<div class="notice notice--warn" id="rev-issues"><p><b>This draft cannot be finalised yet.</b></p><ul class="small">${issues.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="small"><a href="#/audit/${esc(a.id)}/findings">Edit findings</a></p></div>`
    : `<label class="revbox__ack"><input type="checkbox" class="ck44" id="rev-ack"> <span>I have checked the recipient, the findings and the evidence in this revision.</span></label>
        <div class="btnrow"><button type="button" class="btn btn--ink" data-action="finalise">Finalise revision ${st.number}</button></div>`}`}
    <p class="small" id="rev-status" role="status"></p>
    ${st.revs.length ? `<ul class="small revbox__list" data-rev-list>${st.revs.map((r) => `<li data-rev="${r.revision}">Revision ${r.revision} · finalised ${esc(utc(r.finalisedAt))} · Automated ${r.scores.auto ?? 'no score'} · Guided ${r.scores.guided ?? 'no score'} · ${r.audit.findings.length} finding${r.audit.findings.length === 1 ? '' : 's'}</li>`).join('')}</ul>` : ''}
  </section>`;
}
function finalise(a) {
  const st = revState(a);
  const say = (m) => { const el = $('#rev-status'); if (el) el.textContent = m; announce(m); };
  if (st.final) return;
  if (V.finalizeIssues(a).length) { say('This draft cannot be finalised yet. See the list above.'); return; }
  const ack = $('#rev-ack');
  if (!ack || !ack.checked) { say('Tick the acknowledgement first.'); if (ack) ack.focus(); return; }
  const rev = { ...V.freezeRevision(a, st.number), rechecks: st.rechecks };
  const res = store22.guardedWrite(W.wv, () => store22.addRevision(a.id, rev) && store22.setRev(a.id, st.number));
  if (res.stale) { LOCK.stale = true; syncLock(); return; }
  if (!res.ok) { LOCK.failed = true; syncLock(); say('Not finalised: the revision could not be stored.'); return; }
  W.wv = res.wv;
  delete HIST[a.id];
  touch(a.id);
  render({ focus: false });
  const h = $('#h-rev'); if (h) { h.tabIndex = -1; h.focus(); }
  toast(`Revision ${st.number} finalised and frozen`);
}

/* ---------- 09 · recheck history ---------- */
const RC = { findingId: '', w390: '', w1440: '', date: '', reviewer: '', note: '', reason: '', errors: {} };
const rcWidths = () => ({ 390: RC.w390, 1440: RC.w1440 });
const rcOutcomeText = () => (RC.w390 || RC.w1440 ? `Outcome if recorded now: ${V.RECHECK_OUTCOMES[V.recheckOutcome(rcWidths())]}. Verified needs a pass at both widths.` : 'Outcome: Not rechecked. Record a result for each width.');
function withRechecks(a, r) {
  if (!r || r.kind !== 'finding' || a.demo || a.shared) return r;
  const list = store22.rechecks(a.id).filter((x) => x.findingId === r.id);
  if (!list.length) return store22.revisions(a.id).length ? { ...r, rows: [...r.rows, { label: 'Recheck', value: V.RECHECK_OUTCOMES['not-rechecked'] }] } : r;
  return { ...r, rows: [...r.rows, ...list.map((x) => ({ label: `Recheck ${x.date}`, value: V.recheckText(x) }))] };
}
function recheckHTML(a) {
  const st = revState(a);
  const e = RC.errors;
  const err = (k) => (e[k] ? `<p class="err" id="rc-${k}-e">${esc(e[k])}</p>` : '');
  const inv = (k) => (e[k] ? ` aria-invalid="true" aria-describedby="rc-${k}-e"` : '');
  const wsel = (k, w) => `<div class="field"><label for="rc-${k}">Result at ${w}px</label><select id="rc-${k}" data-rc="${k}"${inv('widths')}>${opt('', 'Not tested', RC[k])}${opt('pass', 'Pass: the issue is gone', RC[k])}${opt('fail', 'Fail: the issue is still there', RC[k])}</select></div>`;
  return `<section class="recheck" aria-labelledby="h-rc">
    <h3 class="fed__h" id="h-rc">Recheck history</h3>
    <p class="small">A recheck is a new dated record against a finding in a finalised revision. The original finding, its evidence and the scores are never rewritten. “Verified” confirms only this test; it says nothing about enquiries or sales.</p>
    ${!st.revs.length ? `<p class="tier__empty" data-rc-gate>Nothing to recheck yet. Finalise revision 1 on the <a href="#/audit/${esc(a.id)}/report">Report tab</a> first.</p>` : `
    <div class="recheck__form no-print" id="rcform">
      <div class="fed__grid">
        <div class="field"><label for="rc-findingId">Finding rechecked</label><select id="rc-findingId" data-rc="findingId"${inv('findingId')}>${opt('', 'Choose a finding', RC.findingId)}${a.findings.map((f) => opt(f.id, f.title || 'Untitled finding', RC.findingId)).join('')}</select>${err('findingId')}</div>
        <div class="field"><label for="rc-date">Date of recheck</label><input type="date" id="rc-date" data-rc="date" value="${esc(RC.date || C.today())}"${inv('date')}>${err('date')}</div>
      </div>
      <div class="fed__grid">${wsel('w390', 390)}${wsel('w1440', 1440)}</div>
      ${err('widths')}
      <p class="small" id="rc-outcome" role="status">${rcOutcomeText()}</p>
      <div class="field"><label for="rc-note">What was observed <span class="opt">(10 to 360 characters)</span></label><textarea id="rc-note" data-rc="note" rows="2" maxlength="360"${inv('note')}>${esc(RC.note)}</textarea>${err('note')}</div>
      <div class="fed__grid">
        <div class="field"><label for="rc-reason">Reason, if it could not be verified at both widths</label><input type="text" id="rc-reason" data-rc="reason" maxlength="200" value="${esc(RC.reason)}"${inv('reason')}>${err('reason')}</div>
        <div class="field"><label for="rc-reviewer">Reviewer <span class="opt">(optional)</span></label><input type="text" id="rc-reviewer" data-rc="reviewer" maxlength="80" value="${esc(RC.reviewer)}" autocomplete="off"></div>
      </div>
      <button type="button" class="btn btn--ink" data-action="rc-add">Record recheck</button>
      <p class="small" id="rc-status" role="status"></p>
    </div>`}
    ${st.rechecks.length ? `<ol class="recheck__list" data-rc-list>${st.rechecks.map((r) => `<li data-rc-item="${esc(r.id)}" data-outcome="${r.outcome}"><b>${V.RECHECK_OUTCOMES[r.outcome]}</b> · ${esc(r.findingTitle || 'Untitled finding')}<br><span class="small">${esc(V.recheckText(r))}</span></li>`).join('')}</ol>` : (st.revs.length ? '<p class="small" data-rc-none>Not rechecked.</p>' : '')}
  </section>`;
}
function refreshRecheck(a, focusSel) {
  const el = $('#recheck');
  if (!el || !a || a.demo) return;
  el.innerHTML = recheckHTML(a);
  if (focusSel) { const f = $(focusSel); if (f) f.focus(); }
}
function recheckAdd(a) {
  const st = revState(a);
  if (a.demo || !st.revs.length) return;
  const input = { findingId: RC.findingId, widths: rcWidths(), date: RC.date || C.today(), reviewer: RC.reviewer, note: RC.note, reason: RC.reason };
  RC.errors = V.validateRecheck(input, a);
  const bad = Object.keys(RC.errors)[0];
  if (bad) { refreshRecheck(a, `#rc-${bad === 'widths' ? 'w390' : bad}`); const s = $('#rc-status'); if (s) s.textContent = 'Not recorded. Fix the marked fields.'; return; }
  const rc = V.makeRecheck(input, a, { sourceRevision: st.last.revision, newRevision: st.last.revision + 1 });
  const res = store22.guardedWrite(W.wv, () => store22.addRecheck(a.id, rc));
  if (res.stale) { LOCK.stale = true; syncLock(); return; }
  if (!res.ok) { LOCK.failed = true; syncLock(); return; }
  W.wv = res.wv;
  touch(a.id);
  Object.assign(RC, { findingId: '', w390: '', w1440: '', note: '', reason: '', errors: {} });
  refreshRecheck(a, '#rc-findingId');
  const s = $('#rc-status'); if (s) s.textContent = `Recorded: ${V.RECHECK_OUTCOMES[rc.outcome]}. Draft revision ${rc.newRevision} now carries this recheck.`;
  toast(`Recheck recorded: ${V.RECHECK_OUTCOMES[rc.outcome]}`);
}

/* ---------- events ---------- */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  const a = currentAudit();
  if (locked() && MUTATING.has(action)) { e.preventDefault(); lockedNotice(); return; }
  switch (action) {
    case 'skip': e.preventDefault(); $('#main').focus(); break;
    case 'palette': openPalette(); break;
    case 'palette-close': pal.close(); break;
    case 'drawer-close': drawer.close(); break;
    case 'receipt': openReceipt(el.dataset.kind, el.dataset.id, el); break;
    case 'clear-data': clearData(); break;
    case 'print': if (a) printReport(a); break;
    case 'card-png': if (a) downloadCard(a); break;
    case 'card-png2x': if (a) downloadCard(a, { scale: 2 }); break;
    case 'share': if (a) shareVerdict(a); break;
    case 'copy-summary': if (a) copySummary(a); break;
    case 'share-link': if (a) copyShareLink(a); break;
    case 'export-json': if (a) exportAudit(a); break;
    case 'shared-save': saveShared(); break;
    case 'd-go': if (a && !a.shared) runDns(a); break;
    case 'd-remove': if (a && !a.shared) removeDnsResults(a); break;
    case 'reg-edit': { e.preventDefault(); const t = $(`#ff-${CSS.escape(el.dataset.id)}-title`); if (t) { t.scrollIntoView({ block: 'center' }); t.focus({ preventScroll: true }); } break; }
    case 'goto-fix': gotoFix(el.dataset.id); break;
    case 'card-copy': if (a) copyVerdict(a); break;
    case 'scope-clear': SC.ids = new Set(); refreshScope(a, true); break;
    case 'see-samples': S.scrollTo = 'h-demos'; go('#/'); break;
    case 'copy-email': copyText(C.CTA_EMAIL).then((ok) => audStatus(ok ? `Copied ${C.CTA_EMAIL}.` : `Copy was blocked. The address is ${C.CTA_EMAIL}.`)); break;
    case 'copy-wa-msg': copyText(el.dataset.msg).then((ok) => { CH.bumpCount(storage, { kind: 'copy_message', channel: 'direct', audience: route().id, placement: 'fallback', destination: 'whatsapp' }); audStatus(ok ? 'Message copied.' : 'Select and copy this message.'); }); break;
    case 'copy-wa-num': copyText(CH.cleanNumber(CH.CONFIG.whatsappNumber)).then((ok) => audStatus(ok ? 'Number copied.' : 'Copy was blocked. Select the number above.')); break;
    case 'undo': case 'redo': histStep(action); break;
    case 'order-reset': orderReset(); break;
    case 'finalise': if (a) finalise(a); break;
    case 'rc-add': if (a) recheckAdd(a); break;
    case 'save-retry': if (persist()) toast('Saved. Your changes are stored in this browser.'); break;
    case 'reload-tab': location.reload(); break;
    case 'journal-restore': journalRestore(); break;
    case 'journal-discard': if (sameJournal(LOCK.journal)) store22.journal.clear(); LOCK.journal = null; syncLock(); toast('Recovered edit discarded'); break;
    case 'edit-details': e.preventDefault(); if (a) startEdit(a); break;
    case 'delete-audit':
      if (a) confirmDialog({ title: `Delete “${a.name}”?`, body: 'This removes the audit from this browser. This cannot be undone.', ok: 'Delete audit' }).then((yes) => {
        if (!yes) return;
        S.audits = S.audits.filter((x) => x.id !== a.id);
        if (persist()) store22.forget(a.id);
        go('#/');
        toast('Audit deleted');
      });
      break;
    case 'restore-demo':
      if (a && a.demo) {
        const orig = DEMOS.find((d) => d.id === a.id);
        S.audits = S.audits.map((x) => (x.id === a.id ? C.sanitizeAudit({ ...orig, demo: true, edited: false }) : x));
        SC.ids = new Set(); hist(a.id).clear();
        persist();
        render();
        toast('Demo restored');
      }
      break;
    case 'wiz-back': wizGoto(draft().step - 1); break;
    case 'wiz-goto': wizGoto(Number(el.dataset.step)); break;
    case 'wiz-discard':
      confirmDialog({ title: draft().editingId ? 'Cancel editing?' : 'Start over?', body: draft().editingId ? 'Your unsaved changes to these details will be dropped. The audit itself is kept.' : 'This clears everything entered in this unfinished audit.', ok: draft().editingId ? 'Cancel editing' : 'Start over' }).then((yes) => {
        if (!yes) return;
        const back = draft().editingId;
        S.draft = null;
        S.errors = {};
        S.warnings = [];
        store.clearDraft();
        if (back && find(back)) go(`#/audit/${back}`);
        else render();
      });
      break;
    case 'focus-field': {
      e.preventDefault();
      const t = document.getElementById(el.dataset.target);
      if (t) t.focus();
      break;
    }
    case 'm-cancel': mCancel(); break;
    case 'm-retry': measure({ fresh: true }); break;
    case 'm-fresh': measure({ fresh: true }); break;
    case 'm-use-cached': mUseCached(); break;
    case 'm-fallback': mFallback(); break;
    case 'm-key-save': mKeySave(); break;
    case 'm-key-clear': mKeyClear(); break;
    case 'm-key-open': mKeyOpen(); break;
    case 'm-key-show': mKeyShow(el); break;
    case 'm-import-open': { const f = $('#m-file'); if (f) { f.focus(); f.click(); } break; }
    case 'm-remove': if (a) removeMeasurement(a); break;
    case 'ck-clear': if (a) clearChecks(a); break;
    case 'f-add': case 'f-up': case 'f-down': case 'f-del': findingAction(action, el); break;
    default:
  }
});

function onEdit(e) {
  const t = e.target;
  if (t.dataset.scope) { if (e.type === 'change') scopeToggle(t); return; }
  if (t.dataset.rc) { RC[t.dataset.rc] = t.value; const o = $('#rc-outcome'); if (o) o.textContent = rcOutcomeText(); return; }
  if (t.id === 'rev-ack') return;
  if (locked() && (t.dataset.ff || t.dataset.regStatus || t.dataset.cknote || t.dataset.draft || (t.name && t.name.startsWith('ck-')))) { lockedNotice(); return; }
  if (t.id === 'm-url') { M.url = t.value; return; }
  if (t.name === 'm-strategy') { if (t.checked) M.strategy = t.value; return; }
  if (t.id === 'm-file') { if (e.type === 'change' && t.files && t.files[0]) { const f = t.files[0]; t.value = ''; mImport(f); } return; }
  if (t.id === 'm-key') { if (M.keyErr) { M.keyErr = ''; t.removeAttribute('aria-invalid'); const st = $('#m-key-status'); st.textContent = ''; st.classList.remove('err'); } return; }
  if (t.name && t.name.startsWith('ck-')) { if (e.type === 'change' && t.checked) onCheck(t); return; }
  if (t.dataset.reg) { if (e.type === 'change') { REG[t.dataset.reg] = t.value; refreshRegister(currentAudit(), `#reg-${t.dataset.reg}`); } return; }
  if (t.dataset.regStatus) {
    if (e.type !== 'change') return;
    const ctx = fctx();
    const f = ctx && ctx.get().find((x) => x.id === t.dataset.regStatus);
    if (!f) return;
    if (ctx.audit && f.status !== t.value) { hist(ctx.audit.id).record({ findings: ctx.get() }); HK = null; refreshHist(ctx.audit); }
    f.status = t.value;
    ctx.save();
    const inEd = $(`#ff-${CSS.escape(f.id)}-status`);
    if (inEd) inEd.value = f.status;
    refreshRegister(ctx.audit, `#reg-st-${CSS.escape(f.id)}`);
    announce(`Status set to ${C.statusById(f.status).label}.`);
    return;
  }
  if (t.dataset.cknote) {
    const a = currentAudit();
    if (!a || a.shared) return;
    const next = C.setCheckNote(a, t.dataset.cknote, t.value);
    if (HK !== `check:${t.dataset.cknote}`) {
      histChanges(a, next);
      HK = `check:${t.dataset.cknote}`;
      refreshHist(a);
    }
    next.edited = true;
    S.audits = S.audits.map((x) => (x.id === a.id ? next : x));
    persist();
    return;
  }
  if (t.dataset.draft) {
    const d = draft();
    d.fields[t.dataset.draft] = t.value;
    saveDraft();
    clearFieldError(t, t.dataset.draft);
    return;
  }
  if (t.dataset.ff) {
    const ctx = fctx();
    if (!ctx) return;
    const li = t.closest('[data-fid]');
    const f = ctx.get().find((x) => x.id === li.dataset.fid);
    if (!f) return;
    const k = t.dataset.ff;
    if (ctx.audit && HK !== `${f.id}:${k}`) { hist(ctx.audit.id).record({ findings: ctx.get() }); HK = `${f.id}:${k}`; refreshHist(ctx.audit); }
    f[k] = k === 'impact' || k === 'effort' ? Number(t.value) : t.value;
    ctx.save();
    clearFieldError(t, `finding:${f.id}:${k}`);
    refreshLive(ctx);
    if (ctx.audit && (e.type === 'change' || k === 'owner' || k === 'title')) refreshRegister(ctx.audit);
  }
}
function clearFieldError(input, key) {
  if (!S.errors[key]) return;
  delete S.errors[key];
  input.removeAttribute('aria-invalid');
  const msg = document.getElementById(`${input.id}-e`);
  if (msg) msg.remove();
}
document.addEventListener('toggle', (e) => { if (e.target.id === 'm-keybox') M.keyOpen = e.target.open; }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'm-key') { e.preventDefault(); mKeySave(); } });
// Drag and drop a Lighthouse JSON file onto the import area.
const dropZone = (e) => (e.target && e.target.closest ? e.target.closest('#m-drop') : null);
document.addEventListener('dragover', (e) => { const z = dropZone(e); if (!z) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; z.classList.add('is-over'); });
document.addEventListener('dragleave', (e) => { const z = dropZone(e); if (z && !z.contains(e.relatedTarget)) z.classList.remove('is-over'); });
document.addEventListener('drop', (e) => {
  const z = dropZone(e);
  if (!z) return;
  e.preventDefault();
  z.classList.remove('is-over');
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) mImport(f);
  else mFail(C.mapPsiError({ kind: 'bad-file', detail: 'Nothing readable was dropped. Drop one JSON file.' }));
});
document.addEventListener('input', onEdit);
document.addEventListener('change', onEdit);
document.addEventListener('submit', (e) => {
  if (e.target.id === 'wiz') { e.preventDefault(); wizNext(); }
  if (e.target.id === 'mform' || e.target.id === 'ckform') { e.preventDefault(); if (e.target.id === 'mform') { const r = $('input[name="m-strategy"]:checked'); if (r) M.strategy = r.value; measure(); } }
});
document.addEventListener('keydown', (e) => {
  // Inside a text control the browser's own undo wins.
  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'z' && !e.target.closest('input, textarea, select, [contenteditable]') && $('#histbar') && !document.querySelector('dialog[open]')) {
    e.preventDefault();
    if (locked()) lockedNotice(); else histStep(e.shiftKey ? 'redo' : 'undo');
    return;
  }
  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (pal.open) pal.close();
    else openPalette();
  }
});
window.addEventListener('hashchange', () => {
  cancelOutputs();
  const traversal = SCROLL.has(history.state?.auditloopScroll);
  scrollEntry = readScrollEntry();
  HK = null;
  { const rr = route(); Object.keys(HIST).forEach((k) => { if (rr.name !== 'audit' || rr.id !== k) delete HIST[k]; }); }
  {
    // Back / Forward to the home or a sector page returns to where the visitor was.
    const r = route(); const y = SCROLL.get(scrollEntry);
    if (traversal && (r.name === 'audience' || r.name === 'home') && y != null) S.restoreY = y;
  }
  if (M.ctl) { M.reason = 'left'; const c = M.ctl; mStop(); c.abort(); }
  if (M.status !== 'error' || M.auditId !== (mScope() ? mScope().id : null)) { M.status = 'idle'; M.error = null; }
  if (drawer.open) { drawerOpener = null; drawer.close(); }
  S.errors = {};
  S.warnings = [];
  render();
});
window.addEventListener('beforeprint', () => {
  $$('.reveal').forEach((el) => el.classList.add('is-in'));
  $$('.dial--anim').forEach((el) => el.classList.add('is-on'));
});
window.addEventListener('pagehide', () => { if (S.draft) store.saveDraft(S.draft); });

/* ---------- boot ---------- */
if (motionOK()) root.classList.add('js-motion');
if (/Mac|iPhone|iPad/.test(navigator.platform || '')) $$('.kbtn kbd').forEach((k) => { k.textContent = '⌘K'; });
else $$('.kbtn kbd').forEach((k) => { k.textContent = 'Ctrl K'; });
{
  const j = LOCK.unknown ? null : store22.journal.read();
  if (j) {
    const ja = find(j.reportId);
    const norm = (l) => JSON.stringify(l.map(C.sanitizeFinding));
    if (ja && !ja.demo && norm(ja.findings) !== norm(j.findings)) LOCK.journal = j;
    else store22.journal.clear();
  }
}
window.__auditloopReady = true;
render();
