import type { Config } from '@netlify/functions';
import { makeImage } from '../lib/ai.mts';
import { body, json, privateRoute, text, UserError } from '../lib/http.mts';
import { storeFile } from '../lib/store.mts';

export default privateRoute(async (req) => {
  const input = await body(req);
  const prompt = text(input.prompt, 1500);
  if (!prompt) throw new UserError('Describe the picture you want first.');
  const file = await storeFile(await makeImage(prompt, input.shape === 'video' ? 'video' : 'post'), 'image/jpeg');
  return json({ id: file.id, ai: true });
});

export const config: Config = { path: '/api/image', method: 'POST' };
