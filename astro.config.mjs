import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
import swup from '@swup/astro';
import tailwindcss from '@tailwindcss/vite';
import rehypeSlug from 'rehype-slug';
import { unified } from '@astrojs/markdown-remark';
import { siteConfig } from './src/config';

// https://astro.build/config
export default defineConfig({
	site: siteConfig.url,
	base: '/',
	// 目录式输出 + 强制尾斜杠：/posts/foo/ → build/posts/foo/index.html
	trailingSlash: 'always',
	// 输出到 build/（历史部署配置 edgeone/vercel/wrangler 都指向这里）
	outDir: 'build',
	// 静态资产沿用原 SvelteKit 的 static/ 目录（og 图、站点验证文件、文章配图都在这）
	publicDir: 'static',
	build: {
		format: 'directory',
	},
	integrations: [
		svelte(),
		swup({
			theme: false,
			animationClass: 'transition-swup-', // 避开 Tailwind 的 transition-* 工具类
			// 主内容 + 桌面侧栏导航 + 抽屉导航：切页时一起换，导航高亮才会跟着走
			containers: ['#swup-container', '#swup-rail', '#swup-drawer-rail'],
			smoothScrolling: false,
			cache: true,
			preload: { hover: true, visible: true },
			accessibility: true,
			updateHead: true,
			updateBodyClass: false,
			globalInstance: true,
			animateHistoryBrowsing: false,
		}),
	],
	markdown: {
		// Astro 7 起用显式 processor：rehype-slug 给标题加锚点 id，文章页目录依赖它
		processor: unified({
			rehypePlugins: [rehypeSlug]
		}),
	},
	vite: {
		plugins: [tailwindcss()],
	},
});
