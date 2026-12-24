import { getStore } from '@netlify/blobs';
import type { Brand, Post } from './types.mts';

const db = () => getStore({ name: 'studio-records', consistency: 'strong' });
const files = () => getStore({ name: 'studio-media', consistency: 'strong' });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

async function all<T>(prefix: string): Promise<T[]> {
  const { blobs } = await db().list({ prefix });
  const rows = await Promise.all(blobs.map((b) => db().get(b.key, { type: 'json' }) as Promise<T | null>));
  return rows.filter((r) => r !== null) as T[];
}

export const listBrands = async () => (await all<Brand>('brands/')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
export const getBrand = async (id: string) => (isId(id) ? ((await db().get(`brands/${id}`, { type: 'json' })) as Brand | null) : null);
export const saveBrand = async (b: Brand) => { await db().setJSON(`brands/${b.id}`, b); return b; };
export const deleteBrand = (id: string) => db().delete(`brands/${id}`);

export const listPosts = async () => (await all<Post>('posts/')).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const getPost = async (id: string) => (isId(id) ? ((await db().get(`posts/${id}`, { type: 'json' })) as Post | null) : null);
export const savePost = async (p: Post) => {
  p.updatedAt = new Date().toISOString();
  await db().setJSON(`posts/${p.id}`, p);
  return p;
};
export const deletePost = (id: string) => db().delete(`posts/${id}`);

/* ---------- media ----------
   Files are stored in pieces because one request to a Netlify function is
   limited to about 4.5 MB of binary data, and videos are bigger than that. */
export const CHUNK = 4 * 1024 * 1024;
export const MAX_FILE = 100 * 1024 * 1024;
export const MEDIA_TYPES = ['image/jpeg', 'video/mp4', 'video/quicktime'] as const;

export interface MediaMeta { id: string; type: string; size: number; ready: boolean }

export const getMedia = async (id: string) => (isId(id) ? ((await db().get(`media/${id}`, { type: 'json' })) as MediaMeta | null) : null);
export const saveMedia = async (m: MediaMeta) => { await db().setJSON(`media/${m.id}`, m); return m; };
export const chunkCount = (size: number) => Math.ceil(size / CHUNK);
export const chunkSize = (m: MediaMeta, n: number) => Math.min(CHUNK, m.size - n * CHUNK);
export const putChunk = (id: string, n: number, data: ArrayBuffer) => files().set(`${id}/${n}`, data);
export const getChunk = (id: string, n: number) => files().get(`${id}/${n}`, { type: 'arrayBuffer' }) as Promise<ArrayBuffer | null>;

export async function storeFile(data: Buffer, type: string): Promise<MediaMeta> {
  const meta: MediaMeta = { id: crypto.randomUUID(), type, size: data.byteLength, ready: true };
  for (let n = 0; n < chunkCount(meta.size); n++) {
    await putChunk(meta.id, n, new Uint8Array(data.subarray(n * CHUNK, (n + 1) * CHUNK)).buffer);
  }
  return saveMedia(meta);
}

export async function readFile(meta: MediaMeta): Promise<Uint8Array<ArrayBuffer>> {
  const out = new Uint8Array(meta.size);
  for (let n = 0; n < chunkCount(meta.size); n++) {
    const part = await getChunk(meta.id, n);
    if (!part) throw new Error('Part of this file is missing. Please add it again.');
    out.set(new Uint8Array(part), n * CHUNK);
  }
  return out;
}

export async function deleteMedia(id: string) {
  const meta = await getMedia(id);
  if (!meta) return;
  await Promise.all(Array.from({ length: chunkCount(meta.size) }, (_, n) => files().delete(`${id}/${n}`)));
  await db().delete(`media/${id}`);
}

export const postMediaIds = (p: Post) =>
  [p.image?.id, p.video?.id, ...p.scenes.map((s) => s.media?.id)].filter((x): x is string => !!x);
