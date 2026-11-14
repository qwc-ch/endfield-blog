// 本地截图脚本：只用于调版式，产物不进 git
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const exec =
  '/home/qwc/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux-arm64/chrome-headless-shell';
const base = 'http://localhost:5199';
const out = new URL('.', import.meta.url).pathname;

const pages = [
  ['home', '/'],
  ['post', '/posts/hello-world/'] // 稍后换成实际存在的文章 slug
];

mkdirSync(out, { recursive: true });

const slug = process.argv[2] ?? '';
const list = slug ? [['post', `/posts/${slug}/`]] : pages.filter(([n]) => n === 'home');

const browser = await chromium.launch({ executablePath: exec });
for (const [name, path] of list) {
  for (const width of [1280, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 950 } });
    await page.goto(base + path, { waitUntil: 'networkidle' });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}after/${name}-${width}.png`, fullPage: false });
    console.log(`${out}after/${name}-${width}.png`);
    await page.close();
  }
}
await browser.close();
