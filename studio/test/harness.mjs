// Local stand-in for Netlify, plus fakes of the AI and posting services.
import { createServer } from 'node:http';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { BlobsServer } from '@netlify/blobs/server';
import sharp from 'sharp';

const root = resolve(import.meta.dirname, '..');
const listen = (server, port = 0) => new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(`http://127.0.0.1:${server.address().port}`)));
const readBody = async (req) => { const parts = []; for await (const p of req) parts.push(p); return Buffer.concat(parts); };

function sample(schema, name = '', root = schema) {
  if (schema.$ref) return sample(schema.$ref.split('/').slice(1).reduce((o, k) => o[k], root), name, root);
  if (schema.type === 'array') return Array.from({ length: name === 'scenes' ? 4 : 7 }, (_, i) => sample(schema.items, `${name}${i}`, root));
  if (schema.type === 'object') return Object.fromEntries(Object.entries(schema.properties).map(([k, v]) => [k, sample(v, k, root)]));
  return {
    title: 'What to know before adding a casita in Tucson', topic: 'How long casita plans take, start to finish', why: 'The question every caller asks',
    text: 'Planning a casita? Start here', summary: 'What to settle before you draw a casita: size, placement, utilities and permits, in plain language for Tucson homeowners.',
    body: 'A casita can mean a place for family, a rental, or a quiet office.\n\n## Start with the lot\n\nMeasure what you have. Then check:\n- Setbacks\n- Utilities\n- Shade\n\n**Next step:** call us for a [free first talk](https://example.com). <script>alert(1)</script>',
    videoTitle: 'Before you add a casita', imagePrompt: 'A small stucco casita behind a desert garden, late afternoon',
  }[name] ?? `Thinking about a casita? The first question isn't size, it's where it sits on your lot. Setbacks, utilities and shade decide more than you'd expect. (${name})`;
}

export async function startFakes() {
  const state = { requests: [], profiles: [], accounts: [], posts: new Map(), uploads: new Map(), refuse: null };
  let origin;
  const server = createServer(async (req, res) => {
    const raw = await readBody(req);
    const { pathname: path, searchParams: query } = new URL(req.url, origin);
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    const input = req.headers['content-type']?.includes('json') && raw.length ? JSON.parse(raw) : null;
    state.requests.push({ method: req.method, path, input, headers: req.headers });
    const page = (data) => send(200, { data, pagination: { nextCursor: null, hasMore: false } });

    if (path === '/v1/messages') return send(200, { id: 'msg_1', type: 'message', role: 'assistant', model: input.model, stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify(sample(input.output_config.format.schema)) }] });
    if (path.includes(':generateContent')) {
      const hue = 180 + Math.floor(Math.random() * 60);
      const tall = JSON.stringify(input).includes('9:16');
      const art = `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="${tall ? 1365 : 960}" viewBox="0 0 80 100" preserveAspectRatio="xMidYMid slice"><rect width="80" height="100" fill="hsl(${hue},45%,72%)"/><circle cx="62" cy="22" r="7" fill="#fff3c4"/><path d="M0 62L22 40 40 58 58 36 80 60V100H0z" fill="hsl(${hue},25%,45%)"/><path d="M0 74h80v26H0z" fill="#c69a6b"/><path d="M22 58h36v20H22z" fill="#e9d3b4"/><path d="M36 64h8v14h-8z" fill="#5b4030"/></svg>`;
      const data = (await sharp(Buffer.from(art)).png().toBuffer()).toString('base64');
      return send(200, { candidates: [{ content: { role: 'model', parts: [{ inlineData: { mimeType: 'image/png', data } }] } }] });
    }
    // Pretend posting service
    if (path === '/v2/profiles' && req.method === 'GET') return page(state.profiles.filter((p) => p.externalId === query.get('externalId')));
    if (path === '/v2/profiles') { const p = { id: `prof_${state.profiles.length + 1}`, ...input }; state.profiles.push(p); return send(201, p); }
    if (path === '/v2/connections/invites') return send(201, { id: 'inv', inviteUrl: `${origin}/approve?platform=${input.platform}&profile=${input.profileId}` });
    if (path === '/approve') {
      state.accounts.push({ id: `acc_${state.accounts.length + 1}`, platform: query.get('platform'), profileId: query.get('profile'), username: 'demo', displayName: 'Demo account', isEnabled: true, status: 'connected', needsReconnection: false });
      res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<p>Demo: account approved. Close this tab.</p>');
    }
    if (path === '/v2/accounts') return page(state.accounts.filter((a) => a.profileId === query.get('profileId')));
    if (path === '/v2/media/uploads') { const id = `up_${state.uploads.size + 1}`; state.uploads.set(id, null); return send(201, { id, uploadUrl: `${origin}/put/${id}`, url: `${origin}/m/${id}`, expiresIn: 60 }); }
    if (path.startsWith('/put/')) { state.uploads.set(path.slice(5), raw); res.writeHead(200); return res.end(); }
    if (/uploads\/\w+\/complete$/.test(path)) { const id = path.split('/')[4]; return send(200, { id, url: `${origin}/m/${id}`, status: 'completed' }); }
    if (path === '/v2/posts' && req.method === 'GET') return page([...state.posts.values()].filter((p) => p.externalId === query.get('externalId')));
    if (path === '/v2/posts') {
      if (state.refuse) return send(400, { error: { type: 'invalid_request_error', code: 'invalid_field_value', message: state.refuse, requestId: 'r' } });
      const p = { id: `post_${state.posts.size + 1}`, externalId: input.externalId, scheduledFor: input.scheduledFor ?? new Date().toISOString(), warnings: [], platforms: input.platforms.map((l) => ({ ...l, status: 'pending', platformPostUrl: null, error: null })) };
      state.posts.set(p.id, p); return send(201, p);
    }
    const one = state.posts.get(path.split('/')[3]);
    if (one && req.method === 'DELETE') { state.posts.delete(one.id); return send(200, {}); }
    if (one) {
      if (Date.parse(one.scheduledFor) <= Date.now()) for (const l of one.platforms) if (l.status === 'pending' || path.endsWith('retries')) Object.assign(l, { status: 'published', platformPostUrl: `https://example.com/${l.platform}`, error: null });
      return send(200, one);
    }
    send(404, { error: { type: 'not_found_error', code: 'not_found', message: `no fake for ${req.method} ${path}`, requestId: 'r' } });
  });
  origin = await listen(server);
  return { origin, state, close: () => server.close() };
}

export async function startStudio({ port = 0, directory }) {
  const fakes = await startFakes();
  await mkdir(resolve(root, directory), { recursive: true });
  const blobs = new BlobsServer({ directory: resolve(root, directory), token: 'local', port: 0 });
  const at = await blobs.start();
  const edge = `http://localhost:${at.port}`;
  Object.assign(process.env, {
    NETLIFY_BLOBS_CONTEXT: Buffer.from(JSON.stringify({ edgeURL: edge, uncachedEdgeURL: edge, siteID: 'local', token: 'local' })).toString('base64'),
    STUDIO_PASSWORD: 'demo-password',
    ANTHROPIC_API_KEY: 'x', ANTHROPIC_BASE_URL: fakes.origin, GEMINI_API_KEY: 'x', GOOGLE_GEMINI_BASE_URL: fakes.origin,
    ZERNIO_API_KEY: 'x', ZERNIO_BASE_URL: `${fakes.origin}/v2`,
  });
  const dir = resolve(root, 'netlify/functions');
  const functions = await Promise.all((await readdir(dir)).filter((f) => f.endsWith('.mts')).map((f) => import(resolve(dir, f))));
  const routes = functions.flatMap((f) => [f.config.path].flat().map((p) => ({ run: f.default, config: f.config, names: [...p.matchAll(/:(\w+)/g)].map((m) => m[1]), test: new RegExp(`^${p.replace(/:\w+/g, '([^/]+)')}/?$`) })));
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host}`);
      const hit = routes.find((r) => r.test.test(url.pathname) && [r.config.method].flat().includes(req.method));
      if (!hit) {
        const file = resolve(root, 'public', `.${url.pathname === '/' ? '/index.html' : url.pathname}`);
        const data = file.startsWith(resolve(root, 'public')) ? await readFile(file).catch(() => null) : null;
        res.writeHead(data ? 200 : 404, { 'content-type': types[extname(file)] ?? 'text/plain' }); return res.end(data ?? 'Not found');
      }
      const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await readBody(req);
      const request = new Request(url, { method: req.method, headers: Object.entries(req.headers).map(([k, v]) => [k, String(v)]), body });
      const params = Object.fromEntries((hit.test.exec(url.pathname) ?? []).slice(1).map((v, i) => [hit.names[i], decodeURIComponent(v)]));
      if (hit.config.background) { res.writeHead(202); res.end(); return void hit.run(request, { params }).catch(console.error); }
      const out = await hit.run(request, { params });
      res.writeHead(out.status, Object.fromEntries(out.headers));
      res.end(Buffer.from(await out.arrayBuffer()));
    } catch (e) { console.error(e); res.writeHead(500); res.end('{}'); }
  });
  const url = await listen(server, port);
  return { url, fakes, close: async () => { server.close(); server.closeAllConnections(); fakes.close(); await blobs.stop(); } };
}
