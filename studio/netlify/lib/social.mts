import { Zernio, ZernioV2Error } from '@zernio/node';
import { createHash } from 'node:crypto';
import { UserError } from './http.mts';
import { getMedia, readFile, saveBrand } from './store.mts';
import type { Brand, Channel, Leg, MediaRef, Post, SocialChannel } from './types.mts';

export const socialReady = () => !!process.env.ZERNIO_API_KEY;

type Body = Parameters<Zernio['v2']['posts']['createPost']>[0]['body'];
type Destination = NonNullable<Body['platforms']>[number];

function client() {
  if (!socialReady()) throw new UserError('Automatic posting is not switched on yet. See the setup steps on the Brands page.', 503);
  return new Zernio(process.env.ZERNIO_BASE_URL ? { v2: { baseURL: process.env.ZERNIO_BASE_URL } } : {}).v2;
}

/** The posting service looked at the request and said no, so nothing was created. */
export class Rejected extends UserError {}

async function call<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof ZernioV2Error) {
      console.error('zernio', e.status, e.code, e.requestId, e.message);
      if (e.status === 401 && e.code === 'invalid_credentials') throw new UserError('Zernio did not accept the posting key. Check ZERNIO_API_KEY in Netlify.', 502);
      if (e.status === 402) throw new UserError('Zernio needs a payment method or a paid account to do that. Check your Zernio billing page.', 402);
      const refused = e.status >= 400 && e.status < 500 && ![408, 409, 429].includes(e.status) && !e.code?.includes('idempotency');
      throw new (refused ? Rejected : UserError)(`The posting service said: ${e.message}`, 502);
    }
    throw e;
  }
}

export interface Account { id: string; channel: SocialChannel; name: string; ok: boolean }
const SOCIAL: SocialChannel[] = ['facebook', 'instagram', 'tiktok', 'youtube', 'linkedin', 'googlebusiness'];

export async function accounts(brand: Brand): Promise<Account[]> {
  if (!brand.zernioProfileId || !socialReady()) return [];
  const res = await call(() => client().accounts.listAccounts({ query: { profileId: brand.zernioProfileId, platforms: SOCIAL.join(','), limit: 100 } }));
  return res.data.filter((a) => a.isEnabled).map((a) => ({
    id: a.id,
    channel: a.platform as SocialChannel,
    name: a.displayName || a.username,
    ok: a.status === 'connected' && !a.needsReconnection,
  }));
}

/** Returns a one-time link where the owner approves access to one account. */
export async function connectLink(brand: Brand, channel: SocialChannel, accountId?: string) {
  const z = client();
  if (!brand.zernioProfileId) {
    const found = await call(() => z.profiles.listProfiles({ query: { externalId: brand.id } }));
    const profile = found.data[0] ?? (await call(() => z.profiles.createProfile({
      body: { name: brand.name, externalId: brand.id }, idempotencyKey: `profile-${brand.id}`,
    })));
    brand.zernioProfileId = profile.id;
    await saveBrand(brand);
  }
  const invite = await call(() => z.connections.createConnectionInvite({
    body: { profileId: brand.zernioProfileId!, platform: channel, expiresInDays: 1, ...(accountId ? { accountId } : {}) },
  }));
  return invite.inviteUrl;
}

const takesVideo = (c: Channel) => c !== 'googlebusiness' && c !== 'website';

export function mediaFor(post: Post, channel: SocialChannel): { kind: 'image' | 'video'; ref: MediaRef } | null {
  if (post.video && takesVideo(channel)) return { kind: 'video', ref: post.video };
  if (post.image && channel !== 'youtube') return { kind: 'image', ref: post.image };
  return null;
}

/** Plain-language list of what stops this post going out. Empty means ready. */
export function problems(post: Post, connected: Account[]): string[] {
  const out: string[] = [];
  const names: Record<Channel, string> = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn', googlebusiness: 'Google Business', website: 'Website' };
  if (!post.channels.length) out.push('Choose at least one place to post.');
  for (const c of post.channels) {
    if (c === 'website') {
      if (!post.article?.title || !post.article.body) out.push('The website article is empty.');
      continue;
    }
    const matches = connected.filter((x) => x.channel === c);
    if (!matches.length) out.push(`${names[c]} is not connected for this brand.`);
    else if (!matches.some((x) => x.ok)) out.push(`${names[c]} needs to be reconnected.`);
    const media = mediaFor(post, c);
    if (c === 'youtube' && media?.kind !== 'video') out.push('YouTube needs a video.');
    if ((c === 'instagram' || c === 'tiktok') && !media) out.push(`${names[c]} needs a picture or a video.`);
    if (!media && !post.captions[c]?.trim()) out.push(`The ${names[c]} text is empty.`);
  }
  return out;
}

async function upload(ref: MediaRef): Promise<{ url: string; mimeType: string }> {
  const meta = await getMedia(ref.id);
  if (!meta?.ready) throw new UserError('A picture or video is missing. Please add it again.');
  const z = client();
  const contentType = meta.type as 'image/jpeg' | 'video/mp4' | 'video/quicktime';
  const ext = { 'image/jpeg': 'jpg', 'video/mp4': 'mp4', 'video/quicktime': 'mov' }[contentType];
  const slot = await call(() => z.media.createMediaUpload({ body: { filename: `${ref.id}.${ext}`, contentType, size: meta.size } }));
  const put = await fetch(slot.uploadUrl, { method: 'PUT', headers: { 'content-type': contentType }, body: await readFile(meta) });
  if (!put.ok) { console.error('media upload', put.status); throw new UserError('The picture or video did not upload. Please try again.', 502); }
  const done = await call(() => z.media.completeMediaUpload({ path: { uploadId: slot.id } }));
  return { url: done.url, mimeType: meta.type };
}

export async function send(brand: Brand, post: Post, connected: Account[], when: string | null) {
  const social = post.channels.filter((c): c is SocialChannel => c !== 'website');
  const sent = new Map<string, { url: string; mimeType: string }>();
  const platforms: Destination[] = [];

  for (const c of social) {
    const media = mediaFor(post, c);
    if (media && !sent.has(media.ref.id)) sent.set(media.ref.id, await upload(media.ref));
    const ai = !!media?.ref.ai;
    const video = media?.kind === 'video';
    // One account per channel and brand: the first healthy one.
    const accountId = connected.find((a) => a.channel === c && a.ok)!.id;
    const base = {
      accountId,
      customContent: post.captions[c] ?? '',
      ...(media ? { customMedia: [{ type: media.kind, ...sent.get(media.ref.id)! }] } : {}),
    };
    if (c === 'facebook') platforms.push({ ...base, platform: c, platformOptions: { ...(video ? { contentType: 'reel' as const, title: post.videoTitle } : {}), ...(ai ? { isAiGenerated: true } : {}) } });
    else if (c === 'instagram') platforms.push({ ...base, platform: c, platformOptions: ai ? { isAiGenerated: true } : {} });
    else if (c === 'tiktok') platforms.push({ ...base, platform: c, platformOptions: {
      privacyLevel: 'PUBLIC_TO_EVERYONE', allowComment: true, ...(video ? { allowDuet: true, allowStitch: true } : {}),
      commercialContentType: 'brand_organic', contentPreviewConfirmed: true, expressConsentGiven: true,
      ...(ai && video ? { videoMadeWithAi: true } : {}),
    } });
    else if (c === 'youtube') platforms.push({ ...base, platform: c, platformOptions: { title: post.videoTitle || post.title, visibility: 'public', madeForKids: false, categoryId: '26', containsSyntheticMedia: ai } });
    else if (c === 'linkedin') platforms.push({ ...base, platform: c });
    else platforms.push({ ...base, platform: c, platformOptions: brand.website ? { callToAction: { type: 'LEARN_MORE', url: brand.website } } : {} });
  }

  const ref = `${post.id}:${post.attempt}`;
  const body: Body = {
    title: post.title, content: post.captions[social[0]!] || post.title, platforms, externalId: ref,
    ...(when ? { scheduledFor: when } : { publishNow: true }),
  };
  const made = await call(() => client().posts.createPost({ body, idempotencyKey: `post-${createHash('sha256').update(ref).digest('hex').slice(0, 32)}` }));
  return { id: made.id, ...read(made), notes: made.warnings ?? [] };
}

/** Finds a post an earlier, interrupted attempt already created, so it is never sent twice. */
export async function alreadySent(post: Post) {
  const res = await call(() => client().posts.listPosts({ query: { externalId: `${post.id}:${post.attempt}` } }));
  const made = res.data[0];
  return made ? { id: made.id, ...read(made), notes: [] as string[] } : null;
}

type Remote = Awaited<ReturnType<Zernio['v2']['posts']['getPost']>>;

function read(remote: Remote): { legs: Leg[]; status: Post['status'] } {
  const legs = remote.platforms.map((l): Leg => ({
    channel: l.platform as Channel,
    status: l.status,
    ...(l.platformPostUrl ? { url: l.platformPostUrl } : {}),
    ...(l.error ? { error: l.error.message } : {}),
  }));
  const count = (s: string) => legs.filter((l) => l.status === s).length;
  const live = count('published');
  const bad = count('failed') + count('cancelled');
  let status: Post['status'] = 'publishing';
  if (live === legs.length) status = 'published';
  else if (live + bad === legs.length) status = live ? 'partial' : 'failed';
  else if (count('pending') === legs.length && Date.parse(remote.scheduledFor) > Date.now()) status = 'scheduled';
  return { legs, status };
}

export const refresh = async (id: string) => read(await call(() => client().posts.getPost({ path: { postId: id } })));
export const retry = async (id: string) => { await call(() => client().posts.createPostRetry({ path: { postId: id }, body: {} })); return refresh(id); };

/** Cancels a post that has not gone out yet. Already gone from Zernio counts as cancelled. */
export async function cancel(id: string) {
  try {
    await client().posts.deletePost({ path: { postId: id } });
  } catch (e) {
    if (e instanceof ZernioV2Error && e.status === 404) return;
    await call(() => Promise.reject(e));
  }
}
