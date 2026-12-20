// Whole-site click-test. Real mouse clicks (DevTools Input events) on every interactive element of
// every screen/state, plus scripted flows. Logs each element clicked and what it did.
// Run: node tests/clicktest.mjs      (WIDTHS=1920,390,320 by default; 320 covers key screens only)
// Writes tests/clicktest-log-<width>.txt and tests/clicktest-results-<width>.json
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
import { startServer } from './serve.mjs';

const OUT = fileURLToPath(new URL('./', import.meta.url));
const WIDTHS = process.env.WIDTHS ? process.env.WIDTHS.split(',').map(Number) : [1920, 390, 320];
const HEIGHT = { 1920: 1080, 390: 844, 320: 640 };
const MAIL = 'mailto:work@anuragtyagi.tech';
const DEMO_IDS = ['demo-fernbrook', 'demo-tallyhand'];

// Runs before the app on every load: stubs print, records mailto/download clicks without leaving the page,
// counts DOM mutations, and restores a storage snapshot handed over through sessionStorage.
const INJECT = `(() => {
  try {
    const snap = sessionStorage.getItem('__ct_restore');
    if (snap !== null) {
      Object.keys(localStorage).filter((k) => k.startsWith('auditloop_')).forEach((k) => localStorage.removeItem(k));
      Object.entries(JSON.parse(snap)).forEach(([k, v]) => localStorage.setItem(k, v));
      sessionStorage.removeItem('__ct_restore');
    }
  } catch (e) {}
  const ct = { print: 0, mailto: [], dl: [], mut: 0, png: null, ext: [], file: 0 };
  window.__ct = ct;
  window.print = () => { ct.print += 1; };
  document.addEventListener('click', (e) => {
    if (e.target && e.target.matches && e.target.matches('input[type=file]')) { e.preventDefault(); ct.file += 1; return; }
    const a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    if (a.hasAttribute('data-ext')) { e.preventDefault(); ct.ext.push(a.href); return; }
    const h = a.getAttribute('href') || '';
    if (h.startsWith('mailto:')) { e.preventDefault(); ct.mailto.push(h); }
    else if (a.hasAttribute('download')) { e.preventDefault(); ct.dl.push(a.getAttribute('download')); }
  }, true);
  const tb = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (cb, t) { ct.png = { w: this.width, h: this.height }; return tb.call(this, cb, t); };
  document.addEventListener('DOMContentLoaded', () => new MutationObserver((m) => { ct.mut += m.length; }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true }));
  ct.dump = () => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('auditloop_')).sort().map((k) => [k, localStorage.getItem(k)]));
  ct.vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('details:not([open]) > :not(summary)');
  ct.scope = () => document.querySelector('dialog[open]') || document;
  ct.SEL = 'a[href], button, input, select, textarea, summary, [role="option"]:not([aria-disabled="true"])';
  ct.list = () => [...ct.scope().querySelectorAll(ct.SEL)].filter(ct.vis);
  ct.describe = (el) => {
    const t = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || '').replace(/\\s+/g, ' ').trim().slice(0, 48);
    const lab = el.id && document.querySelector('label[for="' + el.id + '"]');
    const bits = [el.tagName.toLowerCase()];
    if (el.dataset.action) bits.push('[' + el.dataset.action + ']');
    if (el.dataset.ff) bits.push('[' + el.dataset.ff + ']');
    if (el.id) bits.push('#' + el.id);
    return bits.join('') + ' "' + (t || (lab ? lab.textContent.trim().slice(0, 48) : '')) + '"';
  };
  ct.arm = (i) => {
    const el = ct.list()[i];
    if (!el) return null;
    // A toast from the previous click fades by itself after a few seconds; do not let it sit over the next target.
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    // The skip link is off-screen until it has keyboard focus, so reach it the way a user does.
    if (el.matches('.skip')) { window.scrollTo(0, 0); el.focus({ preventScroll: true }); el.style.transition = 'none'; }
    const r = el.getBoundingClientRect();
    const x = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1);
    const y = Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1);
    const hit = document.elementFromPoint(x, y);
    const d = document.querySelector('dialog[open]');
    ct.before = { hash: location.hash, active: el.matches('.skip') ? null : document.activeElement, dialog: d ? d.id : '', scroll: scrollY, print: ct.print, mail: ct.mailto.length, dl: ct.dl.length, store: JSON.stringify(ct.dump()), el, ext: ct.ext.length, file: ct.file };
    ct.mut = 0;
    return {
      desc: ct.describe(el), x, y, w: Math.round(r.width), h: Math.round(r.height),
      disabled: !!el.disabled, href: el.getAttribute('href') || '', tag: el.tagName,
      covered: hit && (el.contains(hit) || hit.contains(el)) ? '' : (hit ? hit.tagName.toLowerCase() + '.' + String(hit.className).split(' ')[0] : 'nothing'),
    };
  };
  ct.result = () => {
    const b = ct.before;
    const d = document.querySelector('dialog[open]');
    const out = [];
    if (ct.mailto.length > b.mail) out.push(ct.mailto[ct.mailto.length - 1]);
    if (ct.dl.length > b.dl) out.push('download ' + ct.dl[ct.dl.length - 1] + (ct.png ? ' (' + ct.png.w + 'x' + ct.png.h + ')' : ''));
    if (ct.print > b.print) out.push('print dialog requested');
    if (ct.ext.length > (b.ext || 0)) out.push('external link ' + ct.ext[ct.ext.length - 1].slice(0, 60) + ' (href asserted, not opened)');
    if (ct.file > (b.file || 0)) out.push('file chooser requested');
    if (location.hash !== b.hash) out.push('navigates to ' + (location.hash || '#/'));
    if ((d ? d.id : '') !== b.dialog) out.push(d ? 'opens dialog #' + d.id : 'closes dialog #' + b.dialog);
    if (JSON.stringify(ct.dump()) !== b.store) out.push('saved data changes');
    if (document.activeElement !== b.active) out.push('focus moves to ' + ct.describe(document.activeElement).slice(0, 40));
    else if (document.activeElement === b.el && !['A', 'BUTTON'].includes(b.el.tagName)) out.push('keeps focus (field ready for input)');
    if (!out.length && ct.mut > 0) out.push('page updates (' + ct.mut + ' DOM changes)');
    if (!out.length && scrollY !== b.scroll) out.push('scrolls');
    return { out, stateChanged: JSON.stringify(ct.dump()) !== b.store, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  };
  ct.focusRing = () => { const el = document.activeElement; if (!el || el === document.body) return null; const cs = getComputedStyle(el); return { d: ct.describe(el), ok: (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2) || cs.boxShadow !== 'none', inDialog: !document.querySelector('dialog[open]') || document.querySelector('dialog[open]').contains(el) }; };
  ct.set = (sel, v, root) => { const el = (root || document).querySelector(sel); if (!el) return false; el.focus(); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; };
})();`;

const Q429 = (await import('node:fs')).readFileSync(new URL('./fixtures/psi-429-recorded.json', import.meta.url), 'utf8');
const { server, port } = await startServer();
const URL0 = `http://127.0.0.1:${port}/`;
const browser = await launch();
let exitCode = 0;

for (const width of WIDTHS) {
  const full = width !== 320;
  const log = [];
  const fails = [];
  const counts = { clicked: 0, dead: 0, covered: 0, disabledSkipped: 0, flowChecks: 0, flowPassed: 0, tabStops: 0, focusRingMissing: 0, overflow: 0 };
  const byState = {};
  const say = (line) => { log.push(line); if (process.env.VERBOSE) console.log(line); };
  const fail = (msg) => { fails.push(msg); console.log(`  FAIL [${width}] ${msg}`); };
  const check = (name, ok, detail = '') => {
    counts.flowChecks += 1;
    if (ok) counts.flowPassed += 1; else fail(`${name}${detail !== '' ? ` -> ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
    say(`${ok ? 'PASS' : 'FAIL'}  flow   | ${name}`);
  };

  const page = await browser.newPage({ width, height: HEIGHT[width], reducedMotion: true });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: INJECT });
  // v3: PageSpeed Insights is never contacted. Every request to it is answered with the recorded HTTP 429 body.
  const psiMock = [];
  await page.send('Fetch.enable', { patterns: [{ urlPattern: 'https://www.googleapis.com/*' }, { urlPattern: 'https://dns.google/*' }] });
  page.on((msg) => {
    if (msg.method !== 'Fetch.requestPaused') return;
    psiMock.push(msg.params.request.url);
    if (msg.params.request.url.startsWith('https://dns.google/')) { page.send('Fetch.fulfillRequest', { requestId: msg.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify({ Status: 0 })).toString('base64') }).catch(() => {}); return; }
    page.send('Fetch.fulfillRequest', { requestId: msg.params.requestId, responseCode: 429, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Content-Type', value: 'application/json' }], body: Buffer.from(Q429).toString('base64') }).catch(() => {});
  });
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  const ev = (e) => page.eval(e);
  const mouse = async (x, y) => {
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };
  const reload = async () => {
    await ev('window.__auditloopReady = false');
    await page.send('Page.reload');
    await page.waitFor('window.__auditloopReady === true && !!window.__ct');
    await page.sleep(60);
  };
  const restore = async (snap, hash) => {
    await ev(`sessionStorage.setItem('__ct_restore', ${JSON.stringify(JSON.stringify(snap))}); location.hash = ${JSON.stringify(hash)}; true`);
    await reload();
  };
  // Click the first visible element matching a selector with a real mouse click.
  const clickSel = async (sel, root = 'document') => {
    const p = await ev(`(() => { const el = [...${root}.querySelectorAll(${JSON.stringify(sel)})].find(__ct.vis); if (!el) return null; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!p) { fail(`flow click: nothing matches ${sel}`); return false; }
    await mouse(p.x, p.y);
    await page.sleep(140);
    return true;
  };

  console.log(`\n== click-test ${width}px ==`);
  await page.goto(URL0);

  /* ---------- A. scripted flows ---------- */
  const snaps = {};
  // guided inputs: invalid, then valid
  await clickSel('#app a[href="#/new"]');
  await page.waitFor("!!document.querySelector('#wiz')");
  check('wizard: Start a client audit opens step 1', await ev("location.hash === '#/new' && !!document.querySelector('#f-name')"));
  snaps.step0 = await ev('__ct.dump()');
  await clickSel('#wiz-next');
  check('wizard invalid: empty step 1 is blocked with an error summary', await ev("!!document.querySelector('#errsum') && document.querySelectorAll('#errsum li').length === 2 && !!document.querySelector('#f-name')"));
  await clickSel('#errsum a, #errsum button');
  check('wizard invalid: clicking an error focuses its field', await ev("['f-name', 'f-url'].includes(document.activeElement.id)"), await ev('document.activeElement.id'));
  await ev("__ct.set('#f-name', 'Harbour Lane Dental'); __ct.set('#f-url', 'not a url')");
  await clickSel('#wiz-next');
  check('wizard invalid: bad URL rejected, typed values kept', await ev("!!document.querySelector('#f-url-e') && document.querySelector('#f-name').value === 'Harbour Lane Dental' && document.querySelector('#f-url').value === 'not a url'"));
  await ev("__ct.set('#f-url', 'harbourlane-dental.co.uk')");
  await clickSel('#wiz-next');
  await page.waitFor("!!document.querySelector('#f-visitors')");
  check('wizard valid: step 1 accepted, step 2 shown', true);
  await ev("__ct.set('#f-visitors', 'lots')");
  await clickSel('#wiz-next');
  check('wizard invalid: non-numeric visitors rejected and kept', await ev("!!document.querySelector('#f-visitors-e') && document.querySelector('#f-visitors').value === 'lots'"));
  await ev("__ct.set('#f-visitors', '4,800'); __ct.set('#f-convRate', '1.5%'); __ct.set('#f-aov', '$140')");
  snaps.step1 = await ev('__ct.dump()');
  await clickSel('#wiz-next');
  await page.waitFor("!!document.querySelector('#f-m_performance')");
  await ev("__ct.set('#f-m_performance', '140')");
  await clickSel('#wiz-next');
  check('wizard invalid: measured score above 100 rejected', await ev("!!document.querySelector('#f-m_performance-e')"));
  await ev("__ct.set('#f-m_performance', '58')");
  await clickSel('#wiz-next');
  check('wizard invalid: measured score without a named source rejected', await ev("!!document.querySelector('#f-ms_performance-e')"));
  await ev("__ct.set('#f-ms_performance', 'Lab test run by me, 14 Dec')");
  snaps.step2 = await ev('__ct.dump()');
  await clickSel('#wiz-next');
  await page.waitFor("!!document.querySelector('[data-action=\"f-add\"]')");
  await clickSel('[data-action="f-add"]');
  await ev("(() => { const li = document.querySelectorAll('.fed__item')[0]; __ct.set('[data-ff=title]', 'Booking form asks for 14 fields', li); __ct.set('[data-ff=detail]', 'Cut it to name, phone and preferred time.', li); __ct.set('[data-ff=severity]', 'critical', li); __ct.set('[data-ff=impact]', '5', li); __ct.set('[data-ff=effort]', '2', li); })()");
  await clickSel('[data-action="f-add"]');
  await ev("(() => { const li = document.querySelectorAll('.fed__item')[1]; __ct.set('[data-ff=title]', 'No prices shown for common treatments', li); __ct.set('[data-ff=category]', 'trust', li); __ct.set('[data-ff=impact]', '3', li); __ct.set('[data-ff=effort]', '4', li); })()");
  await clickSel('[data-action="f-add"]');
  await ev("(() => { const li = document.querySelectorAll('.fed__item')[2]; __ct.set('[data-ff=title]', 'Footer links are low contrast', li); __ct.set('[data-ff=category]', 'accessibility', li); __ct.set('[data-ff=severity]', 'low', li); __ct.set('[data-ff=impact]', '1', li); __ct.set('[data-ff=effort]', '1', li); })()");
  await page.sleep(150);
  check('wizard: three findings entered', (await ev("document.querySelectorAll('.fed__item').length")) === 3);
  snaps.step3 = await ev('__ct.dump()');
  await reload();
  check('reload mid-flow: draft and step restored', await ev("document.querySelectorAll('.fed__item').length === 3 && document.querySelector('[data-ff=title]').value === 'Booking form asks for 14 fields'"));
  await clickSel('[data-action="wiz-back"]');
  check('wizard: Back returns to measured scores with values kept', await ev("document.querySelector('#f-m_performance')?.value === '58'"));
  await clickSel('#wiz-next');
  await page.waitFor("!!document.querySelector('[data-action=\"f-add\"]')");
  await clickSel('#wiz-next');
  await page.waitFor("/Review/.test(document.querySelector('.panel > h2')?.textContent || '')");
  snaps.step4 = await ev('__ct.dump()');
  check('wizard: review shows the verdict sentence before create', await ev("/Harbour Lane Dental/.test(document.querySelector('.panel .vfirst__sentence')?.textContent || '')"));
  await clickSel('#wiz-next');
  await page.waitFor("location.hash.startsWith('#/audit/') && !!document.querySelector('#verdict-sentence')");
  const clientHash = await ev('location.hash');
  snaps.client = await ev('__ct.dump()');
  check('real client: audit created and opened', clientHash.startsWith('#/audit/'));
  check('real client: labelled Client audit, no demo stamp, Measured + Assessed tags shown', await ev("/Client audit/i.test(document.querySelector('.ahead').textContent) && !document.querySelector('#app .stamp') && !!document.querySelector('#app .tag--measured') && !!document.querySelector('#app .tag--assessed')"));
  check('real client: verdict sentence precedes every score', await ev("!!(document.querySelector('#verdict-sentence').compareDocumentPosition(document.querySelector('.dial')) & 4)"));
  check('real client: four tiers in order', await ev("[...document.querySelectorAll('#app .tier__name')].map((n) => n.textContent).join('|') === 'Do first|Plan next|Tidy|Monitor'"));
  check('real client: CTA after the fix list with next-step copy', await ev("(() => { const n = document.querySelector('[data-next=next-fixes]'); return !!n && /What happens next/i.test(n.textContent) && !!(document.querySelector('#h-fixes').compareDocumentPosition(n) & 4) && n.querySelector('a[data-cta]').getAttribute('href').startsWith('mailto:work@anuragtyagi.tech?subject='); })()"));

  // mailto: prefilled with the verdict (assert the href, never send)
  const mail = await ev("(() => { const h = document.querySelector('[data-next=next-fixes] a[data-cta]').getAttribute('href'); const q = new URLSearchParams(h.split('?')[1]); return { to: h.split('?')[0], subject: q.get('subject'), body: q.get('body'), sentence: document.querySelector('#verdict-sentence').textContent.trim() }; })()");
  check('mailto: addressed to work@anuragtyagi.tech with subject naming the audit', mail.to === MAIL && /Harbour Lane Dental/.test(mail.subject), mail.subject);
  check('mailto: body carries the verdict sentence', mail.body.includes(mail.sentence), mail.body);
  check('mailto: every CTA link on the page uses the prefilled address', await ev("[...document.querySelectorAll('a[data-cta]')].every((a) => a.getAttribute('href').startsWith('mailto:work@anuragtyagi.tech?subject='))"));
  if (width < 720) {
    const before = await ev('__ct.mailto.length');
    await clickSel('#mcta a');
    check('sticky mobile CTA: tap fires the prefilled mailto', (await ev('__ct.mailto.length')) === before + 1 && (await ev("__ct.mailto.at(-1)")).startsWith(`${MAIL}?subject=`));
    check('sticky mobile CTA: fixed to the bottom edge, at least 44px tall', await ev("(() => { const b = document.querySelector('#mcta'); const r = b.getBoundingClientRect(); const a = b.querySelector('a').getBoundingClientRect(); return getComputedStyle(b).position === 'fixed' && Math.round(r.bottom) === innerHeight && a.height >= 44; })()"));
  }

  // receipts drawer: open, trap, Esc, focus restore, Close button
  await ev('window.scrollTo(0, 0)');
  await clickSel('#app [data-action="receipt"]');
  check('receipt drawer: opens as a modal dialog with evidence, source, method', await ev("(() => { const d = document.querySelector('#drawer'); return d.open && d.matches(':modal') && d.getAttribute('aria-modal') === 'true' && /Evidence/i.test(d.textContent) && /Source/i.test(d.textContent) && /Method/i.test(d.textContent); })()"));
  const pos = await ev("(() => { const r = document.querySelector('#drawer').getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: innerWidth, h: innerHeight }; })()");
  check(width >= 720 ? 'receipt drawer: right slide-over on desktop' : 'receipt drawer: bottom sheet on mobile', width >= 720 ? (pos.r === pos.w && pos.l > pos.w / 2 && pos.t === 0 && pos.b === pos.h) : (pos.l === 0 && pos.r === pos.w && pos.b === pos.h && pos.t > 0), pos);
  let trapped = true;
  for (let i = 0; i < 8; i += 1) { await page.key('Tab'); trapped = trapped && await ev("document.querySelector('#drawer').contains(document.activeElement)"); }
  for (let i = 0; i < 5; i += 1) { await page.key('Tab', { shift: true }); trapped = trapped && await ev("document.querySelector('#drawer').contains(document.activeElement)"); }
  check('receipt drawer: focus trapped for 8 Tab and 5 Shift+Tab presses', trapped);
  await page.key('Escape'); await page.sleep(120);
  check('receipt drawer: Esc closes and returns focus to the Receipt button', await ev("!document.querySelector('#drawer').open && document.activeElement.dataset.action === 'receipt'"));
  await clickSel('#app .fix [data-action="receipt"]');
  check('receipt drawer: a finding receipt opens', await ev("document.querySelector('#drawer').open"));
  await clickSel('[data-action="drawer-close"]', "document.querySelector('#drawer')");
  check('receipt drawer: Close button closes and restores focus', await ev("!document.querySelector('#drawer').open && document.activeElement.dataset.action === 'receipt'"));

  // findings: edit / add / reorder / delete with live recompute
  await clickSel('.tabs a[href$="/findings"]');
  await page.waitFor("!!document.querySelector('.fed__item')");
  const score0 = await ev("document.querySelector('#live-guided').dataset.score");
  await ev("__ct.set('[data-ff=severity]', 'low', document.querySelectorAll('.fed__item')[0])"); await page.sleep(150);
  const score1 = await ev("document.querySelector('#live-guided').dataset.score");
  check('findings: changing severity recomputes the live score', score0 !== score1, `${score0} -> ${score1}`);
  await ev("__ct.set('[data-ff=severity]', 'critical', document.querySelectorAll('.fed__item')[0])"); await page.sleep(100);
  await ev("__ct.set('[data-ff=title]', 'Booking form asks for 14 fields (edited)', document.querySelectorAll('.fed__item')[0])"); await page.sleep(150);
  check('findings: editing the title updates the first fix live', await ev("/\\(edited\\)/.test(document.querySelector('#live-top').textContent)"));
  await clickSel('[data-action="f-add"]');
  check('findings: Add a finding appends a row and focuses its title', await ev("document.querySelectorAll('.fed__item').length === 4 && document.activeElement.dataset.ff === 'title'"));
  await ev("__ct.set('[data-ff=title]', 'Temporary finding', document.querySelectorAll('.fed__item')[3])"); await page.sleep(100);
  await clickSel('[data-action="f-up"]', "document.querySelectorAll('.fed__item')[3]");
  check('findings: Move up reorders', await ev("document.querySelectorAll('.fed__item')[2].querySelector('[data-ff=title]').value === 'Temporary finding'"));
  await clickSel('[data-action="f-down"]', "document.querySelectorAll('.fed__item')[2]");
  check('findings: Move down reorders back', await ev("document.querySelectorAll('.fed__item')[3].querySelector('[data-ff=title]').value === 'Temporary finding'"));
  await clickSel('[data-action="f-del"]', "document.querySelectorAll('.fed__item')[3]");
  await page.sleep(150);
  if (await ev("!!document.querySelector('#confirm[open]')")) { await clickSel('#confirm-ok, #confirm button[value="ok"], #confirm .btn--danger, #confirm .btn--ink', "document.querySelector('#confirm')"); await page.sleep(150); }
  check('findings: Delete removes the row', (await ev("document.querySelectorAll('.fed__item').length")) === 3);
  await reload();
  check('reload: edited findings persisted', await ev("document.querySelectorAll('.fed__item').length === 3 && /\\(edited\\)/.test(document.querySelector('[data-ff=title]').value)"));
  snaps.client = await ev('__ct.dump()');

  // report + print
  await clickSel('.tabs a[href$="/report"]');
  await page.waitFor("!!document.querySelector('#sheet')");
  check('report: verdict, scores, tiered fixes, CTA, then receipts appendix in order', await ev("(() => { const q = (s) => document.querySelector(s); const f = (a, b) => !!a && !!b && !!(a.compareDocumentPosition(b) & 4); return f(q('#report-sentence'), q('#sheet .dial')) && f(q('#sheet .dial'), q('#sheet .tier')) && f(q('#sheet .tier'), q('#sheet [data-next]')) && f(q('#sheet [data-next]'), q('#sheet .appendix')); })()"));
  check('report: appendix holds every receipt (2 tracks + 6 categories + 3 findings)', (await ev("document.querySelectorAll('#sheet .appendix .rcpt').length")) === 11, await ev("document.querySelectorAll('#sheet .appendix .rcpt').length"));
  await clickSel('#app [data-action="print"]');
  check('print: Print button requests the print dialog once', (await ev('__ct.print')) === 1, await ev('__ct.print'));
  await page.send('Emulation.setEmulatedMedia', { media: 'print', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page.sleep(150);
  check('print view: chrome hidden, dossier + CTA address + provenance labels visible', await ev("(() => { const hid = (s) => !__ct.vis(document.querySelector(s)); const cta = document.querySelector('#sheet [data-next]'); return hid('.top') && hid('.foot') && hid('#mcta') && hid('.tabs') && __ct.vis(document.querySelector('#report-sentence')) && __ct.vis(cta) && /work@anuragtyagi\\.tech/.test(cta.innerText) && __ct.vis(document.querySelector('#sheet .tag--assessed')) && getComputedStyle(document.querySelector('#sheet .tag--assessed')).borderTopStyle === 'dashed'; })()"));
  await page.send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

  // verdict card: copy + PNG
  await clickSel('.tabs a[href$="/verdict"]');
  await page.waitFor("!!document.querySelector('#vcard')");
  await clickSel('[data-action="card-copy"]');
  await page.sleep(250);
  const clip = await ev("navigator.clipboard.readText().catch(() => null)");
  const vtext = await ev("document.querySelector('#verdict-text').value");
  check('verdict card: Copy text puts the text version on the clipboard and confirms', (clip === null || clip === vtext) && await ev("/copied/i.test(document.querySelector('#card-status').textContent)"), clip === null ? 'clipboard unreadable' : '');
  check('verdict card: text carries verdict, score, top fixes and CTA, no demo label', /Harbour Lane Dental/.test(vtext) && /work@anuragtyagi\.tech/.test(vtext) && /Booking form/.test(vtext) && !/fictional demo/i.test(vtext));
  await clickSel('[data-action="card-png"]');
  await page.waitFor("__ct.dl.length > 0", 6000).catch(() => {});
  const png = await ev('({ dl: __ct.dl.at(-1) || null, png: __ct.png })');
  check('verdict card: Download PNG saves a 1200 x 630 file and confirms', !!png.dl && /\.png$/.test(png.dl) && png.png && png.png.w === 1200 && png.png.h === 630 && await ev("/1200 × 630/.test(document.querySelector('#card-status').textContent)"), png);

  // all six demos, opened from the home list by click
  await page.goto(URL0 + '#/');
  const demoCount = await ev("document.querySelectorAll('#demo-grid .acard').length");
  check('demos: exactly six cards on the home list', demoCount === 6, demoCount);
  for (let i = 0; i < demoCount; i += 1) {
    await page.goto(URL0 + '#/');
    const p = await ev(`(() => { const c = document.querySelectorAll('#demo-grid .acard')[${i}]; const a = c.matches('a') ? c : c.querySelector('a'); a.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = a.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, name: c.querySelector('h3').textContent.trim() }; })()`);
    await mouse(p.x, p.y);
    await page.waitFor("location.hash.startsWith('#/audit/demo-') && !!document.querySelector('#verdict-sentence')").catch(() => {});
    const ok = { overview: await ev("!!document.querySelector('#verdict-sentence') && !!document.querySelector('#app .stamp') && document.querySelectorAll('#app .tier').length === 4") };
    for (const tab of ['findings', 'report', 'verdict']) {
      await clickSel(`.tabs a[href$="/${tab}"]`);
      ok[tab] = await ev(`location.hash.endsWith('/${tab}') && !!document.querySelector('#app .stamp, #app [data-prov=demo]') && /Fictional demo/i.test(document.querySelector('#app').innerText) && document.documentElement.scrollWidth <= document.documentElement.clientWidth`);
    }
    check(`demo ${i + 1}/6 "${p.name}": overview, findings, report, verdict card all open, labelled Fictional demo, no overflow`, Object.values(ok).every(Boolean), ok);
  }
  await page.goto(`${URL0}#/audit/${DEMO_IDS[0]}/verdict`);
  await ev('__ct.png = null');
  await clickSel('[data-action="card-png"]');
  await page.waitFor("__ct.png !== null", 6000).catch(() => {});
  check('demo verdict card: PNG is 1200 x 630', await ev('!!__ct.png && __ct.png.w === 1200 && __ct.png.h === 630'));

  // command palette: every command, run with the keyboard
  const cmdCount = async () => { await page.key('k', { ctrl: true }); await page.sleep(120); const n = await ev("document.querySelectorAll('#pal-list [role=option]:not([aria-disabled])').length"); await page.key('Escape'); await page.sleep(80); return n; };
  await restore(snaps.client, clientHash);
  const nCmd = await cmdCount();
  check('palette: opens with Ctrl+K and lists commands', nCmd >= 16, nCmd);
  await page.key('k', { meta: true }); await page.sleep(120);
  check('palette: opens with Cmd+K, focus in the search field', await ev("document.querySelector('#palette').open && document.activeElement.id === 'pal-input'"));
  await page.key('Escape'); await page.sleep(80);
  check('palette: Esc closes it', await ev("!document.querySelector('#palette').open"));
  let cmdOk = 0;
  for (let i = 0; i < nCmd; i += 1) {
    await restore(snaps.client, clientHash);
    await page.key('k', i % 2 ? { meta: true } : { ctrl: true }); await page.sleep(100);
    for (let k = 0; k < i; k += 1) await page.key('ArrowDown');
    const label = await ev("document.querySelector('#pal-list [aria-selected=true] span').textContent");
    await ev("__ct.before = { hash: location.hash, active: null, dialog: 'palette', scroll: scrollY, print: __ct.print, mail: __ct.mailto.length, dl: __ct.dl.length, store: JSON.stringify(__ct.dump()), el: document.body }; __ct.mut = 0; __ct.png = null; true");
    await page.key('Enter');
    await page.sleep(/PNG/.test(label) ? 500 : 260);
    const res = await ev('__ct.result()');
    const effects = res.out.filter((o) => !/^closes dialog #palette|^focus moves/.test(o));
    const toastText = await ev("[...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' / ')");
    if (!effects.length && toastText) effects.push(`toast: ${toastText}`);
    let closed = await ev("!document.querySelector('#palette').open");
    if (closed && !effects.length) {
      // The command may target the page we are already on: run it again from another tab of the same audit.
      await restore(snaps.client, `${clientHash}/findings`);
      await page.key('k', { ctrl: true }); await page.sleep(100);
      for (let k = 0; k < i; k += 1) await page.key('ArrowDown');
      const again = await ev("document.querySelector('#pal-list [aria-selected=true] span').textContent");
      const h0 = await ev('location.hash');
      await page.key('Enter'); await page.sleep(260);
      const h1 = await ev('location.hash');
      closed = await ev("!document.querySelector('#palette').open");
      if (again === label && h1 !== h0) effects.push(`navigates to ${h1} (run from the Findings tab; no-op when already there)`);
    }
    const good = closed && effects.length > 0 && res.overflow <= 0;
    if (good) cmdOk += 1; else fail(`palette command "${label}" -> ${JSON.stringify(res.out)} closed=${closed}`);
    say(`${good ? 'PASS' : 'FAIL'}  palette | command "${label}" (Enter) | ${effects.join('; ') || 'NO EFFECT'}`);
    counts.clicked += 1;
  }
  check(`palette: all ${nCmd} commands do something and close the palette`, cmdOk === nCmd, `${cmdOk}/${nCmd}`);

  // clear data: cancel, then confirm
  await restore(snaps.client, '#/');
  await ev("localStorage.setItem('other_app_key', 'untouched')");
  check('home: client audit listed after reload', await ev("/Harbour Lane Dental/.test(document.querySelector('#app').textContent)"));
  await clickSel('[data-action="clear-data"]');
  check('clear: asks first in a modal dialog', await ev("document.querySelector('#confirm').open && document.querySelector('#confirm').matches(':modal')"));
  await page.key('Escape'); await page.sleep(120);
  check('clear: Esc cancels, data kept, focus back on the button', await ev("!document.querySelector('#confirm').open && !!localStorage.getItem('auditloop_audits') && document.activeElement.dataset.action === 'clear-data'"));
  await clickSel('[data-action="clear-data"]');
  await ev("(() => { const d = document.querySelector('#confirm'); const b = [...d.querySelectorAll('button')].find((x) => /clear|delete|remove|yes/i.test(x.textContent)); b.dataset.ctok = '1'; })()");
  await clickSel('[data-ctok="1"]', "document.querySelector('#confirm')");
  await page.sleep(200);
  check('clear: confirmed clear removes client audits, keeps 6 demos and other keys', await ev("!/Harbour Lane Dental/.test(document.querySelector('#app').textContent) && document.querySelectorAll('#demo-grid .acard').length === 6 && localStorage.getItem('other_app_key') === 'untouched' && Object.keys(localStorage).filter((k) => k.startsWith('auditloop_')).every((k) => !/Harbour/.test(localStorage.getItem(k)))"));
  await reload();
  check('clear: still cleared after reload', await ev("!/Harbour Lane Dental/.test(document.querySelector('#app').textContent)"));
  const emptySnap = await ev('__ct.dump()');

  /* ---------- B. crawl: click every interactive element of every state ---------- */
  const openReceipt = async (sel) => { await clickSel(sel); await page.waitFor("document.querySelector('#drawer').open").catch(() => {}); };
  const demo = `#/audit/${DEMO_IDS[0]}`;
  const STATES = [
    { name: 'home (with a client audit)', snap: snaps.client, hash: '#/', key: true },
    { name: 'home (empty state)', snap: emptySnap, hash: '#/' },
    { name: 'home: quota refusal (mocked 429) with routes and key box open', snap: snaps.client, hash: '#/', key: true, setup: async () => { await ev("__ct.set('#m-url', 'https://quota-test.example.org')"); await clickSel('#m-go'); await page.waitFor("document.querySelector('#m-error')").catch(() => {}); await clickSel('[data-action="m-key-open"]'); await page.sleep(80); } },
    { name: 'wizard step 1 Site', snap: snaps.step0, hash: '#/new', key: true },
    { name: 'wizard step 2 Traffic', snap: snaps.step1, hash: '#/new' },
    { name: 'wizard step 3 Measured scores', snap: snaps.step2, hash: '#/new' },
    { name: 'wizard step 4 Findings', snap: snaps.step3, hash: '#/new', key: true },
    { name: 'wizard step 5 Review', snap: snaps.step4, hash: '#/new' },
    { name: 'client overview', snap: snaps.client, hash: clientHash, key: true },
    { name: 'client conversion checks', snap: snaps.client, hash: `${clientHash}/checks`, key: true },
    { name: 'client findings editor', snap: snaps.client, hash: `${clientHash}/findings` },
    { name: 'client report', snap: snaps.client, hash: `${clientHash}/report`, key: true },
    { name: 'client verdict card', snap: snaps.client, hash: `${clientHash}/verdict`, key: true },
    { name: 'demo overview', snap: snaps.client, hash: demo },
    { name: 'demo findings editor', snap: snaps.client, hash: `${demo}/findings` },
    { name: 'demo report', snap: snaps.client, hash: `${demo}/report` },
    { name: 'demo verdict card', snap: snaps.client, hash: `${demo}/verdict` },
    { name: 'not-found page', snap: snaps.client, hash: '#/audit/does-not-exist' },
    // v2.2 states
    { name: 'v2.2 clinics sector page', snap: snaps.client, hash: '#/clinics', key: true },
    { name: 'v2.2 interiors sector page', snap: snaps.client, hash: '#/interiors', key: true },
    { name: 'v2.2 client overview with a scope selection', snap: snaps.client, hash: clientHash, key: true, setup: async () => { await ev("(() => { const c = document.querySelector('[data-scope]'); if (c && !c.checked) c.click(); })()"); await page.sleep(80); } },
    { name: 'v2.2 client findings with recheck form (revision 1 finalised)', snap: snaps.client, hash: `${clientHash}/findings`, key: true, setup: async () => {
      await ev(`location.hash = ${JSON.stringify(`${clientHash}/report`)}`); await page.waitFor("!!document.querySelector('#revbox')").catch(() => {});
      await ev("(() => { const k = document.querySelector('#rev-ack'); if (k) { k.click(); document.querySelector('[data-action=\"finalise\"]').click(); } })()"); await page.sleep(150);
      await ev(`location.hash = ${JSON.stringify(`${clientHash}/findings`)}`); await page.waitFor("!!document.querySelector('#recheck')").catch(() => {}); await page.sleep(120);
    } },
    { name: 'receipt drawer (score)', snap: snaps.client, hash: clientHash, key: true, setup: () => openReceipt('#app [data-action="receipt"]') },
    { name: 'receipt drawer (finding)', snap: snaps.client, hash: clientHash, setup: () => openReceipt('#app .fix [data-action="receipt"]') },
    { name: 'command palette', snap: snaps.client, hash: clientHash, key: true, setup: async () => { await page.key('k', { ctrl: true }); await page.sleep(120); } },
    { name: 'confirm dialog (clear data)', snap: snaps.client, hash: '#/', setup: async () => { await clickSel('[data-action="clear-data"]'); } },
    { name: 'confirm dialog (delete audit)', snap: snaps.client, hash: clientHash, setup: async () => { await clickSel('[data-action="delete-audit"]'); } },
  ].filter((s) => full || s.key);

  for (const st of STATES) {
    const enter = async () => { await restore(st.snap, st.hash); if (st.setup) await st.setup(); };
    await enter();
    const n = await ev('__ct.list().length');
    byState[st.name] = { elements: n, ok: 0, dead: 0 };
    const overflow0 = await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth');
    if (overflow0 > 0) { counts.overflow += 1; fail(`${st.name}: horizontal overflow ${overflow0}px`); }
    let dirty = false;
    for (let i = 0; i < n; i += 1) {
      if (dirty) await enter();
      const a = await ev(`__ct.arm(${i})`);
      if (!a) { fail(`${st.name}: element ${i} disappeared`); dirty = true; continue; }
      if (a.disabled) { counts.disabledSkipped += 1; say(`SKIP  ${st.name} | ${a.desc} | disabled by design (step not reached yet)`); continue; }
      if (a.covered) { counts.covered += 1; byState[st.name].dead += 1; fail(`${st.name}: ${a.desc} is covered by ${a.covered}`); say(`FAIL  ${st.name} | ${a.desc} | covered by ${a.covered}`); continue; }
      await mouse(a.x, a.y);
      await page.sleep(a.tag === 'BUTTON' || a.tag === 'A' ? 200 : 90);
      const res = await ev('__ct.result()');
      let out = res.out;
      const cur = await ev('location.hash || "#/"');
      if (!out.length && a.tag === 'A' && (a.href === cur || (a.href === '#/' && cur === '#/') || a.href === st.hash)) out = ['already on this page (current-page link)'];
      counts.clicked += 1;
      if (!out.length) { counts.dead += 1; byState[st.name].dead += 1; fail(`${st.name}: DEAD ${a.desc}`); }
      else byState[st.name].ok += 1;
      if (res.overflow > 0) { counts.overflow += 1; fail(`${st.name}: overflow ${res.overflow}px after clicking ${a.desc}`); }
      const bad = out.find((o) => o.startsWith('mailto:') && !o.startsWith(MAIL));
      if (bad) fail(`${st.name}: wrong mailto ${bad}`);
      say(`${out.length ? 'PASS' : 'FAIL'}  ${st.name} | ${a.desc} | ${out.map((o) => (o.startsWith('mailto:') ? `${o.slice(0, 64)}… (href asserted, not sent)` : o)).join('; ') || 'NO EFFECT (dead)'}`);
      // leave the page exactly as it was for the next element
      const now = await ev("({ hash: location.hash || '#/', dialog: (document.querySelector('dialog[open]') || {}).id || '', n: __ct.list().length })");
      dirty = res.stateChanged || now.hash !== (st.hash || '#/') || now.n !== n || a.tag === 'SELECT' || a.tag === 'SUMMARY' || out.some((o) => /dialog|page updates/.test(o));
      if (a.tag === 'SELECT') await page.key('Escape');
    }
    // keyboard: Tab through the state and require a visible focus ring on every stop
    await enter();
    const stops = Math.min(n, 40);
    for (let i = 0; i < stops; i += 1) {
      await page.key('Tab');
      const f = await ev('__ct.focusRing()');
      if (!f) continue;
      counts.tabStops += 1;
      if (!f.ok) { counts.focusRingMissing += 1; fail(`${st.name}: no visible focus ring on ${f.d}`); }
      if (!f.inDialog) fail(`${st.name}: Tab escaped the open dialog to ${f.d}`);
    }
    say(`INFO  ${st.name} | ${n} elements, ${byState[st.name].ok} working, ${byState[st.name].dead} failing; ${stops} Tab stops checked for a visible focus ring`);
  }

  const extAll = page.requests.filter((u) => !u.startsWith(URL0) && !u.startsWith('data:') && !u.startsWith('blob:'));
  const ext = extAll.filter((u) => !u.startsWith('https://www.googleapis.com/pagespeedonline/v5/runPagespeed?') && !u.startsWith('https://dns.google/resolve?'));
  if (extAll.length - ext.length !== psiMock.length) fail(`PSI requests not all mocked: ${extAll.length - ext.length} sent, ${psiMock.length} mocked`);
  const netLines = page.consoleErrors.filter((e) => /^network: Failed to load resource/.test(e));
  page.consoleErrors = page.consoleErrors.filter((e) => !netLines.includes(e));
  const summary = {
    width, coverage: full ? 'every screen and state' : 'key screens',
    states: STATES.length, ...counts,
    mockedPsiRequests: psiMock.length, expectedNetworkLogLines: netLines.length,
    consoleErrors: page.consoleErrors.length, cspViolations: page.cspViolations.length, externalRequests: ext.length,
    failures: fails, byState,
  };
  if (page.consoleErrors.length) fail(`console errors: ${page.consoleErrors.slice(0, 3).join(' | ')}`);
  if (page.cspViolations.length) fail(`CSP violations: ${page.cspViolations.slice(0, 3).join(' | ')}`);
  if (ext.length) fail(`external requests: ${ext.slice(0, 3).join(' | ')}`);
  summary.failures = fails;
  writeFileSync(`${OUT}clicktest-log-${width}.txt`, `${log.join('\n')}\n`);
  writeFileSync(`${OUT}clicktest-results-${width}.json`, JSON.stringify(summary, null, 2));
  console.log(`  ${STATES.length} states | ${counts.clicked} elements/commands activated, ${counts.dead} dead, ${counts.covered} covered, ${counts.disabledSkipped} disabled-by-design skipped | flow checks ${counts.flowPassed}/${counts.flowChecks} | focus ring ${counts.tabStops - counts.focusRingMissing}/${counts.tabStops} | console errors ${page.consoleErrors.length} | CSP violations ${page.cspViolations.length} | external requests ${ext.length} | overflow ${counts.overflow}`);
  if (fails.length) exitCode = 1;
  await page.close();
}
await browser.close();
server.close();
console.log(exitCode ? '\nCLICK-TEST FAILED' : '\nCLICK-TEST PASSED');
process.exit(exitCode);
