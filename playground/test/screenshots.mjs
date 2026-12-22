// Takes screenshots of the playground for review (desktop light, desktop dark,
// phone). Usage: node screenshots.mjs <chrome> <out dir>
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const [chrome = '/usr/bin/google-chrome', out = 'screenshots'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const server = spawn(process.execPath, [new URL('../serve.mjs', import.meta.url).pathname, '8125'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 500));
const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });

async function open(opts) {
  const page = await browser.newPage(opts);
  await page.goto('http://localhost:8125/');
  await page.waitForFunction(() => !document.getElementById('run').disabled, null, { timeout: 60000 });
  return page;
}
async function run(page, example, mode = 'mfotl') {
  await page.selectOption('#example', example);
  await page.evaluate(() => document.getElementById('run').click());
  await page.waitForFunction(() => /^(Compiled|\d+ errors?)/.test(document.getElementById('status').textContent) && !document.getElementById('run').disabled, null, { timeout: 120000 });
  if (mode === 'doc') await page.locator('#lexdoc').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
}
const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };

const view = (page, id) => page.evaluate((id) => document.querySelector(`#jump a[data-for="${id}"]`).click(), id);

let page = await open(desktop);
await run(page, 'Start here: a toy privacy law');
await page.screenshot({ path: `${out}/1-start-mfotl.png` });
await run(page, 'Tutorial (GDPR excerpt)', 'doc');
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/2-tutorial-lexdoc.png` });
for (const style of ['statute', 'lexdoc']) {
  await page.selectOption('#docstyle', style);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/2-tutorial-lexdoc-${style}.png` });
}
await page.selectOption('#docstyle', 'site');
await run(page, 'MiniTwit refines the GDPR (uses Z3)');
await page.evaluate(() => { document.getElementById('smt').open = true; scrollTo(0, 0); });
await page.screenshot({ path: `${out}/3-minitwit-refinement-z3.png` });
await page.close();

page = await open(desktop);
await run(page, 'Court: can an appeal go to the Federal Supreme Court? (a case)');
await page.screenshot({ path: `${out}/8-case-evaluation.png` });
await page.click('#ref-open');
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/9-reference.png` });
await page.close();

page = await open({ ...desktop, colorScheme: 'dark' });
await run(page, 'A newsletter app that refines it (.rex)');
await page.screenshot({ path: `${out}/4-newsletter-app-dark.png` });
await page.close();

const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
page = await open(phone);
await run(page, 'Start here: a toy privacy law');
await view(page, 'source-pane');
await page.screenshot({ path: `${out}/5-phone-source.png` });
await view(page, 'output-pane');
await page.screenshot({ path: `${out}/6-phone-output.png` });
await view(page, 'lexdoc');
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/7-phone-lexdoc.png` });
await view(page, 'source-pane');
await page.click('#ref-open');
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/10-phone-reference.png` });
await browser.close();
server.kill();
console.log('screenshots in', out);
