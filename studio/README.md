# Content Studio

One private place to make posts with AI, check them, and send them to Facebook, Instagram, TikTok, YouTube, LinkedIn, Google Business and your own websites. Works for several brands, each with its own voice and accounts.

## Setup (once)

1. **Create the site.** In Netlify: Add new project → Import from GitHub → this repository. Set **Base directory** to `studio`. The rest is filled in from `netlify.toml`.
2. **Add the settings** under Project configuration → Environment variables:

   | Name | What it is |
   |---|---|
   | `STUDIO_PASSWORD` | The password you sign in with. At least 10 characters. Changing it signs everyone out. |
   | `ZERNIO_API_KEY` | From your account at zernio.com. This is what posts to the networks. |

3. **Deploy**, then open the site and sign in.
4. **Add a brand**, then press **Connect** next to each network and approve it once.

AI writing and pictures need no key. They use Netlify's AI Gateway, which needs a credit-based Netlify plan with AI features on and one finished production deploy.

## Costs to expect

- **Zernio**: listed as free for the first 2 connected accounts, then $6 a month each up to 10, less after that. Each network counts separately for each brand. Check zernio.com/pricing.
- **AI**: paid from Netlify credits. Roughly 7¢ per picture plus a few cents for writing. A post with a video uses 5 pictures.

## Good to know

- Nothing goes out until you tick the box and press Post or Schedule.
- Networks sometimes end an approval, for example after a password change. The brand page then says "needs a new approval".
- Videos are 12-second slideshows made in your browser from the scene pictures. You can upload your own video instead (up to 100 MB).
- AI pictures and videos are sent with each network's AI label switched on where it has one.
- Articles live at `/blog/<brand>`. The brand page shows two lines that put them on the brand's own Netlify site.

## For developers

```
npm install
npm test        # full flow against fake AI and posting services
npm run check   # types
npm run demo    # the whole app locally with pretend AI and posting, http://127.0.0.1:8899, password demo-password
```

- `netlify/functions` are the endpoints, `netlify/lib` the shared code, `public` the app (no framework).
- Data is in Netlify Blobs. Deploy previews share it with the live site.
- `STUDIO_TEXT_MODEL` and `STUDIO_IMAGE_MODEL` optionally change the AI models. The default writing model requires 30-day data retention by its provider.
- Posting uses Zernio API v2.
