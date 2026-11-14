// 全宽段验证：正文占满、页边贴右、无横向溢出
import { chromium } from 'playwright-core';

const exec =
  '/home/qwc/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux-arm64/chrome-headless-shell';
const base = 'http://localhost:5199';
const slug = '2026-10-30-这套全新的博客风格';

const browser = await chromium.launch({ executablePath: exec });
const page0 = await browser.newPage({ viewport: { width: 1200, height: 900 } });
await page0.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
await page0.waitForTimeout(500);
await page0.close();

for (const width of [960, 1024, 1100, 1280, 1440, 1920]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.goto(`${base}/posts/${slug}/`, { waitUntil: 'networkidle' });
  const r = await page.evaluate(() => {
    const w = (el) => (el ? Math.round(el.getBoundingClientRect().width) : null);
    const right = (el) => (el ? Math.round(el.getBoundingClientRect().right) : null);
    const margin = document.querySelector('.ef-margin');
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      sheet: w(document.querySelector('.ef-sheet')),
      prose: w(document.querySelector('.ef-prose')),
      margin: w(margin),
      marginRight: right(margin),
      viewport: innerWidth
    };
  });
  console.log(`@${width}`, JSON.stringify(r));
  await page.close();
}
await browser.close();
