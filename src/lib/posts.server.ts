// 内容层（构建时）：从 Astro 内容集合读取文章，算编号/字数/阅读时长/分类计数。
// 只能在 .astro 页面、布局和端点的服务端代码里 import——它带着 astro:content，
// 进了客户端包会直接构建失败。
import { getCollection } from 'astro:content';
import { postConfig } from '#config';
import { countWords, type Post } from './posts';

/** 头注里的日期：js-yaml 会把 2026-10-16 解析成 Date，统一转回 yyyy-mm-dd */
const iso = (v: unknown): string => {
	if (v instanceof Date) return v.toISOString().slice(0, 10);
	return String(v ?? '').slice(0, 10);
};

/** 全部已发布文章，新的在前 */
export async function getPosts(): Promise<Post[]> {
	const entries = await getCollection('posts', (entry) => !entry.data.draft);

	const built = entries.map((entry) => {
		const words = countWords(entry.body ?? '');
		return {
			slug: entry.id,
			no: 0,
			title: String(entry.data.title ?? entry.id),
			published: iso(entry.data.published),
			updated: entry.data.updated ? iso(entry.data.updated) : undefined,
			description: String(entry.data.description ?? ''),
			tags: entry.data.tags ?? [],
			category: String(entry.data.category ?? '未分类'),
			draft: Boolean(entry.data.draft),
			words,
			minutes: Math.max(1, Math.ceil(words / postConfig.wordsPerMinute))
		} satisfies Post;
	});

	// 按发布日期从早到晚排序，早的编号小
	built.sort((a, b) => a.published.localeCompare(b.published) || a.slug.localeCompare(b.slug));
	built.forEach((p, i) => (p.no = i + 1));

	return [...built].reverse();
}

export async function getPost(slug: string): Promise<Post | undefined> {
	return (await getPosts()).find((p) => p.slug === slug);
}

/** 上一篇（更早）和下一篇（更新） */
export async function getAdjacent(slug: string): Promise<{ prev?: Post; next?: Post }> {
	const posts = await getPosts();
	const i = posts.findIndex((p) => p.slug === slug);
	if (i === -1) return {};
	return { prev: posts[i + 1], next: posts[i - 1] };
}

export interface CategoryCount {
	name: string;
	count: number;
}

/** 分类和数量，按数量从多到少（传入的列表需已按新的在前排序） */
export function categoryListOf(posts: Post[]): CategoryCount[] {
	return [...posts
		.reduce((m, p) => {
			m.set(p.category, (m.get(p.category) ?? 0) + 1);
			return m;
		}, new Map<string, number>())]
		.map(([name, count]) => ({ name, count }))
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** 全站字数合计 */
export function totalWordsOf(posts: Post[]): number {
	return posts.reduce((s, p) => s + p.words, 0);
}
