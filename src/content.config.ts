// Astro 内容集合定义。
// posts：src/content/posts/*.md，slug = 文件名去掉 .md（中文原样保留，URL 行为与旧站一致）。
// dynamic：旧文备份目录，/dynamic/ 页面在浏览器里拉 Memos，不读这里的文件；
//   但 Astro 要求 src/content 下的每个文件都归属一个集合，给个宽松 schema 占位。
import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';

const posts = defineCollection({
	loader: glob({
		pattern: '*.md',
		base: './src/content/posts',
		generateId: ({ entry }) => entry.replace(/\.md$/, ''),
	}),
	schema: z.object({
		title: z.string(),
		published: z.union([z.date(), z.string()]),
		updated: z.union([z.date(), z.string()]).optional(),
		description: z.string().optional().default(''),
		tags: z.array(z.string()).optional().default([]),
		category: z.string().optional().default('未分类'),
		draft: z.boolean().optional().default(false)
	})
});

const dynamic = defineCollection({
	loader: glob({ pattern: '*.md', base: './src/content/dynamic' }),
	schema: z.record(z.string(), z.any())
});

export const collections = { posts, dynamic };
