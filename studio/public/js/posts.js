import { api, h, NAMES, when, mediaUrl } from './lib.js';

const GROUPS = [
  ['Needs a look', ['error', 'failed', 'partial']],
  ['Ready for your OK', ['draft']],
  ['Being written', ['writing']],
  ['Scheduled', ['scheduled', 'publishing']],
  ['Posted', ['published']],
];
const line = (p) => ({
  error: h('span', { class: 'tag bad' }, p.error || 'Did not finish'),
  failed: h('span', { class: 'tag bad' }, 'Did not post'),
  partial: h('span', { class: 'tag bad' }, 'Posted to some places, not all'),
  draft: null,
  writing: h('span', { class: 'tag' }, p.progress || 'Writing'),
  scheduled: h('span', { class: 'tag' }, `Goes out ${p.scheduledFor ? when(p.scheduledFor) : 'soon'}`),
  publishing: h('span', { class: 'tag' }, 'Going out now'),
  published: h('span', { class: 'tag ok' }, `Posted ${when(p.articleAt || p.scheduledFor || p.updatedAt)}`),
}[p.status]);

export async function postsView({ alive, ready }) {
  const brands = await api('brands');
  if (!brands.length) {
    return h('div', { class: 'stack narrow' }, h('h1', {}, 'Start with your first brand'),
      h('p', { class: 'lead' }, 'Describe one of your businesses once. After that, every post is written in its voice and goes to its own accounts.'),
      h('a', { class: 'btn go', href: '#/brands/new' }, 'Add a brand'));
  }
  const byId = new Map(brands.map((b) => [b.id, b]));
  const filter = h('select', { 'aria-label': 'Show posts for', onchange: () => draw() }, h('option', { value: '' }, 'All brands'), brands.map((b) => h('option', { value: b.id }, b.name)));
  const list = h('div');
  let posts = await api('posts');

  function draw() {
    const shown = posts.filter((p) => !filter.value || p.brandId === filter.value);
    list.replaceChildren(...(shown.length ? GROUPS.flatMap(([title, statuses]) => {
      const rows = shown.filter((p) => statuses.includes(p.status));
      if (title === 'Scheduled') rows.sort((a, b) => (a.scheduledFor ?? '').localeCompare(b.scheduledFor ?? ''));
      return rows.length ? [h('section', { class: 'group' }, h('h2', {}, title), h('ul', { class: 'posts' }, rows.map((p) => {
        const brand = byId.get(p.brandId);
        const pic = p.image ?? p.scenes.find((s) => s.media)?.media;
        return h('li', {}, h('a', { class: 'post', href: `#/posts/${p.id}`, style: `--brand:${brand?.color ?? '#8793a0'}` },
          pic ? h('img', { class: 'thumb', src: mediaUrl(pic), alt: '', loading: 'lazy' }) : h('span', { class: 'thumb' }),
          h('span', {}, h('span', { class: 't' }, p.title), h('br'),
            h('span', { class: 'm' }, `${brand?.name ?? 'Deleted brand'}. ${p.channels.map((c) => NAMES[c]).join(', ')}`), h('br'),
            h('span', { class: 'm' }, line(p)))));
      })))] : [];
    }) : [h('p', { class: 'lead' }, 'No posts yet. Create one, or let the AI suggest a week of ideas.')]));
  }
  draw();

  (async function watch() {
    // Freshens anything in motion while this page is open.
    for (;;) {
      const moving = posts.filter((p) => p.status === 'writing' || p.status === 'publishing' || (p.status === 'scheduled' && Date.parse(p.scheduledFor) < Date.now()));
      if (moving.length) {
        for (const p of moving) {
          const now = await api(`posts/${p.id}`).catch(() => null);
          if (!alive()) return;
          if (now && now.updatedAt !== p.updatedAt) { posts = posts.map((x) => (x.id === now.id ? now : x)); draw(); }
        }
      }
      await new Promise((r) => setTimeout(r, 5000));
      if (!alive()) return;
    }
  })();

  return [
    h('div', { class: 'head' }, h('h1', {}, 'Posts'), h('div', { class: 'row' }, brands.length > 1 && h('div', {}, filter), h('a', { class: 'btn go', href: '#/new' }, 'Create posts'))),
    !(ready.writing && ready.posting) && h('p', { class: 'msg' }, 'Setup isn’t finished. ', h('a', { href: '#/brands' }, 'See what’s left')),
    list,
  ].filter(Boolean);
}
