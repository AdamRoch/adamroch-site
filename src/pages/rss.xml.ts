import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE } from '../data/site';
import { getPublishedWriting } from '../lib/writing';

export async function GET(context: APIContext) {
  const posts = await getPublishedWriting();

  return rss({
    title: `${SITE.name} · Writing`,
    description: 'Notes on LoRA runs, Skywatch Lake, Ann, and backend engineering.',
    site: context.site ?? SITE.url,
    items: posts.map((post) => ({
      title: post.data.title,
      pubDate: post.data.publishedAt,
      description: post.data.summary,
      link: `/writing/${post.id}/`,
      categories: [post.data.topic, ...post.data.tags],
    })),
    customData: '<language>en-us</language>',
  });
}
