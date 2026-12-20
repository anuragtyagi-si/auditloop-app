// v2.1 checks: the Gemini critique items (P0-P2), each asserted at 1920, 390 and 320 px.
// Run: node tests/v21.mjs   (writes tests/v21-results.json and the exported verdict PNGs in screenshots/)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
import { startServer } from './serve.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SHOTS = `${ROOT}screenshots/`;
mkdirSync(SHOTS, { recursive: true });
const WIDTHS = process.env.WIDTHS ? process.env.WIDTHS.split(',').map(Number) : [1920, 390, 320];
const HEIGHT = { 1920: 1080, 390: 844, 320: 640 };
const MAIL = 'mailto:work@anuragtyagi.tech';
const LONG = 'Wolverhampton-and-District-Co-operative-Horticultural-Supplies-and-Allotment-Holders-Association Trading Limited';
const LONGWORD = 'Supercalifragilisticexpialidocious'.repeat(4);

// Records what the canvas draws and what gets exported, stubs print, and keeps mailto/download clicks on the page.
const INJECT = `(() => {
  const t = { texts: [], blobs: [], mailto: [], dl: [], print: 0, share: [] };
  window.__t = t;
  window.print = () => { t.print += 1; };
  const ft = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
    const w = this.measureText(text).width;
    const left = this.textAlign === 'right' ? x - w : this.textAlign === 'center' ? x - w / 2 : x;
    t.texts.push({ text: String(text), left, right: left + w, y, font: this.font, cw: this.canvas.width });
    return ft.apply(this, arguments);
  };
  const tb = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (cb, type) { t.blobs.push({ w: this.width, h: this.height, url: this.toDataURL('image/png'), bar: this.width === 2400 ? t.bar(this) : null }); return tb.call(this, cb, type); };
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    const h = a.getAttribute('href') || '';
    if (h.startsWith('mailto:')) { e.preventDefault(); t.mailto.push(h); }
    else if (a.hasAttribute('download')) { e.preventDefault(); t.dl.push(a.getAttribute('download')); }
  }, true);
  t.vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  t.q = (h) => { const p = new URLSearchParams(h.split('?')[1] || ''); return { to: h.split('?')[0], subject: p.get('subject') || '', body: p.get('body') || '' }; };
  // Reads the provenance bar row of the last 2x canvas: pixel count and number of separate runs per colour.
  t.bar = (canvas) => {
    const d = canvas.getContext('2d').getImageData(0, 548 * 2, canvas.width, 1).data;
    const near = (i, c) => Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]) < 60;
    const C = { measured: [95, 212, 196], assessed: [185, 181, 255], demo: [242, 194, 97] };
    const out = {};
    for (const [k, c] of Object.entries(C)) { let px = 0, runs = 0, on = false, first = -1, last = -1; for (let x = 0; x < canvas.width; x += 1) { const hit = near(x * 4, c); if (hit) { px += 1; if (first < 0) first = x; last = x; } if (hit && !on) runs += 1; on = hit; } out[k] = { px, runs, span: last - first + 1 }; }
    return out;
  };
})();`;

const pngSize = (dataUrl) => { const b = Buffer.from(dataUrl.split(',')[1], 'base64'); return { sig: b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', w: b.readUInt32BE(16), h: b.readUInt32BE(20), buf: b }; };

const { server, port } = await startServer();
const URL0 = `http://127.0.0.1:${port}/`;
const browser = await launch();
const all = [];
let bad = 0;

for (const width of WIDTHS) {
  const mobile = width < 720;
  const R = { width, checks: [], failed: [] };
  const check = (name, ok, detail = '') => {
    R.checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
    if (!ok) { R.failed.push(name); console.log(`  FAIL [${width}] ${name}`, typeof detail === 'string' ? detail : JSON.stringify(detail)); }
  };
  const page = await browser.newPage({ width, height: HEIGHT[width], mobile });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: INJECT });
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  const ev = (e) => page.eval(e);
  const open = async (hash) => { await page.goto(URL0 + hash); await page.settle(); };
  const click = async (sel) => { await page.click(sel); await page.settle(); };
  const overflow = async (where) => {
    const o = await ev("(() => { const iw = document.documentElement.clientWidth; const out = []; document.querySelectorAll('body *').forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && r.right > iw + 1) { const p = e.parentElement.getBoundingClientRect(); if (p.right <= iw + 1) out.push(e.tagName + '.' + String(e.className).slice(0, 40) + ' ' + Math.round(r.right)); } }); return { over: document.documentElement.scrollWidth - iw, who: out.slice(0, 6) }; })()");
    check(`no horizontal overflow: ${where}`, o.over <= 0, o);
  };
  console.log(`\n== v2.1 checks ${width}px ==`);

  /* seed a client audit with deliberately long strings */
  await open('');
  await page.send('Runtime.evaluate', { awaitPromise: true, expression: `import('/assets/js/core.js').then((C) => {
    const store = C.createStore(localStorage);
    const f = (title, o) => ({ title, detail: 'Detail. '.repeat(30), evidence: 'Observed on the live page by hand. '.repeat(40), category: 'conversion', severity: 'high', impact: 4, effort: 2, ...o });
    const a = C.sanitizeAudit({ id: 'a-long', name: ${JSON.stringify(LONG)}, url: 'https://www.' + 'very-long-subdomain-'.repeat(6) + 'example-client.co.uk/shop', visitors: 250000, convRate: 1.2, aov: 1840, currency: 'GBP',
      measured: { performance: { value: 37, source: 'Lab run by the auditor on a throttled mid-range phone profile, three runs averaged, 14 December' } },
      findings: [
        f(${JSON.stringify(LONGWORD)}, { severity: 'critical', impact: 5 }),
        f('The checkout page asks for the delivery address twice and then loses the basket if the customer goes back to change the quantity of any single item in it', {}),
        f('Category pages show out-of-stock products first and there is no way to filter them out without reloading the whole page from the beginning again', { category: 'performance', basis: 'measured', source: 'Auditor stopwatch, five runs' }),
        f('No delivery prices anywhere before the final step', { category: 'trust', impact: 3, effort: 4 }),
        f('Alt text missing on most product photos', { category: 'accessibility', severity: 'low', impact: 2, effort: 1 }),
        f('Footer copyright year is out of date', { category: 'trust', severity: 'low', impact: 1, effort: 4 }),
      ] });
    store.saveAudits(C.persistable([a]));
    return true;
  })` });
  await page.send('Page.reload'); await page.waitFor('window.__auditloopReady === true && !!window.__t'); await page.settle();

  /* P0-1 deterministic: fonts are loaded before anything is measured */
  await open('#/audit/a-long');
  check('P0-1 fonts: Inter and IBM Plex Mono are loaded (document.fonts.ready awaited) before assertions', await ev("document.fonts.status === 'loaded' && document.fonts.check('700 16px Inter') && document.fonts.check('600 16px \"IBM Plex Mono\"') && [...document.fonts].some((f) => f.family.includes('Inter') && f.status === 'loaded')"));
  await overflow('long-string overview');

  /* P0-4 tier CTAs */
  const tiers = await ev("[...document.querySelectorAll('#app .tier')].map((t) => { const a = t.querySelector('[data-tier-cta]'); return { id: t.dataset.tier, name: t.querySelector('.tier__name').textContent, n: t.querySelectorAll('.fix').length, first: (t.querySelector('.fix__title') || {}).textContent || '', href: a ? a.getAttribute('href') : null, h: a ? Math.round(a.getBoundingClientRect().height) : 0, q: a ? __t.q(a.getAttribute('href')) : null }; })");
  const sentence = await ev("document.querySelector('#verdict-sentence').textContent.trim()");
  check('P0-4 tier CTAs: four tiers, every tier with fixes has its own CTA', tiers.length === 4 && tiers.filter((t) => t.n > 0).length >= 3 && tiers.every((t) => (t.n > 0) === !!t.href), tiers.map((t) => `${t.name}:${t.n}:${!!t.href}`).join(' '));
  check('P0-4 tier CTAs: mailto to work@anuragtyagi.tech, subject names the tier', tiers.filter((t) => t.href).every((t) => t.q.to === MAIL && t.q.subject.includes(`"${t.name}"`)));
  check('P0-4 tier CTAs: body carries the verdict and that tier\'s top fix', tiers.filter((t) => t.href).every((t) => t.q.body.includes(sentence) && t.q.body.includes(t.first.trim()) && t.q.body.includes(t.name)));
  check('P0-4 tier CTAs: at least 44px tall', tiers.filter((t) => t.href).every((t) => t.h >= 44), tiers.map((t) => t.h).join());
  const m0 = await ev('__t.mailto.length');
  await click('[data-tier-cta="do-first"]');
  check('P0-4 tier CTAs: clicking fires that mailto (intercepted, nothing sent)', (await ev('__t.mailto.length')) === m0 + 1 && (await ev('__t.mailto.at(-1)')) === tiers.find((t) => t.id === 'do-first').href);

  /* P1-8 three-action bar */
  const acts = async () => ev("[...document.querySelectorAll('#app .actions')].filter(__t.vis).map((b) => [...b.querySelectorAll('[data-act]')].map((x) => x.dataset.act).join())");
  check('P1-8 action bar: Email, Share, Print in that order on the overview', (await acts()).every((a) => a === 'email,share,print') && (await acts()).length === 1, await acts());
  if (mobile) {
    const bar = await ev("(() => { const b = document.querySelector('#mcta'); const r = b.getBoundingClientRect(); const items = [...b.querySelectorAll('[data-act]')].map((x) => { const q = x.getBoundingClientRect(); return { act: x.dataset.act, h: Math.round(q.height), w: Math.round(q.width), l: q.left, r: q.right, clipped: x.scrollWidth > x.clientWidth + 1 }; }); return { pos: getComputedStyle(b).position, bottom: Math.round(r.bottom), top: r.top, ih: innerHeight, iw: innerWidth, items }; })()");
    check('P1-8 action bar: sticky mobile bar holds the same three actions, fixed to the bottom', bar.pos === 'fixed' && bar.bottom === bar.ih && bar.items.map((i) => i.act).join() === 'email,share,print', bar);
    check('P1-8 action bar: mobile targets are at least 44px, inside the viewport, labels not clipped', bar.items.every((i) => i.h >= 44 && i.w >= 44 && i.l >= 0 && i.r <= bar.iw && !i.clipped), bar.items);
    await ev('window.scrollTo(0, document.documentElement.scrollHeight)'); await page.settle();
    check('P1-8 action bar: at the end of the page the bar does not cover the last content', await ev("(() => { const els = [...document.querySelectorAll('.foot a, .foot button, .foot p')].filter(__t.vis); const top = document.querySelector('#mcta').getBoundingClientRect().top; return els.every((e) => e.getBoundingClientRect().bottom <= top + 1); })()"));
    await ev('window.scrollTo(0, 0)');
  } else check('P1-8 action bar: mobile bar hidden on desktop', await ev("getComputedStyle(document.querySelector('#mcta')).display === 'none'"));

  /* P2-11 share with fallback, P2-12 copy summary */
  await ev("Object.defineProperty(navigator, 'share', { configurable: true, value: (d) => { __t.share.push(d); return Promise.resolve(); } })");
  await click('#app [data-action="share"]'); await page.waitFor("/Shared/.test(document.querySelector('#act-status').textContent)").catch(() => {});
  check('P2-11 share: uses navigator.share with the verdict text when available', await ev(`__t.share.length === 1 && __t.share[0].text.includes(${JSON.stringify(sentence)}) && /Shared/.test(document.querySelector('#act-status').textContent)`));
  await ev("Object.defineProperty(navigator, 'share', { configurable: true, value: () => Promise.reject(new DOMException('cancelled', 'AbortError')) }); document.querySelectorAll('.toast').forEach((x) => x.remove())");
  await click('#app [data-action="share"]'); await page.waitFor("/cancelled/i.test(document.querySelector('#act-status').textContent)").catch(() => {});
  check('P2-11 share: cancelling shows no error and no toast', await ev("/cancelled/i.test(document.querySelector('#act-status').textContent) && document.querySelectorAll('.toast').length === 0") && page.consoleErrors.length === 0);
  await ev("Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }); navigator.clipboard.writeText('')");
  await click('#app [data-action="share"]'); await page.waitFor("/copied/i.test(document.querySelector('#act-status').textContent)").catch(() => {});
  check('P2-11 share: without navigator.share it falls back to copying the verdict text', (await ev('navigator.clipboard.readText()')).includes(sentence) && await ev("/copied/i.test(document.querySelector('#act-status').textContent)"));
  await ev("navigator.clipboard.writeText('')");
  await click('#app [data-action="copy-summary"]'); await page.waitFor("/summary copied/i.test(document.querySelector('#act-status').textContent)").catch(() => {});
  const sum = await ev('navigator.clipboard.readText()');
  check('P2-12 copy summary: clipboard holds verdict, scores with provenance, tiered fixes and CTA; success shown', sum.includes(sentence) && /never combined into one number/.test(sum) && /Category scores:/.test(sum) && !/overall/i.test(sum) && /Performance: 37\/100, Critical \[Measured\]/.test(sum) && /\[Assessed\]/.test(sum) && /Do first:/.test(sum) && /work@anuragtyagi\.tech/.test(sum) && await ev("/summary copied/i.test(document.querySelector('#act-status').textContent)"), sum.slice(0, 400));
  check('P2-12 copy summary: no percentage-lift claim in the summary', !/[+][0-9.]+\s?%|[0-9.]+\s?%\s*(lift|uplift|increase|more|boost|growth)/i.test(sum));

  /* P0-3 receipts drawer */
  await ev("document.querySelectorAll('.toast').forEach((x) => x.remove()); window.scrollTo(0, 300)");
  const fixId = await ev("document.querySelectorAll('#app .fix')[1].dataset.fix");
  await ev(`document.querySelector('#fix-${fixId} [data-action=receipt]').focus()`);
  await page.key('Enter');
  await page.waitFor("document.querySelector('#drawer').open"); await page.idle();
  const y0 = await ev('scrollY');
  const d = await ev("(() => { const el = document.querySelector('#drawer'); const r = el.getBoundingClientRect(); const body = el.querySelector('.drawer__body'); const cs = getComputedStyle(el); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), h: r.height, iw: innerWidth, ih: innerHeight, modal: el.matches(':modal'), aria: el.getAttribute('aria-modal'), maxH: cs.maxHeight, scrolls: body.scrollHeight > body.clientHeight + 20, oy: getComputedStyle(body).overflowY, lock: getComputedStyle(document.documentElement).overflowY, focusIn: el.contains(document.activeElement) }; })()");
  check('P0-3 drawer: modal dialog, aria-modal, focus moved inside', d.modal && d.aria === 'true' && d.focusIn, d);
  if (mobile) {
    check('P0-3 drawer: true bottom sheet (full width, anchored to the bottom edge)', d.l === 0 && d.r === d.iw && d.b === d.ih && d.t > 0, d);
    check('P0-3 drawer: height capped at 88dvh', d.h <= d.ih * 0.88 + 1 && d.h >= d.ih * 0.5, d);
  } else check('P0-3 drawer: right slide-over on desktop, full height', d.r === d.iw && d.t === 0 && d.b === d.ih && d.l > d.iw / 2, d);
  check('P0-3 drawer: long receipt scrolls inside the drawer', d.scrolls && d.oy === 'auto', d);
  for (const [wx, wy] of [[20, 20], [Math.round(width / 2), 30]]) await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: wx, y: wy, deltaX: 0, deltaY: 600 });
  await page.settle();
  check('P0-3 drawer: page behind is scroll-locked while open', d.lock === 'hidden' && (await ev('scrollY')) === y0, { lock: d.lock, y0, y: await ev('scrollY') });
  await ev("(() => { const b = document.querySelector('#drawer .drawer__body'); b.scrollTop = b.scrollHeight; })()"); await page.settle();
  check('P0-3 drawer: close button stays visible after scrolling the receipt to the end', await ev("(() => { const b = document.querySelector('#drawer [data-action=drawer-close]').getBoundingClientRect(); const dr = document.querySelector('#drawer').getBoundingClientRect(); const body = document.querySelector('#drawer .drawer__body'); return body.scrollTop > 0 && b.top >= dr.top && b.bottom <= innerHeight && b.height >= 44 && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2).closest('[data-action=drawer-close]') !== null; })()"));
  let trapped = true;
  for (let i = 0; i < 7; i += 1) { await page.key('Tab'); trapped = trapped && await ev("document.querySelector('#drawer').contains(document.activeElement)"); }
  for (let i = 0; i < 4; i += 1) { await page.key('Tab', { shift: true }); trapped = trapped && await ev("document.querySelector('#drawer').contains(document.activeElement)"); }
  check('P0-3 drawer: focus trapped (7 Tab, 4 Shift+Tab)', trapped);
  await page.key('Escape'); await page.waitFor("!document.querySelector('#drawer').open && !document.documentElement.classList.contains('is-locked')").catch(() => {});
  check('P0-3 drawer: Esc closes, focus returns to the Receipt button, scroll lock released', await ev(`!document.querySelector('#drawer').open && document.activeElement === document.querySelector('#fix-${fixId} [data-action=receipt]') && getComputedStyle(document.documentElement).overflowY !== 'hidden'`), await ev("({ open: document.querySelector('#drawer').open, active: (document.activeElement.className || document.activeElement.tagName) + ' ' + (document.activeElement.dataset.id || ''), lock: getComputedStyle(document.documentElement).overflowY })"));

  /* P2-10 receipt <-> fix crosslink */
  await page.key('Enter'); await page.waitFor("document.querySelector('#drawer').open");
  check('P2-10 crosslink: a fix opens its own receipt', await ev(`document.querySelector('#drawer [data-receipt]').dataset.receipt === 'finding:${fixId}'`));
  await click('#drawer [data-action="goto-fix"]'); await page.waitFor("!document.querySelector('#drawer').open").catch(() => {});
  check('P2-10 crosslink: receipt jumps to its fix, which takes focus, is highlighted and in view', await ev(`(() => { const f = document.querySelector('#fix-${fixId}'); const r = f.getBoundingClientRect(); return !document.querySelector('#drawer').open && document.activeElement === f && f.classList.contains('is-hit') && r.top >= 0 && r.top < innerHeight && getComputedStyle(f).outlineStyle !== 'none'; })()`));
  await page.screenshot(`${SHOTS}${width}-crosslink-highlight.png`);

  /* P1-6 tabular numerals */
  check('P1-6 tabular-nums on scores, prices and body text', await ev("['body', '.dial__num', '.fix__rev', '.tier__count'].every((s) => { const el = document.querySelector(s); return el && getComputedStyle(el).fontVariantNumeric.includes('tabular-nums'); })"), await ev("['body', '.dial__num', '.fix__rev', '.tier__count'].map((s) => { const el = document.querySelector(s); return s + ':' + (el ? getComputedStyle(el).fontVariantNumeric : 'missing'); }).join(' ')"));

  /* long strings elsewhere */
  await open('#/audit/a-long/findings'); await overflow('long-string findings editor');
  await open('#/audit/a-long/report'); await overflow('long-string report');
  check('P1-8 action bar: same three actions on the report', (await acts()).join('|') === 'email,share,print', await acts());

  /* P1-7 colophon + P1-5 print pagination */
  const colo = async () => ev("(() => { const c = document.querySelector('#app [data-colophon]'); if (!c || !__t.vis(c)) return null; const row = (k) => c.querySelector('.prov-' + k); return { m: !!row('measured') && getComputedStyle(row('measured')).borderLeftStyle === 'solid' && /Measured/.test(row('measured').textContent), a: !!row('assessed') && getComputedStyle(row('assessed')).borderLeftStyle === 'dashed' && /Assessed/.test(row('assessed').textContent), demo: !!row('demo') && getComputedStyle(row('demo')).borderLeftStyle === 'dotted' && /Fictional demo/.test(row('demo').textContent), hasDemo: !!row('demo') }; })()");
  let c = await colo();
  check('P1-7 colophon on the report: Measured solid + Assessed dashed with labels and meaning; no demo row on a client audit', !!c && c.m && c.a && !c.hasDemo, c);
  await page.send('Emulation.setEmulatedMedia', { media: 'print' }); await page.settle();
  c = await colo();
  check('P1-7 colophon survives print (labels + line styles)', !!c && c.m && c.a, c);
  const pr = await ev("(() => { const cs = (s) => getComputedStyle(document.querySelector(s)); return { fix: cs('#sheet .fix').breakInside, rcpt: cs('#sheet .appendix .rcpt').breakInside, next: cs('#sheet .next').breakInside, h2: cs('#sheet h2').breakAfter, tier: cs('#sheet .tier__head').breakAfter, app: cs('#sheet .appendix').breakBefore, orphans: cs('#sheet p').orphans, hiddenBits: ['.top', '.foot', '#mcta', '.actions', '.tier__cta', '.tabs'].every((s) => !__t.vis(document.querySelector(s))) }; })()");
  check('P1-5 print: fix cards, receipts and the CTA block are not split across pages', pr.fix === 'avoid' && pr.rcpt === 'avoid' && pr.next === 'avoid', pr);
  check('P1-5 print: headings are kept with what follows (no orphaned headings), orphans/widows 3', pr.h2 === 'avoid' && pr.tier === 'avoid' && String(pr.orphans) === '3', pr);
  check('P1-5 print: receipts appendix starts on a new page; app chrome and buttons hidden', pr.app === 'page' && pr.hiddenBits, pr);
  const css = readFileSync(`${ROOT}assets/css/print.css`, 'utf8');
  check('P1-5 print: @page A4 with a page-number footer rule', /@page\s*\{[^}]*size:\s*A4/.test(css) && /@bottom-right\s*\{[^}]*counter\(page\)[^}]*counter\(pages\)/.test(css));
  const pdf = await page.pdf();
  writeFileSync(`${SHOTS}${width}-long-strings-report-print.pdf`, pdf);
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
  check('P1-5 print: PDF renders as a multi-page dossier', pdf.subarray(0, 5).toString() === '%PDF-' && pages >= 3, pages);
  R.pdfPages = pages;
  await page.send('Emulation.setEmulatedMedia', { media: '' }); await page.settle();

  /* P0-2 verdict PNG */
  const exportCard = async (hash, action, file) => {
    await open(hash); await page.idle();
    await ev('__t.texts.length = 0; __t.blobs.length = 0; __t.dl.length = 0; true');
    await click(`[data-action="${action}"]`);
    await page.waitFor('__t.dl.length > 0 && __t.blobs.length > 0');
    const out = await ev(`(() => { const b = __t.blobs.at(-1); const big = __t.texts.filter((x) => x.cw === 2400); const sent = big.filter((x) => /^(bold|700)/.test(x.font) && parseFloat(x.font.match(/([0-9.]+)px/)[1]) >= 34 && Math.round(x.left) === 64); return { w: b.w, h: b.h, url: b.url, bar: b.bar, dl: __t.dl.at(-1), n: big.length, minLeft: Math.min(...big.map((x) => x.left)), maxRight: Math.max(...big.map((x) => x.right)), maxY: Math.max(...big.map((x) => x.y)), lines: sent.length, texts: big.map((x) => x.text), status: document.querySelector('#card-status').textContent }; })()`);
    const png = pngSize(out.url);
    writeFileSync(`${SHOTS}${file}`, png.buf);
    return { ...out, url: undefined, png: { sig: png.sig, w: png.w, h: png.h } };
  };
  await open('#/audit/a-long/verdict'); await overflow('long-string verdict card');
  check('P1-7 colophon on the verdict view', !!(await colo()));
  check('P1-8 action bar: same three actions on the verdict view', (await acts()).join('|') === 'email,share,print', await acts());
  const one = await exportCard('#/audit/a-long/verdict', 'card-png', `verdict-card-export-long-strings-${width}w-1200x630.png`);
  check('P0-2 PNG: drawn on a 2400 x 1260 backing canvas, exported file is exactly 1200 x 630', one.n > 10 && one.png.sig && one.png.w === 1200 && one.png.h === 630 && /1200x630\.png$/.test(one.dl) && /1200 × 630/.test(one.status), one);
  check('P0-2 PNG: with long strings every text run stays inside the 64px margins (64..1136, above 630)', one.minLeft >= 63.5 && one.maxRight <= 1136.5 && one.maxY <= 612, { minLeft: one.minLeft, maxRight: one.maxRight, maxY: one.maxY });
  check('P0-2 PNG: verdict clamped to at most 3 lines; long name and fix titles end in an ellipsis', one.lines >= 1 && one.lines <= 3 && one.texts.filter((t) => t.endsWith('…')).length >= 3, { lines: one.lines, ell: one.texts.filter((t) => t.endsWith('…')) });
  const two = await exportCard('#/audit/a-long/verdict', 'card-png2x', `verdict-card-export-long-strings-${width}w-2400x1260.png`);
  check('P0-2 PNG: 2x download is exactly 2400 x 1260', two.png.sig && two.png.w === 2400 && two.png.h === 1260 && /2400x1260\.png$/.test(two.dl), two.png);
  let bar = two.bar;
  check('P0-2 PNG provenance bar (client): Measured segment solid teal, Assessed segment dashed indigo, labelled, no Demo segment', bar.measured.px > 40 && bar.measured.runs === 1 && bar.assessed.px > 40 && bar.assessed.runs >= 4 && bar.demo.px === 0 && two.texts.some((t) => /^MEASURED · \d+/.test(t)) && two.texts.some((t) => /^ASSESSED · \d+/.test(t)) && !two.texts.some((t) => /DEMO/.test(t)), bar);
  const demo = await exportCard('#/audit/demo-fernbrook/verdict', 'card-png2x', 'verdict-card-export-demo-fernbrook-2400x1260.png');
  bar = demo.bar;
  check('P0-2 PNG provenance bar (demo): adds a dotted ochre Demo segment with a label; demo stamp kept', bar.demo.px > 20 && bar.demo.runs >= 10 && bar.assessed.runs >= 4 && demo.texts.includes('FICTIONAL DEMO') && demo.texts.some((t) => /^DEMO · INVENTED DATA/.test(t)), bar);
  check('P0-2 PNG (demo): text inside the margins', demo.minLeft >= 63.5 && demo.maxRight <= 1136.5, { minLeft: demo.minLeft, maxRight: demo.maxRight });
  const demo1 = await exportCard('#/audit/demo-fernbrook/verdict', 'card-png', 'verdict-card-export-demo-fernbrook-1200x630.png');
  check('P0-2 PNG (demo): 1200 x 630 export', demo1.png.w === 1200 && demo1.png.h === 630, demo1.png);

  /* P1-9 motion tokens */
  const app = readFileSync(`${ROOT}assets/css/app.css`, 'utf8');
  const decls = [...app.matchAll(/(?:^|[;{\s])(transition|animation)\s*:\s*([^;}]+)/g)].map((m) => ({ prop: m[1], val: m[2].trim() })).filter((x) => x.val !== 'none');
  const rawDur = decls.filter((x) => /(?<![\w-])\d*\.?\d+m?s\b/.test(x.val.replace(/var\([^)]*\)/g, '')));
  check('P1-9 motion tokens: every transition/animation duration is a --dur-* token', decls.length >= 10 && rawDur.length === 0 && decls.every((x) => /var\(--dur-/.test(x.val)), rawDur.concat(decls.filter((x) => !/var\(--dur-/.test(x.val))).slice(0, 4));
  const transProps = decls.filter((x) => x.prop === 'transition').flatMap((x) => x.val.split(',').map((p) => p.trim().split(/\s+/)[0]));
  check('P1-9 motion: transitions touch only transform and opacity', transProps.every((p) => p === 'transform' || p === 'opacity'), [...new Set(transProps)]);
  const kf = [...app.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)].map((m) => ({ name: m[1], props: [...new Set([...m[2].matchAll(/([a-z-]+)\s*:/g)].map((p) => p[1]))] }));
  check('P1-9 motion: keyframes animate only transform and opacity', kf.length >= 5 && kf.every((k) => k.props.every((p) => p === 'transform' || p === 'opacity')), kf.filter((k) => !k.props.every((p) => p === 'transform' || p === 'opacity')));
  check('P1-9 motion tokens: defined on :root', await ev("['--dur-fast', '--dur-base', '--dur-slow', '--dur-loop', '--ease'].every((t) => getComputedStyle(document.documentElement).getPropertyValue(t).trim() !== '')"));
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await page.settle();
  check('P1-9 motion tokens: prefers-reduced-motion sets every duration token to ~0', await ev("['--dur-fast', '--dur-base', '--dur-slow', '--dur-loop'].every((t) => getComputedStyle(document.documentElement).getPropertyValue(t).trim() === '.001ms')"), await ev("getComputedStyle(document.documentElement).getPropertyValue('--dur-base')"));
  await page.send('Emulation.setEmulatedMedia', { features: [] });
  check('P1-9 reveal fail-safe retained: IntersectionObserver threshold 0', /threshold:\s*0\s*\}/.test(readFileSync(`${ROOT}assets/js/app.js`, 'utf8')));

  /* home: sticky bar outside an audit */
  await open('#/');
  if (mobile) check('P1-8 action bar: outside an audit the mobile bar is the single email CTA', await ev("document.querySelectorAll('#mcta [data-act]').length === 1 && document.querySelector('#mcta a').getAttribute('href').startsWith('mailto:work@anuragtyagi.tech')"));
  await overflow('home with a long-named client audit');

  const ext = page.requests.filter((u) => !u.startsWith(URL0) && !u.startsWith('data:') && !u.startsWith('blob:'));
  check('zero console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3));
  check('zero CSP violations', page.cspViolations.length === 0, page.cspViolations.slice(0, 3));
  check('zero external requests', ext.length === 0, ext.slice(0, 3));
  R.total = R.checks.length; R.passed = R.total - R.failed.length;
  R.consoleErrors = page.consoleErrors.length; R.cspViolations = page.cspViolations.length; R.externalRequests = ext.length;
  console.log(`  ${R.passed}/${R.total} checks passed | console errors ${R.consoleErrors} | CSP violations ${R.cspViolations} | external requests ${R.externalRequests} | PDF pages ${R.pdfPages}`);
  bad += R.failed.length;
  all.push(R);
  await page.close();
}
writeFileSync(`${ROOT}tests/v21-results.json`, JSON.stringify(all, null, 2));
await browser.close();
server.close();
console.log(bad ? `\n${bad} v2.1 CHECK(S) FAILED` : '\nALL v2.1 CHECKS PASSED');
process.exit(bad ? 1 : 0);
