// Shared by the browser tests: the page compiles as you type, so a test picks
// an example and waits for the run that follows.
export async function ready(page) {
  await page.waitForFunction(() => self.lexPlayground && self.lexPlayground.runs > 0 && !self.lexPlayground.busy, null, { timeout: 60000 });
}
export async function pick(page, example) {
  const before = await page.evaluate(() => self.lexPlayground.runs);
  await page.evaluate((ex) => [...document.querySelectorAll('#examples .example')].find((b) => b.textContent.trim() === ex).click(), example);
  await page.waitForFunction((n) => self.lexPlayground.runs > n && !self.lexPlayground.busy, before, { timeout: 120000 });
  await page.waitForTimeout(300);
}
export const view = (page, id, tab) => page.evaluate(([id, tab]) =>
  document.querySelector(`#jump a[data-for="${id}"]${tab ? `[data-tab="${tab}"]` : ''}`).click(), [id, tab]);
