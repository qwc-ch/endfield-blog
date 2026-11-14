// 量一下各栏目实际像素宽度，验证"正文窄、页边宽"的问题
import { chromium } from 'playwright-core';

const exec =
  '/home/qwc/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux-arm64/chrome-headless-shell';
const base = 'http://localhost:5199';

const browser = await chromium.launch({ executablePath: exec });
const slug = '2026-10-30-这套全新的博客风格';

for (const width of [1280, 1440, 1920]) {
  const page = await browser.newPage({ viewport: { width, height: 950 } });
  await page.goto(`${base}/posts/${slug}/`, { waitUntil: 'networkidle' });
  const r = await page.evaluate(() => {
    const w = (el) => (el ? Math.round(el.getBoundingClientRect().width) : null);
    return {
      viewport: innerWidth,
      sheet: w(document.querySelector('.ef-sheet')),
      sheetBody: w(document.querySelector('.ef-prose')),
      margin: w(document.querySelector('.ef-margin')),
      toc: w(document.querySelector('.toc'))
    };
  });
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  const h = await page.evaluate(() => {
    const w = (el) => (el ? Math.round(el.getBoundingClientRect().width) : null);
    return { frame: w(document.querySelector('.hero .ef-frame')), list: w(document.querySelector('.index .list')), side: w(document.querySelector('.index .side')) };
  });
  console.log(`@${width}`, 'post:', JSON.stringify(r), '| home:', JSON.stringify(h));
  await page.close();
}
await browser.close();
