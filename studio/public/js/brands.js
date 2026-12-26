import { api, h, field, action, toast, SOCIAL, NAMES } from './lib.js';

function setup(ready) {
  const step = (done, title, how) => h('li', {}, h('div', {}, h('h3', {}, title), !done && h('p', { class: 'hint' }, how)), h('span', { class: `tag ${done ? 'ok' : 'bad'}` }, done ? 'On' : 'Not on yet'));
  return h('section', { class: 'sheet stack' }, h('h2', {}, 'Setup'), h('ul', { class: 'accounts' },
    step(ready.writing, 'AI writing', 'Included with Netlify. It switches on after the first production deploy, on a credit-based Netlify plan with AI features enabled.'),
    step(ready.images, 'AI pictures', 'Same as AI writing: it comes with Netlify.'),
    step(ready.posting, 'Automatic posting', 'Create an account at zernio.com, copy your API key, and add it in Netlify as ZERNIO_API_KEY. Then redeploy.')));
}

export async function brandsView({ ready }) {
  const brands = await api('brands');
  return [
    h('div', { class: 'head' }, h('h1', {}, 'Brands'), h('a', { class: 'btn go', href: '#/brands/new' }, 'Add a brand')),
    h('div', { class: 'stack narrow' },
      brands.length > 0 && h('ul', { class: 'posts' }, brands.map((b) => h('li', {}, h('a', { class: 'post', style: `--brand:${b.color};grid-template-columns:1fr`, href: `#/brands/${b.id}` }, h('span', { class: 't' }, b.name), h('span', { class: 'm' }, b.location || b.about.slice(0, 90)))))),
      setup(ready),
      action('Sign out', async () => { await api('session', 'DELETE'); location.reload(); }, 'plain')),
  ];
}

function accountList(brand, ready, alive) {
  const box = h('ul', { class: 'accounts' }, h('li', {}, 'Checking your accounts…'));
  const note = h('p', { class: 'hint' }, 'Approve each account once. Your passwords stay with the network and are never seen by this app.');
  async function draw() {
    const list = await api(`accounts/${brand.id}`);
    if (!alive()) return;
    box.replaceChildren(...SOCIAL.map((channel) => {
      const mine = list.find((a) => a.channel === channel && a.ok) ?? list.find((a) => a.channel === channel);
      const connect = action(mine ? 'Reconnect' : 'Connect', async () => {
        // Opened before the request so phones don't block it as a pop-up.
        const tab = window.open('', '_blank');
        try {
          const { url } = await api(`accounts/${brand.id}`, 'POST', { channel, accountId: mine?.id });
          if (tab) { tab.opener = null; tab.location.href = url; } else location.href = url;
        } catch (e) { tab?.close(); throw e; }
      }, mine?.ok ? 'plain' : '', 'Opening…');
      return h('li', {}, h('div', {}, h('h3', {}, NAMES[channel]), mine ? h('p', { class: `tag ${mine.ok ? 'ok' : 'bad'}` }, mine.ok ? `Connected as ${mine.name}` : `${mine.name} needs a new approval`) : h('p', { class: 'hint' }, 'Not connected')), connect);
    }));
  }
  if (ready.posting) {
    const safe = () => draw().catch((e) => box.replaceChildren(h('li', {}, e.message)));
    safe();
    const back = () => { if (!alive()) return document.removeEventListener('visibilitychange', back); if (!document.hidden) safe(); };
    document.addEventListener('visibilitychange', back);
  } else {
    box.replaceChildren(h('li', {}, h('span', {}, 'Automatic posting isn’t switched on yet. ', h('a', { href: '#/brands' }, 'See setup'))));
  }
  return h('section', { class: 'sheet stack' }, h('h2', {}, 'Accounts'), note, box);
}

export async function brandView({ id, ready, alive }) {
  const isNew = id === 'new';
  const b = isNew ? { color: '#1f5fbf', language: 'en' } : (await api('brands')).find((x) => x.id === id);
  if (!b) throw new Error('That brand no longer exists.');
  const area = (v, rows, placeholder) => h('textarea', { rows, value: v ?? '', placeholder });
  const line = (v, placeholder, type = 'text') => h('input', { type, value: v ?? '', placeholder });
  const f = {
    name: line(b.name, 'New Home Drafting'),
    about: area(b.about, 3, 'We draw permit-ready house plans, casitas and additions.'),
    location: line(b.location, 'Tucson, Arizona'),
    audience: area(b.audience, 2, 'Homeowners planning an addition, and small builders'),
    facts: area(b.facts, 4, 'Free first call. Plans ready in 3 to 5 weeks. We speak English and Spanish.'),
    voice: area(b.voice, 2, 'Friendly, plain and practical'),
    callToAction: line(b.callToAction, 'Call or message us for a free first call'),
    website: line(b.website, 'https://example.com', 'url'),
    color: h('input', { type: 'color', value: b.color }),
    language: h('select', {}, h('option', { value: 'en' }, 'English'), h('option', { value: 'es' }, 'Spanish')),
  };
  f.language.value = b.language;
  const onSite = h('input', { type: 'checkbox', checked: !!b.blogOnSite });

  const save = action('Save brand', async () => {
    const data = { ...Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value])), blogOnSite: onSite.checked };
    const saved = await api(isNew ? 'brands' : `brands/${id}`, isNew ? 'POST' : 'PUT', data);
    toast('Brand saved.');
    if (isNew) location.hash = `#/brands/${saved.id}`;
  }, 'go', 'Saving…');

  const details = h('section', { class: 'sheet stack' },
    field('Business name', f.name), field('What it does', f.about), field('Where it works', f.location), field('Who the customers are', f.audience),
    field('Facts the AI may use', f.facts, 'Prices, hours, services, phone number. The AI is told not to claim anything beyond this.'),
    field('How it should sound', f.voice), field('What you want people to do', f.callToAction), field('Website', f.website),
    h('div', { class: 'row', style: 'gap:1.5rem;align-items:flex-start' }, field('Brand color', f.color), h('div', { style: 'flex:1;min-width:10rem' }, field('Posts are written in', f.language))),
    save);
  if (isNew) return h('div', { class: 'stack narrow' }, h('h1', {}, 'Add a brand'), details);

  const rule = `/blog    ${location.origin}/blog/${b.slug}    200\n/blog/*  ${location.origin}/blog/${b.slug}/:splat  200`;
  return h('div', { class: 'stack narrow' }, h('h1', {}, b.name), accountList(b, ready, alive), details,
    h('section', { class: 'sheet stack' }, h('h2', {}, 'Website articles'),
      h('p', {}, 'Approved articles appear at ', h('a', { href: `/blog/${b.slug}`, target: '_blank', rel: 'noopener' }, `${location.host}/blog/${b.slug}`), '. To show them on the brand’s own site instead, add these two lines to a file named ', h('code', {}, '_redirects'), ' in that site (Netlify sites only):'),
      h('pre', {}, rule),
      h('label', { class: 'agree' }, onSite, h('span', {}, 'I’ve added this, so use the website’s own address for articles. ', h('span', { class: 'hint' }, 'Press “Save brand” afterwards.')))),
    action('Delete this brand', async () => {
      if (!confirm(`Delete ${b.name} from this app? Its connected accounts stay in Zernio.`)) return;
      await api(`brands/${id}`, 'DELETE'); location.hash = '#/brands';
    }, 'bad'));
}
