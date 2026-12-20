// Headless browser tests at 1920, 390 and 320 px. Node built-ins + a local Chrome only.
// Run: node tests/e2e.mjs   (writes screenshots/ and tests/e2e-results.json)
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
import { startServer } from './serve.mjs';

const SHOTS = fileURLToPath(new URL('../screenshots/', import.meta.url));
mkdirSync(SHOTS, { recursive: true });
const WIDTHS = process.env.WIDTHS ? process.env.WIDTHS.split(',').map(Number) : [1920, 390, 320];
const HEIGHT = { 1920: 1080, 390: 844, 320: 640 };
const FAKE_LIFT = '[+][0-9]+(\\.[0-9]+)?\\s?%|[0-9]+(\\.[0-9]+)?\\s?%\\s*(lift|uplift|increase|more|boost|growth)';
const SCAN_WORDS = '\\b(scann?ed|scanning|scans|crawl\\w*|fetch\\w*)\\b';
const PALETTE = { cobalt: [29, 78, 216], teal: [11, 107, 99], indigo: [67, 56, 202], ochre: [138, 87, 0] };

const { server, port } = await startServer();
const URL0 = `http://127.0.0.1:${port}/`;
const browser = await launch();
const results = [];

// Injected helpers (evaluated in the page; allowed because they run through the debugger, not page script).
const HELPERS = `(() => {
  const T = {};
  T.txt = (s) => (document.querySelector(s)?.textContent || '').trim();
  T.vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  T.overflow = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
  T.before = (a, b) => { const x = document.querySelector(a), y = document.querySelector(b); return !!x && !!y && !!(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING); };
  const parse = (c) => { const m = c.match(/[\\d.]+/g).map(Number); return m.length >= 4 ? m : [...m, 1]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  T.ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  T.bg = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c[3] >= 0.9) return c; } return [255, 255, 255, 1]; };
  T.contrast = (sel) => [...document.querySelectorAll(sel)].filter(T.vis).slice(0, 12).map((el) => ({ sel, text: el.textContent.trim().slice(0, 24), ratio: Math.round(T.ratio(parse(getComputedStyle(el).color), T.bg(el)) * 100) / 100 }));
  T.rgb = (sel, prop) => { const el = document.querySelector(sel); return el ? parse(getComputedStyle(el)[prop]).slice(0, 3) : null; };
  T.style = (sel, prop) => { const el = document.querySelector(sel); return el ? getComputedStyle(el)[prop] : null; };
  T.small = () => [...document.querySelectorAll('#app a.btn, #app button, #app select, #app input, #app textarea, #app .tabs a, #app a.acard, .top a, .top button, .foot a.btn, .foot button, .mcta a')].filter(T.vis).map((el) => ({ t: (el.getAttribute('aria-label') || el.textContent || el.id).trim().slice(0, 30), h: Math.round(el.getBoundingClientRect().height), w: Math.round(el.getBoundingClientRect().width) })).filter((x) => x.h < 44 || x.w < 44);
  T.trapOK = () => { const d = document.querySelector('dialog[open]'); return !!d && d.contains(document.activeElement); };
  window.T = T;
})()`;

for (const width of WIDTHS) {
  const mobile = width < 720;
  const R = { width, checks: [], failed: [] };
  const check = (name, ok, detail = '') => {
    R.checks.push({ name, ok: !!ok, detail: ok ? '' : String(detail) });
    if (process.env.VERBOSE) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}`);
    if (!ok) { R.failed.push(`${name}${detail !== '' ? ` -> ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); console.log(`  FAIL [${width}] ${name}`, detail); }
  };
  const page = await browser.newPage({ width, height: HEIGHT[width], mobile });
  const ev = (e) => page.eval(e);
  const shot = async (name, full = false) => {
    await page.idle(); // fonts ready, reveals done, no running animations
    await ev("document.querySelectorAll('.toast').forEach((t) => t.remove())");
    await page.screenshot(`${SHOTS}${width}-${name}.png`);
    if (full) await page.screenshot(`${SHOTS}${width}-${name}-full.png`, { full: true });
  };
  const open = async (hash) => { await page.goto(URL0 + hash); await ev(HELPERS); };
  const tabTo = async (sel, max = 120) => {
    for (let i = 0; i < max; i += 1) {
      if (await ev(`!!document.activeElement && document.activeElement.matches(${JSON.stringify(sel)})`)) return true;
      await page.key('Tab');
    }
    return false;
  };
  const fill = async (sel, text) => {
    check(`keyboard: reach ${sel}`, await tabTo(sel));
    await page.type(text);
  };
  const noOverflow = async (where) => check(`no horizontal overflow: ${where}`, (await ev('T.overflow()')) <= 0, await ev('T.overflow()'));
  const honest = async (where) => {
    const text = await ev('document.body.innerText');
    check(`no fake % lift strings: ${where}`, !new RegExp(FAKE_LIFT, 'i').test(text), (text.match(new RegExp(FAKE_LIFT, 'i')) || [])[0]);
    check(`no scan/crawl/fetch wording: ${where}`, !new RegExp(SCAN_WORDS, 'i').test(text), (text.match(new RegExp(SCAN_WORDS, 'i')) || [])[0]);
  };
  const contrast = async (where, sels) => {
    const rows = (await ev(`[${sels.map((s) => `...T.contrast(${JSON.stringify(s)})`).join(',')}]`));
    const bad = rows.filter((r) => r.ratio < 4.5);
    check(`AA contrast (>= 4.5:1) on ${where}: ${rows.length} samples`, rows.length > 0 && bad.length === 0, bad);
    R.minContrast = Math.min(R.minContrast ?? 99, ...rows.map((r) => r.ratio));
  };
  const targets = async (where) => { if (mobile) { const small = await ev('T.small()'); check(`touch targets >= 44px: ${where}`, small.length === 0, small); } };

  console.log(`\n== ${width}px ==`);

  /* 1. Home / dashboard */
  await open('');
  await ev("localStorage.setItem('other_app_key', 'untouched')");
  check('home: exactly 6 demo cards', (await ev("document.querySelectorAll('#demo-grid .acard').length")) === 6);
  check('home: every demo card is labelled Fictional demo', await ev("[...document.querySelectorAll('#demo-grid .acard')].every((c) => /Fictional demo/i.test(c.textContent))"));
  check('home: empty state shown when there are no client audits', await ev("/No client audits yet/.test(document.querySelector('#app').textContent)"));
  check('home: CTA mailto present', await ev("[...document.querySelectorAll('a[href^=\"mailto:work@anuragtyagi.tech\"]')].length >= 1"));
  const mcta = await ev("(() => { const el = document.querySelector('#mcta'); const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return { display: cs.display, position: cs.position, bottom: Math.round(innerHeight - r.bottom), w: Math.round(r.width), href: el.querySelector('a').getAttribute('href') }; })()");
  if (mobile) {
    check('mobile: sticky CTA bar is fixed to the bottom, full width', mcta.position === 'fixed' && mcta.display !== 'none' && mcta.bottom === 0 && mcta.w === width, mcta);
    await ev('window.scrollTo(0, 900)'); await page.sleep(150);
    check('mobile: sticky CTA stays in view after scrolling', await ev("(() => { const r = document.querySelector('#mcta').getBoundingClientRect(); return Math.round(r.bottom) === innerHeight && r.top > 0; })()"));
    check('mobile: sticky CTA is a mailto to work@anuragtyagi.tech', mcta.href.startsWith('mailto:work@anuragtyagi.tech'));
    await ev('window.scrollTo(0, 0)');
  } else check('desktop: mobile CTA bar is hidden', mcta.display === 'none', mcta);
  await noOverflow('home'); await honest('home'); await targets('home');
  await contrast('home', ['.hero h1', '.hero h1 em', '.hero__lede', '.eyebrow', '.btn--accent', '.btn--ghost', '.tag--measured', '.tag--assessed', '.stamp', '.acard h3', '.acard .small', '.acard__host', '.foot p', '.foot .btn--accent', '.hero__facts li', '.steps3 p']);
  await shot('home', true);

  /* 2. Guided inputs, keyboard only */
  await ev('document.activeElement && document.activeElement.blur()');
  check('keyboard: reach "Start a client audit"', await tabTo('#app a.btn--ink[href="#/new"]'));
  await page.key('Enter');
  await page.waitFor("location.hash === '#/new' && !!document.querySelector('#wiz')");
  await ev(HELPERS);
  check('keyboard: reach Continue', await tabTo('#wiz-next'));
  await page.key('Enter'); await page.sleep(120);
  check('validation: empty step shows an error summary and focuses it', await ev("document.activeElement.id === 'errsum' && document.querySelectorAll('#errsum li').length === 2"));
  check('validation: fields are marked invalid with messages', await ev("document.querySelector('#f-name').getAttribute('aria-invalid') === 'true' && !!document.querySelector('#f-name-e')"));
  await fill('#f-name', 'Northwind Traders');
  await fill('#f-url', 'northwind traders');
  await page.key('Enter'); await page.sleep(120);
  check('validation: bad URL is rejected and the name is kept', await ev("document.querySelector('#f-name').value === 'Northwind Traders' && document.querySelector('#f-url').value === 'northwind traders' && !!document.querySelector('#f-url-e')"));
  check('keyboard: reach #f-url again', await tabTo('#f-url'));
  await page.key('a', { ctrl: true });
  await ev("document.querySelector('#f-url').select()");
  await page.type('northwind-traders.com');
  await page.key('Enter');
  await page.waitFor("!!document.querySelector('#f-visitors')");
  await fill('#f-visitors', '12k');
  await fill('#f-convRate', '2');
  await fill('#f-aov', '80');
  await page.key('Enter');
  await page.waitFor("!!document.querySelector('#f-m_performance')");
  await fill('#f-m_performance', '41');
  await page.key('Enter'); await page.sleep(120);
  check('validation: a measured score without a named source is rejected', await ev("!!document.querySelector('#f-ms_performance-e') && document.querySelector('#f-m_performance').value === '41'"));
  await fill('#f-ms_performance', 'My own lab test, 3 May');
  await page.key('Enter');
  await page.waitFor("!!document.querySelector('[data-action=\"f-add\"]')");
  check('keyboard: reach Add a finding', await tabTo('[data-action="f-add"]'));
  await page.key('Enter'); await page.sleep(100);
  check('editor: new finding title is focused', await ev("document.activeElement.dataset.ff === 'title'"));
  await page.type('Checkout asks for an account before payment');
  await page.key('Tab'); await page.type('Offer guest checkout.');
  await page.key('Tab'); // category stays Conversion
  await page.key('Tab'); await page.key('ArrowUp'); await page.key('ArrowUp'); // severity -> Critical
  await page.key('Tab'); await page.key('ArrowDown'); await page.key('ArrowDown'); // impact -> 5
  await page.key('Tab'); await page.key('ArrowUp'); // effort -> 2
  await page.sleep(80);
  check('keyboard: selects changed with arrow keys', await ev("(() => { const li = document.querySelector('.fed__item'); const v = (k) => li.querySelector('[data-ff=' + k + ']').value; return v('severity') === 'critical' && v('impact') === '5' && v('effort') === '2'; })()"), await ev("[...document.querySelectorAll('.fed__item select')].map((s) => s.value).join()"));
  check('keyboard: reach Add a finding (2)', await tabTo('[data-action="f-add"]'));
  await page.key('Enter'); await page.sleep(100);
  await page.type('Images have no alt text');
  await page.key('Tab'); await page.key('Tab');
  await page.key('ArrowDown'); await page.key('ArrowDown'); await page.key('ArrowDown'); // category -> Accessibility
  await page.sleep(80);
  check('guided inputs: two findings entered', (await ev("document.querySelectorAll('.fed__item').length")) === 2);
  await noOverflow('audit flow'); await targets('audit flow');
  await contrast('audit flow', ['.wiz h1', '.panel h2', '.field label', '.hint', '.stepper button', '.btn--accent', '.saved', '.fed__n', '.muted']);
  await ev('window.scrollTo(0, 0)');
  await shot('audit-flow');

  // never lose entered data: reload mid-flow
  await page.send('Page.reload'); await page.waitFor('window.__auditloopReady === true && !!document.querySelector(".fed__item")'); await ev(HELPERS);
  check('persistence: draft restored after reload at the same step', await ev("document.querySelectorAll('.fed__item').length === 2 && document.querySelector('[data-ff=title]').value === 'Checkout asks for an account before payment' && document.querySelector('.stepper [aria-current=step]').textContent.includes('Findings')"));
  check('keyboard: reach Continue (findings)', await tabTo('#wiz-next'));
  await page.key('Enter');
  await page.waitFor("/Review/.test(document.querySelector('.panel > h2')?.textContent || '')");
  check('review: verdict preview shown before create', await ev("/Northwind Traders/.test(document.querySelector('.panel .vfirst__sentence').textContent)"));
  check('keyboard: reach Create audit', await tabTo('#wiz-next'));
  await page.key('Enter');
  await page.waitFor("location.hash.startsWith('#/audit/') && !!document.querySelector('#verdict-sentence')");
  await ev(HELPERS);
  const clientHash = await ev('location.hash');
  check('keyboard-only main flow completed: audit created', clientHash.startsWith('#/audit/'));

  /* 3. Real-client overview: verdict first, scores, provenance, tiers */
  check('verdict-first: sentence precedes the overall score in the DOM', await ev("T.before('#verdict-sentence', '.vfirst .dial') && T.before('#verdict-sentence', '#h-scores')"));
  check('verdict-first: no element with a score comes before the sentence', await ev("(() => { const s = document.querySelector('#verdict-sentence'); return [...document.querySelectorAll('#app [data-score], #app .dial, #app .fix__rev')].every((n) => s.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING); })()"));
  check('verdict-first: sentence is plain English without digits', await ev("(() => { const t = T.txt('#verdict-sentence'); return t.length > 20 && !/[0-9]/.test(t); })()"), await ev("T.txt('#verdict-sentence')"));
  check('real-client: labelled Client audit, never Fictional demo', await ev("/Client audit/.test(T.txt('.ahead__top')) && !/Fictional demo/i.test(document.querySelector('#app').innerText)"));
  check('real-client: states the audit is manual', await ev("/Manual audit/.test(T.txt('.ahead__mode'))"));
  const cats = await ev("[...document.querySelectorAll('.scores .score')].map((s) => ({ name: s.querySelector('.score__name').textContent, score: s.querySelector('.dial').dataset.score, tags: [...s.querySelectorAll('.tag')].map((t) => t.textContent.trim()).join('+'), label: s.querySelector('.dial').getAttribute('aria-label'), note: s.querySelector('.score__note').textContent }))");
  const byName = Object.fromEntries(cats.map((c) => [c.name, c]));
  check('scores: 6 score rings, values readable as text', cats.length === 6 && cats.every((c) => /out of 100|not assessed/.test(c.label)), cats);
  check('real-client: Performance is Measured (41) with the entered source', byName.Performance?.score === '41' && byName.Performance.tags === 'Measured' && /My own lab test/.test(byName.Performance.note), byName.Performance);
  check('real-client: Conversion is Assessed (100 - 24 = 76)', byName.Conversion?.score === '76' && byName.Conversion.tags === 'Assessed', byName.Conversion);
  check('real-client: Accessibility is Assessed (100 - 8 = 92)', byName.Accessibility?.score === '92' && byName.Accessibility.tags === 'Assessed', byName.Accessibility);
  check('real-client: categories with no input are "Not assessed", not invented', byName.SEO?.score === '' && byName.SEO.tags === 'Not assessed', byName.SEO);
  check('score rings: animated ring settles on the final value', await ev("new Promise((ok) => setTimeout(() => ok([...document.querySelectorAll('.dial[data-score]')].filter((d) => d.dataset.score).every((d) => d.querySelector('.dial__num').textContent === d.dataset.score && d.classList.contains('is-on'))), 1500))"));
  const prov = await ev("({ m: [T.style('.score.prov-measured', 'borderLeftStyle'), T.rgb('.score.prov-measured', 'borderLeftColor'), T.style('.tag--measured', 'borderTopStyle'), T.rgb('.tag--measured', 'backgroundColor')], a: [T.style('.score.prov-assessed', 'borderLeftStyle'), T.rgb('.score.prov-assessed', 'borderLeftColor'), T.style('.tag--assessed', 'borderTopStyle'), T.rgb('.tag--assessed', 'color')], ringA: T.style('.prov-ring-assessed .dial__prov', 'strokeDasharray'), ringM: T.style('.prov-ring-measured .dial__prov', 'strokeDasharray') })");
  check('provenance: Measured = teal + solid + label', prov.m[0] === 'solid' && prov.m[2] === 'solid' && String(prov.m[1]) === String(PALETTE.teal) && String(prov.m[3]) === String(PALETTE.teal), prov.m);
  check('provenance: Assessed = indigo + dashed + label', prov.a[0] === 'dashed' && prov.a[2] === 'dashed' && String(prov.a[1]) === String(PALETTE.indigo) && String(prov.a[3]) === String(PALETTE.indigo), prov.a);
  check('provenance: score ring outline is dashed for Assessed and solid for Measured', prov.ringA !== 'none' && prov.ringM === 'none', prov);
  const tiers = await ev("[...document.querySelectorAll('#app [data-tier]')].map((t) => ({ id: t.dataset.tier, name: t.querySelector('.tier__name').textContent, revs: [...t.querySelectorAll('.fix__rev')].map((r) => Number(r.textContent.replace(/[^0-9.]/g, ''))), n: t.querySelectorAll('.fix').length }))");
  check('tiers: Do first / Plan next / Tidy / Monitor in order', tiers.map((t) => t.name).join('|') === 'Do first|Plan next|Tidy|Monitor', tiers);
  check('tiers: revenue-ranked (descending) inside each tier', tiers.every((t) => t.revs.every((v, i) => i === 0 || t.revs[i - 1] >= v)), tiers);
  check('fix list: every fix shows impact, effort and a labelled estimate', await ev("[...document.querySelectorAll('#app .fix')].length === 2 && [...document.querySelectorAll('#app .fix')].every((f) => f.querySelector('[aria-label^=\"Impact\"]') && f.querySelector('[aria-label^=\"Effort\"]') && /Estimate/.test(f.querySelector('.fix__nums').textContent) && f.querySelector('.tag'))"));
  check('fix list: first fix is the critical checkout finding ($19,200 x 0.08 x 1.6 basis shown as estimate)', await ev("/Checkout asks/.test(document.querySelector('#app .fix .fix__title').textContent)"));
  check('estimates: the baseline note says it is modelled, not a forecast', await ev("/not a forecast/i.test(T.txt('.basis-note'))"));
  await noOverflow('overview'); await honest('overview'); await targets('overview');
  await contrast('overview', ['.actions .btn', '.ctahint', '.tier__cta', '.next__h', '.next a', '.next li', '.next .small', '.next .eyebrow', '#verdict-sentence', '.vfirst__next', '.bandword', '.tag--measured', '.tag--assessed', '.tag--none', '.tag--est', '.rbtn', '.fix__rank', '.fix__title', '.fix__detail', '.fix__nums dt', '.chip', '.sev', '.tier__blurb', '.tier__count', '.basis-note', '.score__note', '.dial__num', '.dial__of', '.tabs a', '.ahead__mode', '.crumb a']);
  await shot('overview', true);

  /* 4. Receipts drawer */
  check('keyboard: reach the first receipt button', await tabTo('#app [data-action="receipt"]'));
  await page.key('Enter'); await page.waitFor("document.querySelector('#drawer').open");
  await page.sleep(350);
  const dr = await ev("(() => { const d = document.querySelector('#drawer'); const r = d.getBoundingClientRect(); return { modal: d.matches(':modal'), aria: d.getAttribute('aria-modal'), tag: d.tagName, labelled: !!document.getElementById(d.getAttribute('aria-labelledby'))?.textContent, inside: d.contains(document.activeElement), l: Math.round(r.left), t: Math.round(r.top), r: Math.round(innerWidth - r.right), b: Math.round(innerHeight - r.bottom), w: Math.round(r.width), text: d.innerText }; })()");
  check('receipts drawer: dialog semantics (modal <dialog>, aria-modal, labelled)', dr.modal && dr.aria === 'true' && dr.tag === 'DIALOG' && dr.labelled, dr);
  check('receipts drawer: focus moves inside', dr.inside);
  check('receipts drawer: shows evidence, source and method', /Evidence/i.test(dr.text) && /Source/i.test(dr.text) && /Method/i.test(dr.text) && /Weighted average/.test(dr.text), dr.text.slice(0, 200));
  if (mobile) check('receipts drawer: bottom sheet on mobile', dr.b === 0 && dr.l === 0 && dr.w === width && dr.t > 0, dr);
  else check('receipts drawer: right slide-over on desktop', dr.r === 0 && dr.t === 0 && dr.b === 0 && dr.l > width / 2, dr);
  let trapped = true;
  for (let i = 0; i < 7; i += 1) { await page.key('Tab'); trapped = trapped && (await ev('T.trapOK()')); }
  for (let i = 0; i < 3; i += 1) { await page.key('Tab', { shift: true }); trapped = trapped && (await ev('T.trapOK()')); }
  check('receipts drawer: Tab and Shift+Tab stay trapped inside', trapped);
  await contrast('receipts drawer', ['#drawer h2', '#drawer .rcpt p', '#drawer .rcpt h4', '#drawer dt', '#drawer dd', '#drawer .tag', '#drawer .btn']);
  await page.sleep(1500); await page.screenshot(`${SHOTS}${width}-receipts-drawer.png`);
  await page.key('Escape'); await page.sleep(150);
  check('receipts drawer: Esc closes it', !(await ev("document.querySelector('#drawer').open")));
  check('receipts drawer: focus returns to the receipt button', await ev("document.activeElement.matches('[data-action=\"receipt\"][data-id=\"track-auto\"]')"));
  check('receipts: every score and every finding has a receipt button', await ev("document.querySelectorAll('#app .score [data-action=receipt]').length === 6 && [...document.querySelectorAll('#app .fix')].every((f) => f.querySelector('[data-action=receipt]')) && !!document.querySelector('.vfirst [data-action=receipt]')"));
  await page.click('#app .fix [data-action="receipt"]'); await page.sleep(200);
  check('receipts: a finding receipt explains its estimate as an estimate', await ev("/Estimate only/.test(document.querySelector('#drawer').innerText) && /not a forecast/i.test(document.querySelector('#drawer').innerText)"));
  await page.key('Escape'); await page.sleep(100);

  /* 5. Edit findings: live recompute */
  await open(`${clientHash}/findings`);
  const before = await ev("({ score: T.txt('#live-guided'), top: T.txt('#live-top') })");
  await ev("(() => { const li = document.querySelectorAll('.fed__item')[1]; const set = (k, v) => { const el = li.querySelector('[data-ff=' + k + ']'); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }; set('severity', 'critical'); set('impact', '5'); set('effort', '1'); const t = li.querySelector('[data-ff=title]'); t.value = 'Images have no alt text (edited)'; t.dispatchEvent(new Event('input', { bubbles: true })); })()");
  const after = await ev("({ score: T.txt('#live-guided'), top: T.txt('#live-top') })");
  check('edit findings: score recomputes live', before.score !== after.score && /^\d+/.test(after.score), { before, after });
  check('edit findings: ranking recomputes live (edited finding becomes first fix)', /edited/.test(after.top) && !/edited/.test(before.top), { before, after });
  await page.click('[data-action="f-add"]'); await page.sleep(80);
  await page.type('Temporary finding');
  check('edit findings: add', (await ev("document.querySelectorAll('.fed__item').length")) === 3);
  await page.click('.fed__item:nth-child(3) [data-action="f-up"]'); await page.sleep(80);
  check('edit findings: reorder', await ev("document.querySelectorAll('.fed__item')[1].querySelector('[data-ff=title]').value === 'Temporary finding'"));
  check('edit findings: focus follows the moved finding', await ev("!!document.activeElement.closest('.fed__item') && document.activeElement.closest('.fed__item') === document.querySelectorAll('.fed__item')[1]"));
  await page.click('.fed__item:nth-child(2) [data-action="f-del"]'); await page.sleep(80);
  check('edit findings: delete (with undo offered)', (await ev("document.querySelectorAll('.fed__item').length")) === 2 && (await ev("/Undo/.test(document.querySelector('#toasts').textContent)")));
  await noOverflow('findings'); await targets('findings');
  await contrast('findings', ['.livebar p', '.livebar b', '.livebar .tag', '.livebar .bandword', '.fed__n', '.field label']);
  await page.send('Page.reload'); await page.waitFor('window.__auditloopReady === true && !!document.querySelector(".fed__item")'); await ev(HELPERS);
  check('persistence: edits survive reload', await ev("document.querySelectorAll('.fed__item').length === 2 && document.querySelectorAll('.fed__item')[1].querySelector('[data-ff=title]').value === 'Images have no alt text (edited)' && document.querySelectorAll('.fed__item')[1].querySelector('[data-ff=severity]').value === 'critical'"));

  /* 6. Report preview + print */
  await open(`${clientHash}/report`);
  check('report: verdict section precedes the scores section', await ev("T.before('#report-sentence', '#r-scores') && T.before('#report-sentence', '#sheet .dial') && T.before('#report-sentence', '#sheet .rtable')"));
  check('report: tiered fixes and receipts appendix present in order', await ev("T.before('#r-scores', '#r-fixes') && T.before('#r-fixes', '#r-receipts') && document.querySelectorAll('#sheet [data-tier]').length === 4"));
  check('report: appendix prints every receipt in full (2 tracks + 6 categories + 2 findings)', (await ev("document.querySelectorAll('#sheet .appendix .rcpt').length")) === 10);
  check('report: each appendix receipt has evidence, source and method', await ev("[...document.querySelectorAll('#sheet .appendix .rcpt')].every((r) => /Evidence/.test(r.textContent) && /Source/.test(r.textContent) && /Method/.test(r.textContent) && r.querySelector('.tag'))"));
  check('report: real-client report explains how it was made and has no demo label', await ev("/entered every figure by hand/.test(T.txt('#sheet .notice')) && /Client audit/.test(T.txt('.sheet__brand')) && !/Fictional demo/i.test(document.querySelector('#sheet').innerText) && !document.querySelector('#sheet .stamp')"));
  check('report: CTA mailto is prefilled with the verdict', await ev("(() => { const h = document.querySelector('#sheet .next a[data-cta]').getAttribute('href'); const q = new URLSearchParams(h.split('?')[1]); return h.startsWith('mailto:work@anuragtyagi.tech?') && q.get('subject').includes('Northwind Traders') && q.get('body').includes(T.txt('#report-sentence')); })()"));
  await noOverflow('report'); await honest('report'); await targets('report');
  await contrast('report', ['.actions .btn', '.colophon__h', '.colophon dd', '.colophon .tag', '#sheet h1', '#sheet h2', '#report-sentence', '.rtable th', '.rtable td', '#sheet .tag', '#sheet .small', '#sheet .rcpt p', '#sheet .rcpt h4', '#sheet .next a', '#sheet .next li', '#sheet .next .small', '#sheet .notice p', '.sheet__facts dt']);
  await shot('report', true);
  await page.send('Emulation.setEmulatedMedia', { media: 'print' });
  const pr = await ev("({ top: T.style('.top', 'display'), foot: T.style('.foot', 'display'), mcta: T.style('#mcta', 'display'), tabs: T.style('.tabs', 'display'), tool: T.style('.toolbar', 'display'), sheet: T.vis(document.querySelector('#sheet')), mStyle: T.style('#sheet .tag--measured', 'borderTopStyle'), aStyle: T.style('#sheet .tag--assessed', 'borderTopStyle'), aEdge: T.style('#sheet .rcpt.prov-assessed', 'borderLeftStyle'), mEdge: T.style('#sheet .rcpt.prov-measured', 'borderLeftStyle'), labels: /Measured/.test(document.querySelector('#sheet').innerText) && /Assessed/.test(document.querySelector('#sheet').innerText), hidden: [...document.querySelectorAll('#sheet .reveal')].filter((e) => getComputedStyle(e).opacity !== '1').length, appendixBreak: T.style('#sheet .appendix', 'breakBefore') })");
  check('print: app chrome hidden, dossier visible', pr.top === 'none' && pr.foot === 'none' && pr.mcta === 'none' && pr.tabs === 'none' && pr.tool === 'none' && pr.sheet, pr);
  check('print: provenance labels and line styles survive (solid / dashed)', pr.mStyle === 'solid' && pr.aStyle === 'dashed' && pr.aEdge === 'dashed' && pr.mEdge === 'solid' && pr.labels, pr);
  check('print: no content left hidden by reveal animation', pr.hidden === 0, pr.hidden);
  check('print: receipts appendix starts on a new page', pr.appendixBreak === 'page', pr.appendixBreak);
  const pdf = await page.pdf();
  writeFileSync(`${SHOTS}${width}-report-print.pdf`, pdf);
  const a4 = /\/MediaBox\s*\[\s*0\s+0\s+59[45](\.\d+)?\s+84[12](\.\d+)?\s*\]/.test(pdf.toString('latin1'));
  check('print: produces an A4 PDF', pdf.subarray(0, 4).toString() === '%PDF' && a4, `${pdf.length} bytes, A4=${a4}`);
  await page.send('Emulation.setEmulatedMedia', { media: '' });

  /* 7. Verdict card: PNG 1200 x 630 + text */
  const cardTest = async (label, expectStamp) => {
    await ev("(() => { window.__card = null; if (window.__hooked) return; window.__hooked = true; const orig = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (cb, type) { const cv = this; orig.call(cv, async (blob) => { const b = new Uint8Array(await blob.arrayBuffer()); const dv = new DataView(b.buffer); const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let ochre = 0; for (let y = 40; y < 115; y += 1) for (let x = 760; x < 1150; x += 1) { const i = (y * cv.width + x) * 4; if (Math.abs(d[i] - 242) < 12 && Math.abs(d[i + 1] - 194) < 12 && Math.abs(d[i + 2] - 97) < 12) ochre += 1; } window.__card = { sig: [...b.slice(0, 8)].join(','), w: dv.getUint32(16), h: dv.getUint32(20), cw: cv.width, ch: cv.height, type: blob.type, bytes: b.length, ochre }; cb(blob); }, type); }; })()");
    await page.click('[data-action="card-png"]');
    await page.waitFor('window.__card !== null', 8000);
    const c = await ev('window.__card');
    check(`verdict PNG (${label}): real PNG, exactly 1200 x 630`, c.sig === '137,80,78,71,13,10,26,10' && c.w === 1200 && c.h === 630 && c.type === 'image/png', c);
    if (expectStamp) check(`verdict PNG (${label}): visible demo stamp drawn in ochre`, c.ochre > 300, c);
    else check(`verdict PNG (${label}): no demo stamp on a client audit`, c.ochre === 0, c);
    return c;
  };
  await open(`${clientHash}/verdict`);
  check('verdict card: sentence precedes the score', await ev("T.before('#vcard-sentence', '#vcard .dial')"));
  check('verdict card: shows verdict, score, top fixes and CTA', await ev("(() => { const c = document.querySelector('#vcard'); return /Northwind Traders/.test(c.textContent) && !!c.querySelector('.dial[data-score]').dataset.score && c.querySelectorAll('.vcard__fixes li').length === 2 && c.querySelector('.vcard__cta a').getAttribute('href').startsWith('mailto:work@anuragtyagi.tech?subject='); })()"));
  check('verdict card: client audit has no demo label', await ev("!/Fictional demo/i.test(document.querySelector('#vcard').innerText)"));
  const cc = await cardTest('client', false);
  R.png = `${cc.w}x${cc.h}`;
  await page.click('[data-action="card-copy"]'); await page.sleep(250);
  check('verdict card: text version copied', await ev("/Verdict text copied/.test(document.querySelector('#toasts').textContent)"), await ev("document.querySelector('#toasts').textContent"));
  check('verdict card: text version leads with the verdict and includes the CTA', await ev("(() => { const t = document.querySelector('#verdict-text').value; return t.indexOf('Northwind Traders is') < t.indexOf('Automated track:') && t.includes('work@anuragtyagi.tech') && /\\[Measured;/.test(t) && /\\[Assessed;/.test(t) && !/Score:|overall/i.test(t); })()"), await ev("document.querySelector('#verdict-text').value"));
  await noOverflow('verdict card'); await honest('verdict card'); await targets('verdict card');
  await contrast('verdict card', ['.actions .btn', '.colophon dd', '.next li', '#card-status', '#vcard h2', '#vcard .small', '#vcard .eyebrow', '#vcard .tag', '#vcard .bandword', '.vcard__fixes b', '.vcard__fixes .m', '.vcard__fixes .r', '.vcard__cta a', '.vcard__cta span', '#vcard .dial__num', '#vcard .brand__name']);
  await ev('window.scrollTo(0, 0)');
  await shot('verdict-card');

  /* 8. Demo mode */
  await open('');
  await page.click('#demo-grid .acard');
  await page.waitFor("location.hash.startsWith('#/audit/demo-') && !!document.querySelector('#verdict-sentence')");
  await ev(HELPERS);
  const demoHash = await ev('location.hash');
  check('demo: header, verdict and every fix carry the Fictional demo label', await ev("/Fictional demo/i.test(T.txt('.ahead__top')) && /Fictional demo/i.test(T.txt('.vfirst')) && [...document.querySelectorAll('#app .fix')].length > 0 && [...document.querySelectorAll('#app .fix')].every((f) => /Fictional demo/i.test(f.textContent))"));
  check('demo: says the business does not exist', await ev("/does not exist/.test(T.txt('.ahead__mode'))"));
  const dprov = await ev("[T.style('.ahead .stamp', 'borderTopStyle'), T.rgb('.ahead .stamp', 'color'), T.rgb('.ahead .stamp', 'borderTopColor')]");
  check('provenance: Demo = ochre + dotted + label', dprov[0] === 'dotted' && String(dprov[1]) === String(PALETTE.ochre) && String(dprov[2]) === String(PALETTE.ochre), dprov);
  check('demo: verdict sentence precedes scores', await ev("T.before('#verdict-sentence', '.vfirst .dial')"));
  await honest('demo overview'); await noOverflow('demo overview');
  await contrast('demo overview', ['.next .stamp', '.next li', '.stamp', '.tag--measured', '.tag--assessed', '#verdict-sentence', '.fix__detail']);
  await open(`${demoHash}/report`);
  check('demo: report is labelled Fictional demo (head, notice, receipts)', await ev("/Fictional demo/i.test(T.txt('.sheet__brand')) && /Fictional demo/.test(T.txt('#sheet .notice')) && [...document.querySelectorAll('#sheet .appendix .rcpt')].every((r) => /Fictional demo/i.test(r.textContent))"));
  await page.send('Emulation.setEmulatedMedia', { media: 'print' });
  check('demo: label and dotted treatment survive print', await ev("T.vis(document.querySelector('#sheet .stamp')) && T.style('#sheet .stamp', 'borderTopStyle') === 'dotted' && /Fictional demo/i.test(document.querySelector('#sheet').innerText)"));
  await page.send('Emulation.setEmulatedMedia', { media: '' });
  await noOverflow('demo report'); await honest('demo report');
  await open(`${demoHash}/verdict`);
  check('demo: verdict card is labelled Fictional demo, text version too', await ev("/Fictional demo/i.test(document.querySelector('#vcard').innerText) && document.querySelector('#verdict-text').value.startsWith('FICTIONAL DEMO')"));
  await cardTest('demo', true);
  await noOverflow('demo verdict card');

  /* 9. Command palette */
  await open('');
  await ev("document.querySelector('.top .btn--ink').focus()");
  await page.key('k', { meta: true }); await page.sleep(150);
  check('palette: Cmd+K opens it with focus in the search box', await ev("document.querySelector('#palette').open && document.activeElement.id === 'pal-input' && document.querySelector('#palette').matches(':modal')"));
  check('palette: lists navigation, new audit, 6 demos, and the client audit', await ev("(() => { const t = [...document.querySelectorAll('#pal-list li')].map((l) => l.textContent); return t.some((x) => /Go to dashboard/.test(x)) && t.some((x) => /New client audit/.test(x)) && t.filter((x) => /^Open demo:/.test(x)).length === 6 && t.some((x) => /Open audit: Northwind/.test(x)); })()"));
  await noOverflow('command palette');
  await contrast('command palette', ['#pal-list li span', '#pal-list li .h', '.pal__esc', '.pal__foot']);
  await page.sleep(1200); await page.screenshot(`${SHOTS}${width}-command-palette.png`);
  let ptrap = true;
  for (let i = 0; i < 5; i += 1) { await page.key('Tab'); ptrap = ptrap && (await ev('T.trapOK()')); }
  check('palette: focus is trapped', ptrap);
  await ev("document.querySelector('#pal-input').focus()");
  await page.key('ArrowDown'); await page.key('ArrowDown'); await page.key('ArrowUp');
  check('palette: arrow keys move the selection', await ev("document.querySelector('#pal-list [aria-selected=true]').id === 'pal-o-1' && document.querySelector('#pal-input').getAttribute('aria-activedescendant') === 'pal-o-1'"));
  await page.key('Escape'); await page.sleep(120);
  check('palette: Esc closes and restores focus', await ev("!document.querySelector('#palette').open && document.activeElement.matches('.top .btn--ink')"));
  await page.key('k', { ctrl: true }); await page.sleep(120);
  check('palette: Ctrl+K opens it too', await ev("document.querySelector('#palette').open"));
  await page.type('lumen'); await page.sleep(80);
  check('palette: typing filters commands', (await ev("document.querySelectorAll('#pal-list li[data-i]').length")) === 1);
  await page.key('Enter'); await page.waitFor("location.hash === '#/audit/demo-lumen'");
  check('palette: Enter runs the command (opens a demo)', true);
  await ev(HELPERS);
  await page.key('k', { meta: true }); await page.sleep(100);
  check('palette: audit commands appear inside an audit (print, verdict card, report, receipts)', await ev("(() => { const t = [...document.querySelectorAll('#pal-list li')].map((l) => l.textContent).join('|'); return /Print report/.test(t) && /Verdict card/.test(t) && /Report preview/.test(t) && /Edit findings/.test(t) && /Download verdict card/.test(t) && /Copy verdict text/.test(t); })()"));
  await page.type('verdict card'); await page.sleep(60);
  await page.key('Enter'); await page.waitFor("location.hash === '#/audit/demo-lumen/verdict'");
  check('palette: navigates to the verdict card', true);
  await ev("window.__printed = 0; window.print = () => { window.__printed += 1; }");
  await page.key('k', { ctrl: true }); await page.sleep(100);
  await page.type('print'); await page.sleep(60); await page.key('Enter');
  await page.waitFor("location.hash === '#/audit/demo-lumen/report' && window.__printed === 1", 4000).catch(() => {});
  check('palette: Print opens the report and calls print', (await ev('window.__printed')) === 1);

  /* 10. Persistence + safe clear */
  await open('');
  check('persistence: client audit listed after reload', await ev("[...document.querySelectorAll('#app .acard')].some((c) => /Northwind Traders/.test(c.textContent) && /Client audit/.test(c.textContent))"));
  const keys = await ev('Object.keys(localStorage)');
  check('persistence: only auditloop_* keys written', keys.filter((k) => k !== 'other_app_key').length > 0 && keys.filter((k) => k !== 'other_app_key').every((k) => k.startsWith('auditloop_')), keys);
  R.storageKeys = keys.filter((k) => k !== 'other_app_key');
  await page.click('[data-action="clear-data"]'); await page.sleep(120);
  check('clear: asks for confirmation in a modal dialog, focus on Cancel', await ev("document.querySelector('#confirm').open && document.activeElement.id === 'confirm-cancel'"));
  await page.key('Escape'); await page.sleep(100);
  check('clear: Esc cancels and keeps data', await ev("!document.querySelector('#confirm').open && Object.keys(localStorage).some((k) => k === 'auditloop_audits')"));
  await page.click('[data-action="clear-data"]'); await page.sleep(100);
  await page.click('#confirm-ok'); await page.sleep(200);
  check('clear: removes AuditLoop data only', await ev("Object.keys(localStorage).filter((k) => k.startsWith('auditloop_')).length === 0 && localStorage.getItem('other_app_key') === 'untouched'"), await ev('Object.keys(localStorage)'));
  check('clear: demos remain (6) and client audits are gone', await ev("document.querySelectorAll('#demo-grid .acard').length === 6 && !/Northwind/.test(document.querySelector('#app').textContent)"));

  /* 11. Error state */
  await open('#/audit/does-not-exist');
  check('error state: unknown audit shows a recoverable message', await ev("/not found/i.test(document.querySelector('#app h1').textContent) && !!document.querySelector('#app a[href=\"#/\"]')"));

  /* 12. Requests, console, CSP */
  const external = page.requests.filter((u) => !u.startsWith(URL0) && !u.startsWith('about:') && !u.startsWith('blob:') && !u.startsWith('data:'));
  check('zero external requests', external.length === 0, external);
  check('fonts are self-hosted and loaded', page.requests.some((u) => u.endsWith('inter-latin-wght-normal.woff2')) && (await ev("document.fonts.check('16px Inter') && document.fonts.check('16px \"IBM Plex Mono\"')")));
  check('CSP meta is self-only (plus connect-src to www.googleapis.com) with no unsafe-inline / unsafe-eval', await ev("(() => { const c = document.querySelector('meta[http-equiv=\"Content-Security-Policy\"]').content; return /default-src 'self'/.test(c) && !/unsafe|\\*/.test(c) && c.split(' https://www.googleapis.com').join('').split(' https://dns.google').join('').indexOf('http') === -1 && c.split('http').length === 3 && document.querySelectorAll('style, [style], script:not([src])').length === 0; })()"), await ev("document.querySelectorAll('style, [style], script:not([src])').length"));
  check('zero console errors', page.consoleErrors.length === 0, page.consoleErrors);
  check('zero CSP violations', page.cspViolations.length === 0, page.cspViolations);
  R.consoleErrors = page.consoleErrors.length;
  R.cspViolations = page.cspViolations.length;
  R.externalRequests = external.length;
  await page.close();

  /* 13. Reduced motion + reveal fail-safes (separate pages) */
  const rm = await browser.newPage({ width, height: HEIGHT[width], mobile, reducedMotion: true });
  await rm.goto(`${URL0}#/audit/demo-fernbrook`);
  check('reduced motion: all content visible immediately, rings at final value', await rm.eval("[...document.querySelectorAll('.reveal')].length > 5 && [...document.querySelectorAll('.reveal')].every((e) => getComputedStyle(e).opacity === '1' && getComputedStyle(e).transform === 'none') && [...document.querySelectorAll('.dial[data-score]:not([data-score=\"\"])')].every((d) => d.querySelector('.dial__num').textContent === d.dataset.score) && !document.documentElement.classList.contains('js-motion')"));
  await rm.click('[data-action="receipt"]'); await rm.sleep(60);
  check('reduced motion: drawer opens without animation', await rm.eval("getComputedStyle(document.querySelector('#drawer')).animationName === 'none' || parseFloat(getComputedStyle(document.querySelector('#drawer')).animationDuration) < 0.01"));
  check('reduced motion: zero console errors / CSP violations', rm.consoleErrors.length + rm.cspViolations.length === 0, [...rm.consoleErrors, ...rm.cspViolations]);
  R.consoleErrors += rm.consoleErrors.length; R.cspViolations += rm.cspViolations.length;
  await rm.close();

  const noIO = await browser.newPage({ width, height: HEIGHT[width], mobile });
  await noIO.send('Page.addScriptToEvaluateOnNewDocument', { source: 'delete window.IntersectionObserver;' });
  await noIO.goto(URL0);
  check('reveal fail-safe: without IntersectionObserver nothing is hidden', await noIO.eval("typeof IntersectionObserver === 'undefined' && [...document.querySelectorAll('.reveal')].length > 5 && [...document.querySelectorAll('.reveal')].every((e) => getComputedStyle(e).opacity === '1')"));
  await noIO.close();

  const io = await browser.newPage({ width, height: HEIGHT[width], mobile });
  await io.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__io = []; const O = window.IntersectionObserver; window.IntersectionObserver = function (cb, opts) { window.__io.push(opts && opts.threshold); return new O(cb, opts); };" });
  await io.goto(URL0);
  check('reveal: IntersectionObserver uses threshold 0', await io.eval('window.__io.length >= 1 && window.__io.every((t) => t === 0)'), await io.eval('JSON.stringify(window.__io)'));
  await io.idle(8000); // condition wait: the fail-safe has revealed everything and transitions have ended
  check('reveal fail-safe: below-the-fold content becomes visible without scrolling', await io.eval("[...document.querySelectorAll('.reveal')].every((e) => getComputedStyle(e).opacity === '1')"));
  check('motion: animations and transitions use transform/opacity only', await io.eval("(() => { const bad = []; for (const sheet of document.styleSheets) for (const rule of sheet.cssRules) { const walk = (r) => { if (r.cssRules && !(r instanceof CSSStyleRule)) { if (r instanceof CSSKeyframesRule) { for (const k of r.cssRules) for (const p of k.style) if (!['transform', 'opacity'].includes(p)) bad.push(r.name + ':' + p); } else for (const c of r.cssRules) walk(c); } else if (r.style && r.style.transitionProperty) { r.style.transitionProperty.split(',').map((s) => s.trim()).forEach((p) => { if (!['transform', 'opacity', 'none'].includes(p)) bad.push(r.selectorText + ':' + p); }); } }; walk(rule); } return bad; })()").then((bad) => { if (bad.length) console.log(bad); return bad.length === 0; }));
  await io.close();

  const nojs = await browser.newPage({ width, height: HEIGHT[width], mobile });
  await nojs.send('Network.setBlockedURLs', { urls: ['*assets/js/app.js'] });
  await nojs.send('Page.navigate', { url: URL0 });
  await nojs.sleep(700);
  check('fail-safe: if the app script fails to load, an error message with the CTA is shown instead of a blank page', await nojs.eval("/could not start/i.test(document.querySelector('#app').textContent) && !!document.querySelector('#app a[href^=\"mailto:work@anuragtyagi.tech\"]')"), await nojs.eval("document.querySelector('#app').textContent.trim().slice(0, 120)"));
  await nojs.close();

  R.total = R.checks.length;
  R.passed = R.checks.filter((c) => c.ok).length;
  results.push(R);
  console.log(`  ${R.passed}/${R.total} checks passed | console errors ${R.consoleErrors} | CSP violations ${R.cspViolations} | external requests ${R.externalRequests} | min contrast ${R.minContrast}:1 | PNG ${R.png}`);
}

/* static palette contrast on the canvas colour */
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
const CANVAS = [247, 246, 242];
const paletteContrast = Object.fromEntries(Object.entries({ ...PALETTE, 'cobalt text (#1A44C0)': [26, 68, 192], 'ink (#111315)': [17, 19, 21], 'ochre spec-like (#B7791F), not used for text': [183, 121, 31] }).map(([k, v]) => [k, ratio(v, CANVAS)]));

await browser.close();
server.close();
const failed = results.flatMap((r) => r.failed.map((f) => `[${r.width}] ${f}`));
writeFileSync(fileURLToPath(new URL('./e2e-results.json', import.meta.url)), `${JSON.stringify({ widths: results.map(({ checks, ...r }) => r), paletteContrastOnCanvas: paletteContrast, checks: Object.fromEntries(results.map((r) => [r.width, r.checks.map((c) => `${c.ok ? 'PASS' : 'FAIL'} ${c.name}`)])) }, null, 2)}\n`);
console.log('\nPalette contrast on #F7F6F2:', JSON.stringify(paletteContrast));
console.log('\nwidth | checks | console errors | CSP violations | external requests');
results.forEach((r) => console.log(`${String(r.width).padStart(5)} | ${r.passed}/${r.total} | ${r.consoleErrors} | ${r.cspViolations} | ${r.externalRequests}`));
if (failed.length) { console.log(`\n${failed.length} FAILED:\n${failed.join('\n')}`); process.exit(1); }
console.log('\nALL E2E CHECKS PASSED');
