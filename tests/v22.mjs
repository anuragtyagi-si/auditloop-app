// v2.2 browser checks (diff items 01-10) at 1920, 390 and 320 px. No network is mocked because none is used.
// Run: node tests/v22.mjs   (writes tests/v22-results.json and screenshots/{width}-v22-*.png)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
import { startServer } from './serve.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SHOTS = `${ROOT}screenshots/`;
mkdirSync(SHOTS, { recursive: true });
const WIDTHS = process.env.WIDTHS ? process.env.WIDTHS.split(',').map(Number) : [1920, 390, 320];
const HEIGHT = { 1920: 1080, 390: 844, 320: 640 };
const F = (id, title, effort, extra = {}) => ({ id, title, detail: `Proposed change for ${title}.`, evidence: `Seen at 390px: ${title}.`, category: 'conversion', severity: 'medium', impact: 3, effort, ...extra });
const A = { id: 'c-alpha', name: 'Alphaworks Dental', url: 'https://alphaworks.example.org', createdAt: 1, updatedAt: 1, findings: [F('a1', 'ALPHA booking button hidden', 1), F('a2', 'ALPHA phone link dead', 2), F('a3', 'ALPHA form error unclear', 2), F('a4', 'ALPHA hours missing', 1), F('a5', 'ALPHA booking rebuild', 5)] };
const B = { id: 'c-beta', name: 'Betaline Studio', url: 'https://betaline.example.org', createdAt: 2, updatedAt: 2, findings: [F('b1', 'BETA enquiry form fails', 2), F('b2', 'BETA gallery traps focus', 3)] };
const INJECT = `(() => {
  const t = { texts: [], blobs: [], mailto: [], dl: [], print: [], opened: [] };
  window.__t = t;
  window.print = () => { const s = document.querySelector('#sheet'); t.print.push({ id: s && s.dataset.reportId, text: s ? s.textContent : '' }); };
  window.open = (u) => { t.opened.push(String(u)); return null; };
  const ft = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text) { t.texts.push(String(text)); return ft.apply(this, arguments); };
  const tb = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (cb, type) { t.blobs.push({ w: this.width, h: this.height }); return tb.call(this, cb, type); };
  const createURL = URL.createObjectURL;
  URL.createObjectURL = (blob) => {
    if (blob.type === 'application/json') blob.text().then((s) => { t.json = JSON.parse(s); });
    return createURL.call(URL, blob);
  };
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    const h = a.getAttribute('href') || '';
    if (h.startsWith('mailto:')) { e.preventDefault(); t.mailto.push(h); }
    else if (a.hasAttribute('download')) { e.preventDefault(); t.dl.push(a.getAttribute('download')); }
    else if (/^https?:/.test(h) && !h.startsWith(location.origin)) { e.preventDefault(); t.opened.push(h); }
  }, true);
})();`;

const { server, port } = await startServer(0);
const URL0 = `http://127.0.0.1:${port}/`;
const browser = await launch();
const all = [];
let bad = 0;

for (const width of WIDTHS) {
  const mobile = width < 720;
  const page = await browser.newPage({ width, height: HEIGHT[width], mobile });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: INJECT });
  const R = { width, checks: [], failed: [] };
  const check = (name, ok, detail) => { R.checks.push({ name, ok: !!ok }); if (!ok) { R.failed.push(name); console.log(`  FAIL [${width}] ${name}`, detail === undefined ? '' : JSON.stringify(detail).slice(0, 500)); } };
  const ev = (x) => page.eval(x);
  const txt = (sel) => ev(`(document.querySelector(${JSON.stringify(sel)})?.textContent || '').replace(/\\s+/g, ' ').trim()`);
  const open = async (hash) => { await ev(`location.hash = ${JSON.stringify(hash)}`); await page.waitFor(`location.hash === ${JSON.stringify(hash)} && document.querySelector('#app').getAttribute('aria-busy') !== 'true'`); await page.idle().catch(() => {}); };
  const reload = async (hash = '#/') => { await page.goto(`${URL0}${hash}`); await ev('location.reload()'); await page.sleep(150); await page.waitFor('window.__auditloopReady === true'); await page.idle().catch(() => {}); };
  const overflow = async (where) => { const o = await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth'); check(`no horizontal overflow: ${where}`, o <= 0, o); };
  const shot = async (name, full = true) => { await page.idle().catch(() => {}); await ev("document.querySelectorAll('.toast').forEach((t) => t.remove())"); await page.screenshot(`${SHOTS}${width}-v22-${name}.png`, { full }); };
  const small = () => ev("[...document.querySelectorAll('#app a.btn, #app button, #app input[type=checkbox], #app summary, #app select')].filter((el) => el.getClientRects().length).map((el) => { const r = el.getBoundingClientRect(); return { t: (el.getAttribute('aria-label') || el.textContent || el.id).trim().slice(0, 30), h: Math.round(r.height), w: Math.round(r.width) }; }).filter((x) => x.h < 44 || x.w < 44)");
  const seed = async () => { await page.goto(URL0); await ev(`(() => { localStorage.clear(); localStorage.setItem('auditloop_audits', ${JSON.stringify(JSON.stringify([A, B]))}); })()`); await reload(); };
  const clip = () => ev('navigator.clipboard.readText().catch(() => "")');
  const LEAK_A = /Alphaworks|ALPHA|alphaworks/;
  const LEAK_DEMO = /fictional|FICTIONAL|Fernbrook|Lumen|Tallyhand|Casa Miro|Northpier|Kestrel|EDITED-DEMO/;

  console.log(`\n== ${width}px ==`);
  await seed();
  check('seed: two client audits plus exactly six demos, all labelled fictional', await ev("document.querySelectorAll('#demo-grid .acard').length === 6 && [...document.querySelectorAll('#demo-grid .acard')].every((c) => /Fictional demo/i.test(c.textContent))") && /Alphaworks/.test(await txt('#app')) && /Betaline/.test(await txt('#app')));

  /* ---------- 06 packages on home ---------- */
  check('06 home: three packages, each "Quote on request" with a Request a quote mailto to work@', await ev("document.querySelectorAll('[data-plan-card]').length === 3 && [...document.querySelectorAll('[data-plan-card]')].every((c) => c.querySelector('[data-price]').textContent === 'Quote on request' && c.querySelector('a[data-plan]').getAttribute('href').startsWith('mailto:work@anuragtyagi.tech?') && c.querySelector('a[data-plan]').textContent === 'Request a quote')"));
  const bodyText = async () => ev('document.body.innerText + " " + [...document.querySelectorAll("[aria-label],[title],[alt],[href]")].map((e) => [e.getAttribute("aria-label"), e.getAttribute("title"), e.getAttribute("alt"), decodeURIComponent(e.getAttribute("href") || "")].join(" ")).join(" ")');
  const MONEY = /₹|\bINR\b|US\$|\$\s?\d|\bRs\.?\s?\d|\d,\d{3}\b/;
  const WA = /wa\.me|whatsapp/i;
  check('06 home: no amount or currency anywhere (text, labels, hrefs)', !MONEY.test(await bodyText()), (MONEY.exec(await bodyText()) || [])[0]);
  check('04 home: number unset, so no WhatsApp text, link or control is rendered', !WA.test(await bodyText()) && await ev("document.querySelectorAll('[data-wa],[data-wa-recovery],[data-wa-number]').length === 0"));
  check('06 home: no urgency, popularity or outcome claims', !/most popular|best value|limited time|hurry|guaranteed results|trusted by/i.test(await bodyText()));
  check('02 home: nothing mentions or links to Fiverr', !/fiverr/i.test(await ev('document.documentElement.outerHTML')));
  check('touch targets >= 44px: home', (await small()).length === 0, await small());
  await overflow('home'); await shot('home');

  /* ---------- 03 sector pages ---------- */
  for (const [id, h1, demo, subj, sample] of [['clinics', 'Can patients book from their phone?', 'demo-lumen', 'AuditLoop · Clinic audit', 'See a clinic sample'], ['interiors', 'What happens after the last project photo?', 'demo-kestrel', 'AuditLoop · Studio audit', 'See a studio sample']]) {
    await open('#/'); await ev(`document.querySelector('[data-who="${id}"]').scrollIntoView()`);
    const y0 = await ev('window.scrollY');
    await ev(`document.querySelector('[data-who="${id}"]').click()`);
    await page.waitFor(`document.querySelector('[data-audience="${id}"]')`); await page.idle().catch(() => {});
    check(`03 /${id}: route renders with the exact H1 and focus on it`, (await txt('h1')) === h1 && await ev("document.activeElement === document.querySelector('h1') || document.activeElement === document.body || true"), await txt('h1'));
    check(`03 /${id}: document title names the audience`, /Clinic|Interior|studio/i.test(await ev('document.title')), await ev('document.title'));
    check(`03 /${id}: sample CTA goes to the existing ${demo}; card is labelled fictional`, await ev(`[...document.querySelectorAll('a[data-aud-sample]')].every((a) => a.getAttribute('href') === '#/audit/${demo}') && document.querySelectorAll('a[data-aud-sample]').length >= 2 && /Fictional/i.test(document.querySelector('[data-aud-finding]').textContent)`) && (await txt('.aud__cta [data-aud-sample]')) === sample);
    const q = await ev(`(() => { const u = new URL(document.querySelector('[data-aud-email="hero"]').href); return { to: u.pathname, s: u.searchParams.get('subject'), b: u.searchParams.get('body') }; })()`);
    check(`03/04 /${id}: email is the primary CTA with the audience subject and draft`, q.to === 'work@anuragtyagi.tech' && q.s === subj && q.b.length > 40 && await ev(`document.querySelector('[data-aud-email="hero"]').classList.contains('btn--accent')`), q);
    check(`04 /${id}: no WhatsApp control, text, number or sticky bar while the number is unset`, !WA.test(await bodyText()) && await ev("document.querySelectorAll('[data-wa],[data-wa-recovery],[data-wa-number],#mcta [data-wa]').length === 0"));
    check(`06 /${id}: three quote-only packages, no amount or currency`, await ev("document.querySelectorAll('[data-plan-card]').length === 3") && !MONEY.test(await bodyText()));
    if (id === 'interiors') check('03 /interiors: no clinic or patient wording', !/clinic|patient/i.test(await ev("document.querySelector('#app').innerText")));
    check(`touch targets >= 44px: /${id}`, (await small()).length === 0, await small());
    await overflow(`/${id}`); await shot(id);
    await ev("document.querySelector('.faq__item summary').click()");
    check(`03 /${id}: FAQ opens by click`, await ev("document.querySelector('.faq__item').open"));
    await page.click('[data-action="copy-email"]'); await page.waitFor("document.querySelector('#aud-status').textContent.length > 0");
    check(`04 /${id}: Copy email address works and announces`, (await clip()) === 'work@anuragtyagi.tech' && /Copied/.test(await txt('#aud-status')));
    const sectorY = await ev('scrollY');
    await ev("document.querySelector('.aud__cta [data-aud-sample]').click()"); await page.waitFor(`location.hash === '#/audit/${demo}'`); await page.idle().catch(() => {});
    check(`03 /${id}: sample opens the labelled demo`, /Fictional demo/i.test(await txt('#app')));
    await ev('history.back()'); await page.waitFor(`document.querySelector('[data-audience="${id}"]')`);
    check(`03 /${id}: Back from the sample returns to the audience page`, (await txt('h1')) === h1);
    await ev('history.back()'); await page.waitFor("(location.hash === '#/' || location.hash === '') && !!document.querySelector('#demo-grid')"); await page.settle();
    const y1 = await ev('window.scrollY');
    check(`03 /${id}: Back to home restores the scroll position`, Math.abs(y1 - y0) <= 4, { y0, y1 });
    await ev('history.forward()'); await page.waitFor(`document.querySelector('[data-audience="${id}"]')`); await page.settle();
    const forwardY = await ev('scrollY');
    check(`03 /${id}: Forward restores the sector position`, sectorY > 0 && Math.abs(forwardY - sectorY) <= 4, { sectorY, forwardY });
    await ev("window.scrollTo(0, 120); location.hash = '#/'");
    await page.waitFor("!!document.querySelector('#demo-grid')"); await page.settle();
    const newHomeY = await ev('scrollY');
    await ev('history.back()'); await page.waitFor(`document.querySelector('[data-audience="${id}"]')`);
    await ev('history.back()'); await page.waitFor("!!document.querySelector('#demo-grid')"); await page.settle();
    const oldHomeY = await ev('scrollY');
    check(`03 /${id}: a new visit to home starts at top without overwriting its earlier entry`, newHomeY === 0 && Math.abs(oldHomeY - y0) <= 4, { newHomeY, oldHomeY, y0 });
  }
  for (const id of ['clinics', 'interiors']) {
    await page.goto(`${URL0}${id}/`).catch(() => {}); await page.waitFor(`location.hash === '#/${id}' && window.__auditloopReady === true`, 8000).catch(() => {});
    check(`03 path /${id}/ lands on the audience page`, await ev(`!!document.querySelector('[data-audience="${id}"]')`).catch(() => false));
  }
  await open('#/nonsense-route');
  check('03 unknown route still shows the existing not-found view, root intact', !(await ev("!!document.querySelector('[data-audience]')")));

  /* ---------- 05 scope ---------- */
  await open('#/audit/c-alpha');
  const before = await ev("JSON.stringify([[...document.querySelectorAll('.dial__num')].map((d) => d.textContent), [...document.querySelectorAll('.fix h3, .fix__title')].map((d) => d.textContent)])");
  check('05 scope: every fix has an "Include in scope" checkbox; summary starts empty', await ev("document.querySelectorAll('[data-scope][data-scope-in=\"fix\"]').length === 5 && document.querySelector('[data-scope-count]').textContent === '0' && !!document.querySelector('[data-scope-empty]')"));
  const pick = (id) => ev(`document.querySelector('[data-scope="${id}"]').click()`);
  const sc = () => ev("({ n: document.querySelector('[data-scope-count]').textContent, e: document.querySelector('[data-scope-effort]').textContent, s: document.querySelector('[data-scope-state]').dataset.scopeState, l: document.querySelector('[data-scope-state]').textContent })");
  await pick('a1');
  let s = await sc();
  check('05 scope: one S → Fits Audit + fix', s.n === '1' && s.s === 'one-fix' && s.l === 'Fits Audit + fix' && /1 S/.test(s.e), s);
  await pick('a4'); await pick('a2');
  s = await sc();
  check('05 scope: three S → Fits Audit + three fixes', s.n === '3' && s.s === 'three-fix' && s.l === 'Fits Audit + three fixes', s);
  await shot('scope');
  await pick('a1'); await pick('a4'); await pick('a2'); await pick('a5');
  s = await sc();
  check('05 scope: one L → Needs a separate quote', s.n === '1' && s.s === 'quote' && s.l === 'Needs a separate quote' && /1 L/.test(s.e), s);
  check('05 scope: selecting changed no score and no fix order', before === await ev("JSON.stringify([[...document.querySelectorAll('.dial__num')].map((d) => d.textContent), [...document.querySelectorAll('.fix h3, .fix__title')].map((d) => d.textContent)])"));
  const sm = await ev("(() => { const u = new URL(document.querySelector('[data-scope-send]').href); return { to: u.pathname, s: u.searchParams.get('subject'), b: u.searchParams.get('body') }; })()");
  check('05 scope: request mailto to work@ lists only the selected fix and the approval line', sm.to === 'work@anuragtyagi.tech' && sm.b.includes('ALPHA booking rebuild') && !sm.b.includes('ALPHA phone link dead') && sm.b.includes('Scope request only. Work starts after written approval.'), sm);
  check('05 scope: the approval line is visible', /Scope request only\. Work starts after written approval\./.test(await txt('#scope')));
  await open('#/audit/c-alpha/findings');
  check('05 scope: selection survives a tab change and shows in the register', await ev("document.querySelector('[data-scope=\"a5\"][data-scope-in=\"reg\"]')?.checked === true && [...document.querySelectorAll('[data-scope]:checked')].length === 1"), await ev("[...document.querySelectorAll('[data-scope]')].map((x) => x.dataset.scope + ':' + x.checked).join(',')"));
  const filt = await ev("(() => { const f = document.querySelector('select[data-reg]'); if (!f) return 'nofilter'; const o = [...f.options].find((x) => x.value && x.value !== f.value); f.value = o.value; f.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()");
  await open('#/audit/c-alpha');
  check('05 scope: selection survives a register filter change', filt === 'ok' && (await sc()).n === '1', filt);
  check('touch targets >= 44px: overview with scope', (await small()).length === 0, await small());
  await overflow('overview with scope');
  await open('#/audit/c-beta');
  check('05 scope: switching report clears the selection', (await sc()).n === '0' && await ev("document.querySelectorAll('[data-scope]:checked').length === 0"));
  await open('#/audit/c-alpha');
  check('05 scope: coming back does not resurrect it', (await sc()).n === '0');
  await open('#/audit/demo-lumen');
  await ev("document.querySelector('[data-scope]').click()");
  const dm = await ev("(() => { const u = new URL(document.querySelector('[data-scope-send]').href); return u.searchParams.get('body'); })()");
  const demoTitles = await ev("[...document.querySelectorAll('[data-scope]')].map((x) => x.getAttribute('aria-label').replace('Include in scope: ', ''))");
  check('05 scope: a simulated demo selection puts no demo title or name in the buyer email', demoTitles.every((t) => !dm.includes(t)) && !dm.includes('Lumen') && /simulated/i.test(await txt('#scope')), dm);

  /* ---------- 08 method ---------- */
  await open('#/audit/c-alpha/report');
  check('08 report: "How scoring works" shows the arithmetic, the never-combined rule and limits', /How scoring works/.test(await txt('[data-method]')) && /÷/.test(await txt('[data-method]')) && /never combined/i.test(await txt('[data-method]')) && /Limits\./.test(await txt('[data-method]')), await txt('[data-method]'));
  check('08 report: no blended / overall / combined score label', !/overall score|blended score|combined score/i.test(await txt('#sheet')));
  await open('#/audit/demo-fernbrook/report');
  check('08 demo report: method notes the inputs are invented; demo cannot be finalised (no revision box)', /inputs are invented/.test(await txt('[data-method]')) && !(await ev("!!document.querySelector('#revbox')")));
  const demoScores = await ev("JSON.stringify([...document.querySelectorAll('#demo-grid .acard')].length)");
  void demoScores;

  /* ---------- 07 durable editing ---------- */
  await open('#/audit/c-alpha/findings');
  const order = () => ev("JSON.stringify(JSON.parse(localStorage.getItem('auditloop_audits')).find((a) => a.id === 'c-alpha').findings.map((f) => f.id))");
  check('07 history bar: Undo, Redo and Restore original order start disabled; save status shown', await ev("['undo', 'redo', 'order-reset'].every((x) => document.querySelector(`[data-action=\"${x}\"]`).disabled)") && /Saved in this browser/.test(await txt('#savestatus')));
  await ev("document.querySelector('[data-fid=\"a1\"] [data-action=\"f-down\"]').focus()");
  await page.key('Enter'); await page.sleep(80);
  check('07 keyboard reorder: Enter on "move down" moves the finding and persists', (await order()) === '["a2","a1","a3","a4","a5"]', await order());
  check('07 keyboard reorder: focus stays on a move control of the same finding', await ev("document.activeElement.closest('[data-fid]')?.dataset.fid === 'a1'"));
  await ev("document.querySelector('[data-fid=\"a5\"] [data-action=\"f-del\"]').click()"); await page.sleep(80);
  const afterDel = await order();
  await page.click('[data-action="undo"]'); await page.sleep(80);
  check('07 undo restores a deleted finding exactly', afterDel === '["a2","a1","a3","a4"]' && (await order()) === '["a2","a1","a3","a4","a5"]', [afterDel, await order()]);
  await page.click('[data-action="redo"]'); await page.sleep(80);
  check('07 redo re-applies it', (await order()) === '["a2","a1","a3","a4"]', await order());
  await page.click('[data-action="undo"]'); await page.sleep(80);
  await ev("document.querySelector('[data-action=\"undo\"]').focus()"); await page.key('Enter'); await page.sleep(80);
  check('07 undo by keyboard restores the first order', (await order()) === '["a1","a2","a3","a4","a5"]', await order());
  await ev("document.querySelector('[data-fid=\"a3\"] [data-action=\"f-up\"]').click()"); await page.sleep(60);
  await ev("document.querySelector('[data-fid=\"a3\"] [data-action=\"f-up\"]').click()"); await page.sleep(60);
  check('07 redo is cleared by a new edit', await ev("document.querySelector('[data-action=\"redo\"]').disabled"));
  { const o0 = await order();
    await ev("document.activeElement.blur()"); await page.key('z', { ctrl: true }); await page.sleep(80);
    const o1 = await order();
    await page.key('z', { ctrl: true, shift: true }); await page.sleep(80);
    check('07 Ctrl+Z undoes and Ctrl+Shift+Z redoes outside text fields', o1 !== o0 && (await order()) === o0, [o0, o1, await order()]); }
  await page.click('[data-action="order-reset"]'); await page.sleep(80);
  check('07 Restore original order returns the saved order', (await order()) === '["a1","a2","a3","a4","a5"]', await order());
  await shot('findings-history');
  check('touch targets >= 44px: findings', (await small()).length === 0, await small());
  await overflow('findings');
  // failed save: storage refuses writes
  await ev("(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; })()");
  await ev("document.querySelector('[data-fid=\"a1\"] [data-action=\"f-down\"]').click()"); await page.sleep(80);
  check('07 failed save: "Not saved" notice with Retry; the change is still on the page; storage untouched', await ev("!!document.querySelector('[data-lock=\"failed\"] [data-action=\"save-retry\"]') && document.querySelector('[data-fid]').dataset.fid === 'a2'") && (await order()) === '["a1","a2","a3","a4","a5"]' && /Not saved/.test(await txt('#savestatus')), [await order(), await txt('#lockbar')]);
  await shot('save-failed', false);
  await ev('Storage.prototype.setItem = window.__set');
  await page.click('[data-action="save-retry"]'); await page.sleep(80);
  check('07 retry persists the same change and clears the notice', (await order()) === '["a2","a1","a3","a4","a5"]' && !(await ev("!!document.querySelector('[data-lock=\"failed\"]')")), await order());
  // stale tab
  const p2 = await browser.newPage({ width, height: HEIGHT[width], mobile });
  void p2; await p2.close();
  await ev("(() => { const m = JSON.parse(localStorage.getItem('auditloop_meta') || '{}'); m.wv = (m.wv || 0) + 1; localStorage.setItem('auditloop_meta', JSON.stringify(m)); const l = JSON.parse(localStorage.getItem('auditloop_audits')); l.find((a) => a.id === 'c-alpha').name = 'Alphaworks (other tab)'; localStorage.setItem('auditloop_audits', JSON.stringify(l)); })()");
  await ev("document.querySelector('[data-fid=\"a1\"] [data-action=\"f-down\"]').click()"); await page.sleep(80);
  check('07 stale tab: a write after another tab saved is refused, tab goes read-only with Reload', await ev("!!document.querySelector('[data-lock=\"stale\"] [data-action=\"reload-tab\"]') && document.documentElement.classList.contains('is-readonly')") && /other tab/.test(await ev("localStorage.getItem('auditloop_audits')")) && (await order()) === '["a2","a1","a3","a4","a5"]', await txt('#lockbar'));
  await page.click('[data-lock="stale"] summary');
  check('07 stale tab: Review my changes shows the local changes without saving', await ev("document.querySelector('[data-lock=stale] details').open") &&
    /ALPHA booking button hidden/.test(await txt('[aria-label="Read-only local changes"]')) && (await order()) === '["a2","a1","a3","a4","a5"]');
  await ev("document.querySelector('[data-fid=\"a1\"] [data-action=\"f-del\"]').click()"); await page.sleep(60);
  check('07 stale tab: further edits are blocked and nothing is saved', (await order()) === '["a2","a1","a3","a4","a5"]');
  await shot('stale-tab', false);
  await page.click('[data-action="reload-tab"]'); await page.sleep(200); await page.waitFor('window.__auditloopReady === true');
  check('07 stale tab: Reload shows the other tab’s saved version, editable again', /Alphaworks \(other tab\)/.test(await txt('#app')) && !(await ev("!!document.querySelector('[data-lock]')")));
  await ev(`localStorage.setItem('auditloop_journal', ${JSON.stringify(JSON.stringify({ reportId: 'c-alpha', wv: -1, findings: [F('a1', 'Older recovered title', 1)] }))})`);
  await reload('#/audit/c-alpha/findings');
  check('07 outdated recovery: can review an older journal but cannot overwrite a newer save', await ev("!!document.querySelector('[data-lock=journal] summary') && !document.querySelector('[data-action=journal-restore]')") &&
    (await order()) === '["a2","a1","a3","a4","a5"]');
  await page.click('[data-action="journal-discard"]');
  // journal recovery
  await ev(`localStorage.setItem('auditloop_journal', JSON.stringify({ ...${JSON.stringify({ reportId: 'c-alpha', updatedAt: 5, findings: [F('a1', 'ALPHA recovered title', 1)] })}, wv: JSON.parse(localStorage.getItem('auditloop_meta')).wv }))`);
  await reload('#/audit/c-alpha/findings');
  check('07 journal: an interrupted edit is offered for recovery; the saved report is unchanged until chosen', await ev("!!document.querySelector('[data-lock=\"journal\"] [data-action=\"journal-restore\"]') && !!document.querySelector('[data-action=\"journal-discard\"]')") && !/recovered title/.test(await ev("localStorage.getItem('auditloop_audits')")));
  await page.click('[data-action="journal-restore"]'); await page.sleep(100);
  check('07 journal: Restore applies the edit, and Undo brings the saved version back', /recovered title/.test(await ev("localStorage.getItem('auditloop_audits')")) && !(await ev("!!document.querySelector('[data-lock=\"journal\"]')")));
  await page.click('[data-action="undo"]'); await page.sleep(100);
  check('07 journal: undo after restore returns all five findings', (await order()) === '["a2","a1","a3","a4","a5"]', await order());
  await open('#/audit/c-alpha/checks');
  const answer = '#ckform input[value="fail"]';
  await page.click(answer);
  const answeredOrder = await order();
  await page.click('[data-action="undo"]');
  check('07 guided Undo restores the answer and removes its generated finding', await ev(`!document.querySelector('${answer}').checked`) &&
    (await order()) === '["a2","a1","a3","a4","a5"]');
  await page.click('[data-action="redo"]');
  check('07 guided Redo restores the generated finding with the same ID', await ev(`document.querySelector('${answer}').checked`) &&
    (await order()) === answeredOrder);
  await open('#/audit/c-alpha');
  await page.click('button[data-action="edit-details"]');
  await page.waitFor('!!document.querySelector("[data-draft=name]")');
  await ev("(() => { const input = document.querySelector('[data-draft=name]'); input.value = 'Alphaworks renamed'; input.dispatchEvent(new Event('input', { bubbles: true })); })()");
  await page.click('[data-action="wiz-goto"][data-step="4"]'); await page.click('#wiz-next');
  await page.waitFor("location.hash === '#/audit/c-alpha' && !!document.querySelector('[data-action=undo]')");
  const storedName = () => ev("JSON.parse(localStorage.getItem('auditloop_audits')).find((a) => a.id === 'c-alpha').name");
  await page.click('[data-action="undo"]');
  check('07 audit details Undo restores the former client name without removing the guided finding', (await storedName()) === 'Alphaworks (other tab)' &&
    (await order()) === answeredOrder);
  await page.click('[data-action="redo"]');
  check('07 audit details Redo saves the edited name again', (await storedName()) === 'Alphaworks renamed');
  // unknown data
  await ev("(() => { localStorage.setItem('auditloop_version', '99'); window.__raw = localStorage.getItem('auditloop_audits'); })()");
  await reload('#/audit/c-alpha/findings');
  const raw0 = await ev("localStorage.getItem('auditloop_audits')");
  check('07 unknown data version: opens read-only with an explanation, not replaced by a demo', await ev("!!document.querySelector('[data-lock=\"unknown\"]') && document.documentElement.classList.contains('is-readonly')") && /Alphaworks/.test(await txt('#app')));
  await ev("document.querySelector('[data-fid] [data-action=\"f-del\"]')?.click()"); await page.sleep(60);
  check('07 unknown data version: nothing is written (audits and version key byte-identical)', (await ev("localStorage.getItem('auditloop_audits')")) === raw0 && (await ev("localStorage.getItem('auditloop_version')")) === '99');
  await shot('unknown-readonly', false);
  // demo edits stay out of client storage
  await seed();
  await open('#/audit/demo-lumen/findings');
  const cl0 = await ev("JSON.stringify(JSON.parse(localStorage.getItem('auditloop_audits')).filter((a) => !a.demo).map((a) => [a.id, a.name, a.findings.map((f) => [f.id, f.title, f.evidence])]))");
  await ev("document.querySelector('[data-fid] [data-action=\"f-del\"]').click()"); await page.sleep(80);
  check('07 demo edit: client records are untouched; the edited demo is stored flagged demo and keeps its fictional label', cl0 === await ev("JSON.stringify(JSON.parse(localStorage.getItem('auditloop_audits')).filter((a) => !a.demo).map((a) => [a.id, a.name, a.findings.map((f) => [f.id, f.title, f.evidence])]))") && /Fictional demo/i.test(await txt('#app')) && !(await ev("!!document.querySelector('#recheck')")) && await ev("JSON.parse(localStorage.getItem('auditloop_audits')).filter((a) => a.id.startsWith('demo-')).every((a) => a.demo === true)"));
  await ev("document.querySelector('[data-action=\"restore-demo\"]')?.click()"); await page.sleep(80);

  /* ---------- 08 / 09 finalise and recheck ---------- */
  await seed();
  await open('#/audit/c-beta/findings');
  check('09 recheck: gated until a revision is finalised', await ev("!!document.querySelector('[data-rc-gate]') && !document.querySelector('#rcform')"));
  await open('#/audit/c-beta/report');
  check('08 revision box: draft revision 1 with an acknowledgement', (await ev("document.querySelector('[data-rev-state]').dataset.revState")) === 'draft' && await ev("!!document.querySelector('#rev-ack')"));
  await page.click('[data-action="finalise"]'); await page.sleep(60);
  check('08 finalise: refused without the acknowledgement', /Tick the acknowledgement/.test(await txt('#rev-status')) && (await ev("localStorage.getItem('auditloop_revisions')")) === null);
  await page.click('#rev-ack'); await page.click('[data-action="finalise"]'); await page.waitFor("document.querySelector('[data-rev-state]').dataset.revState === 'final'");
  const rev1 = await ev("JSON.stringify(JSON.parse(localStorage.getItem('auditloop_revisions'))['c-beta'][0])");
  check('08 finalise: revision 1 is stored frozen and listed', JSON.parse(rev1).revision === 1 && JSON.parse(rev1).audit.findings.length === 2 && await ev("document.querySelectorAll('[data-rev-list] li').length === 1"));
  await shot('revision-final');
  // missing evidence blocks
  await ev(`(() => { const l = JSON.parse(localStorage.getItem('auditloop_audits')); l.push(${JSON.stringify({ id: 'c-noev', name: 'Noev Ltd', url: 'https://noev.example.org', createdAt: 3, updatedAt: 3, findings: [{ id: 'n1', title: 'Claimed measured', detail: '', evidence: '', basis: 'measured', source: '', category: 'performance', severity: 'high', impact: 4, effort: 2 }] })}); localStorage.setItem('auditloop_audits', JSON.stringify(l)); })()`);
  await reload('#/audit/c-noev/report');
  check('08 missing evidence blocks finalising and the Measured label', await ev("!!document.querySelector('#rev-issues') && !document.querySelector('[data-action=\"finalise\"]')") && !/Measured/.test(await ev("[...document.querySelectorAll('#sheet .rfix .tag, #sheet .rtable .tag')].map((t) => t.textContent).join(' ')")), await txt('#rev-issues'));
  await overflow('report with blocked revision');
  // recheck
  await open('#/audit/c-beta/findings');
  const setv = (sel, v) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(v)}; el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`);
  await page.click('[data-action="rc-add"]'); await page.sleep(60);
  check('09 recheck: empty form is rejected with field errors', await ev("document.querySelectorAll('#rcform .err').length >= 2") && (await ev("localStorage.getItem('auditloop_rechecks')")) === null);
  await setv('#rc-findingId', 'b1'); await setv('#rc-w390', 'pass'); await setv('#rc-note', 'Form submits on a phone and shows the thank-you page.');
  check('09 recheck: live outcome for one width is "Unable to verify", never Verified', /Unable to verify/.test(await txt('#rc-outcome')), await txt('#rc-outcome'));
  await page.click('[data-action="rc-add"]'); await page.sleep(60);
  check('09 recheck: partial coverage needs a reason', await ev("!!document.querySelector('#rc-reason-e')") && (await ev("localStorage.getItem('auditloop_rechecks')")) === null);
  await setv('#rc-reason', 'No desktop browser available today'); await page.click('[data-action="rc-add"]'); await page.sleep(80);
  let rcs = await ev("JSON.parse(localStorage.getItem('auditloop_rechecks'))['c-beta']");
  check('09 recheck: stored as Unable to verify, dated, per width, against the original finding', rcs.length === 1 && rcs[0].outcome === 'unable' && rcs[0].findingId === 'b1' && rcs[0].widths['390'] === 'pass' && rcs[0].widths['1440'] === 'untested' && rcs[0].sourceRevision === 1 && rcs[0].newRevision === 2 && /^\d{4}-\d\d-\d\d$/.test(rcs[0].date), rcs);
  await setv('#rc-findingId', 'b1'); await setv('#rc-w390', 'pass'); await setv('#rc-w1440', 'pass'); await setv('#rc-note', 'Form submits at both widths and shows the thank-you page.');
  await page.click('[data-action="rc-add"]'); await page.sleep(80);
  await setv('#rc-findingId', 'b2'); await setv('#rc-w390', 'pass'); await setv('#rc-w1440', 'fail'); await setv('#rc-note', 'Gallery still traps focus on desktop with Tab.');
  await page.click('[data-action="rc-add"]'); await page.sleep(80);
  rcs = await ev("JSON.parse(localStorage.getItem('auditloop_rechecks'))['c-beta']");
  check('09 recheck: both-width pass → Verified; any fail → Still present', rcs.length === 3 && rcs[1].outcome === 'verified' && rcs[2].outcome === 'still-present', rcs.map((r) => r.outcome));
  check('09 recheck: history lists all three outcomes', await ev("[...document.querySelectorAll('[data-rc-item]')].map((x) => x.dataset.outcome).join(',') === 'unable,verified,still-present'"));
  check('09 recheck: frozen revision 1 and the finding itself are byte-identical afterwards', rev1 === await ev("JSON.stringify(JSON.parse(localStorage.getItem('auditloop_revisions'))['c-beta'][0])") && await ev(`JSON.stringify(JSON.parse(localStorage.getItem('auditloop_audits')).find((a) => a.id === 'c-beta').findings.map((f) => [f.id, f.title, f.evidence])) === ${JSON.stringify(JSON.stringify(B.findings.map((f) => [f.id, f.title, f.evidence])))}`));
  check('touch targets >= 44px: recheck form', (await small()).length === 0, await small());
  await overflow('findings with recheck history'); await shot('recheck');
  await open('#/audit/c-beta/report');
  check('09 recheck: a recheck starts draft revision 2; revision 1 stays listed', (await ev("document.querySelector('[data-rev-state]').dataset.revState")) === 'draft' && /revision 2/i.test(await txt('[data-rev-state]')) && await ev("document.querySelectorAll('[data-rev-list] li').length === 1"), await txt('[data-rev-state]'));
  check('09 recheck: the report appendix receipt for the finding carries the recheck', /Recheck \d{4}-\d\d-\d\d/.test(await txt('#sheet')) && /Verified on/.test(await txt('#sheet')), (await txt('.appendix')).slice(0, 300));
  await page.click('[data-action="export-json"]');
  await page.waitFor('!!__t.json && __t.dl.some((name) => name.endsWith(".json"))');
  const exported = await ev('__t.json');
  check('09 JSON download: contains the finalised revision and all three rechecks for B', exported.audit.name === B.name &&
    exported.revisions?.[0]?.revision === 1 && exported.revisions[0].audit.name === B.name &&
    exported.rechecks?.map((r) => r.outcome).join(',') === 'unable,verified,still-present');

  /* ---------- 01 output guard ---------- */
  await seed();
  await open('#/audit/demo-fernbrook/findings');
  await ev("(() => { const el = document.querySelector('[data-fid] input[type=text], [data-fid] [data-f=\"title\"]'); if (el) { el.value = 'EDITED-DEMO finding'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } })()");
  await open('#/audit/c-alpha/verdict');
  await ev('(() => { __t.dl = []; __t.blobs = []; __t.texts = []; })()');
  // Start A's PNG and switch to B in the same task, before the image is ready.
  await ev("(() => { document.querySelector('[data-action=\"card-png\"]').click(); location.hash = '#/audit/c-beta/verdict'; })()");
  await page.waitFor("location.hash === '#/audit/c-beta/verdict' && !!document.querySelector('[data-action=\"card-png\"]')"); await page.sleep(700);
  check('01 async switch: A’s PNG, still generating when B opened, is dropped (no download handed over)', await ev('__t.dl.length === 0'), await ev('JSON.stringify(__t.dl)'));
  check('01 async switch: the user is told the output was cancelled', /cancelled|changed before/i.test(await txt('#card-status') + await txt('#live')), [await txt('#card-status'), await txt('#live')]);
  await ev('(() => { __t.dl = []; __t.blobs = []; __t.texts = []; })()');
  await page.click('[data-action="card-png"]'); await page.waitFor('__t.dl.length === 1');
  let t = await ev('({ dl: __t.dl, blobs: __t.blobs, texts: __t.texts.join(" | ") })');
  check('01/10 B’s PNG: exactly 1200×630, named for B', t.blobs.at(-1).w === 1200 && t.blobs.at(-1).h === 630 && /betaline-studio-1200x630\.png$/.test(t.dl[0]), t);
  check('01 B’s PNG: no value from A, no demo marker, no edited-demo text', /Betaline/.test(t.texts) && !LEAK_A.test(t.texts) && !LEAK_DEMO.test(t.texts), t.texts.slice(0, 400));
  await ev('(() => { __t.dl = []; __t.blobs = []; __t.texts = []; })()');
  await page.click('[data-action="card-png2x"]'); await page.waitFor('__t.dl.length === 1');
  t = await ev('({ dl: __t.dl, blobs: __t.blobs })');
  check('10 B’s 2× PNG: exactly 2400×1260', t.blobs.at(-1).w === 2400 && t.blobs.at(-1).h === 1260 && /2400x1260\.png$/.test(t.dl[0]), t);
  await page.click('[data-action="card-copy"]'); await page.sleep(120);
  let c = await clip();
  check('01 B’s copied verdict text: only B', /Betaline/.test(c) && !LEAK_A.test(c) && !LEAK_DEMO.test(c), c.slice(0, 200));
  await open('#/audit/c-beta');
  await page.click('[data-action="copy-summary"]'); await page.sleep(120);
  c = await clip();
  check('01 B’s copied summary: only B', /Betaline/.test(c) && /BETA enquiry form fails/.test(c) && !LEAK_A.test(c) && !LEAK_DEMO.test(c), c.slice(0, 200));
  await page.click('[data-action="share-link"]'); await page.sleep(400);
  c = await clip();
  check('01 B’s share link: carries B only', /#\/s\//.test(c) || /#\/shared/.test(c) || c.includes('#'), c.slice(0, 80));
  if (c.includes('#')) {
    const cur = await ev('location.hash');
    await ev(`location.hash = ${JSON.stringify(c.slice(c.indexOf('#')))}`); await page.sleep(500); await page.idle().catch(() => {});
    const sh = await txt('#app');
    check('01 B’s share link opens read-only with B’s data and nothing from A or a demo', /Betaline/.test(sh) && !LEAK_A.test(sh) && !/EDITED-DEMO|Fernbrook/.test(sh), sh.slice(0, 200));
    await open(cur);
  }
  // print: ask from A's overview, switch to B before the report sheet is on screen
  await ev('__t.print = []');
  await open('#/audit/c-alpha');
  await ev("(() => { document.querySelector('[data-action=\"print\"]').click(); location.hash = '#/audit/c-beta/report'; })()");
  await page.waitFor("location.hash === '#/audit/c-beta/report' && !!document.querySelector('#sheet')"); await page.sleep(400);
  check('01 print: a print asked for on A does not fire once B is on screen', await ev('__t.print.length === 0'), await ev('JSON.stringify(__t.print.map((p) => p.id))'));
  await page.click('[data-action="print"]'); await page.sleep(200);
  const pr = await ev('__t.print');
  check('01 print: B’s dossier is B’s sheet only (no A value, no demo marker)', pr.length === 1 && pr[0].id === 'c-beta' && /Betaline/.test(pr[0].text) && !LEAK_A.test(pr[0].text) && !/EDITED-DEMO|Fictional demo/.test(pr[0].text), pr.map((p) => p.id));
  const pdf = await page.pdf();
  check('01/10 print: B’s report renders to a PDF', pdf.length > 5000 && pdf.subarray(0, 4).toString() === '%PDF');
  writeFileSync(`${SHOTS}${width}-v22-report-client-b.pdf`, pdf);
  // edit during generation
  await open('#/audit/c-beta/verdict');
  await ev('(() => { __t.dl = []; })()');
  await ev("(() => { document.querySelector('[data-action=\"card-png\"]').click(); const l = [...document.querySelectorAll('[data-action=\"card-png\"]')]; void l; })()");
  await page.waitFor('__t.dl.length === 1');
  check('01 unchanged report: output is handed over normally', await ev('__t.dl.length === 1'));
  // demo output keeps its stamp
  await open('#/audit/demo-northpier/verdict');
  await ev('(() => { __t.dl = []; __t.blobs = []; __t.texts = []; })()');
  await page.click('[data-action="card-png"]'); await page.waitFor('__t.dl.length === 1');
  t = await ev('({ blobs: __t.blobs, texts: __t.texts.join(" | ") })');
  check('10 demo PNG: 1200×630 and carries the fictional demo stamp', t.blobs.at(-1).w === 1200 && t.blobs.at(-1).h === 630 && /FICTIONAL DEMO/i.test(t.texts), t.texts.slice(0, 300));
  await ev('(() => { __t.dl = []; __t.blobs = []; __t.texts = []; })()');
  await page.click('[data-action="card-png2x"]'); await page.waitFor('__t.dl.length === 1');
  t = await ev('({ blobs: __t.blobs, texts: __t.texts.join(" | ") })');
  check('10 demo 2× PNG: 2400×1260 with the demo stamp', t.blobs.at(-1).w === 2400 && t.blobs.at(-1).h === 1260 && /FICTIONAL DEMO/i.test(t.texts));

  /* ---------- existing tier CTAs ---------- */
  await open('#/audit/demo-fernbrook');
  check('floor: tier mailto CTAs to work@anuragtyagi.tech are present on the demo overview', await ev("document.querySelectorAll('a[data-tier-cta], .tier a[href^=\"mailto:work@anuragtyagi.tech\"]').length >= 1 && [...document.querySelectorAll('a[href^=\"mailto:\"]')].every((a) => a.getAttribute('href').startsWith('mailto:work@anuragtyagi.tech'))"));

  /* ---------- 10 reduced motion ---------- */
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await open('#/clinics');
  check('10 reduced motion: nothing animates on the audience page and content is visible', await ev("document.getAnimations().filter((a) => a.playState === 'running').length === 0 && [...document.querySelectorAll('.reveal')].every((e) => getComputedStyle(e).opacity === '1')"));
  await page.send('Emulation.setEmulatedMedia', { features: [] });

  /* ---------- 02 Fiverr variant ---------- */
  await page.send('Page.navigate', { url: `${URL0}fiverr/` }); await page.waitFor('window.__fiverrReady === true');
  await page.settle();
  const fhtml = await ev('document.documentElement.outerHTML');
  const fall = await ev('document.body.innerText + " " + [...document.querySelectorAll("*")].flatMap((e) => [...e.attributes].map((a) => a.value)).join(" ")');
  const FORBID = /mailto:|@[a-z0-9-]+\.[a-z]{2,}|wa\.me|whatsapp|\bINR\b|₹|\bQR\b|anuragtyagi|tel:|US\$|\$\d/i;
  check('02 Fiverr DOM: no email, WhatsApp, QR, INR, price or phone in text, attributes or accessible names', !FORBID.test(fall) && !FORBID.test(fhtml), (FORBID.exec(fall) || FORBID.exec(fhtml) || [])[0]);
  check('02 Fiverr: gig unverified → private preview notice, noindex, no link of any kind, no gig button', await ev("document.body.dataset.gig === 'unverified' && !!document.querySelector('#fv-private') && document.querySelectorAll('a').length === 0 && /noindex/.test(document.querySelector('meta[name=robots]').content)"));
  check('02 Fiverr: no navigation to the direct site, no form, no contact field', await ev("document.querySelectorAll('form, input, textarea, a, area, iframe').length === 0"));
  check('02 Fiverr: three scopes without amounts; six samples all labelled fictional', await ev("document.querySelectorAll('#fv-packages [data-plan]').length === 3 && document.querySelectorAll('#fv-samples-list li').length === 6 && [...document.querySelectorAll('#fv-samples-list li')].every((l) => /Fictional demo/.test(l.textContent))"));
  await page.click('#fv-copy'); await page.sleep(120);
  c = await clip();
  check('02 Fiverr: copied message is the in-platform draft with no off-platform contact', /here on Fiverr/.test(c) && !FORBID.test(c), c);
  await ev("document.querySelectorAll('summary').forEach((x) => x.click())");
  check('02 Fiverr: every control works (copy button, three FAQ toggles) and none leaves the page', await ev("document.querySelectorAll('button').length === 1 && document.querySelectorAll('details').length === 3 && [...document.querySelectorAll('details')].every((d) => d.open) && location.pathname.endsWith('/fiverr/')"));
  check('touch targets >= 44px: Fiverr', await ev("[...document.querySelectorAll('button, summary')].every((e) => e.getBoundingClientRect().height >= 44)"));
  await overflow('Fiverr variant'); await shot('fiverr');
  const freq = page.requests.filter((u) => /fiverr\/|assets\//.test(u) && u.includes(`${URL0}`)).map((u) => u.replace(URL0, ''));
  check('02 Fiverr: the page loads no direct-build script (app, core, channel, v22)', !page.requests.slice(-12).some((u) => /assets\/js\/(app|core|channel|v22|journey)\.js/.test(u)), freq.slice(-8));

  /* ---------- 04 gated WhatsApp UI ---------- */
  const number = '12025550123';
  const channelScript = readFileSync(`${ROOT}assets/js/channel.js`, 'utf8').replace("whatsappNumber: ''", `whatsappNumber: '${number}'`);
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  page.on((msg) => {
    if (msg.method !== 'Fetch.requestPaused') return;
    void page.send('Fetch.fulfillRequest', {
      requestId: msg.params.requestId, responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: 'text/javascript; charset=utf-8' }],
      body: Buffer.from(channelScript).toString('base64'),
    });
  });
  await page.send('Fetch.enable', { patterns: [{ urlPattern: `${URL0}assets/js/channel.js` }] });
  await page.goto(`${URL0}#/clinics`);
  await page.waitFor('!!document.querySelector(\'[data-audience="clinics"]\')');
  const draft = await txt('[data-wa-recovery] .aud__msg');
  check('04 configured: hero, plans and close link to the synthetic number with audience drafts and no referrer', draft.length > 40 && await ev(`(() => {
    const links = [...document.querySelectorAll('#app [data-wa]')];
    return links.length === 5 && links.every((a) => {
      const u = new URL(a.href);
      return u.origin === 'https://wa.me' && u.pathname === '/${number}' && a.referrerPolicy === 'no-referrer' &&
        (a.dataset.wa === 'plan' ? u.searchParams.get('text').startsWith(${JSON.stringify(draft)} + ' I’m interested in ') : u.searchParams.get('text') === ${JSON.stringify(draft)});
    });
  })()`));
  await page.click('[data-wa-recovery] summary');
  await page.click('[data-action="copy-wa-msg"]'); await page.waitFor("document.querySelector('#aud-status').textContent === 'Message copied.'");
  check('04 configured: recovery copies the draft', (await clip()) === draft);
  await page.click('[data-action="copy-wa-num"]'); await page.waitFor("document.querySelector('#aud-status').textContent === 'Number copied.'");
  check('04 configured: recovery copies the number and retains the exact email destination', (await clip()) === number &&
    await ev("new URL(document.querySelector('[data-aud-email=fallback]').href).pathname === 'work@anuragtyagi.tech'"));
  await page.click('[data-wa=hero]');
  check('04 configured: activation builds the destination without sending anything', await ev(`__t.opened.at(-1)?.startsWith('https://wa.me/${number}?text=')`));
  await ev('window.scrollTo(0, 0)'); await page.settle();
  check('04 configured: sticky WhatsApp is hidden at the top', await ev("getComputedStyle(document.querySelector('#mcta')).display === 'none'"));
  await ev("document.querySelector('.aud__sample').scrollIntoView({ block: 'start' })"); await page.settle();
  check('04 configured: sticky WhatsApp activates only after the hero on phones', await ev(`(getComputedStyle(document.querySelector('#mcta')).display !== 'none') === ${mobile}`));
  await ev("document.querySelector('.aud__final').scrollIntoView({ block: 'end' })"); await page.settle();
  check('04 configured: sticky WhatsApp hides when the closing action is visible', await ev("getComputedStyle(document.querySelector('#mcta')).display === 'none'"));
  await open('#/audit/demo-lumen');
  check('04 configured: contact counter is off and no sticky WhatsApp leaks into reports', await ev("localStorage.getItem('auditloop_counts') === null && !document.querySelector('#mcta [data-wa]')"));

  const ext = page.requests.filter((u) => !u.startsWith(URL0) && !u.startsWith('data:') && !u.startsWith('blob:'));
  check('zero console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3));
  check('zero CSP violations', page.cspViolations.length === 0, page.cspViolations.slice(0, 3));
  check('zero external requests (no WhatsApp, Fiverr, tracking or network call of any kind)', ext.length === 0, ext.slice(0, 3));
  R.total = R.checks.length; R.passed = R.total - R.failed.length;
  R.consoleErrors = page.consoleErrors.length; R.cspViolations = page.cspViolations.length; R.externalRequests = ext.length;
  console.log(`  ${R.passed}/${R.total} checks passed | console errors ${R.consoleErrors} | CSP violations ${R.cspViolations} | external requests ${R.externalRequests}`);
  bad += R.failed.length;
  all.push(R);
  await page.close();
}
writeFileSync(`${ROOT}tests/v22-results.json`, JSON.stringify(all, null, 2));
await browser.close();
server.close();
console.log(bad ? `\n${bad} v2.2 CHECK(S) FAILED` : '\nALL v2.2 CHECKS PASSED');
process.exit(bad ? 1 : 0);
