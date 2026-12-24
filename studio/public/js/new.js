import { api, h, field, check, action, toast, CHANNELS, NAMES } from './lib.js';

const KEY = 'studio-last';
const last = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };

export async function newView({ ready }) {
  const brands = await api('brands');
  if (!brands.length) { location.hash = '#/brands/new'; return []; }
  const prev = last();
  const brand = h('select', { onchange: () => { ideas.replaceChildren(); } }, brands.map((b) => h('option', { value: b.id }, b.name)));
  if (brands.some((b) => b.id === prev.brandId)) brand.value = prev.brandId;
  const topic = h('textarea', { rows: 3, maxlength: 1000, placeholder: 'What to know before adding a casita in Tucson' });
  const channels = h('div', { class: 'checks' }, CHANNELS.map((c) => check(NAMES[c], c, (prev.channels ?? ['facebook', 'instagram']).includes(c))));
  const image = check('Picture', 'image', prev.image ?? true), video = check('Short video', 'video', prev.video);
  const cost = h('p', { class: 'hint' });
  const ideas = h('div', { class: 'stack' });
  const on = (el) => el.querySelector('input').checked;

  const estimate = () => {
    const pictures = (on(image) ? 1 : 0) + (on(video) ? 4 : 0);
    cost.textContent = pictures
      ? `Makes ${pictures} AI ${pictures === 1 ? 'picture' : 'pictures'} per post, about ${pictures * 7}¢ of Netlify credit, plus a few cents for the writing. You can swap in your own photos.`
      : 'Writing only, a few cents of Netlify credit per post. You can add your own photos or video.';
  };
  channels.addEventListener('change', () => {
    const youtube = channels.querySelector('[name=youtube]').checked;
    if (youtube) { video.querySelector('input').checked = true; estimate(); }
  });
  for (const el of [image, video]) el.addEventListener('change', estimate);
  estimate();

  async function create(topics) {
    const chosen = [...channels.querySelectorAll(':checked')].map((x) => x.name);
    if (!chosen.length) throw new Error('Choose at least one place to post.');
    const base = { brandId: brand.value, channels: chosen, image: on(image), video: on(video) };
    localStorage.setItem(KEY, JSON.stringify(base));
    let only;
    for (const t of topics) {
      const post = await api('posts', 'POST', { ...base, topic: t });
      await api('write', 'POST', { id: post.id });
      only = post.id;
    }
    if (topics.length === 1) location.hash = `#/posts/${only}`;
    else { location.hash = '#/'; toast(`Writing ${topics.length} posts. You can close this page; they will be here when you come back.`); }
  }

  const suggest = action('Suggest a week of ideas', async () => {
    const list = await api('ideas', 'POST', { brandId: brand.value, hint: topic.value });
    const boxes = h('ul', { class: 'ideas' }, list.map((i) => h('li', {}, h('label', {}, h('input', { type: 'checkbox', checked: true, value: i.topic }), h('span', {}, h('strong', {}, i.topic), h('span', { class: 'hint' }, i.why))))));
    const write = action('Write the ticked posts', async () => {
      const topics = [...boxes.querySelectorAll(':checked')].map((x) => x.value);
      if (!topics.length) throw new Error('Tick at least one idea.');
      await create(topics);
    }, 'go', 'Starting…');
    ideas.replaceChildren(h('h2', {}, 'Ideas for this week'), boxes, write);
    ideas.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, '', 'Thinking…');

  return h('div', { class: 'stack narrow' },
    h('h1', {}, 'Create posts'),
    !ready.writing && h('p', { class: 'msg' }, 'AI writing isn’t switched on yet. ', h('a', { href: '#/brands' }, 'See setup')),
    h('div', { class: 'sheet stack' },
      field('Brand', brand),
      h('fieldset', {}, h('legend', {}, 'Where it goes'), channels),
      h('fieldset', {}, h('legend', {}, 'What to make with it'), h('div', { class: 'checks' }, image, video), h('div', { style: 'margin-top:.5rem' }, cost)),
      field('What’s it about?', topic, 'One post, in your own words. Or leave it empty and ask for ideas.'),
      h('div', { class: 'row' }, action('Write this post', async () => {
        if (!topic.value.trim()) { topic.focus(); throw new Error('Say what the post is about, or ask for ideas.'); }
        await create([topic.value]);
      }, 'go', 'Starting…'), suggest)),
    ideas, h('p', { class: 'hint' }, 'Nothing is posted until you check it and say OK.'));
}
