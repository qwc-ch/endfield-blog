// 找出课表页 1100px 下超宽的元素
import { chromium } from 'playwright-core';

const exec =
  '/home/qwc/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux-arm64/chrome-headless-shell';
const base = 'http://localhost:5199';

const browser = await chromium.launch({ executablePath: exec });
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
await page.goto(`${base}/timetable/`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1500);
const r = await page.evaluate(() => {
  const vw = document.documentElement.clientWidth;
  const bad = [];
  for (const el of document.querySelectorAll('*')) {
    const rect = el.getBoundingClientRect();
    if (rect.right > vw + 1 || rect.left < -1) {
      bad.push(
        `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} right=${Math.round(rect.right)} w=${Math.round(rect.width)}`
      );
    }
  }
  return { vw, spread: document.querySelector('.ef-spread') ? 'yes' : 'no', bad: bad.slice(0, 12) };
});
console.log(JSON.stringify(r, null, 1));
await browser.close();
