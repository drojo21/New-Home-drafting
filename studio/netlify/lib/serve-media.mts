import { CHUNK, chunkCount, getChunk, type MediaMeta } from './store.mts';

/** Serves one stored piece per range request, which is how browsers play video. */
export async function serveMedia(req: Request, meta: MediaMeta, cache: string): Promise<Response> {
  const headers: Record<string, string> = { 'content-type': meta.type, 'accept-ranges': 'bytes', 'cache-control': cache, 'x-content-type-options': 'nosniff' };
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') ?? '');
  if (range) {
    const start = Number(range[1]);
    if (start >= meta.size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${meta.size}` } });
    const n = Math.floor(start / CHUNK);
    const part = await getChunk(meta.id, n);
    if (!part) return new Response('Not found', { status: 404 });
    const want = range[2] ? Number(range[2]) : meta.size - 1;
    const end = Math.min(want, n * CHUNK + part.byteLength - 1);
    return new Response(part.slice(start - n * CHUNK, end - n * CHUNK + 1), {
      status: 206, headers: { ...headers, 'content-range': `bytes ${start}-${end}/${meta.size}` },
    });
  }
  let n = 0;
  return new Response(new ReadableStream({
    async pull(out) {
      if (n >= chunkCount(meta.size)) return out.close();
      const part = await getChunk(meta.id, n++);
      if (!part) return out.error(new Error('missing piece'));
      out.enqueue(new Uint8Array(part));
    },
  }), { headers });
}
