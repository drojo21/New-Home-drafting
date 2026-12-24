import { api, h, field, check, action, toast, when, upload, download, toJpeg, pickFile, mediaUrl, CHANNELS, SOCIAL, NAMES } from './lib.js';
import { makeVideo } from './video.js';

export async function editorView(ctx) {
  const { id, alive, redraw } = ctx;
  const [post, brands] = await Promise.all([api(`posts/${id}`), api('brands')]);
  const brand = brands.find((b) => b.id === post.brandId) ?? { name: 'Deleted brand', color: '#526070' };
  const top = (lead) => h('div', { class: 'head' }, h('div', {}, h('h1', {}, post.title), h('p', { class: 'lead' }, lead)));
  const remove = action('Delete this post', async () => {
    if (!confirm(post.status === 'draft' || post.status === 'error' ? 'Delete this draft?' : 'Delete this from the app? A scheduled post is cancelled and a website article comes down. Posts already on social networks stay there.')) return;
    ctx.onLeave(null);
    await api(`posts/${id}`, 'DELETE'); location.hash = '#/';
  }, 'bad', 'Deleting…');

  const poll = async (until) => {
    while (alive()) {
      await new Promise((r) => setTimeout(r, 3000));
      const now = await api(`posts/${id}`).catch(() => null);
      if (now && alive() && until(now)) return redraw();
    }
  };

  if (post.status === 'writing') {
    poll((p) => p.status !== 'writing' || p.progress !== post.progress);
    return h('div', { class: 'stack narrow' }, top(brand.name), h('div', { class: 'sheet stack' }, h('p', { role: 'status' }, `${post.progress ?? 'Working'}…`), h('progress', { 'aria-label': 'Working' }), h('p', { class: 'hint' }, 'This usually takes a minute or two. You can leave this page.')), remove);
  }
  if (post.status === 'error' && !Object.keys(post.captions).length && !post.article) {
    return h('div', { class: 'stack narrow' }, top(brand.name), h('p', { class: 'msg bad' }, post.error),
      h('p', {}, `Topic: ${post.topic}`),
      h('div', { class: 'row' }, action('Try again', async () => {
        const next = await api('posts', 'POST', { brandId: post.brandId, topic: post.topic, channels: post.channels, image: post.wants.image, video: post.wants.video });
        await api('write', 'POST', { id: next.id }); await api(`posts/${id}`, 'DELETE'); location.hash = `#/posts/${next.id}`;
      }, 'go'), remove));
  }
  if (post.status !== 'draft' && post.status !== 'error') return sentView();
  return draftView();

  /* ---------- already sent or scheduled ---------- */
  function sentView() {
    if (post.status === 'publishing') poll((p) => p.updatedAt !== post.updatedAt);
    const act = (label, name, cls, busy) => action(label, async () => { await api(`publish/${id}`, 'POST', { action: name }); redraw(); }, cls, busy);
    const words = { pending: 'Waiting', processing: 'Going out', uploading: 'Being processed', published: 'Posted', failed: 'Did not post', cancelled: 'Cancelled' };
    const live = post.articleAt && Date.parse(post.articleAt) <= Date.now();
    const lead = { scheduled: `Goes out ${when(post.scheduledFor ?? post.updatedAt)}`, publishing: 'Going out now', published: 'Posted', partial: 'Posted to some places, not all', failed: 'Did not post' }[post.status];
    return h('div', { class: 'stack narrow' }, top(`${brand.name}. ${lead}.`),
      post.notes.length > 0 && h('div', { class: 'msg' }, h('ul', {}, post.notes.map((n) => h('li', {}, n)))),
      h('section', { class: 'sheet' }, h('ul', { class: 'accounts' },
        post.legs.map((l) => h('li', {}, h('div', {}, h('h3', {}, NAMES[l.channel] ?? l.channel), l.error && h('p', { class: 'tag bad' }, l.error)),
          l.url ? h('a', { href: l.url, target: '_blank', rel: 'noopener' }, 'See the post') : h('span', { class: `tag ${l.status === 'published' ? 'ok' : l.status === 'failed' ? 'bad' : ''}` }, words[l.status] ?? l.status))),
        post.channels.includes('website') && post.article && h('li', {}, h('div', {}, h('h3', {}, NAMES.website), h('p', { class: 'hint' }, post.article.title)),
          live ? h('span', { class: 'row' }, h('a', { href: `/blog/${brand.slug}/${post.article.slug}`, target: '_blank', rel: 'noopener' }, 'Read it'), act('Take it down', 'takedown', 'plain')) : h('span', { class: 'tag' }, post.articleAt ? 'Waiting' : 'Not on the website')))),
      h('div', { class: 'row' },
        post.status === 'scheduled' && act('Unschedule and edit', 'unschedule', '', 'Unscheduling…'),
        post.zernioPostId && ['failed', 'partial'].includes(post.status) && act('Try the failed ones again', 'retry', 'go', 'Trying…'),
        remove));
  }

  /* ---------- draft ---------- */
  function draftView() {
    let timer, chain = Promise.resolve(), dirty = false;
    const state = h('p', { class: 'hint', role: 'status' }, 'Changes save by themselves.');
    const flush = () => {
      clearTimeout(timer);
      if (!dirty) return chain;
      dirty = false;
      const snapshot = structuredClone(post);
      chain = chain.catch(() => {}).then(() => api(`posts/${id}`, 'PUT', snapshot))
        .then(() => { state.textContent = 'Saved.'; }, (e) => { dirty = true; state.textContent = `Not saved: ${e.message}`; throw e; });
      return chain;
    };
    const changed = () => { dirty = true; state.textContent = 'Saving…'; clearTimeout(timer); timer = setTimeout(() => flush().catch(() => {}), 900); };
    ctx.onLeave(flush);
    const bind = (el, set) => { el.addEventListener('input', () => { set(el.value); changed(); }); return el; };

    const main = h('div', { class: 'stack' }), side = h('aside', { class: 'side sheet stack' });

    async function ownPhoto() {
      const file = await pickFile('image/*');
      if (!file) return null;
      const jpeg = await toJpeg(file);
      return { id: await upload(jpeg), ai: false };
    }

    function pictureCard() {
      const box = h('section', { class: 'sheet stack' });
      const draw = () => {
        const prompt = bind(h('textarea', { rows: 3, value: post.imagePrompt, placeholder: 'A sunny stucco casita behind a desert garden, late afternoon' }), (v) => { post.imagePrompt = v; });
        const set = (ref) => { post.image = ref; changed(); draw(); };
        box.replaceChildren(h('h2', {}, 'Picture'), h('div', { class: 'media' },
          post.image ? h('img', { src: mediaUrl(post.image), alt: 'Picture for this post' }) : h('div', { class: 'empty' }, 'No picture'),
          h('div', { class: 'stack' }, field('Describe the picture', prompt),
            h('div', { class: 'row' },
              action(post.image ? 'Make another' : 'Make a picture', async () => set(await api('image', 'POST', { prompt: post.imagePrompt, shape: 'post' })), '', 'Drawing…'),
              action('Use my photo', async () => { const ref = await ownPhoto(); if (ref) set(ref); }, '', 'Adding…'),
              post.image && action('Remove', async () => set(null), 'plain'),
              post.image && action('Download', () => download(post.image, 'picture'), 'plain')))));
      };
      draw();
      return box;
    }

    function videoCard() {
      const box = h('section', { class: 'sheet stack' });
      let sound = null;
      const draw = () => {
        const bar = h('progress', { max: 1, value: 0, hidden: true, 'aria-label': 'Video progress' });
        const set = (ref) => { post.video = ref; changed(); draw(); };
        const progress = (p) => { bar.hidden = false; bar.value = p; };
        box.replaceChildren(...[h('h2', {}, 'Short video'),
          post.video && h('div', { class: 'media' }, h('video', { src: mediaUrl(post.video), controls: true, playsinline: true, preload: 'metadata' }),
            h('div', { class: 'stack' }, h('p', { class: 'hint' }, 'Used on every network you picked except Google Business, which only takes pictures.'),
              h('div', { class: 'row' }, action('Download', () => download(post.video, 'video'), 'plain'), action('Remove', async () => set(null), 'plain')))),
          post.scenes.length > 0 && h('div', { class: 'scenes' }, post.scenes.map((s, i) => {
            const swap = (ref) => { if (ref) { s.media = ref; changed(); draw(); } };
            return h('div', {}, s.media ? h('img', { src: mediaUrl(s.media), alt: `Scene ${i + 1}` }) : h('div', { class: 'empty' }, 'No picture'),
              bind(h('textarea', { rows: 2, value: s.text, maxlength: 120, 'aria-label': `Words on scene ${i + 1}` }), (v) => { s.text = v; }),
              h('div', { class: 'row' }, action('Redraw', async () => swap(await api('image', 'POST', { prompt: s.imagePrompt || post.topic, shape: 'video' })), 'plain', 'Drawing…'), action('My photo', async () => swap(await ownPhoto()), 'plain', 'Adding…')));
          })),
          bar,
          h('div', { class: 'row' },
            post.scenes.length > 0 && action(post.video ? 'Make the video again' : 'Make the video', async () => {
              const blob = await makeVideo(post.scenes, brand, sound, (p) => progress(p * 0.8));
              const ref = { id: await upload(blob, (p) => progress(0.8 + p * 0.2)), ai: post.scenes.some((s) => s.media?.ai) };
              set(ref);
            }, post.video ? '' : 'go', 'Making the video…'),
            post.scenes.length > 0 && action(sound ? `Sound: ${sound.name}` : 'Add music or a voice clip', async (b) => { sound = await pickFile('audio/*'); draw(); }, 'plain', 'Choosing…'),
            action('Upload my own video', async () => {
              const file = await pickFile('video/mp4,video/quicktime');
              if (!file) return;
              const id = await upload(file, progress);
              set({ id, ai: false });
            }, 'plain', 'Uploading…')),
          post.scenes.length > 0 && h('p', { class: 'hint' }, sound ? 'Only use sound you have the rights to.' : 'The video is silent unless you add sound.'),
        ].filter(Boolean));
      };
      draw();
      return box;
    }

    const captionCards = h('section', { class: 'sheet stack' });
    function drawCaptions() {
      const list = SOCIAL.filter((c) => post.channels.includes(c));
      captionCards.hidden = !list.length;
      captionCards.replaceChildren(h('h2', {}, 'Words'), ...list.map((c) => h('div', {}, field(NAMES[c], bind(h('textarea', { rows: 5, value: post.captions[c] ?? '', maxlength: 5000 }), (v) => { post.captions[c] = v; })),
        action('Copy', async () => { await navigator.clipboard.writeText(post.captions[c] ?? ''); toast('Copied.'); }, 'plain'))),
      ...(post.channels.includes('youtube') ? [field('YouTube title', bind(h('input', { type: 'text', value: post.videoTitle, maxlength: 100 }), (v) => { post.videoTitle = v; }))] : []));
    }
    drawCaptions();

    const article = post.article && h('section', { class: 'sheet stack' }, h('h2', {}, 'Website article'),
      field('Title', bind(h('input', { type: 'text', value: post.article.title, maxlength: 150 }), (v) => { post.article.title = v; })),
      field('Summary for Google', bind(h('textarea', { rows: 2, value: post.article.summary, maxlength: 300 }), (v) => { post.article.summary = v; })),
      field('Article', bind(h('textarea', { rows: 14, value: post.article.body }), (v) => { post.article.body = v; }), 'Start a line with ## for a heading or - for a bullet.'));

    main.append(...[
      post.notes.length > 0 && h('div', { class: 'msg' }, post.notes.join(' ')),
      captionCards, pictureCard(), videoCard(), article].filter(Boolean));

    /* ---------- approve ---------- */
    const agree = h('input', { type: 'checkbox' });
    const time = h('input', { type: 'datetime-local' });
    const problem = h('div', { class: 'msg bad', role: 'alert', hidden: true });
    const channels = h('div', { class: 'checks' }, CHANNELS.filter((c) => c !== 'website' || post.article).map((c) => check(NAMES[c], c, post.channels.includes(c))));
    const consent = h('p', { class: 'hint' });
    const drawConsent = () => {
      consent.replaceChildren(...(post.channels.includes('tiktok') ? ['TikTok posts are public and marked as promoting your own business. By posting you agree to TikTok’s ', h('a', { href: 'https://www.tiktok.com/legal/page/global/music-usage-confirmation/en', target: '_blank', rel: 'noopener' }, 'Music Usage Confirmation'), '.'] : []));
    };
    drawConsent();
    channels.addEventListener('change', () => { post.channels = [...channels.querySelectorAll(':checked')].map((x) => x.name); drawCaptions(); drawConsent(); changed(); });
    const send = (at) => async () => {
      problem.hidden = true;
      try { await flush(); await api(`publish/${id}`, 'POST', { action: 'publish', approved: agree.checked, when: at?.() }); }
      catch (e) { problem.textContent = e.message; problem.hidden = false; return; }
      ctx.onLeave(null); redraw();
    };
    side.append(h('h2', {}, 'Send it out'),
      h('fieldset', {}, h('legend', {}, 'Where it goes'), channels),
      h('label', { class: 'agree' }, agree, h('span', {}, 'I’ve checked the words and pictures, and they’re true.')), consent, problem,
      action('Post now', send(), 'go', 'Sending…'),
      field('Or pick a time', time),
      action('Schedule', send(() => { if (!time.value) throw new Error('Pick a day and time first.'); return new Date(time.value).toISOString(); }), '', 'Scheduling…'),
      h('details', {}, h('summary', {}, 'Post it myself instead'), h('p', { class: 'hint' }, 'Copy the words, download the picture or video, and post them in each app. Then mark it as done.'),
        action('Mark as posted', async () => { await flush(); await api(`publish/${id}`, 'POST', { action: 'manual' }); ctx.onLeave(null); redraw(); })),
      state, remove);
    return [top(`${brand.name}. Draft, not posted yet.`), h('div', { class: 'editor' }, main, side)];
  }
}
