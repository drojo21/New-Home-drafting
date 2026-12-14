# New Home Drafting — Website

A fast, modern, single-page site (plain HTML/CSS/JS — no build step).

## Preview locally
Open `index.html` in a browser, or run `python3 -m http.server` and visit http://localhost:8000.

## Customize
| What | Where |
|---|---|
| **Hero video** | Put your video at `assets/video/hero.mp4` (optional `hero.webm`, and a still `hero-poster.jpg`). Until then, an animated blueprint-grid background shows. Tip: 10–30s loop, 1920×1080, under ~8 MB, no audio. |
| **Past work** | Replace the SVG placeholders in `assets/portfolio/` with photos/renderings (JPG/WebP, ~1200×900). In `index.html` → `#work`, copy a `<figure class="project">` block per project; `data-category` = `custom`, `casita` or `addition`. |
| **Estimator prices** | Edit `ESTIMATOR_CONFIG` at the top of `js/estimator.js`: per-sq-ft rate, minimum fee and turnaround for each project type, plus add-on prices and the rush/two-story markups. The defaults are placeholders, so set your real rates before launch. |
| **Stats** | `data-count` values in the trust bar. |
| **Phone / email / hours** | `#contact` section. |
| **Testimonial** | `<blockquote class="quote">` in `#about` — swap in a real client quote. |
| **Contact form** | Set the form's `action` to a service such as Formspree (`https://formspree.io/f/XXXX`). On Netlify, add `data-netlify="true"` to the form instead. |
| **Colors / fonts** | CSS variables at the top of `css/styles.css`. |

## Tests
Run `npm test` (Node 18+, no install needed) to check the estimator's pricing math.

## Deploy
Any static host works: Netlify (drag & drop the folder), GitHub Pages, Vercel, or Cloudflare Pages.
