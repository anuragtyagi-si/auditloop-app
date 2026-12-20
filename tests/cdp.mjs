// Minimal Chrome DevTools Protocol driver. Node built-ins only (global WebSocket, Node >= 22).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CANDIDATES = [process.env.CHROME_BIN, '/opt/.devin/chrome/chrome/linux-156.0.8078.47/chrome-linux64/chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);

export async function launch() {
  const bin = CANDIDATES.find((p) => existsSync(p));
  if (!bin) throw new Error('Chrome not found. Set CHROME_BIN to a Chrome/Chromium binary.');
  const dir = mkdtempSync(join(tmpdir(), 'auditloop-chrome-'));
  const proc = spawn(bin, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((ok, fail) => {
    let buf = '';
    const t = setTimeout(() => fail(new Error('Chrome did not start')), 20000);
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(t); ok(m[1]); }
    });
    proc.on('exit', () => fail(new Error('Chrome exited early')));
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  let seq = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { ok, fail } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) fail(new Error(`${msg.error.message}`));
      else ok(msg.result);
    } else if (msg.method) listeners.forEach((fn) => fn(msg));
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, fail) => {
    const id = (seq += 1);
    pending.set(id, { ok, fail });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });

  async function newPage({ width, height = 900, mobile = false, reducedMotion = false }) {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => send(m, p, sessionId);
    const page = { consoleErrors: [], cspViolations: [], requests: [], width };
    listeners.add((msg) => {
      if (msg.sessionId !== sessionId) return;
      const p = msg.params;
      if (msg.method === 'Runtime.consoleAPICalled' && (p.type === 'error' || p.type === 'assert')) page.consoleErrors.push(p.args.map((a) => a.value ?? a.description).join(' '));
      else if (msg.method === 'Runtime.exceptionThrown') page.consoleErrors.push(`exception: ${p.exceptionDetails.exception?.description || p.exceptionDetails.text}`);
      else if (msg.method === 'Log.entryAdded' && p.entry.level === 'error') {
        page.consoleErrors.push(`${p.entry.source}: ${p.entry.text}`);
        if (/Content Security Policy/i.test(p.entry.text)) page.cspViolations.push(p.entry.text);
      } else if (msg.method === 'Runtime.bindingCalled' && p.name === '__csp') page.cspViolations.push(p.payload);
      else if (msg.method === 'Network.requestWillBeSent') page.requests.push(p.request.url);
    });
    await s('Page.enable'); await s('Runtime.enable'); await s('Log.enable'); await s('Network.enable');
    await s('Runtime.addBinding', { name: '__csp' });
    await s('Page.addScriptToEvaluateOnNewDocument', { source: "document.addEventListener('securitypolicyviolation', (e) => window.__csp(e.violatedDirective + ' ' + e.blockedURI));" });
    await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    if (mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true });
    if (reducedMotion) await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await s('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], browserContextId }).catch(() => {});

    page.send = s;
    page.on = (fn) => listeners.add((msg) => { if (msg.sessionId === sessionId) fn(msg); });
    page.eval = async (expr) => {
      const r = await s('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(`eval failed: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}\n${expr.slice(0, 200)}`);
      return r.result.value;
    };
    // Deterministic settle: web fonts loaded, then two animation frames so layout is final.
    page.settle = async () => {
      await s('Runtime.evaluate', { expression: "(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true)))))", awaitPromise: true, returnByValue: true });
    };
    // Waits until nothing is animating and no reveal is pending (condition wait, not a fixed sleep).
    page.idle = async (timeout = 6000) => {
      await page.settle();
      await page.waitFor("document.getAnimations().every((a) => a.playState !== 'running' || (a.effect && a.effect.getComputedTiming().iterations === Infinity)) && !document.querySelector('html.js-reveal .reveal:not(.is-in)') && !document.querySelector('.dial[data-animating]')", timeout).catch(() => {});
      await page.settle();
    };
    page.goto = async (url) => {
      // Full loads fire Page.loadEventFired; hash-only navigations fire Page.navigatedWithinDocument.
      const done = new Promise((ok) => {
        const fn = (msg) => {
          if (msg.sessionId === sessionId && (msg.method === 'Page.loadEventFired' || msg.method === 'Page.navigatedWithinDocument')) { listeners.delete(fn); ok(); }
        };
        listeners.add(fn);
        setTimeout(() => { listeners.delete(fn); ok(); }, 5000);
      });
      await s('Page.navigate', { url });
      await done;
      await page.waitFor('window.__auditloopReady === true');
      await page.settle();
    };
    page.sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
    page.waitFor = async (expr, timeout = 6000) => {
      const t0 = Date.now();
      for (;;) {
        if (await page.eval(`!!(${expr})`).catch(() => false)) return true;
        if (Date.now() - t0 > timeout) throw new Error(`Timed out waiting for: ${expr}`);
        await page.sleep(40);
      }
    };
    const KEYS = { Enter: [13, '\r'], Tab: [9], Escape: [27], ArrowDown: [40], ArrowUp: [38], ' ': [32, ' '], Backspace: [8] };
    page.key = async (key, mods = {}) => {
      const modifiers = (mods.alt ? 1 : 0) | (mods.ctrl ? 2 : 0) | (mods.meta ? 4 : 0) | (mods.shift ? 8 : 0);
      const k = KEYS[key];
      const code = k ? k[0] : key.toUpperCase().charCodeAt(0);
      const text = modifiers & 6 ? undefined : (k ? k[1] : key);
      const base = { key, code: k ? (key === ' ' ? 'Space' : key) : `Key${key.toUpperCase()}`, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, modifiers };
      await s('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...base, text, unmodifiedText: text });
      await s('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    };
    page.type = (text) => s('Input.insertText', { text });
    page.click = async (sel) => {
      const ok = await page.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true; })()`);
      if (!ok) throw new Error(`click: no element for ${sel}`);
    };
    page.screenshot = async (file, { full = false } = {}) => {
      const { writeFileSync } = await import('node:fs');
      const r = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full });
      writeFileSync(file, Buffer.from(r.data, 'base64'));
    };
    page.pdf = async () => Buffer.from((await s('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })).data, 'base64');
    page.close = async () => { await send('Target.closeTarget', { targetId }); await send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}); };
    return page;
  }
  const close = async () => {
    try { await send('Browser.close'); } catch { /* already gone */ }
    proc.kill();
    await new Promise((ok) => setTimeout(ok, 300));
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  };
  return { newPage, close };
}
