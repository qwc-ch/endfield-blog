// 窄桌面与溢出检查
import { chromium } from 'playwright-core';

const exec =
  '/home/qwc/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux-arm64/chrome-headless-shell';
const base = 'http://localhost:5199';
const slug = '2026-10-30-这套全新的博客风格';

const browser = await chromium.launch({ executablePath: exec });
for (const width of [960, 1024, 1100, 1200]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.goto(`${base}/posts/${slug}/`, { waitUntil: 'networkidle' });
  const r = await page.evaluate(() => {
    const w = (el) => (el ? Math.round(el.getBoundingClientRect().width) : null);
    return {
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      sheet: w(document.querySelector('.ef-sheet')),
      margin: w(document.querySelector('.ef-margin')),
      toc: w(document.querySelector('.toc')),
      ledger: w(document.querySelector('.ef-margin .ef-ledger'))
    };
  });
  console.log(`@${width}`, JSON.stringify(r));
  await page.close();
}
await browser.close();
