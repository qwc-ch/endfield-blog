<script lang="ts">
	// 文章页边的目录：正在读的那节用当前位置色线标出。
	// 标题在构建时由 render() 给出（带锚点 id），这里只负责滚动高亮。
	import { onMount } from 'svelte';

	interface Heading {
		id: string;
		text: string;
		level: number;
	}

	let { headings }: { headings: Heading[] } = $props();

	let current = $state('');

	onMount(() => {
		const nodes = headings
			.map((h) => document.getElementById(h.id))
			.filter((n): n is HTMLElement => Boolean(n));
		const seen = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (e.isIntersecting) current = e.target.id;
				}
			},
			{ rootMargin: '-12% 0px -78% 0px' }
		);
		nodes.forEach((h) => seen.observe(h));
		return () => seen.disconnect();
	});
</script>

<nav class="toc" aria-label="目录">
	<h2 class="ef-pair"><span class="ef-eyebrow">Contents</span><span>目录</span></h2>
	<ol>
		{#each headings as h (h.id)}
			<li>
				<a
					href="#{h.id}"
					style={`margin-left: ${(h.level - 2) * 0.9}rem`}
					aria-current={current === h.id ? 'true' : undefined}>{h.text}</a
				>
			</li>
		{/each}
	</ol>
</nav>

<style>
	/* 页边的目录：正在读的那节用当前位置色线标出。
	   右栏不做吸附：跟随页面一起滚动，和页脚的距离固定不变，
	   滑动时不会再出现"能拉开"的空隙（吸附也是之前重叠的根源） */
	.toc {
		max-width: 18rem;
	}
	.toc h2 {
		margin: 0 0 0.75rem;
	}
	.toc ol {
		margin: 0;
		padding: 0;
		list-style: none;
		border-left: 1px solid var(--ef-rule);
	}
	.toc a {
		display: block;
		margin-left: -1px;
		padding: 0.28rem 0 0.28rem 0.9rem;
		border-left: 3px solid transparent;
		color: var(--ef-ink-2);
		font-size: 0.875rem;
		line-height: 1.5;
	}
	.toc a[aria-current] {
		color: var(--ef-ink);
		border-left-color: var(--ef-trace);
	}
</style>
