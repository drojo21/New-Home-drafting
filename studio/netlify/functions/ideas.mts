import type { Config } from '@netlify/functions';
import { ideas } from '../lib/ai.mts';
import { body, json, privateRoute, text, UserError } from '../lib/http.mts';
import { getBrand, listPosts } from '../lib/store.mts';

export default privateRoute(async (req) => {
  const input = await body(req);
  const brand = await getBrand(String(input.brandId));
  if (!brand) throw new UserError('Choose a brand first.');
  const recent = (await listPosts()).filter((p) => p.brandId === brand.id).slice(0, 25).map((p) => p.topic);
  return json(await ideas(brand, recent, text(input.hint, 300)));
});

export const config: Config = { path: '/api/ideas', method: 'POST' };
