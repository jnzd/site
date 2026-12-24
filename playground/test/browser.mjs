// Opens the assembled playground in headless Chrome (with COOP/COEP served by
// serve.mjs), runs every example and prints what the page shows.
// Usage: node browser.mjs [chrome executable] [engine js|wasm] [url]
// Without a url it serves dist/ locally on port 8123.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { ready, pick, view } from './common.mjs';

const engine = process.argv[3] || 'js';
const url = process.argv[4];
const server = url ? null
  : spawn(process.execPath, [new URL('../serve.mjs', import.meta.url).pathname, '8123'], { stdio: 'inherit' });
if (server) await new Promise((r) => setTimeout(r, 500));
const browser = await chromium.launch({ executablePath: process.argv[2] || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let failed = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (m) => console.log('  console:', m.text()));
  page.on('pageerror', (e) => { console.log('  pageerror:', e.message); failed++; });
  const t0 = Date.now();
  // The engine is chosen by the address only (?engine=wasm); JavaScript otherwise.
  await page.goto((url || 'http://localhost:8123/') + (engine === 'js' ? '' : `?engine=${engine}`));
  await ready(page);
  if (engine !== 'js' && !(await page.evaluate(() => performance.getEntriesByType('resource').some((e) => e.name.includes('lexweb.bc.wasm')))))
    throw new Error(`not running on ${engine}`);
  console.log(`page ready in ${Date.now() - t0} ms`);
  const examples = await page.$$eval('#examples .example', (bs) => bs.map((b) => b.textContent.trim()));
  if (examples.length !== 5) { console.log('  FAIL: examples are', examples); failed++; }
  for (const ex of examples) {
    const t = Date.now();
    if (ex !== examples[0]) await pick(page, ex);
    const r = await page.evaluate(() => { const r = self.lexPlayground.result; return { ok: r.ok, smt: r.smt.map((q) => q[1]), caseOut: r.caseOut || '' }; });
    const status = await page.evaluate(() => document.getElementById('status').title || document.getElementById('status').textContent);
    await view(page, 'output-pane', 'mfotl');
    await page.waitForTimeout(200);
    const out = await page.textContent('#output');
    console.log(`\n=== ${ex}: ${status} (wall ${Date.now() - t} ms)\n${out.slice(0, 300)}\n...\n${out.slice(-800)}\nZ3: ${r.smt.join(' ')}`);
    if (!r.ok) failed++;
    if (/^(g = |\{p = |Signature:)/m.test(out)) { console.log('  FAIL: the formula view shows more than the formula'); failed++; }
    const isCase = !(await page.$eval('#jump a[data-tab="case"]', (a) => a.hidden));
    if (isCase) {
      await view(page, 'output-pane', 'case');
      await page.waitForTimeout(200);
      const v = await page.textContent('#output');
      if (!/Claims|Derived facts/.test(v) || /^Rules$/m.test(v)) { console.log('  FAIL: the verdict is', v.slice(0, 200)); failed++; }
    }
    await view(page, 'lexdoc');
    await page.waitForTimeout(800);
    const reading = await page.evaluate(() => document.getElementById('doc').hidden ? document.getElementById('doc-empty').textContent : document.getElementById('doc').contentDocument.querySelectorAll('.lex-reading').length + ' readings');
    console.log('  reading:', reading);
    await page.screenshot({ path: `screenshot-${examples.indexOf(ex)}.png` });
  }
} finally {
  await browser.close();
  server?.kill();
}
process.exit(failed ? 1 : 0);
