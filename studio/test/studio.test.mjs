import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { startStudio } from './harness.mjs';

const directory = `.demo/test-${process.pid}`;
let app, cookie = '', brand;
const call = async (path, method = 'GET', data, extra = {}) => {
  const res = await fetch(`${app.url}/api/${path}`, { method, headers: { cookie, ...(data ? { 'content-type': 'application/json' } : {}), ...extra }, body: data && JSON.stringify(data) });
  return { status: res.status, data: res.status === 202 ? null : await res.json(), headers: res.headers };
};
const until = async (id, ok) => {
  for (let i = 0; i < 100; i++) { const { data } = await call(`posts/${id}`); if (ok(data)) return data; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error('timed out');
};
const draft = async (channels, extra = {}) => {
  const { data } = await call('posts', 'POST', { brandId: brand.id, topic: 'Casitas', channels, image: true, ...extra });
  assert.equal((await call('write', 'POST', { id: data.id })).status, 202);
  return until(data.id, (p) => p.status !== 'writing');
};
const postsMade = () => app.fakes.state.requests.filter((r) => r.method === 'POST' && r.path === '/v2/posts');

before(async () => { app = await startStudio({ directory }); });
after(async () => { await app.close(); await rm(new URL(`../${directory}`, import.meta.url), { recursive: true, force: true }); });

test('everything private needs the password', async () => {
  for (const p of ['brands', 'posts', `media/${crypto.randomUUID()}`]) assert.equal((await call(p)).status, 401);
  assert.equal((await call('session', 'POST', { password: 'wrong-password' })).status, 401);
  cookie = 'studio=9999999999999.abc'; assert.equal((await call('posts')).status, 401);
  const ok = await call('session', 'POST', { password: 'demo-password' });
  assert.equal(ok.status, 200);
  cookie = ok.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('posts')).status, 200);
  assert.equal((await call('ideas', 'POST', {}, { 'sec-fetch-site': 'cross-site' })).status, 403);
});

test('brands get unique addresses', async () => {
  const make = () => call('brands', 'POST', { name: 'New Home Drafting', about: 'House plans', website: 'https://example.com/', color: '#2f6f4f' });
  brand = (await make()).data;
  assert.equal(brand.slug, 'new-home-drafting'); assert.equal(brand.website, 'https://example.com');
  assert.equal((await make()).data.slug, 'new-home-drafting-2');
  assert.equal((await call('brands', 'POST', { name: 'x', about: 'y', website: 'javascript:alert(1)' })).status, 400);
});

test('ideas come back as a list', async () => assert.equal((await call('ideas', 'POST', { brandId: brand.id })).data.length, 7));

test('writes every requested piece and its pictures', async () => {
  const p = await draft(['facebook', 'youtube', 'website'], { video: true });
  assert.equal(p.status, 'draft'); assert.deepEqual(Object.keys(p.captions).sort(), ['facebook', 'youtube']);
  assert.ok(p.image.ai); assert.equal(p.scenes.length, 4); assert.ok(p.scenes.every((s) => s.media)); assert.ok(p.article.slug);
  const pic = await fetch(`${app.url}/api/media/${p.image.id}`, { headers: { cookie } });
  assert.equal(pic.headers.get('content-type'), 'image/jpeg');
});

test('will not post without approval, a connection, or the right media', async () => {
  const p = await draft(['youtube']);
  assert.match((await call(`publish/${p.id}`, 'POST', { action: 'publish' })).data.error, /confirm/);
  const { data } = await call(`publish/${p.id}`, 'POST', { action: 'publish', approved: true });
  assert.match(data.error, /not connected/); assert.match(data.error, /needs a video/);
  assert.equal(postsMade().length, 0);
});

test('approve once, then post with media and AI labels', async () => {
  for (const channel of ['facebook', 'instagram', 'tiktok', 'googlebusiness']) await fetch((await call(`accounts/${brand.id}`, 'POST', { channel })).data.url);
  assert.equal(app.fakes.state.profiles.length, 1);
  assert.equal((await call(`accounts/${brand.id}`)).data.length, 4);
  const p = await draft(['facebook', 'instagram', 'tiktok', 'googlebusiness']);
  const sent = await call(`publish/${p.id}`, 'POST', { action: 'publish', approved: true });
  assert.equal(sent.data.status, 'publishing');
  const { input, headers } = postsMade().at(-1);
  assert.equal(input.publishNow, true); assert.ok(headers['idempotency-key']);
  const leg = (c) => input.platforms.find((l) => l.platform === c);
  assert.equal(leg('instagram').platformOptions.isAiGenerated, true);
  assert.equal(leg('facebook').customMedia[0].type, 'image');
  assert.equal(leg('googlebusiness').platformOptions.callToAction.url, 'https://example.com');
  assert.equal(app.fakes.state.uploads.size, 1);
  assert.equal((await until(p.id, (x) => x.status === 'published')).legs.length, 4);
  assert.equal((await call(`publish/${p.id}`, 'POST', { action: 'publish', approved: true })).status, 409);
});

test('a refused post can be fixed and sent again under a new key', async () => {
  const p = await draft(['facebook']);
  app.fakes.state.refuse = 'Caption too long';
  assert.match((await call(`publish/${p.id}`, 'POST', { action: 'publish', approved: true })).data.error, /Caption too long/);
  app.fakes.state.refuse = null;
  assert.equal((await call(`publish/${p.id}`, 'POST', { action: 'publish', approved: true })).status, 200);
  const [a, b] = postsMade().slice(-2);
  assert.notEqual(a.headers['idempotency-key'], b.headers['idempotency-key']);
});

test('an interrupted send is found, not repeated', async () => {
  const p = await draft(['facebook']);
  app.fakes.state.posts.set('lost', { id: 'lost', externalId: `${p.id}:1`, scheduledFor: new Date().toISOString(), platforms: [{ platform: 'facebook', status: 'published', platformPostUrl: 'https://example.com/a', error: null }] });
  const n = postsMade().length;
  assert.equal((await call(`publish/${p.id}`, 'POST', { action: 'publish', approved: true })).data.status, 'published');
  assert.equal(postsMade().length, n);
});

test('schedule, lock, unschedule, edit', async () => {
  const p = await draft(['facebook', 'website']);
  const soon = new Date(Date.now() + 864e5).toISOString();
  assert.equal((await call(`publish/${p.id}`, 'POST', { action: 'publish', approved: true, when: '2020-01-01T00:00:00Z' })).status, 400);
  const s = (await call(`publish/${p.id}`, 'POST', { action: 'publish', approved: true, when: soon })).data;
  assert.equal(s.status, 'scheduled');
  assert.equal((await fetch(`${app.url}/blog/new-home-drafting/${p.article.slug}`)).status, 404);
  assert.equal((await call(`posts/${p.id}`, 'PUT', p)).status, 409);
  const d = (await call(`publish/${p.id}`, 'POST', { action: 'unschedule' })).data;
  assert.equal(d.status, 'draft'); assert.equal(app.fakes.state.posts.has(s.zernioPostId), false);
  const edited = (await call(`posts/${p.id}`, 'PUT', { ...d, captions: { facebook: 'New words' }, image: null })).data;
  assert.equal(edited.captions.facebook, 'New words');
  assert.equal((await call(`media/${p.image.id}`)).status, 404);
});

test('approved articles are public, safe, and removable', async () => {
  const p = await draft(['website']);
  const url = `${app.url}/blog/new-home-drafting/${p.article.slug}`;
  assert.equal((await fetch(url)).status, 404);
  await call(`publish/${p.id}`, 'POST', { action: 'publish', approved: true });
  const html = await (await fetch(url)).text();
  assert.match(html, /<h2>Start with the lot<\/h2>/); assert.match(html, /<li>Setbacks<\/li>/); assert.doesNotMatch(html, /<script>alert/);
  assert.equal((await fetch(`${app.url}/blog/new-home-drafting/media/${p.image.id}`)).status, 200);
  assert.match(await (await fetch(`${app.url}/blog/new-home-drafting`)).text(), new RegExp(p.article.slug));
  await call(`publish/${p.id}`, 'POST', { action: 'takedown' });
  assert.equal((await fetch(url)).status, 404);
  assert.equal((await fetch(`${app.url}/blog/new-home-drafting/media/${p.image.id}`)).status, 404);
});

test('large files survive upload in pieces and ranged playback', async () => {
  const file = Buffer.alloc(9 * 1024 * 1024 + 123, 0).map((_, i) => i % 251);
  const { data: { id, chunk } } = await call('media', 'POST', { type: 'video/mp4', size: file.length });
  const put = (n) => fetch(`${app.url}/api/media/${id}/${n}`, { method: 'PUT', headers: { cookie }, body: file.subarray(n * chunk, (n + 1) * chunk) });
  await put(0); await put(1);
  assert.equal((await call(`media/${id}`, 'POST', {})).status, 400);
  await put(2);
  assert.equal((await call(`media/${id}`, 'POST', {})).status, 200);
  const at = chunk + 10;
  const part = await fetch(`${app.url}/api/media/${id}`, { headers: { cookie, range: `bytes=${at}-${at + 99}` } });
  assert.equal(part.status, 206); assert.deepEqual(Buffer.from(await part.arrayBuffer()), file.subarray(at, at + 100));
  assert.deepEqual(Buffer.from(await (await fetch(`${app.url}/api/media/${id}`, { headers: { cookie } })).arrayBuffer()), file);
  assert.equal((await call('media', 'POST', { type: 'text/html', size: 5 })).status, 400);
});
