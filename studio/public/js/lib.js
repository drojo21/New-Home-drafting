export const NAMES = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn', googlebusiness: 'Google Business', website: 'My website' };
export const CHANNELS = Object.keys(NAMES);
export const SOCIAL = CHANNELS.filter((c) => c !== 'website');

/** Small DOM builder. Strings always become text, never HTML. */
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else if (['value', 'checked', 'disabled', 'hidden', 'muted'].includes(k)) el[k] = v;
    else el.setAttribute(k === 'class' ? 'class' : k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

let timer;
export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  clearTimeout(timer);
  timer = setTimeout(() => { el.textContent = ''; }, 6000);
}

export async function api(path, method = 'GET', data) {
  let res;
  try {
    const raw = data instanceof Blob;
    res = await fetch(`/api/${path}`, {
      method,
      headers: data === undefined ? {} : { 'content-type': raw ? 'application/octet-stream' : 'application/json' },
      body: data === undefined ? undefined : raw ? data : JSON.stringify(data),
    });
  } catch { throw new Error('No connection. Check your internet and try again.'); }
  if (res.status === 202) return null;
  const out = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== 'session') { location.reload(); throw new Error('Please sign in again.'); }
  if (!res.ok) throw new Error(res.status === 429 ? 'Too many tries. Wait a minute.' : out.error || 'That did not work. Please try again.');
  return out;
}

/** Button that can't be double-tapped and shows any error. */
export function action(label, run, cls = '', busy = 'Working…') {
  const b = h('button', { type: 'button', class: `btn ${cls}`, onclick: async () => {
    if (b.disabled) return;
    b.disabled = true; b.textContent = busy;
    try { await run(b); } catch (e) { toast(e.message); }
    b.disabled = false; b.textContent = label;
  } }, label);
  return b;
}

export const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label, hint && h('small', {}, hint)), input);
export const check = (label, name, checked) => h('label', { class: 'check' }, h('input', { type: 'checkbox', name, checked: !!checked }), label);
export const when = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const mediaUrl = (ref) => `/api/media/${ref.id}`;

export async function upload(file, onProgress = () => {}) {
  const { id, chunk } = await api('media', 'POST', { type: file.type, size: file.size });
  for (let at = 0, n = 0; at < file.size; at += chunk, n++) {
    await api(`media/${id}/${n}`, 'PUT', file.slice(at, at + chunk));
    onProgress(Math.min(1, (at + chunk) / file.size));
  }
  await api(`media/${id}`, 'POST');
  return id;
}

/** Downloads in pieces, because one reply is limited to about 20 MB. */
export async function download(ref, name) {
  const parts = [];
  let at = 0, size = 1, type = '';
  while (at < size) {
    const res = await fetch(mediaUrl(ref), { headers: { range: `bytes=${at}-` } });
    if (res.status !== 206) throw new Error('The download did not work. Please try again.');
    const part = await res.blob();
    type = res.headers.get('content-type');
    size = Number(res.headers.get('content-range').split('/')[1]);
    at += part.size; parts.push(part);
  }
  const url = URL.createObjectURL(new Blob(parts, { type }));
  h('a', { href: url, download: `${name}.${type === 'image/jpeg' ? 'jpg' : 'mp4'}` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Photos from phones are huge and sometimes HEIC; networks want a reasonable JPEG. */
export async function toJpeg(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('This browser can’t open that photo. Save it as a JPG and try again.'); }
  const scale = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
  const c = h('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
}

export const pickFile = (accept) => new Promise((ok) => {
  const input = h('input', { type: 'file', accept, onchange: () => ok(input.files[0] ?? null), oncancel: () => ok(null) });
  input.click();
});
