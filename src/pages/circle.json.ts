// 朋友圈聚合结果：构建时抓一遍友链 RSS，烘成静态 JSON。
// /circle/ 页面与这里共享同一份 12 小时缓存，一次构建只抓一轮。
import type { APIRoute } from 'astro';
import { friendsConfig } from '#config';
import { aggregateCircle, type CircleFriend } from '#lib/circle';

export const GET: APIRoute = async () => {
	const friends: CircleFriend[] = friendsConfig
		.filter((f) => f.enabled !== false && f.rss)
		.map((f) => ({ rss: f.rss as string, author: f.title, avatar: f.imgurl }));

	const data = await aggregateCircle(friends);
	return new Response(JSON.stringify(data), {
		headers: { 'Content-Type': 'application/json; charset=utf-8' }
	});
};
