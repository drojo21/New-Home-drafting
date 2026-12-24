import type { Config } from '@netlify/functions';
import { body, json, privateRoute, text, UserError } from '../lib/http.mts';
import { deleteBrand, getBrand, listBrands, listPosts, saveBrand } from '../lib/store.mts';
import type { Brand } from '../lib/types.mts';

const slugify = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'brand';

export default privateRoute(async (req, { params }) => {
  if (req.method === 'GET') return json(await listBrands());

  if (req.method === 'DELETE') {
    if ((await listPosts()).some((p) => p.brandId === params.id)) throw new UserError('Delete this brand’s posts first.', 409);
    await deleteBrand(params.id ?? '');
    return json({ ok: true });
  }

  const input = await body(req);
  const old = params.id ? await getBrand(params.id) : null;
  if (params.id && !old) throw new UserError('That brand no longer exists.', 404);
  const website = text(input.website, 200).replace(/\/+$/, '');
  if (website && !/^https:\/\/[^\s/"<>]+\.[^\s"<>]+$/.test(website)) throw new UserError('The website address should look like https://example.com');
  const brand: Brand = {
    ...(old ?? { id: crypto.randomUUID(), slug: '', createdAt: new Date().toISOString() }),
    name: text(input.name, 80),
    about: text(input.about, 1000),
    location: text(input.location, 200),
    audience: text(input.audience, 500),
    voice: text(input.voice, 500),
    facts: text(input.facts, 4000),
    callToAction: text(input.callToAction, 300),
    website,
    color: /^#[0-9a-f]{6}$/i.test(String(input.color)) ? String(input.color) : '#1f5fbf',
    language: input.language === 'es' ? 'es' : 'en',
    blogOnSite: input.blogOnSite === true && !!website,
  };
  if (!brand.name || !brand.about) throw new UserError('Add the brand name and what it does.');
  if (!brand.slug) {
    const taken = new Set((await listBrands()).map((b) => b.slug));
    const base = slugify(brand.name);
    brand.slug = base;
    for (let n = 2; taken.has(brand.slug); n++) brand.slug = `${base}-${n}`;
  }
  return json(await saveBrand(brand));
});

export const config: Config = { path: ['/api/brands', '/api/brands/:id'], method: ['GET', 'POST', 'PUT', 'DELETE'] };
