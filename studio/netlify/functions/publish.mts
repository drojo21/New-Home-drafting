import type { Config } from '@netlify/functions';
import { body, json, privateRoute, UserError } from '../lib/http.mts';
import { accounts, alreadySent, cancel, problems, refresh, Rejected, retry, send } from '../lib/social.mts';
import { getBrand, getPost, savePost } from '../lib/store.mts';

export default privateRoute(async (req, { params }) => {
  const post = await getPost(params.id ?? '');
  if (!post) throw new UserError('That post no longer exists.', 404);
  const input = await body(req);
  const hasSite = post.channels.includes('website');
  const social = post.channels.some((c) => c !== 'website');

  if (input.action === 'unschedule') {
    if (post.status !== 'scheduled') throw new UserError('Only scheduled posts can be unscheduled.', 409);
    if (post.zernioPostId) {
      const live = await refresh(post.zernioPostId).catch(() => null);
      if (live && live.status !== 'scheduled') { await savePost({ ...post, ...live }); throw new UserError('Too late: this post has already started going out.', 409); }
      await cancel(post.zernioPostId);
    } else if (post.articleAt && Date.parse(post.articleAt) <= Date.now()) {
      throw new UserError('This article is already live.', 409);
    }
    delete post.zernioPostId; delete post.scheduledFor; delete post.articleAt;
    return json(await savePost({ ...post, status: 'draft', legs: [], attempt: post.attempt + 1 }));
  }

  if (input.action === 'takedown') {
    // The article only. Posts on social networks are removed on the network itself.
    delete post.articleAt;
    return json(await savePost({ ...post, ...(social ? {} : { status: 'draft' as const }) }));
  }

  if (input.action === 'retry') {
    if (!post.zernioPostId || !['failed', 'partial'].includes(post.status)) throw new UserError('There is nothing to retry.', 409);
    return json(await savePost({ ...post, ...(await retry(post.zernioPostId)) }));
  }

  if (input.action === 'manual') {
    if (post.status !== 'draft') throw new UserError('This post was already sent.', 409);
    if (hasSite) post.articleAt = new Date().toISOString();
    return json(await savePost({ ...post, status: 'published', legs: post.channels.filter((c) => c !== 'website').map((channel) => ({ channel, status: 'published' })) }));
  }

  if (input.action !== 'publish') throw new UserError('Unknown action.');
  if (post.status !== 'draft') throw new UserError('This post was already sent.', 409);
  if (input.approved !== true) throw new UserError('Tick the box to confirm you have checked this post.');
  let when: string | null = null;
  if (input.when) {
    const t = Date.parse(String(input.when));
    if (!(t > Date.now() + 60_000)) throw new UserError('Pick a time in the future.');
    when = new Date(t).toISOString();
  }

  const brand = await getBrand(post.brandId);
  if (!brand) throw new UserError('That brand no longer exists.', 404);
  const connected = social ? await accounts(brand) : [];
  const blocked = problems(post, connected);
  if (blocked.length) throw new UserError(blocked.join(' '));

  if (social) {
    const sent = (await alreadySent(post)) ?? (await send(brand, post, connected, when).catch(async (e) => {
      // Refused outright: the next try, after edits, must count as a new post.
      const now = e instanceof Rejected ? await getPost(post.id) : null;
      if (now?.status === 'draft' && now.attempt === post.attempt) await savePost({ ...now, attempt: now.attempt + 1 });
      throw e;
    }));
    post.zernioPostId = sent.id;
    post.legs = sent.legs;
    post.notes = sent.notes;
    post.status = sent.status === 'failed' || sent.status === 'partial' || sent.status === 'published' ? sent.status : when ? 'scheduled' : 'publishing';
  } else {
    post.status = when ? 'scheduled' : 'published';
  }
  if (when) post.scheduledFor = when;
  if (hasSite) post.articleAt = when ?? new Date().toISOString();
  return json(await savePost(post));
});

export const config: Config = { path: '/api/publish/:id', method: 'POST' };
