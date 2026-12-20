// v3 headless checks at 1920, 390 and 320 px. Google PageSpeed Insights is mocked by request interception
// (CDP Fetch domain), so the run is deterministic and never contacts Google. The app code is unchanged:
// it calls the real endpoint and the browser's request is answered from tests/fixtures.
// Run: node tests/v3.mjs   (writes tests/v3-results.json and screenshots/{width}-v3-*.png)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
import { startServer } from './serve.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SHOTS = `${ROOT}screenshots/`;
mkdirSync(SHOTS, { recursive: true });
const WIDTHS = process.env.WIDTHS ? process.env.WIDTHS.split(',').map(Number) : [1920, 390, 320];
const HEIGHT = { 1920: 1080, 390: 844, 320: 640 };
const TIMEOUT_AT = process.env.TIMEOUT_AT ? Number(process.env.TIMEOUT_AT) : 1920; // the real 60 s timeout is waited out at one width
const PSI = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
const SOURCE = 'Google PageSpeed Insights (Lighthouse lab data)';
const fx = (n) => readFileSync(`${ROOT}tests/fixtures/${n}.json`, 'utf8');
const OK = fx('psi-success');
const Q429 = fx('psi-429-recorded');
const EXAMPLE = fx('psi-example');
const SITE = 'https://www.w3.org/WAI/demos/bad/before/home.html';
const b64 = (s) => Buffer.from(s).toString('base64');

const { server, port } = await startServer();
const URL0 = process.env.BASE_URL || `http://127.0.0.1:${port}/`;
const ORIGIN = new URL(URL0).origin;
const browser = await launch();
const results = [];

for (const width of WIDTHS) {
  const mobile = width < 720;
  const R = { width, checks: [], failed: [] };
  const check = (name, ok, detail = '') => {
    R.checks.push({ name, ok: !!ok });
    if (!ok) { R.failed.push(name); console.log(`  FAIL [${width}] ${name}`, typeof detail === 'string' ? detail : JSON.stringify(detail)); }
  };
  const page = await browser.newPage({ width, height: HEIGHT[width], mobile });
  const ev = (e) => page.eval(e);
  const mock = { mode: 'success', seen: [], held: [], dns: 'mixed', dnsSeen: [], dnsHeld: [] };
  await page.send('Fetch.enable', { patterns: [{ urlPattern: 'https://www.googleapis.com/*' }, { urlPattern: 'https://dns.google/*' }] });
  page.on((msg) => {
    if (msg.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = msg.params;
    if (request.url.startsWith('https://dns.google/')) {
      mock.dnsSeen.push(request.url);
      const q = new URL(request.url).searchParams;
      const name = q.get('name'); const type = q.get('type');
      const hd = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Content-Type', value: 'application/x-javascript; charset=UTF-8' }];
      const send = (code, body) => page.send('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: hd, body: b64(typeof body === 'string' ? body : JSON.stringify(body)) }).catch(() => {});
      if (mock.dns === 'fail') page.send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
      else if (mock.dns === 'hold') mock.dnsHeld.push(requestId);
      else if (mock.dns === 'http500') send(500, 'oops');
      else if (mock.dns === 'nxdomain') send(200, { Status: 3, Question: [{ name: `${name}.`, type: type === 'MX' ? 15 : 16 }] });
      else if (type === 'MX') send(200, { Status: 0, Answer: [{ name: `${name}.`, type: 15, TTL: 300, data: '10 mail.p0-test.example.org.' }] });
      else if (name.startsWith('_dmarc.')) send(200, { Status: 0, Question: [{ name: `${name}.`, type: 16 }] });
      else send(200, { Status: 0, Answer: [{ name: `${name}.`, type: 16, TTL: 300, data: '"some-verification=abc"' }, { name: `${name}.`, type: 16, TTL: 300, data: '"v=spf1 include:_spf.p0-test.example.org ~all"' }] });
      return;
    }
    mock.seen.push(request.url);
    const cors = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Content-Type', value: 'application/json' }];
    const fulfil = (code, body) => page.send('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: cors, body: b64(body) }).catch(() => {});
    const strategy = new URL(request.url).searchParams.get('strategy');
    const tweak = (fn) => { const j = JSON.parse(OK); j.lighthouseResult.configSettings.formFactor = strategy; fn(j); return JSON.stringify(j); };
    const hasKey = new URL(request.url).searchParams.has('key');
    if (['key', 'badkey', 'key429'].includes(mock.mode)) {
      if (!hasKey || mock.mode === 'key429') fulfil(429, Q429);
      else if (mock.mode === 'badkey') fulfil(400, JSON.stringify({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } }));
      else fulfil(200, tweak(() => {}));
      return;
    }
    if (mock.mode === 'success') fulfil(200, tweak(() => {}));
    else if (mock.mode === 'second') fulfil(200, tweak((j) => { j.analysisUTCTimestamp = '2026-12-21T09:00:00.000Z'; j.lighthouseResult.fetchTime = j.analysisUTCTimestamp; j.lighthouseResult.categories.performance.score = 0.81; j.lighthouseResult.categories.seo.score = 0.4; }));
    else if (mock.mode === 'partial') fulfil(200, tweak((j) => { delete j.lighthouseResult.categories.seo; }));
    else if (mock.mode === '429') fulfil(429, Q429);
    else if (mock.mode === 'unreachable') fulfil(500, JSON.stringify({ error: { code: 500, message: 'Lighthouse returned error: FAILED_DOCUMENT_REQUEST. Lighthouse was unable to reliably load the page you requested.' } }));
    else if (mock.mode === 'garbage') fulfil(200, '<html>not json</html>');
    else if (mock.mode === 'network') page.send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
    else if (mock.mode === 'hold') mock.held.push(requestId);
  });
  const shot = async (name, full = false) => {
    await page.idle().catch(() => {});
    await ev("document.querySelectorAll('.toast').forEach((t) => t.remove())");
    await page.screenshot(`${SHOTS}${width}-v3-${name}.png`, { full });
  };
  const overflow = async (where) => { const o = await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth'); check(`no horizontal overflow: ${where}`, o <= 0, o); };
  const fill = (sel, text) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el.focus(); el.value = ${JSON.stringify(text)}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const txt = (sel) => ev(`(document.querySelector(${JSON.stringify(sel)})?.textContent || '').replace(/\\s+/g, ' ').trim()`);
  const mineCount = () => ev("JSON.parse(localStorage.getItem('auditloop_audits') || '[]').filter((a) => !a.demo).length");
  const submit = () => page.click('#m-go');
  const state = () => ev("document.querySelector('#measure')?.dataset.state");
  const errCode = () => ev("document.querySelector('#m-error')?.dataset.code || ''");
  const smallTargets = () => ev("[...document.querySelectorAll('#app a.btn, #app button, #app .seg span, #app .check__opts span, #app .filebtn, #app input[type=text]')].filter((el) => el.getClientRects().length).map((el) => { const r = el.getBoundingClientRect(); return { t: (el.textContent || el.id).trim().slice(0, 20), h: Math.round(r.height) }; }).filter((x) => x.h < 44)");

  console.log(`\n== ${width}px ==`);
  /* 1. home: design, privacy note before any request */
  await page.goto(URL0);
  check('badge reads v3', (await txt('.brand__v')) === 'v3');
  check('Paper & Ink: canvas #F7F6F2 and ink #111315', await ev("getComputedStyle(document.body).backgroundColor === 'rgb(247, 246, 242)' && getComputedStyle(document.body).color === 'rgb(17, 19, 21)'"));
  check('CSP: connect-src is self + https://www.googleapis.com + https://dns.google only; everything else self', await ev("(() => { const c = document.querySelector('meta[http-equiv=\"Content-Security-Policy\"]').content; return /connect-src 'self' https:\\/\\/www\\.googleapis\\.com https:\\/\\/dns\\.google;/.test(c) && /default-src 'self';/.test(c) && /script-src 'self';/.test(c) && (c.match(/https?:\\/\\//g) || []).length === 2; })()"));
  check('privacy note says the URL is sent to Google PageSpeed Insights', /the URL you enter is sent to Google PageSpeed Insights/.test(await txt('#m-privacy')));
  check('privacy note comes before the Measure button', await ev("!!(document.querySelector('#m-privacy').compareDocumentPosition(document.querySelector('#m-go')) & Node.DOCUMENT_POSITION_FOLLOWING)"));
  check('default device is mobile', await ev("document.querySelector('input[name=\"m-strategy\"]:checked').value === 'mobile'"));
  check('no request to Google before the user asks', mock.seen.length === 0);
  check('6 fictional demos, all labelled', await ev("document.querySelectorAll('#demo-grid .acard').length === 6 && [...document.querySelectorAll('#demo-grid .acard')].every((c) => /Fictional demo/i.test(c.textContent))"));
  check('touch targets >= 44px: home measure form', (await smallTargets()).length === 0, await smallTargets());
  await overflow('home');
  await shot('home');

  /* 2. invalid URL: no request */
  await fill('#m-url', 'not a url');
  await submit();
  await page.waitFor("document.querySelector('#m-error')");
  check('invalid URL: says measurement failed, code invalid-url', (await errCode()) === 'invalid-url' && /Measurement failed/.test(await txt('#m-error')));
  check('invalid URL: no request made', mock.seen.length === 0);
  check('invalid URL: focus moves to the error', await ev("document.activeElement.id === 'm-error'"));

  /* 3. quota 429 (recorded body) -> honest failure -> assessed fallback */
  mock.mode = '429';
  await fill('#m-url', SITE);
  await submit();
  await page.waitFor("document.querySelector('#m-error')");
  const e429 = await txt('#m-error');
  check('429: code quota, says why', (await errCode()) === 'quota' && /HTTP 429/.test(e429) && /Quota exceeded/.test(e429));
  check('429: says no scores were recorded', /No scores were recorded, and nothing was estimated/.test(e429));
  check('429: no audit created, no score dial for it', (await mineCount()) === 0 && await ev("!document.querySelector('#psi')"));
  check('429: offers the guided assessed audit', await ev("!!document.querySelector('[data-action=\"m-fallback\"]') && !!document.querySelector('[data-action=\"m-retry\"]')"));
  check('429: first-class routes in order: retry, own key, import, guided assessed', await ev("[...document.querySelectorAll('#m-error .routes li')].map((l) => l.dataset.route).join() === 'retry,key,import,assessed' && [...document.querySelectorAll('#m-error .routes li')].every((l) => !!l.querySelector('button'))") && /shared by everyone/.test(e429));
  const u = new URL(mock.seen[0]);
  check('request: PSI v5 endpoint, url, strategy=mobile, 4 categories, no key', u.origin + u.pathname === PSI && u.searchParams.get('url') === SITE && u.searchParams.get('strategy') === 'mobile' && u.searchParams.getAll('category').join() === 'performance,accessibility,seo,best-practices' && !u.searchParams.has('key'), mock.seen[0]);
  await overflow('failure state');
  await ev("document.querySelector('#m-error').scrollIntoView({ block: 'center' })");
  await shot('failure-429');
  await page.click('[data-action="m-fallback"]');
  await page.waitFor("location.hash === '#/new' && document.querySelector('#wiz')");
  check('fallback: guided flow opens with the address kept', await ev(`document.querySelector('#f-url').value === ${JSON.stringify(SITE)}`));
  check('fallback: guided flow says it does not visit the address', /does not visit this address/.test(await txt('#wiz')));
  await ev("localStorage.removeItem('auditloop_draft')");
  await page.goto(URL0 + '?r=1');

  /* 4. network / CORS failure, unreachable page, unreadable reply */
  for (const [mode, code] of [['network', 'network'], ['unreachable', 'unreachable'], ['garbage', 'bad-response']]) {
    mock.mode = mode;
    await fill('#m-url', SITE);
    await submit();
    await page.waitFor("document.querySelector('#m-error')");
    check(`${mode}: mapped to ${code}, no scores, no audit`, (await errCode()) === code && /No scores were recorded/.test(await txt('#m-error')) && (await mineCount()) === 0, await errCode());
  }

  /* 5. loading state with elapsed time, cancel */
  mock.mode = 'hold';
  await fill('#m-url', SITE);
  await submit();
  await page.waitFor("document.querySelector('#measure').dataset.state === 'loading'");
  check('loading: names Google PageSpeed Insights and shows no score', /Measuring www\.w3\.org with Google PageSpeed Insights \(mobile\)/.test(await txt('#measure')) && await ev("!document.querySelector('#measure .dial')"));
  await page.waitFor("Number(document.querySelector('#m-elapsed').textContent) >= 1", 4000);
  check('loading: elapsed seconds count up', true);
  check('loading: focus is on Cancel', await ev("document.activeElement.dataset.action === 'm-cancel'"));
  await shot('loading');
  await page.click('[data-action="m-cancel"]');
  await page.waitFor("document.querySelector('#m-error')");
  check('cancel: stops, says cancelled, no audit', (await errCode()) === 'cancelled' && (await mineCount()) === 0);
  mock.held.splice(0).forEach((id) => page.send('Fetch.failRequest', { requestId: id, errorReason: 'Aborted' }).catch(() => {}));

  /* 6. timeout (real 60 s, one width only) */
  if (width === TIMEOUT_AT) {
    mock.mode = 'hold';
    await submit().catch(() => page.click('[data-action="m-retry"]'));
    await page.waitFor("document.querySelector('#measure').dataset.state === 'loading'");
    const t0 = Date.now();
    await page.waitFor("document.querySelector('#m-error')", 70000);
    const took = Date.now() - t0;
    check('timeout: stopped at about 60 s with code timeout, no audit', (await errCode()) === 'timeout' && took > 58000 && took < 66000 && (await mineCount()) === 0, `${await errCode()} ${took}`);
    mock.held.splice(0).forEach((id) => page.send('Fetch.failRequest', { requestId: id, errorReason: 'Aborted' }).catch(() => {}));
  }

  /* 7. success */
  mock.mode = 'success';
  const before = mock.seen.length;
  await page.click('[data-action="m-retry"]');
  await page.waitFor("location.hash.startsWith('#/audit/') && document.querySelector('#psi')");
  const auditHash = await ev('location.hash');
  check('success: one request, audit created', mock.seen.length === before + 1 && (await mineCount()) === 1);
  const psi = await txt('#psi');
  check('success: labelled Measured with the PSI source', await ev("!!document.querySelector('#psi .tag--measured')") && psi.includes(SOURCE));
  check('success: device, timestamp and final URL shown', (await txt('#psi-strategy')) === 'mobile' && /2026-12-20 10:54 UTC/.test(await txt('#psi-at')) && (await txt('#psi-final')) === SITE, psi.slice(0, 200));
  check('success: lab metrics as returned (LCP, CLS, TBT, FCP, Speed Index), no INP invented', /Largest Contentful Paint \(LCP\) ?2\.7 s/.test(psi) && /Cumulative Layout Shift \(CLS\) ?0\.003/.test(psi) && /Total Blocking Time \(TBT\) ?980 ms/.test(psi) && /First Contentful Paint/.test(psi) && /Speed Index/.test(psi) && !/Interaction to Next Paint \(INP\) ?[0-9]/.test(psi));
  check('success: says lab data, not field data', /not field data from real visitors/.test(psi));
  check('success: no comparison without a previous run', await ev("!!document.querySelector('#psi-nodelta') && !document.querySelector('#psi-delta')"));
  const scores = await ev("Object.fromEntries([...document.querySelectorAll('.scores .score')].map((s) => [s.querySelector('.score__name')?.textContent.trim() || '', { n: (s.querySelector('[data-score]') || {}).dataset?.score, measured: !!s.querySelector('.tag--measured'), assessed: !!s.querySelector('.tag--assessed') }]))");
  check('success: the four PSI scores are the fixture values and tagged Measured', ['74', '93', '45', '96'].every((n) => Object.values(scores).some((s) => s.n === n && s.measured)), scores);
  check('success: verdict sentence comes before the first number', await ev("(() => { const v = document.querySelector('#verdict-sentence'); const d = document.querySelector('.dial'); return !!(v.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING); })()"));
  const stored = await ev("JSON.parse(localStorage.getItem('auditloop_audits')).find((a) => !a.demo)");
  check('success: 10 findings from Lighthouse audits, all Measured with source', stored.findings.length === 10 && stored.findings.every((f) => f.basis === 'measured' && f.source.includes(SOURCE) && f.psi && f.psi.why));
  check('success: tiered fix list rendered', await ev("document.querySelectorAll('.tier').length >= 1 && document.querySelectorAll('.fix').length === 10"));
  check('success: result cached under auditloop_psi_cache; only auditloop_* keys', await ev("!!localStorage.getItem('auditloop_psi_cache') && Object.keys(localStorage).every((k) => k.startsWith('auditloop_'))"));
  check('touch targets >= 44px: measured overview', (await smallTargets()).length === 0, await smallTargets());
  await overflow('measured overview');
  await shot('measured-overview');
  await ev("document.querySelector('#psi').scrollIntoView({ block: 'start' })");
  await shot('measured-psi');

  /* 8. receipt for a PSI score */
  await page.click('[data-action="receipt"][data-kind="score"][data-id="performance"]');
  await page.waitFor("document.querySelector('dialog[open] .rcpt')");
  const rc = await txt('dialog[open] .rcpt');
  check('receipt: source, timestamp, device, metric values', rc.includes(SOURCE) && rc.includes('2026-12-20T10:54:46.367Z') && /Strategy ?mobile/.test(rc) && /Largest Contentful Paint \(LCP\) ?2\.7 s/.test(rc) && /Final URL after redirects/.test(rc));
  check('receipt: link to the PageSpeed report', await ev("(() => { const a = document.querySelector('dialog[open] .rcpt__link a'); return !!a && a.href.startsWith('https://pagespeed.web.dev/analysis?url=') && a.target === '_blank' && /noopener/.test(a.rel); })()"));
  check('receipt: focus trapped in the drawer', await ev("document.querySelector('dialog[open]').contains(document.activeElement)"));
  await overflow('receipt drawer');
  await shot('receipt');
  await page.key('Escape');
  await page.waitFor("!document.querySelector('dialog[open]')");

  /* 9. guided conversion checks -> assessed score, findings, blended verdict */
  const overallBefore = await ev("Number(document.querySelector('.vfirst [data-score]').dataset.score)");
  await page.click('#checks-prompt a');
  await page.waitFor("location.hash.endsWith('/checks') && document.querySelector('#ckform')");
  check('checks: exactly 16 checks, 4 answers and a note field each, labelled Assessed', await ev("document.querySelectorAll('.check').length === 16 && document.querySelectorAll('.check input[type=radio]').length === 64 && document.querySelectorAll('.check [data-cknote]').length === 16 && !!document.querySelector('#ckbar .tag--assessed')"));
  check('checks: no score before any answer', (await txt('#ck-score')).startsWith('N/A'));
  const answers = ['fail', 'pass', 'partial', 'pass', 'pass', 'pass', 'fail', 'pass', 'pass', 'pass', 'pass', 'na'];
  for (let i = 0; i < answers.length; i += 1) await page.click(`.check:nth-of-type(1n)[data-check] input[name="${await ev(`document.querySelectorAll('.check input[value="pass"]')[${i}].name`)}"][value="${answers[i]}"]`);
  // weights: 3,3,2,2,2,1,2,2,3,2,2,(2 n/a) -> possible 24, lost 3 + 1 + 2 = 6 -> 75
  check('checks: weighted score is 75', (await ev("document.querySelector('#ck-score').dataset.score")) === '75', await txt('#ck-score'));
  check('touch targets >= 44px: checks', (await smallTargets()).length === 0, await smallTargets());
  await overflow('checks');
  await shot('checks');
  await page.goto(URL0 + auditHash);
  await page.waitFor("document.querySelector('.scores')");
  const st2 = await ev("JSON.parse(localStorage.getItem('auditloop_audits')).find((a) => !a.demo)");
  check('checks: 3 assessed findings generated from failed/partly checks', st2.findings.filter((f) => f.check && f.basis === 'assessed').length === 3 && st2.findings.length === 13);
  check('blend: Conversion 75 tagged Assessed beside Measured PSI scores', await ev("[...document.querySelectorAll('.scores .score')].some((s) => (s.querySelector('[data-score]') || {}).dataset?.score === '75' && !!s.querySelector('.tag--assessed')) && [...document.querySelectorAll('.scores .score')].some((s) => !!s.querySelector('.tag--measured'))"));
  // (75*30 + 74*25 + 45*20 + 93*15 + 96*10) / 100 = 73.55 -> 74
  // Automated: (74*25 + 45*20 + 93*15 + 96*10) / 70 = 72.9 -> 73. Guided: Conversion 75. Never mixed into 74.
  const tr = await ev("Object.fromEntries([...document.querySelectorAll('.vfirst [data-track]')].map((t) => [t.dataset.track, { score: t.dataset.score, cov: t.querySelector('[data-coverage]').textContent, conf: t.querySelector('[data-confidence]').dataset.confidence, tag: t.querySelector('.tag').dataset.prov }]))");
  check('dual track: Automated 73 (Measured) and Guided 75 (Assessed) side by side, no blended 74', tr.auto && tr.guided && tr.auto.score === '73' && tr.guided.score === '75' && tr.auto.tag === 'measured' && tr.guided.tag === 'assessed' && overallBefore === 73 && !(await ev("[...document.querySelectorAll('.vfirst [data-score]')].some((e) => e.dataset.score === '74')")), tr);
  check('dual track: coverage 4/5 and 12/16, each with a confidence level and reason', tr.auto.cov === '4/5' && tr.guided.cov === '12/16' && tr.auto.conf === 'medium' && tr.guided.conf === 'medium' && (await ev("[...document.querySelectorAll('.vfirst .track__why')].every((p) => p.textContent.trim().length > 20)")), tr);
  check('dual track: no overall score or overall receipt anywhere on the page', await ev("!/overall/i.test(document.querySelector('#app').innerText) && !document.querySelector('[data-id=\"overall\"]') && document.querySelectorAll('.vfirst [data-action=\"receipt\"][data-id^=\"track-\"]').length === 2 && /never combined into one number/.test(document.querySelector('.vfirst').innerText)"));
  check('provenance treatments: Measured solid teal, Assessed dashed indigo', await ev("(() => { const m = getComputedStyle(document.querySelector('.tag--measured')); const a = getComputedStyle(document.querySelector('.tag--assessed')); return m.borderTopStyle === 'solid' && m.borderTopColor === 'rgb(11, 107, 99)' && a.borderTopStyle === 'dashed' && a.borderTopColor === 'rgb(67, 56, 202)'; })()"));

  /* 10. editing a measured finding */
  await page.goto(URL0 + auditHash + '/findings');
  await page.waitFor("document.querySelector('#fed')");
  const fid = await ev("document.querySelector('.fed__item [data-src=\"psi\"]').closest('.fed__item').dataset.fid");
  check('editor: PSI finding explains the provenance rule', /stays Measured while its title, action and evidence are unchanged/.test(await txt(`[data-fid="${fid}"] .fed__src`)));
  await ev(`(() => { const s = document.querySelector('#ff-${fid}-impact'); s.value = '2'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await page.goto(URL0 + auditHash);
  await page.waitFor("document.querySelector('.fix')");
  check('edit rating only: finding stays Measured', await ev(`!!document.querySelector('.fix[data-fix="${fid}"] .tag--measured, #fix-${fid} .tag--measured, [data-id="${fid}"]')`) && await ev(`(() => { const b = document.querySelector('[data-action="receipt"][data-kind="finding"][data-id="${fid}"]'); b.click(); const t = document.querySelector('dialog[open] .rcpt'); const ok = !!t.querySelector('.tag--measured') && /Changed by the auditor to 2/.test(t.textContent); document.querySelector('dialog[open]').close(); return ok; })()`));
  await page.goto(URL0 + auditHash + '/findings');
  await page.waitFor("document.querySelector('#fed')");
  await fill(`#ff-${fid}-title`, 'Rewritten in my own words');
  await page.goto(URL0 + auditHash);
  await page.waitFor("document.querySelector('.fix')");
  check('edit wording: finding becomes Assessed and the receipt keeps the original', await ev(`(() => { const b = document.querySelector('[data-action="receipt"][data-kind="finding"][data-id="${fid}"]'); b.click(); const t = document.querySelector('dialog[open] .rcpt'); const ok = !!t.querySelector('.tag--assessed') && !t.querySelector('.tag--measured') && /Reworded by the auditor/.test(t.textContent) && /Original Lighthouse wording/.test(t.textContent); document.querySelector('dialog[open]').close(); return ok; })()`));
  check('edit wording: the measured category score is unchanged', await ev("[...document.querySelectorAll('.scores .score')].some((s) => (s.querySelector('[data-score]') || {}).dataset?.score === '74' && !!s.querySelector('.tag--measured'))"));

  /* 11. report, print, verdict card */
  await page.goto(URL0 + auditHash + '/report');
  await page.waitFor("document.querySelector('#sheet')");
  const sheet = await txt('#sheet');
  check('report: verdict before scores; measurement section with source, device, time', await ev("!!(document.querySelector('#report-sentence').compareDocumentPosition(document.querySelector('#sheet .dial')) & Node.DOCUMENT_POSITION_FOLLOWING)") && sheet.includes(SOURCE) && /Measured and assessed client audit/.test(sheet) && /2026-12-20 10:54 UTC/.test(sheet));
  check('report: receipts appendix includes the PSI receipt and the PageSpeed link', await ev("document.querySelectorAll('.appendix .rcpt').length >= 19 && !!document.querySelector('.appendix .rcpt__link a')"));
  check('report: tiers and mailto CTA to work@anuragtyagi.tech', await ev("document.querySelectorAll('#sheet .tier').length >= 1 && [...document.querySelectorAll('#sheet a[href^=\"mailto:work@anuragtyagi.tech\"]')].length >= 1"));
  check('report: no fake lift claims', !/[+][0-9]+(\.[0-9]+)?\s?%|[0-9]+(\.[0-9]+)?\s?%\s*(lift|uplift|increase|more|boost|growth)/i.test(sheet));
  await overflow('report');
  await shot('measured-report', true);
  const pdf = await page.pdf();
  check('print: A4 PDF is produced', pdf.length > 20000 && pdf.subarray(0, 4).toString() === '%PDF', pdf.length);
  if (width === 1920) writeFileSync(`${SHOTS}v3-measured-report.pdf`, pdf);
  await page.goto(URL0 + auditHash + '/verdict');
  await page.waitFor("document.querySelector('#vcard')");
  check('verdict card: both provenance tags, text version names the source', await ev("!!document.querySelector('#vcard .tag--measured') && !!document.querySelector('#vcard .tag--assessed')") && (await ev("document.querySelector('#verdict-text').value")).includes(SOURCE));
  const png = await ev("new Promise((ok) => { const tb = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (cb, type) { HTMLCanvasElement.prototype.toBlob = tb; return tb.call(this, (b) => { createImageBitmap(b).then((i) => ok({ w: i.width, h: i.height })); cb(b); }, type); }; document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[download]'); if (a) e.preventDefault(); }, true); document.querySelector('[data-action=\"card-png\"]').click(); setTimeout(() => ok(null), 4000); })");
  check('verdict card: PNG exports at 1200 x 630', png && png.w === 1200 && png.h === 630, png);
  await overflow('verdict card');

  /* 12. cache: stored result offered with its age; re-run compares real runs */
  await page.goto(URL0);
  const n0 = mock.seen.length;
  await fill('#m-url', SITE);
  await submit();
  await page.waitFor("document.querySelector('#m-cached')");
  check('cache: stored result offered with source, time and age; no request', mock.seen.length === n0 && (await txt('#m-cached')).includes(SOURCE) && / ago\)|just now\)/.test(await txt('#m-cached')));
  await shot('cached');
  mock.mode = 'second';
  await page.click('[data-action="m-fresh"]');
  await page.waitFor("location.hash.startsWith('#/audit/') && document.querySelector('#psi-delta')");
  const delta = await txt('#psi-delta');
  check('re-run: one new request, delta table from the two stored runs', mock.seen.length === n0 + 1 && /Performance ?74 ?81 ?\+7 \(up\)/.test(delta) && /SEO ?45 ?40 ?-5 \(down\)/.test(delta) && /2026-12-20 10:54 UTC/.test(delta), delta);
  await ev("document.querySelector('#psi-delta').scrollIntoView({ block: 'center' })");
  await overflow('delta');
  await shot('delta');
  // desktop strategy from inside the audit
  mock.mode = 'success';
  await page.click('input[name="m-strategy"][value="desktop"]');
  await submit();
  await page.waitFor("document.querySelector('#psi-strategy') && document.querySelector('#psi-strategy').textContent === 'desktop'");
  check('desktop: request sent with strategy=desktop; no comparison across devices', new URL(mock.seen.at(-1)).searchParams.get('strategy') === 'desktop' && await ev("!document.querySelector('#psi-delta')"));
  await page.goto(URL0 + '?r=2' + (await ev('location.hash')));
  await page.waitFor("document.querySelector('#psi')");
  check('reload: measurement persists', (await txt('#psi-strategy')) === 'desktop' && (await txt('#psi')).includes(SOURCE));
  await page.click('[data-action="m-remove"]');
  await page.waitFor("document.querySelector('dialog[open]')");
  await ev("[...document.querySelectorAll('dialog[open] button')].find((b) => /Remove measurement/.test(b.textContent)).click()");
  await page.waitFor("!document.querySelector('#psi')");
  check('remove measurement: measured scores and generated findings are gone', await ev("!document.querySelector('.scores .tag--measured') && !document.querySelector('.fix')"));

  /* 13. partial categories */
  mock.mode = 'partial';
  await page.goto(URL0);
  await fill('#m-url', 'https://partial.example/');
  await submit();
  await page.waitFor("location.hash.startsWith('#/audit/') && document.querySelector('#psi')");
  check('partial: SEO left unscored and named, the rest measured', /Not returned: SEO\. Left unscored, not estimated/.test(await txt('#psi-missing')) && /left unscored, not estimated/.test(await txt('.notice--warn')) && await ev("[...document.querySelectorAll('.scores .score')].filter((s) => !!s.querySelector('.tag--measured')).length === 3"));

  /* 14. import a Lighthouse report file */
  await page.goto(URL0);
  const reqBeforeImport = mock.seen.length;
  await ev(`(() => { const i = document.querySelector('#m-file'); const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(JSON.stringify(JSON.parse(EXAMPLE).lighthouseResult))}], 'report.json', { type: 'application/json' })); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await page.waitFor("location.hash.startsWith('#/audit/') && document.querySelector('#psi')");
  check('import: labelled as an imported Lighthouse file, not as a PSI call; no request', (await txt('#psi')).includes('Imported Lighthouse report file "report.json"') && !(await txt('#psi')).includes(SOURCE) && mock.seen.length === reqBeforeImport);
  await page.goto(URL0);
  await ev("(() => { const i = document.querySelector('#m-file'); const dt = new DataTransfer(); dt.items.add(new File(['{\"hello\":1}'], 'x.json')); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await page.waitFor("document.querySelector('#m-error')");
  check('import: a non-report file fails honestly', (await errCode()) === 'bad-file');

  check('import: a non-report file says it is not a Lighthouse report, no score', /not a Lighthouse report/.test(await txt('#m-error')) && /No scores were recorded/.test(await txt('#m-error')));
  const pick = (name, body) => ev(`(() => { const i = document.querySelector('#m-file'); const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(body)}], ${JSON.stringify(name)})); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const lhr = JSON.parse(EXAMPLE).lighthouseResult;
  for (const [label, name, body, re] of [
    ['not JSON', 'notes.txt', 'hello there', /is not valid JSON/],
    ['a JSON array', 'list.json', '[1,2,3]', /not a Lighthouse report/],
    ['a report with no run time', 'no-time.json', JSON.stringify({ ...lhr, fetchTime: undefined }), /does not say when it was run/],
    ['a report with no address', 'no-url.json', JSON.stringify({ ...lhr, requestedUrl: undefined, finalUrl: undefined, finalDisplayedUrl: undefined, mainDocumentUrl: undefined }), /does not name the page/],
  ]) {
    await page.goto(URL0);
    const before = await mineCount();
    await pick(name, body);
    await page.waitFor("document.querySelector('#m-error')");
    check(`import rejects ${label} with a clear reason and creates nothing`, (await errCode()) === 'bad-file' && re.test(await txt('#m-error')) && (await mineCount()) === before, await txt('#m-error'));
  }
  // drag and drop
  await page.goto(URL0);
  const beforeDrop = await mineCount();
  const reqBeforeDrop = mock.seen.length;
  check('import: drop zone and file picker both present', await ev("!!document.querySelector('#m-drop') && !!document.querySelector('#m-drop #m-file')"));
  await ev(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(EXAMPLE)}], 'example-psi-export.json', { type: 'application/json' })); const z = document.querySelector('#m-drop'); z.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt })); window.__over = z.classList.contains('is-over'); z.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); })()`);
  await page.waitFor("location.hash.startsWith('#/audit/') && document.querySelector('#psi')");
  const dropped = await ev("JSON.parse(localStorage.getItem('auditloop_audits')).filter((a) => !a.demo).at(-1)");
  check('drag-drop import: Measured, source names the file, time and URL come from inside the JSON, no request', (await ev('window.__over')) && (await mineCount()) === beforeDrop + 1 && dropped.psi.origin === 'file' && dropped.psi.source === 'Imported Lighthouse report file "example-psi-export.json" (lab data)' && dropped.psi.measuredAt === new Date(JSON.parse(EXAMPLE).analysisUTCTimestamp).toISOString() && dropped.psi.requestedUrl === lhr.requestedUrl && mock.seen.length === reqBeforeDrop && (await txt('#psi')).includes('example-psi-export.json'), dropped.psi);
  check('drag-drop import: scores are exactly the ones in the file', JSON.stringify(dropped.psi.scores) === JSON.stringify({ performance: Math.round(lhr.categories.performance.score * 100), accessibility: Math.round(lhr.categories.accessibility.score * 100), seo: Math.round(lhr.categories.seo.score * 100), bestpractices: Math.round(lhr.categories['best-practices'].score * 100) }), dropped.psi.scores);
  await overflow('imported audit');

  /* 14b. own API key: keyless first, key only after a 429, never in audits or exports */
  const KEY = 'TEST-KEY-not-real-0123456789abcdefXYZ';
  const SITE2 = 'https://key-test.example.org';
  await page.goto(URL0);
  mock.mode = '429';
  await fill('#m-url', SITE2);
  await submit();
  await page.waitFor("document.querySelector('#m-error')");
  await page.click('[data-action="m-key-open"]');
  check('key: "Add a key" opens the key box and focuses a masked input', await ev("document.querySelector('#m-keybox').open && document.activeElement.id === 'm-key' && document.activeElement.type === 'password' && document.activeElement.autocomplete === 'off'"));
  check('key: help says how to get a free key, and warns not to share it', /Google Cloud Console/.test(await txt('#m-keybox')) && /PageSpeed Insights API/.test(await txt('#m-keybox')) && /create an API key/.test(await txt('#m-keybox')) && /Do not share this key/.test(await txt('#m-key-warn')));
  await fill('#m-key', 'too short');
  await page.click('[data-action="m-key-save"]');
  check('key: a malformed key is refused and not stored', await ev("document.querySelector('#m-key').getAttribute('aria-invalid') === 'true' && localStorage.getItem('auditloop_psi_key') === null") && /does not look like a Google API key/.test(await txt('#m-key-status')));
  await fill('#m-key', KEY);
  await page.click('[data-action="m-key-show"]');
  check('key: Show reveals it, Hide masks it again', await ev("document.querySelector('#m-key').type === 'text' && document.querySelector('[data-action=m-key-show]').getAttribute('aria-pressed') === 'true'"));
  await page.click('[data-action="m-key-show"]');
  check('key: masked again', await ev("document.querySelector('#m-key').type === 'password'"));
  await page.click('[data-action="m-key-save"]');
  check('key: saved only under auditloop_psi_key; status shows it masked', (await ev("localStorage.getItem('auditloop_psi_key')")) === JSON.stringify(KEY) && !(await txt('#measure')).includes(KEY) && /••••/.test(await txt('#m-key-status')) && await ev("!!document.querySelector('[data-action=m-key-clear]')"));
  check('key: touch targets >= 44px in the key box and the 429 routes', (await smallTargets()).length === 0, await smallTargets());
  await overflow('429 routes with key box open');
  await ev("document.querySelector('#m-error').scrollIntoView({ block: 'start' })");
  await shot('quota-routes-key');
  mock.mode = 'key';
  const kn0 = mock.seen.length;
  await page.click('[data-action="m-retry"]');
  await page.waitFor("location.hash.startsWith('#/audit/') && document.querySelector('#psi')");
  const [k1, k2] = mock.seen.slice(kn0).map((x) => new URL(x).searchParams);
  check('key: keyless attempt first, then one attempt with key= after the 429', mock.seen.length === kn0 + 2 && !k1.has('key') && k2.get('key') === KEY && k2.get('url') === SITE2, mock.seen.slice(kn0));
  check('key: result is Measured from Google PageSpeed Insights', (await txt('#psi')).includes(SOURCE));
  const leak = async (where) => check(`key never appears: ${where}`, !(await ev(`(document.documentElement.outerHTML + [...document.querySelectorAll('textarea,input:not(#m-key)')].map((e) => e.value).join(' ') + [...document.querySelectorAll('a[href]')].map((a) => decodeURIComponent(a.getAttribute('href'))).join(' ')).includes(${JSON.stringify(KEY)})`)));
  await leak('audit overview');
  check('key never appears: stored audits, cache or draft', await ev(`Object.keys(localStorage).filter((k) => k !== 'auditloop_psi_key').every((k) => !localStorage.getItem(k).includes(${JSON.stringify(KEY)}))`));
  const keyAudit = await ev("location.hash");
  await page.goto(`${URL0}${keyAudit}/report`);
  await page.waitFor("document.querySelector('#sheet')");
  await leak('report and receipts appendix');
  await page.goto(`${URL0}${keyAudit}/verdict`);
  await page.waitFor("document.querySelector('#verdict-text')");
  await leak('verdict card text and mailto links');
  // rejected key
  await page.goto(URL0);
  mock.mode = 'badkey';
  await fill('#m-url', 'https://key-test-2.example.org/');
  await submit();
  await page.waitFor("document.querySelector('#m-error')");
  check('key: a key Google rejects is reported as such, no score, key not echoed', (await errCode()) === 'key-rejected' && /did not accept your API key/.test(await txt('#m-error')) && /No scores were recorded/.test(await txt('#m-error')) && !(await txt('#measure')).includes(KEY) && await ev("!!document.querySelector('#m-error [data-action=m-key-open]')"));
  mock.mode = 'key429';
  await page.click('[data-action="m-retry"]');
  await page.waitFor("document.querySelector('#m-error')?.dataset.code === 'quota-key'");
  check('key: 429 with the key says the key is over quota and still offers the routes', /even with your own key/.test(await txt('#m-error')) && await ev("document.querySelectorAll('#m-error .routes li').length === 4"));
  await page.click('[data-action="m-key-open"]');
  await page.click('[data-action="m-key-clear"]');
  check('key: Clear key removes it from the browser', await ev("localStorage.getItem('auditloop_psi_key') === null && document.querySelector('#m-key').value === ''") && /Key cleared/.test(await txt('#m-key-status')));
  mock.mode = 'key';
  const kn1 = mock.seen.length;
  await page.click('[data-action="m-retry"]');
  await page.waitFor("document.querySelector('#m-error')?.dataset.code === 'quota'");
  check('key: after clearing, only a keyless request is sent', mock.seen.length === kn1 + 1 && !new URL(mock.seen[kn1]).searchParams.has('key'));

  /* 15. demos untouched; palette */
  const demoHref = await ev("document.querySelector('#demo-grid .acard').getAttribute('href')");
  await page.goto(URL0 + demoHref);
  await page.waitFor("document.querySelector('.vfirst')");
  check('demo: opens, stamped Fictional demo, has no measure control', await ev("!!document.querySelector('.stamp') && !document.querySelector('#measure') && !document.querySelector('#psi')"));
  await page.key('k', { ctrl: true });
  await page.waitFor("document.querySelector('#palette[open]')");
  check('Ctrl+K: palette lists measure, guided checks and both track receipts', /Measure a live page \(PageSpeed Insights\)/.test(await txt('#palette')) && /Guided checks/.test(await txt('#palette')) && /Automated track/.test(await txt('#palette')) && /Guided track/.test(await txt('#palette')) && !/overall/i.test(await txt('#palette')));
  await page.key('Escape');

  /* P0. DNS, dual track, 16 checks, register, share p_link, scrubbing */
  const KEY2 = 'P0-SCRUB-KEY-not-real-9876543210zyxwvu';
  const P0 = 'https://www.p0-test.example.org';
  await ev(`localStorage.setItem('auditloop_psi_key', ${JSON.stringify(JSON.stringify(KEY2))})`);
  mock.mode = 'success';
  await page.goto(URL0 + '?p0=1');
  await page.waitFor("document.querySelector('#m-url')");
  await fill('#m-url', P0);
  await submit();
  await page.waitFor("location.hash.startsWith('#/audit/') && document.querySelector('#psi') && document.querySelector('#dns')");
  const p0Hash = await ev('location.hash');
  const p0Id = p0Hash.split('/')[2];
  const p0 = () => ev(`JSON.parse(localStorage.getItem('auditloop_audits')).find((a) => a.id === ${JSON.stringify(p0Id)})`);
  const trk = () => ev("Object.fromEntries([...document.querySelectorAll('.vfirst [data-track]')].map((t) => [t.dataset.track, { score: t.dataset.score, cov: t.querySelector('[data-coverage]').textContent, conf: t.querySelector('[data-confidence]').dataset.confidence }]))");
  let p_t0 = await trk();
  check('P0 tracks: PSI only gives Automated 73 at 4/5 medium; Guided has no score at 0/16', p_t0.auto.score === '73' && p_t0.auto.cov === '4/5' && p_t0.auto.conf === 'medium' && p_t0.guided.score === '' && p_t0.guided.cov === '0/16' && p_t0.guided.conf === 'none', p_t0);
  check('DNS: privacy note names the domain and Google Public DNS before any query; nothing sent yet', /domain name w3\.org to/.test(await txt('#d-privacy')) && /Google Public DNS \(dns\.google\)/.test(await txt('#d-privacy')) && mock.dnsSeen.length === 0, await txt('#d-privacy'));
  // success + no record
  mock.dns = 'mixed';
  let p_dn0 = mock.dnsSeen.length;
  await page.click('#d-go');
  await page.waitFor("document.querySelector('#dns [data-dns=\"mx\"]')");
  const p_names = mock.dnsSeen.slice(p_dn0).map((u) => { const q = new URL(u).searchParams; return `${q.get('name')} ${q.get('type')}`; }).sort();
  check('DNS: three queries to dns.google/resolve: SPF (TXT), DMARC (_dmarc TXT) and MX, domain only', p_names.join('|') === '_dmarc.w3.org TXT|w3.org MX|w3.org TXT' && mock.dnsSeen.slice(p_dn0).every((u) => u.startsWith('https://dns.google/resolve?') && !u.includes('key=')), p_names);
  const drow = () => ev("Object.fromEntries([...document.querySelectorAll('#dns [data-dns]')].map((r) => [r.dataset.dns, { status: r.dataset.status, text: r.innerText }]))");
  let p_d1 = await drow();
  check('DNS success: SPF and MX found with the raw record shown; DMARC queried fine and has no record', p_d1.spf.status === 'found' && p_d1.spf.text.includes('v=spf1 include:_spf.p0-test.example.org ~all') && !p_d1.spf.text.includes('some-verification') && p_d1.mx.status === 'found' && p_d1.mx.text.includes('10 mail.p0-test.example.org.') && p_d1.dmarc.status === 'none', p_d1);
  check('DNS: labelled Measured with source Google Public DNS (dns.google) and a timestamp', await ev("!!document.querySelector('#dns .tag--measured') && /Source: Google Public DNS \\(dns\\.google\\)/.test(document.querySelector('#dns').innerText) && /checked \\d{4}-\\d\\d-\\d\\d/.test(document.querySelector('#dns').innerText)"), await txt('#dns'));
  let p_a1 = await p0();
  check('DNS no-record: exactly one finding (DMARC), Measured, source Google Public DNS (dns.google)', p_a1.findings.filter((f) => f.dns).length === 1 && p_a1.findings.find((f) => f.dns).dns.rule === 'dmarc-missing' && p_a1.findings.find((f) => f.dns).basis === 'measured' && p_a1.findings.find((f) => f.dns).source === 'Google Public DNS (dns.google)' && /^\d{4}-\d\d-\d\dT/.test(p_a1.dns.checkedAt), p_a1.findings.filter((f) => f.dns));
  p_t0 = await trk();
  check('DNS: counted in Automated coverage (5/5, high confidence) without changing either score', p_t0.auto.score === '73' && p_t0.auto.cov === '5/5' && p_t0.auto.conf === 'high' && p_t0.guided.score === '', p_t0);
  await page.click('#dns [data-action="receipt"][data-kind="dns"][data-id="spf"]');
  await page.waitFor("document.querySelector('dialog[open] .rcpt')");
  check('DNS receipt: raw record, source, timestamp, Measured', await ev("(() => { const r = document.querySelector('dialog[open] .rcpt'); return r.querySelector('.rcpt__raw').textContent === 'v=spf1 include:_spf.p0-test.example.org ~all' && /Google Public DNS \\(dns\\.google\\)/.test(r.innerText) && /\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d/.test(r.innerText) && !!r.querySelector('.tag--measured'); })()"), await txt('dialog[open] .rcpt'));
  await overflow('DNS receipt');
  await shot('dns-receipt');
  await page.key('Escape');
  await page.waitFor("!document.querySelector('dialog[open]')");
  await ev("document.querySelector('#dns').scrollIntoView({ block: 'center' })");
  await overflow('DNS results');
  await shot('dns');
  // network failure: could not check, never a fake fail
  mock.dns = 'fail';
  await page.click('#d-go');
  await page.waitFor("[...document.querySelectorAll('#dns [data-dns]')].length === 3 && [...document.querySelectorAll('#dns [data-dns]')].every((r) => r.dataset.status === 'failed')");
  p_d1 = await drow(); p_a1 = await p0(); p_t0 = await trk();
  check('DNS failure: every row says could not check, no record is called missing, no DNS finding exists', Object.values(p_d1).every((r) => /could not check/i.test(r.text) && !/no record|missing/i.test(r.text.replace(/never as missing|Nothing is assumed/gi, ''))) && p_a1.findings.filter((f) => f.dns).length === 0, p_d1);
  check('DNS failure: not counted as coverage (back to 4/5), scores untouched', p_t0.auto.cov === '4/5' && p_t0.auto.score === '73' && p_t0.auto.conf === 'medium', p_t0);
  await shot('dns-failed');
  mock.dns = 'http500';
  await page.click('#d-go');
  await page.waitFor("/HTTP 500/.test(document.querySelector('#dns').innerText)");
  check('DNS HTTP error: reported as could not check with the status, no finding', (await p0()).findings.filter((f) => f.dns).length === 0 && /could not check/i.test(await txt('#dns')));
  if (width === TIMEOUT_AT) {
    mock.dns = 'hold';
    await page.click('#d-go');
    await page.waitFor("/No answer within 15 seconds/.test(document.querySelector('#dns').innerText)", 22000);
    check('DNS timeout: after 15 s reported as could not check, no finding', (await p0()).findings.filter((f) => f.dns).length === 0 && (await ev("[...document.querySelectorAll('#dns [data-dns]')].every((r) => r.dataset.status === 'failed')")));
  }
  mock.dns = 'nxdomain';
  await page.click('#d-go');
  await page.waitFor("document.querySelector('#dns [data-dns=\"spf\"]').dataset.status === 'nxdomain' && document.querySelector('#dns [data-dns=\"dmarc\"]').dataset.status === 'none'");
  check('DNS NXDOMAIN: the query succeeded, so it is stated as NXDOMAIN (a real answer, not a failure)', /does not exist in DNS/.test(await txt('#dns')) && !/could not check:/i.test(await txt('#dns')) && (await p0()).findings.filter((f) => f.dns).every((f) => f.basis === 'measured'), await txt('#dns'));
  mock.dns = 'mixed';
  await page.click('#d-go');
  await page.waitFor("document.querySelector('#dns [data-dns=\"spf\"]').dataset.status === 'found'");
  check('DNS re-check: stale generated findings replaced, one DMARC finding again', (await p0()).findings.filter((f) => f.dns).length === 1);

  // 16 guided checks with notes
  await page.goto(URL0 + p0Hash + '/checks');
  await page.waitFor("document.querySelector('#ckform')");
  check('16 checks: exactly 16, across at least 6 groups, coverage reads 0 of 16', await ev("document.querySelectorAll('.check').length === 16 && document.querySelectorAll('.checks__group').length >= 6 && document.querySelector('#ck-count').textContent === '0 of 16'"), await ev("[...document.querySelectorAll('.checks__group h3')].map((h) => h.textContent)"));
  await page.click('.check input[value="fail"]');
  await fill('.check [data-cknote]', 'Looked on a phone, 20 Dec');
  await ev("document.querySelectorAll('.check')[1].querySelector('input[value=\"partial\"]').click()");
  await ev("document.querySelectorAll('.check')[2].querySelector('input[value=\"na\"]').click()");
  await page.waitFor("document.querySelector('#ck-count').textContent === '3 of 16'");
  await page.goto(URL0 + '?p0=2' + p0Hash + '/checks');
  await page.waitFor("document.querySelector('#ckform')");
  p_a1 = await p0();
  check('16 checks: answers and note persist across reload; fail + partly made 2 editable Assessed findings', (await ev("document.querySelector('.check [data-cknote]').value")) === 'Looked on a phone, 20 Dec' && (await ev("document.querySelector('#ck-count').textContent")) === '3 of 16' && p_a1.findings.filter((f) => f.check && f.basis === 'assessed').length === 2, p_a1.checkNotes);
  await overflow('16 checks');
  await page.goto(URL0 + p0Hash);
  await page.waitFor("document.querySelector('.vfirst [data-track]')");
  p_t0 = await trk();
  check('dual track: answering guided checks moves only the Guided track (3/16, low); Automated still 73 at 5/5', p_t0.auto.score === '73' && p_t0.auto.cov === '5/5' && p_t0.guided.score !== '' && Number(p_t0.guided.score) < 50 && p_t0.guided.cov === '3/16' && p_t0.guided.conf === 'low', p_t0);
  check('dual track: never blended, no overall anywhere on the overview', await ev("!/overall/i.test(document.querySelector('#app').innerText) && document.querySelectorAll('.vfirst [data-track]').length === 2"));
  if (!mobile) check('dual track: the two tracks sit side by side on desktop', await ev("(() => { const [a, b] = [...document.querySelectorAll('.vfirst [data-track]')].map((e) => e.getBoundingClientRect()); return Math.abs(a.top - b.top) < 2 && b.left >= a.right; })()"));
  await overflow('dual-track overview');
  await ev('window.scrollTo(0, 0)');
  await shot('dual-track');

  // findings register
  await page.goto(URL0 + p0Hash + '/findings');
  await page.waitFor("document.querySelector('#register table')");
  p_a1 = await p0();
  const regRows = () => ev("document.querySelectorAll('#register [data-reg-row]').length");
  check('register: one row per finding with owner, status, impact, effort, category, provenance and source columns', (await regRows()) === p_a1.findings.length && (await ev("[...document.querySelectorAll('#register thead th')].map((h) => h.textContent).join('|')")) === '#|Finding|Tier|Category|Impact|Effort|Provenance|Source|Owner|Status', await ev("[...document.querySelectorAll('#register thead th')].map((h) => h.textContent).join('|')"));
  const p_firstId = await ev("document.querySelector('#register [data-reg-row]').dataset.regRow");
  await ev(`(() => { const s = document.querySelector('[data-reg-status="${p_firstId}"]'); s.value = 'done'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await fill(`#ff-${p_firstId}-owner`, 'Priya N.');
  await fill(`#ff-${p_firstId}-privateNote`, 'PRIVATE-NOTE-XYZ client is touchy');
  await page.goto(URL0 + '?p0=3' + p0Hash + '/findings');
  await page.waitFor("document.querySelector('#register table')");
  p_a1 = await p0();
  const p_f1 = p_a1.findings.find((f) => f.id === p_firstId);
  check('register: status and owner persist in localStorage and show after reload', p_f1.status === 'done' && p_f1.owner === 'Priya N.' && (await ev(`document.querySelector('[data-reg-status="${p_firstId}"]').value`)) === 'done' && /Priya N\./.test(await ev(`document.querySelector('[data-reg-row="${p_firstId}"]').innerText`)), p_f1);
  const setReg = (k, v) => ev(`(() => { const s = document.querySelector('#reg-${k}'); s.value = '${v}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await setReg('status', 'done');
  check('register filter: status Done shows only that finding', (await regRows()) === 1 && /Showing 1 of/.test(await txt('#reg-count')), await txt('#reg-count'));
  await setReg('status', 'all'); await setReg('prov', 'assessed');
  check('register filter: provenance Assessed shows only assessed findings', (await regRows()) === p_a1.findings.filter((f) => f.basis === 'assessed' && !(f.psi || f.dns)).length + 0 && (await ev("[...document.querySelectorAll('#register [data-reg-row]')].every((r) => !!r.querySelector('.tag--assessed'))")), await regRows());
  await setReg('prov', 'all'); await setReg('tier', 'do-first');
  check('register filter: tier Do first shows only that tier', await ev("[...document.querySelectorAll('#register [data-reg-row]')].every((r) => r.children[2].textContent === 'Do first')"));
  await setReg('tier', 'all');
  const p_n0 = p_a1.findings.length;
  await page.click('[data-action="f-add"]');
  await page.waitFor(`document.querySelectorAll('.fed__item').length === ${p_n0 + 1}`);
  const p_newId = await ev("[...document.querySelectorAll('.fed__item')].pop().dataset.fid");
  await fill(`#ff-${p_newId}-title`, 'Register CRUD finding');
  check('register CRUD: added finding appears as a row, Open and Unassigned', (await regRows()) === p_n0 + 1 && /Register CRUD finding/.test(await txt(`[data-reg-row="${p_newId}"]`)) && /Unassigned/.test(await txt(`[data-reg-row="${p_newId}"]`)) && (await ev(`document.querySelector('[data-reg-status="${p_newId}"]').value`)) === 'open');
  await ev(`document.querySelector('.fed__item[data-fid="${p_newId}"] [data-action="f-up"]').click()`);
  await page.sleep(80);
  check('register CRUD: reorder is saved', (await p0()).findings.findIndex((f) => f.id === p_newId) === p_n0 - 1);
  await ev(`document.querySelector('.fed__item[data-fid="${p_newId}"] [data-action="f-del"]').click()`);
  await page.sleep(120);
  await ev("(() => { const b = [...document.querySelectorAll('dialog[open] button')].find((x) => /delete|remove/i.test(x.textContent)); if (b) b.click(); })()");
  await page.waitFor(`document.querySelectorAll('.fed__item').length === ${p_n0}`);
  check('register CRUD: deleted finding leaves the register and storage', (await regRows()) === p_n0 && !(await p0()).findings.some((f) => f.id === p_newId));
  check('touch targets >= 44px: register and findings', (await smallTargets()).length === 0, await smallTargets());
  await overflow('findings register');
  await ev("document.querySelector('#register').scrollIntoView({ block: 'start' })");
  await shot('register');

  // report + print
  await page.goto(URL0 + p0Hash + '/report');
  await page.waitFor("document.querySelector('#sheet')");
  p_a1 = await p0();
  const leak2 = async (where) => check(`scrub: key and private note absent from ${where}`, await ev(`(() => { const t = document.documentElement.outerHTML + document.body.innerText + [...document.querySelectorAll('textarea:not([data-private]),input:not(#m-key)')].map((e) => e.value).join(' ') + [...document.querySelectorAll('a[href]')].map((e) => decodeURIComponent(e.href)).join(' '); return !t.includes(${JSON.stringify(KEY2)}) && !t.includes('PRIVATE-NOTE-XYZ'); })()`));
  check('report: two tracks with coverage and confidence, DNS table with raw records, register with owner and status', await ev("document.querySelectorAll('#sheet .sheet__overall [data-track]').length === 2 && document.querySelectorAll('#sheet [data-coverage]').length === 2 && document.querySelectorAll('#sheet [data-confidence]').length === 2 && /v=spf1 include/.test(document.querySelector('#r-dns-sec').innerText) && /Google Public DNS \\(dns\\.google\\)/.test(document.querySelector('#r-dns-sec').innerText) && /Priya N\\./.test(document.querySelector('#r-register').innerText) && /Done/.test(document.querySelector('#r-register').innerText) && !document.querySelector('#r-register select') && !/overall/i.test(document.querySelector('#sheet').innerText)"));
  check('report: appendix has 2 track receipts + 6 categories + 3 DNS + every finding', (await ev("document.querySelectorAll('#sheet .appendix .rcpt').length")) === 2 + 6 + 3 + p_a1.findings.length && await ev("document.querySelectorAll('#sheet .appendix .rcpt .rcpt__raw').length >= 2"), await ev("document.querySelectorAll('#sheet .appendix .rcpt').length"));
  await leak2('the report');
  await page.send('Emulation.setEmulatedMedia', { media: 'print' });
  check('print: both tracks, DNS receipts, register and provenance labels are visible; key and private note are not', await ev(`(() => { const vis = (el) => !!el && el.getClientRects().length > 0; const t = document.body.innerText; return [...document.querySelectorAll('#sheet [data-track]')].length === 2 && [...document.querySelectorAll('#sheet [data-track]')].every(vis) && vis(document.querySelector('#r-dns-sec')) && vis(document.querySelector('#r-register table')) && vis(document.querySelector('#sheet .appendix .rcpt__raw')) && vis(document.querySelector('#sheet .track .tag--measured')) && vis(document.querySelector('#sheet .track .tag--assessed')) && /Measured/.test(t) && /Assessed/.test(t) && /Coverage/.test(t) && /Confidence/.test(t) && !t.includes(${JSON.stringify(KEY2)}) && !t.includes('PRIVATE-NOTE-XYZ') && !document.documentElement.outerHTML.includes(${JSON.stringify(KEY2)}); })()`));
  const p_pdf = await page.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true }).catch(() => null);
  check('print: A4 PDF is produced and its bytes do not contain the key', !!p_pdf && p_pdf.data.length > 5000 && !Buffer.from(p_pdf.data, 'base64').toString('latin1').includes(KEY2));
  if (p_pdf) writeFileSync(`${SHOTS}${width}-v3-report.pdf`, Buffer.from(p_pdf.data, 'base64'));
  await page.send('Emulation.setEmulatedMedia', { media: '' });
  await overflow('P0 report');
  await shot('p0-report', true);
  await page.goto(URL0 + p0Hash + '/verdict');
  await page.waitFor("document.querySelector('#vcard')");
  check('verdict card: two tracks on the card and in the text, no single score', await ev("document.querySelectorAll('#vcard [data-track]').length === 2 && /Automated track: 73\\/100/.test(document.querySelector('#verdict-text').value) && /Guided track: \\d+\\/100/.test(document.querySelector('#verdict-text').value) && !/overall|Score:/i.test(document.querySelector('#verdict-text').value)"), await ev("document.querySelector('#verdict-text').value"));
  await leak2('the verdict card page and email links');
  await overflow('P0 verdict card');
  await shot('p0-verdict');

  // share p_link
  await page.goto(URL0 + p0Hash);
  await page.waitFor("document.querySelector('#app [data-action=\"share-link\"]')");
  await ev("navigator.clipboard.writeText('')");
  await page.click('#app [data-action="share-link"]');
  await page.waitFor("/Share link copied/.test(document.querySelector('#act-status').textContent)");
  const p_link = await ev('navigator.clipboard.readText()');
  check('share p_link: copied, on this origin, state in the hash, under the URL limit', p_link.startsWith(URL0.split('?')[0].split('#')[0]) && /#\/s\/[01]\.[A-Za-z0-9_-]+$/.test(p_link) && p_link.length < 8000, `${p_link.length} ${p_link.slice(0, 80)}`);
  const p_decoded = await ev(`import('./assets/js/core.js').then((C) => C.decodeShare(${JSON.stringify(p_link.split('#/s/')[1])})).then((d) => JSON.stringify(d))`);
  check('share link scrub: decoded payload has no key, no private note, no traffic figures', !p_link.includes(KEY2) && !p_decoded.includes(KEY2) && !p_decoded.includes('PRIVATE-NOTE-XYZ') && JSON.parse(p_decoded).audit.visitors === null && JSON.parse(p_decoded).audit.findings.every((f) => !f.privateNote));
  await ev("window.__shared = null; Object.defineProperty(navigator, 'share', { configurable: true, value: (d) => { window.__shared = d; return Promise.resolve(); } })");
  await page.click('#app [data-action="share"]');
  await page.waitFor('!!window.__shared');
  check('share: navigator.share receives the verdict text and the same sanitised link', await ev(`/#\\/s\\//.test(window.__shared.url) && !JSON.stringify(window.__shared).includes(${JSON.stringify(KEY2)}) && /Automated track/.test(window.__shared.text)`));
  await ev("Object.defineProperty(navigator, 'share', { configurable: true, value: undefined })");
  const p_stored0 = await ev("localStorage.getItem('auditloop_audits')");
  await page.goto(p_link);
  await page.waitFor("document.querySelector('#shared-banner') && document.querySelector('#sheet')");
  check('shared view: clearly labelled read-only, nothing editable, not saved', await ev("/read-only/i.test(document.querySelector('#shared-banner').innerText) && document.querySelectorAll('#app input, #app select, #app textarea').length === 0 && /Shared audit \\(read-only\\)/.test(document.title)") && (await ev("localStorage.getItem('auditloop_audits')")) === p_stored0);
  const p_sh = await ev("Object.fromEntries([...document.querySelectorAll('#sheet [data-track]')].map((t) => [t.dataset.track, t.dataset.score + ' ' + t.querySelector('[data-coverage]').textContent]))");
  check('share round trip: both tracks, DNS records, register owner/status and receipts restored', p_sh.auto === '73 5/5' && p_sh.guided === `${p_t0.guided.score} 3/16` && await ev("/v=spf1 include/.test(document.querySelector('#r-dns-sec').innerText) && /Priya N\\./.test(document.querySelector('#r-register').innerText) && document.querySelectorAll('#sheet .appendix .rcpt').length > 10 && /w3\\.org/.test(document.querySelector('#sheet').innerText)"), p_sh);
  await leak2('the shared view');
  check('shared view: no revenue estimates, because traffic figures were stripped', await ev("!document.querySelector('#sheet .tag--est') || !/\\/mo/.test(document.querySelector('#r-fixes').innerText)"));
  await overflow('shared view');
  await ev('window.scrollTo(0, 0)');
  await shot('shared');
  await page.goto(URL0 + '#/s/1.not-a-real-payload');
  await page.waitFor("document.querySelector('#shared-error')");
  check('shared view: a broken link says so and shows no audit', await ev("!document.querySelector('#sheet') && /could not be opened/.test(document.querySelector('#shared-error').innerText)"));

  // too large -> JSON export
  await ev(`(() => { const all = JSON.parse(localStorage.getItem('auditloop_audits')); const a = all.find((x) => x.id === ${JSON.stringify(p0Id)}); const r = () => Array.from({ length: 40 }, () => Math.random().toString(36).slice(2)).join(' '); for (let i = 0; i < 60; i += 1) a.findings.push({ id: 'big' + i, title: 'Big ' + i + ' ' + r().slice(0, 100), detail: r(), evidence: r(), category: 'seo', severity: 'low', impact: 2, effort: 2, basis: 'assessed' }); localStorage.setItem('auditloop_audits', JSON.stringify(all)); })()`);
  await page.goto(URL0 + '?p0=4' + p0Hash);
  await page.waitFor("document.querySelector('#app [data-action=\"share-link\"]')");
  await ev("navigator.clipboard.writeText('unchanged')");
  await page.click('#app [data-action="share-link"]');
  await page.waitFor("/No link was copied/.test(document.querySelector('#act-status').textContent)");
  check('share link too large: warns with the size, copies nothing, offers Export JSON', /more than the 8000/.test(await txt('#act-status')) && /Export JSON/.test(await txt('#act-status')) && (await ev('navigator.clipboard.readText()')) === 'unchanged', await txt('#act-status'));
  await ev("window.__blob = null; const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__blob = b; return o(b); }");
  await page.click('#app [data-action="export-json"]');
  await page.waitFor('!!window.__blob');
  const p_exported = await ev('window.__blob.text()');
  const p_ex = JSON.parse(p_exported);
  check('JSON export: valid file with the audit; no key, no private note, no traffic figures', p_ex.app === 'AuditLoop' && p_ex.audit.name && p_ex.audit.findings.length > 60 && !p_exported.includes(KEY2) && !p_exported.includes('PRIVATE-NOTE-XYZ') && !('visitors' in p_ex.audit) && p_ex.audit.findings.every((f) => !('privateNote' in f)), p_exported.slice(0, 200));
  check('scrub: the key exists only under auditloop_psi_key', await ev(`Object.keys(localStorage).filter((k) => k !== 'auditloop_psi_key').every((k) => !localStorage.getItem(k).includes(${JSON.stringify(KEY2)})) && Object.keys(localStorage).every((k) => k.startsWith('auditloop_'))`));

  /* 16. totals */
  const ext = page.requests.filter((r) => /^https?:/.test(r) && !r.startsWith(ORIGIN));
  const nonPsi = ext.filter((r) => !r.startsWith(`${PSI}?`) && !r.startsWith('https://dns.google/resolve?'));
  // Chrome itself logs "Failed to load resource" for a refused or failed request. Those entries are expected for the mocked failures and are counted apart.
  const expectedNet = page.consoleErrors.filter((e) => /^network: Failed to load resource/.test(e));
  const consoleErrors = page.consoleErrors.filter((e) => !expectedNet.includes(e));
  check('zero console errors (apart from the browser log lines for mocked PSI failures)', consoleErrors.length === 0, consoleErrors);
  check('zero CSP violations', page.cspViolations.length === 0, page.cspViolations);
  check('external requests: only googleapis PSI and dns.google, all answered by the mock', nonPsi.length === 0 && ext.length === mock.seen.length + mock.dnsSeen.length, { nonPsi, ext: ext.length, mocked: mock.seen.length });
  Object.assign(R, { passed: R.checks.filter((c) => c.ok).length, total: R.checks.length, consoleErrors: consoleErrors.length, expectedNetworkLogLines: expectedNet.length, cspViolations: page.cspViolations.length, externalRequests: ext.length, mockedPsiRequests: mock.seen.length, mockedDnsRequests: mock.dnsSeen.length, nonPsiExternal: nonPsi.length });
  console.log(`  ${R.passed}/${R.total} passed · console ${R.consoleErrors} (+${R.expectedNetworkLogLines} expected network log lines) · CSP ${R.cspViolations} · external ${R.externalRequests} (all mocked: PSI ${R.mockedPsiRequests}, DNS ${R.mockedDnsRequests})`);
  results.push(R);
  await page.close();
}
writeFileSync(`${ROOT}tests/v3-results.json`, JSON.stringify(results, null, 2));
await browser.close();
server.close();
process.exit(results.every((r) => r.failed.length === 0) ? 0 : 1);
