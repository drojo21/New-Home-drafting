import type { Config, Context } from '@netlify/functions';
import { articlePage, indexPage, notFound } from '../lib/blog.mts';
import { serveMedia } from '../lib/serve-media.mts';
import { getMedia, listBrands, listPosts } from '../lib/store.mts';

// Public pages. Each brand's own site forwards /blog here, so visitors stay on that site.
export default async (req: Request, context: Context) => {
  const { brand: slug, item, file } = context.params;
  const brand = (await listBrands()).find((b) => b.slug === slug);
  if (!brand) return notFound();
  const live = (await listPosts())
    .filter((p) => p.brandId === brand.id && p.article && p.channels.includes('website') && p.articleAt && Date.parse(p.articleAt) <= Date.now())
    .sort((a, b) => b.articleAt!.localeCompare(a.articleAt!));

  if (file) {
    const post = item === 'media' ? live.find((p) => p.image?.id === file) : undefined;
    const meta = post ? await getMedia(file) : null;
    return meta ? serveMedia(req, meta, 'public, max-age=86400') : notFound();
  }
  const studio = (context.site?.url ?? new URL(req.url).origin).replace(/^http:\/\/(?!localhost|127\.)/, 'https://');
  if (!item) return indexPage(brand, live, studio);
  const post = live.find((p) => p.article!.slug === item);
  return post ? articlePage(brand, post, studio) : notFound();
};

export const config: Config = { path: ['/blog/:brand', '/blog/:brand/:item', '/blog/:brand/:item/:file'], method: 'GET' };
