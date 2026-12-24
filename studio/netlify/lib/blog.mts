import type { Brand, Post } from './types.mts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function inline(raw: string): string {
  return esc(raw)
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:|tel:)[^\s)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

/** The small part of Markdown the writer is asked to use. Everything else shows as plain text. */
export function markdown(src: string): string {
  return src.replace(/\r/g, '').split(/\n{2,}/).map((block) => {
    const out: string[] = [];
    let list: string[] = [];
    let para: string[] = [];
    const flush = () => {
      if (list.length) out.push(`<ul>${list.map((l) => `<li>${inline(l)}</li>`).join('')}</ul>`);
      if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`);
      list = []; para = [];
    };
    for (const line of block.split('\n').map((l) => l.trim()).filter(Boolean)) {
      const head = /^(#{1,4})\s+(.+)$/.exec(line);
      const item = /^[-*]\s+(.+)$/.exec(line);
      if (head) { flush(); const h = head[1]!.length > 2 ? 'h3' : 'h2'; out.push(`<${h}>${inline(head[2]!)}</${h}>`); }
      else if (item) { if (para.length) flush(); list.push(item[1]!); }
      else { if (list.length) flush(); para.push(line); }
    }
    flush();
    return out.join('');
  }).join('\n');
}

const base = (b: Brand, studio: string) => (b.blogOnSite && b.website ? `${b.website}/blog` : `${studio}/blog/${b.slug}`);
export const articleUrl = (b: Brand, p: Post, studio: string) => `${base(b, studio)}/${p.article!.slug}`;

/** Black or white, whichever is readable on the brand colour. */
function onColor(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#111' : '#fff';
}

function page(b: Brand, studio: string, o: { title: string; description: string; url: string; image?: string; head?: string; main: string }) {
  const es = b.language === 'es';
  const html = `<!doctype html><html lang="${b.language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(o.title)}</title><meta name="description" content="${esc(o.description)}"><link rel="canonical" href="${esc(o.url)}">
<meta property="og:title" content="${esc(o.title)}"><meta property="og:description" content="${esc(o.description)}"><meta property="og:url" content="${esc(o.url)}">${o.image ? `<meta property="og:image" content="${esc(o.image)}">` : ''}${o.head ?? ''}
<style>
*{box-sizing:border-box}body{margin:0;font:1.0625rem/1.65 system-ui,sans-serif;color:#1b1f24;background:#fff}
header{background:${b.color};color:${onColor(b.color)}}header div,main,footer{max-width:44rem;margin:auto;padding:1.1rem 1.25rem}
header div{display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap}header a{color:inherit;text-decoration:none}header a:hover{text-decoration:underline}.name{font-weight:700}
main{padding-block:2.5rem}h1{font-size:clamp(1.8rem,5vw,2.6rem);line-height:1.15;margin:0 0 .75rem;text-wrap:balance}h2{line-height:1.25;margin:2.2rem 0 .5rem}h3{margin:1.6rem 0 .4rem}
time{color:#59626d;font-size:.95rem}img{display:block;width:100%;aspect-ratio:3/2;object-fit:cover;border-radius:6px;margin:1.5rem 0}
a{color:inherit;text-underline-offset:.2em}li{margin:.3rem 0}.list{list-style:none;padding:0}.list li{border-top:1px solid #d9dee4;padding:1.4rem 0;margin:0}.list h2{margin:0 0 .3rem;font-size:1.35rem}.list p{margin:.3rem 0 0}
footer{color:#59626d;border-top:1px solid #d9dee4}
</style></head><body><header><div><a class="name" href="${esc(b.website || base(b, studio))}">${esc(b.name)}</a><a href="${esc(base(b, studio))}">${es ? 'Artículos' : 'Articles'}</a></div></header>
<main>${o.main}</main><footer>${esc([b.name, b.location].filter(Boolean).join(', '))}</footer></body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60', 'content-security-policy': "default-src 'none'; img-src https: http: 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" } });
}

const day = (b: Brand, iso: string) => new Date(iso).toLocaleDateString(b.language === 'es' ? 'es-US' : 'en-US', { dateStyle: 'long', timeZone: 'America/Phoenix' });

export function indexPage(b: Brand, posts: Post[], studio: string) {
  const es = b.language === 'es';
  const title = `${es ? 'Artículos' : 'Articles'} | ${b.name}`;
  return page(b, studio, {
    title, description: es ? `Consejos y noticias de ${b.name}.` : `Advice and news from ${b.name}.`, url: base(b, studio),
    main: `<h1>${es ? 'Artículos' : 'Articles'}</h1>${posts.length
      ? `<ul class="list">${posts.map((p) => `<li><h2><a href="${esc(articleUrl(b, p, studio))}">${esc(p.article!.title)}</a></h2><time datetime="${p.articleAt}">${day(b, p.articleAt!)}</time><p>${esc(p.article!.summary)}</p></li>`).join('')}</ul>`
      : `<p>${es ? 'Pronto publicaremos aquí.' : 'New articles are coming soon.'}</p>`}`,
  });
}

export function articlePage(b: Brand, p: Post, studio: string) {
  const a = p.article!;
  const url = articleUrl(b, p, studio);
  const image = p.image ? `${studio}/blog/${b.slug}/media/${p.image.id}` : undefined;
  const data = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: a.title, description: a.summary, datePublished: p.articleAt, url, ...(image ? { image } : {}), author: { '@type': 'Organization', name: b.name } };
  return page(b, studio, {
    title: `${a.title} | ${b.name}`, description: a.summary, url, ...(image ? { image } : {}),
    head: `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`,
    main: `<article><h1>${esc(a.title)}</h1><time datetime="${p.articleAt}">${day(b, p.articleAt!)}</time>${image ? `<img src="${esc(image)}" alt="">` : ''}${markdown(a.body)}</article>`,
  });
}

export const notFound = () => new Response('<!doctype html><title>Not found</title><p>This page does not exist.</p>', { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
