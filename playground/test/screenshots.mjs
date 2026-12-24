// Takes screenshots of the playground for review (desktop light, desktop dark,
// a wide screen, phone). Usage: node screenshots.mjs <chrome> <out dir>
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { ready, pick, view } from './common.mjs';

const [chrome = '/usr/bin/google-chrome', out = 'screenshots'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const server = spawn(process.execPath, [new URL('../serve.mjs', import.meta.url).pathname, '8125'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 500));
const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });

async function open(opts) {
  const page = await browser.newPage(opts);
  await page.goto('http://localhost:8125/');
  await ready(page);
  await page.waitForTimeout(800);
  return page;
}
const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };

let page = await open(desktop);
await page.screenshot({ path: `${out}/1-privacy-reading.png` });
await view(page, 'output-pane', 'mfotl');
await page.screenshot({ path: `${out}/2-privacy-formula.png` });
await pick(page, 'Court');
await page.screenshot({ path: `${out}/3-court-verdict.png` });
await page.click('#ref-open');
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/4-reference.png` });
await page.close();

page = await open({ ...desktop, colorScheme: 'dark' });
await pick(page, 'Newsletter');
await page.screenshot({ path: `${out}/5-newsletter-dark.png` });
await page.close();

page = await open({ viewport: { width: 2250, height: 1250 }, colorScheme: 'dark' });
await page.screenshot({ path: `${out}/6-wide-dark.png` });
await page.close();

const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
page = await open(phone);
await page.screenshot({ path: `${out}/7-phone-source.png` });
await view(page, 'lexdoc');
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/8-phone-reading.png` });
await view(page, 'output-pane', 'mfotl');
await page.screenshot({ path: `${out}/9-phone-formula.png` });
await view(page, 'source-pane');
await page.click('#ref-open');
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/10-phone-reference.png` });
await browser.close();
server.kill();
console.log('screenshots in', out);
