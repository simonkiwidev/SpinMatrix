# Spin Matrix

A random picker web app for PE lessons: enter a list, spin, and it picks one.
Works on a projector, iPad or phone, installs as a PWA and runs fully offline.

- Plain HTML/CSS/JS, no framework, no build step
- Hosted as the Cloudflare Worker `spin-matrix` (static assets, see `wrangler.jsonc`)
- Every push to `main` deploys via Cloudflare Builds
- Data is stored on the device in `localStorage`

## Files

| File | Purpose |
| --- | --- |
| `index.html` | The app |
| `manifest.json` | PWA install settings |
| `sw.js` | Service worker for offline use (bump `CACHE_VERSION` on every release) |
| `icons/` | App icons (SVG source plus PNG sizes) |
| `wrangler.jsonc` | Cloudflare Worker config (static assets only) |
| `.assetsignore` | Files Cloudflare should not serve |

## Run locally

Any static server works, e.g. `npx serve .` or `npx wrangler dev`.
