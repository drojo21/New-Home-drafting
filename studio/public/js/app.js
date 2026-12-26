import { api, h, field, action, toast } from './lib.js';
import { postsView } from './posts.js';
import { newView } from './new.js';
import { brandsView, brandView } from './brands.js';
import { editorView } from './editor.js';

const app = document.getElementById('app');
let leave = null;      // The open page's clean-up, e.g. saving edits.
let turn = 0;

const routes = [
  [/^$/, postsView, ''],
  [/^new$/, newView, 'new'],
  [/^brands$/, brandsView, 'brands'],
  [/^brands\/([\w-]+)$/, brandView, 'brands'],
  [/^posts\/([\w-]+)$/, editorView, ''],
];

async function show() {
  const mine = ++turn;
  if (leave) { const done = leave; leave = null; try { await done(); } catch (e) { toast(e.message); } }
  const path = location.hash.replace(/^#\/?/, '');
  const [pattern, view, tab] = routes.find(([p]) => p.test(path)) ?? routes[0];
  const main = h('main', { tabindex: '-1' }, h('p', { class: 'lead' }, 'Loading…'));
  const link = (to, label) => h('a', { href: `#/${to}`, 'aria-current': tab === to ? 'page' : null }, label);
  app.replaceChildren(h('header', { class: 'bar' }, h('nav', { 'aria-label': 'Main' }, h('strong', {}, 'Content Studio'), link('', 'Posts'), link('new', 'Create'), link('brands', 'Brands'))), main);
  window.scrollTo(0, 0);
  const alive = () => mine === turn;
  try {
    const session = await api('session');
    if (!session.signedIn) return alive() && login(session);
    const page = await view({ id: pattern.exec(path)?.[1], ready: session.ready, alive, redraw: show, onLeave: (fn) => { if (alive()) leave = fn; } });
    if (alive()) main.replaceChildren(...[page].flat());
  } catch (e) {
    if (alive()) main.replaceChildren(h('div', { class: 'msg bad' }, e.message), h('p', { style: 'margin-top:1rem' }, h('button', { class: 'btn', onclick: show }, 'Try again')));
  }
}

function login({ passwordReady }) {
  const input = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const enter = async () => { await api('session', 'POST', { password: input.value }); await show(); };
  const button = action('Sign in', enter, 'go', 'Checking…');
  app.replaceChildren(h('main', { class: 'login stack' }, h('h1', {}, 'Content Studio'),
    passwordReady
      ? h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); button.click(); } }, field('Password', input), button)
      : h('p', { class: 'msg' }, 'This app has no password yet. In Netlify, add an environment variable called STUDIO_PASSWORD with at least 10 characters, then redeploy.')));
  input.focus();
}

addEventListener('hashchange', show);
show();
