import type { Config } from '@netlify/functions';
import { makeImage, write } from '../lib/ai.mts';
import { signedIn, UserError } from '../lib/http.mts';
import { getBrand, getPost, savePost, storeFile } from '../lib/store.mts';

const slugify = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);

// Background job: writes one post, then makes its pictures. The app watches the
// saved post for progress. Never throws, because Netlify would run it (and bill it) again.
export default async (req: Request) => {
  if (!signedIn(req)) return;
  const { id } = await req.json().catch(() => ({ id: '' }));
  const post = await getPost(id);
  if (!post || post.status !== 'writing' || post.progress !== 'Waiting to start') return;
  try {
    const brand = await getBrand(post.brandId);
    if (!brand) throw new UserError('That brand no longer exists.');
    post.progress = 'Writing the words';
    await savePost(post);

    const made = await write(brand, post);
    post.title = made.title.slice(0, 120);
    post.captions = made.captions ?? {};
    post.imagePrompt = made.imagePrompt ?? '';
    post.videoTitle = made.videoTitle?.slice(0, 100) ?? '';
    post.scenes = (made.scenes ?? []).slice(0, 6).map((s) => ({ ...s, media: null }));
    if (made.article) post.article = { ...made.article, slug: `${slugify(made.article.title) || 'article'}-${post.id.slice(0, 4)}` };

    post.progress = 'Making pictures';
    await savePost(post);
    const picture = async (prompt: string, shape: 'post' | 'video') => {
      try {
        const file = await storeFile(await makeImage(prompt, shape), 'image/jpeg');
        return { id: file.id, ai: true };
      } catch (e) {
        const note = e instanceof UserError ? e.message : 'A picture could not be made. Try again, or add your own photo.';
        if (!(e instanceof UserError)) console.error(e);
        if (!post.notes.includes(note)) post.notes.push(note);
        return null;
      }
    };
    const [image, ...scenes] = await Promise.all([
      post.wants.image && post.imagePrompt ? picture(post.imagePrompt, 'post') : null,
      ...post.scenes.map((s) => picture(s.imagePrompt, 'video')),
    ]);
    post.image = image ?? null;
    post.scenes.forEach((s, i) => { s.media = scenes[i] ?? null; });
    post.status = 'draft';
  } catch (e) {
    if (!(e instanceof UserError)) console.error(e);
    post.status = 'error';
    post.error = e instanceof UserError ? e.message : 'Something went wrong while writing. Please try again.';
  }
  delete post.progress;
  await savePost(post);
};

export const config: Config = { path: '/api/write', method: 'POST', background: true };
