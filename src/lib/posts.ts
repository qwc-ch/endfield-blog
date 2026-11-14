// 内容层的类型与纯函数（浏览器也能 import）：格式化、字数统计、路径换算。
// 文章数据本身在 posts.server.ts：构建时从内容集合读取，
// 只有 .astro 页面 / 布局 / 端点这类服务端代码可以 import 它，别放进客户端组件。

export interface Post {
	/** 文件名去掉 .md，即 URL */
	slug: string;
	/** 按发布先后编的号，从 No.001 起 */
	no: number;
	title: string;
	published: string;
	updated?: string;
	description: string;
	tags: string[];
	category: string;
	draft: boolean;
	/** 正文字数（汉字按字计，英文按词计） */
	words: number;
	/** 阅读时长（分钟） */
	minutes: number;
}

/** 正文字数：去掉头注和代码块后，汉字按字数，连续的英文字母数字按词数 */
export function countWords(file: string): number {
	const body = file.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
	const clean = body.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
	const cjk = clean.match(/[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff]/g)?.length ?? 0;
	const latin = clean.match(/[A-Za-z0-9]+/g)?.length ?? 0;
	return cjk + latin;
}

/** 分类名 → URL 里用的编码 */
export const catId = (name: string) => encodeURIComponent(name);

/** 文章 slug → 站内地址（中文要编码，canonical 用得上） */
export const postPath = (slug: string) => `/posts/${encodeURIComponent(slug)}/`;

/** 按年分组（传入的列表需已按新的在前排序） */
export function groupByYear(list: Post[]): { year: number; posts: Post[] }[] {
	const out: { year: number; posts: Post[] }[] = [];
	for (const p of list) {
		const year = Number(p.published.slice(0, 4));
		const g = out.at(-1);
		if (g && g.year === year) g.posts.push(p);
		else out.push({ year, posts: [p] });
	}
	return out;
}

// ---------- 展示格式 ----------

/** 2026-10-18 → 2026.10.18 */
export function formatPostDate(iso: string): string {
	return iso.replaceAll('-', '.');
}

/** 1234 → 1,234 */
export function formatNumber(n: number): string {
	return n.toLocaleString('en-US');
}

/** 3 → No.003 */
export function formatNo(n: number): string {
	return `No.${String(n).padStart(3, '0')}`;
}

/** 自某日起，今天是第几天（当天算第 1 天），按东八区 */
export function daysSince(since: string): number {
	const start = Date.parse(`${since}T00:00:00+08:00`);
	const now = Date.parse(new Date().toISOString());
	return Math.max(1, Math.floor((now - start) / 86_400_000) + 1);
}
