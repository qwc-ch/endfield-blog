// 各页面溢出与右栏贴边检查
import { chromium } from 'playwright-core';

const exec =
  '/home/qwc/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux-arm64/chrome-headless-shell';
const base = 'http://localhost:5199';

const paths = ['/', '/posts/', '/circle/', '/bangumi/', '/dynamic/', '/friends/', '/about/', '/guestbook/', '/timetable/'];
const browser = await chromium.launch({ executablePath: exec });

for (const width of [1100, 1920]) {
  const line = [`@${width}`];
  for (const p of paths) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    try {
      await page.goto(base + p, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(700);
      const r = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        marginRight: (() => {
          const m = document.querySelector('.ef-margin');
          return m ? Math.round(m.getBoundingClientRect().right) : null;
        })()
      }));
      const bad = r.overflow > 0 ? `OVERFLOW+${r.overflow}` : 'ok';
      line.push(`${p} ${bad}${r.marginRight ? ` marginR=${r.marginRight}` : ''}`);
    } catch (e) {
      line.push(`${p} ERR ${e.message.slice(0, 60)}`);
    }
    await page.close();
  }
  console.log(line.join(' | '));
}
await browser.close();
