import type { Config } from '@netlify/functions';
import { body, json, privateRoute, text, UserError } from '../lib/http.mts';
import { cancel, refresh } from '../lib/social.mts';
import { deleteMedia, deletePost, getBrand, getMedia, getPost, listPosts, postMediaIds, savePost } from '../lib/store.mts';
import { CHANNELS, type Channel, type MediaRef, type Post, type SocialChannel } from '../lib/types.mts';

const LOCKED = ['writing', 'scheduled', 'publishing', 'published', 'partial'];

const channelsOf = (v: unknown) => CHANNELS.filter((c) => Array.isArray(v) && v.includes(c)) as Channel[];

async function mediaRef(v: unknown, kind: 'image' | 'video'): Promise<MediaRef | null> {
  if (!v || typeof v !== 'object') return null;
  const { id, ai } = v as MediaRef;
  const meta = await getMedia(id);
  if (!meta?.ready || !meta.type.startsWith(kind)) throw new UserError('That file did not finish uploading. Please add it again.');
  return { id, ai: ai === true };
}

/** Status changes that happen just because time passed: a dead writing job, or a website-only article going live. */
const unstick = (p: Post): Post =>
  p.status === 'scheduled' && !p.zernioPostId && p.articleAt && Date.parse(p.articleAt) <= Date.now() ? { ...p, status: 'published' }
  : p.status === 'writing' && Date.now() - Date.parse(p.updatedAt) > 16 * 60_000
    ? { ...p, status: 'error', error: 'This took too long and stopped. Please try again.' } : p;

export default privateRoute(async (req, { params }) => {
  if (req.method === 'GET' && !params.id) return json((await listPosts()).map(unstick));

  if (req.method === 'POST') {
    const input = await body(req);
    const brand = await getBrand(String(input.brandId));
    if (!brand) throw new UserError('Choose a brand first.');
    const topic = text(input.topic, 1000);
    const channels = channelsOf(input.channels);
    if (!topic) throw new UserError('Say what the post is about.');
    if (!channels.length) throw new UserError('Choose at least one place to post.');
    const now = new Date().toISOString();
    return json(await savePost({
      id: crypto.randomUUID(), brandId: brand.id, topic, channels,
      wants: { image: input.image === true, video: input.video === true },
      status: 'writing', progress: 'Waiting to start', title: topic.slice(0, 60), captions: {}, videoTitle: '',
      imagePrompt: '', image: null, scenes: [], video: null, article: null,
      attempt: 1, legs: [], notes: [], createdAt: now, updatedAt: now,
    }), 201);
  }

  const post = await getPost(params.id ?? '');
  if (!post) throw new UserError('That post no longer exists.', 404);

  if (req.method === 'GET') {
    if (post.zernioPostId && ['scheduled', 'publishing'].includes(post.status)) {
      const live = await refresh(post.zernioPostId).catch(() => null);
      if (live && (live.status !== post.status || JSON.stringify(live.legs) !== JSON.stringify(post.legs))) {
        return json(await savePost({ ...post, ...live }));
      }
    }
    return json(unstick(post));
  }

  if (req.method === 'DELETE') {
    if (post.status === 'publishing') throw new UserError('This is going out right now. Try again in a minute.', 409);
    if (post.zernioPostId && post.status === 'scheduled') await cancel(post.zernioPostId);
    await deletePost(post.id);
    await Promise.all(postMediaIds(post).map(deleteMedia));
    return json({ ok: true });
  }

  // PUT: save the owner's edits.
  if (LOCKED.includes(unstick(post).status)) throw new UserError('This post can’t be edited now. If it is scheduled, unschedule it first.', 409);
  const input = await body(req);
  const before = postMediaIds(post);
  const captions = (input.captions ?? {}) as Record<string, unknown>;
  post.title = text(input.title, 120) || post.title;
  post.channels = channelsOf(input.channels);
  post.captions = Object.fromEntries(CHANNELS.filter((c) => c !== 'website' && typeof captions[c] === 'string').map((c) => [c, text(captions[c], 5000)])) as Partial<Record<SocialChannel, string>>;
  post.videoTitle = text(input.videoTitle, 100);
  post.imagePrompt = text(input.imagePrompt, 1500);
  post.image = await mediaRef(input.image, 'image');
  post.video = await mediaRef(input.video, 'video');
  if (Array.isArray(input.scenes)) {
    post.scenes = await Promise.all((input.scenes as Record<string, unknown>[]).slice(0, 8).map(async (s) => ({
      text: text(s?.text, 120), imagePrompt: text(s?.imagePrompt, 1500), media: await mediaRef(s?.media, 'image'),
    })));
  }
  if (post.article && input.article && typeof input.article === 'object') {
    const a = input.article as Record<string, unknown>;
    post.article = { ...post.article, title: text(a.title, 150), summary: text(a.summary, 300), body: text(a.body, 30_000) };
  }
  if (post.status === 'error') { post.status = 'draft'; delete post.error; }
  await savePost(post);
  const kept = new Set(postMediaIds(post));
  await Promise.all(before.filter((id) => !kept.has(id)).map(deleteMedia));
  return json(post);
});

export const config: Config = { path: ['/api/posts', '/api/posts/:id'], method: ['GET', 'POST', 'PUT', 'DELETE'] };
