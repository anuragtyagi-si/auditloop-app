// Real smoke test: one keyless request to the live Google PageSpeed Insights API, run through the app's own
// URL builder, parser and error mapper. It reports what actually happened; a refusal by Google is a result, not a pass.
// Run: node tests/smoke-psi.mjs [url]
import { writeFileSync } from 'node:fs';
import * as C from '../assets/js/core.js';

const target = process.argv[2] || 'https://example.com';
const url = C.psiRequestUrl(C.normalizeUrl(target).url, 'mobile');
const out = { target, request: url, at: new Date().toISOString() };
const ctl = new AbortController();
const t = setTimeout(() => ctl.abort(), C.PSI_TIMEOUT_MS);
const t0 = Date.now();
try {
  const res = await fetch(url, { signal: ctl.signal, headers: { Origin: 'https://anuragtyagi-si.github.io' } });
  out.http = res.status;
  out.corsHeader = res.headers.get('access-control-allow-origin');
  let json = null;
  try { json = await res.json(); } catch { json = null; }
  if (!res.ok) out.result = { ok: false, error: C.mapPsiError({ kind: 'http', status: res.status, body: json }) };
  else {
    const p = C.parsePsi(json, { requestedUrl: target, strategy: 'mobile' });
    out.result = p.ok ? { ok: true, scores: p.run.scores, strategy: p.run.strategy, measuredAt: p.run.measuredAt, finalUrl: p.run.finalUrl, metrics: p.run.metrics.map((m) => `${m.label}: ${m.display}`), findings: p.run.issues.map((i) => i.title) } : p;
  }
} catch (e) {
  out.result = { ok: false, error: C.mapPsiError({ kind: ctl.signal.aborted ? 'timeout' : 'network', detail: String(e.message) }) };
}
clearTimeout(t);
out.seconds = Math.round((Date.now() - t0) / 100) / 10;
writeFileSync(new URL('./smoke-psi-result.json', import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
console.log(out.result.ok ? '\nSMOKE: real measurement received.' : `\nSMOKE: no measurement. ${out.result.error.title} (${out.result.error.code}).`);
