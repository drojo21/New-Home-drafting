import type { Config } from '@netlify/functions';
import { body, json, privateRoute, UserError } from '../lib/http.mts';
import { serveMedia } from '../lib/serve-media.mts';
import { chunkCount, chunkSize, getChunk, getMedia, MAX_FILE, MEDIA_TYPES, putChunk, saveMedia, CHUNK } from '../lib/store.mts';

export default privateRoute(async (req, { params }) => {
  if (req.method === 'POST' && !params.id) {
    const { type, size } = await body(req);
    if (!MEDIA_TYPES.includes(type as (typeof MEDIA_TYPES)[number])) throw new UserError('Use a photo, or an MP4 or MOV video.');
    if (!Number.isInteger(size) || (size as number) <= 0) throw new UserError('That file is empty.');
    if ((size as number) > MAX_FILE) throw new UserError('That video is over 100 MB. Please use a shorter one.');
    const meta = await saveMedia({ id: crypto.randomUUID(), type: type as string, size: size as number, ready: false });
    return json({ id: meta.id, chunk: CHUNK }, 201);
  }
  const meta = await getMedia(params.id ?? '');
  if (!meta) throw new UserError('That file no longer exists.', 404);
  if (req.method === 'GET') return serveMedia(req, meta, 'private, max-age=31536000, immutable');
  if (meta.ready) throw new UserError('That file is already saved.', 409);

  if (req.method === 'PUT') {
    const n = Number(params.part);
    if (!Number.isInteger(n) || n < 0 || n >= chunkCount(meta.size)) throw new UserError('Upload went wrong. Please try again.');
    const data = await req.arrayBuffer();
    if (data.byteLength !== chunkSize(meta, n)) throw new UserError('Upload was cut off. Please try again.');
    await putChunk(meta.id, n, data);
    return json({ ok: true });
  }
  const parts = await Promise.all(Array.from({ length: chunkCount(meta.size) }, (_, n) => getChunk(meta.id, n)));
  if (parts.some((p) => !p)) throw new UserError('Part of the upload is missing. Please try again.');
  await saveMedia({ ...meta, ready: true });
  return json({ ok: true });
});

export const config: Config = { path: ['/api/media', '/api/media/:id', '/api/media/:id/:part'], method: ['GET', 'POST', 'PUT'] };
