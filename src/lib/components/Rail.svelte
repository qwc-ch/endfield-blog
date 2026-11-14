<script lang="ts">
	// 侧栏导航：当前项是整块黄色。窄屏时自动横过来。
	// 当前路径由布局传入（每页服务端渲染各自的 aria-current，
	// swup 切页时侧栏容器一起替换，高亮跟着页面走）。
	import { navConfig, siteConfig } from '#config';

	let { path = '/' }: { path?: string } = $props();

	const here = (href: string) =>
		href === '/' ? path === '/' : path.startsWith(href.replace(/\/$/, ''));
</script>

<nav class="ef-rail" aria-label="主导航">
	<a class="brand" href="/">{siteConfig.title}</a>
	{#each navConfig.items as item (item.href)}
		<a href={item.href} aria-current={here(item.href) ? 'page' : undefined}>{item.zh}</a>
	{/each}
</nav>
