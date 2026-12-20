// Saves the real exported verdict-card PNGs and an A4 print-media capture into screenshots/.
// Run: node tests/export-extras.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
import { startServer } from './serve.mjs';

const SHOTS = fileURLToPath(new URL('../screenshots/', import.meta.url));
const { server, port } = await startServer();
const browser = await launch();
const page = await browser.newPage({ width: 1280, height: 900 });
for (const id of ['demo-fernbrook', 'demo-tallyhand']) {
  await page.goto(`http://127.0.0.1:${port}/#/audit/${id}/verdict`);
  await page.eval("window.__png = null; if (!window.__h) { window.__h = 1; const o = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (cb, t) { window.__png = this.toDataURL('image/png'); o.call(this, cb, t); }; }");
  await page.click('[data-action="card-png"]');
  await page.waitFor('window.__png !== null');
  writeFileSync(`${SHOTS}verdict-card-export-${id}-1200x630.png`, Buffer.from((await page.eval('window.__png')).split(',')[1], 'base64'));
}
const print = await browser.newPage({ width: 794, height: 1123 }); // A4 at 96 dpi
await print.goto(`http://127.0.0.1:${port}/#/audit/demo-fernbrook/report`);
await print.send('Emulation.setEmulatedMedia', { media: 'print' });
await print.idle();
await print.screenshot(`${SHOTS}print-a4-dossier-demo.png`, { full: true });
console.log('errors', page.consoleErrors.length + print.consoleErrors.length, 'csp', page.cspViolations.length + print.cspViolations.length);
await browser.close();
server.close();
