# Spin Matrix

A random picker web app for PE lessons: enter a list, spin, and it picks one.
Works on a projector, iPad or phone, installs as a PWA and runs fully offline.

- Plain HTML/CSS/JS, no framework, no build step
- Hosted as the Cloudflare Worker `spinmatrix` (static assets, see `wrangler.jsonc`)
- Every push to `main` deploys via Cloudflare Builds
- Data is stored on the device in `localStorage`

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page layout (picker template, result display, lists editor, settings) |
| `css/app.css` | Base styles, the lesson/teacher view layouts, and the Sporty (high-contrast) look |
| `css/signature.css` | Shapes, materials and 3D depth for Graphite and Plum, plus the Plum palette |
| `css/blush.css` | The Blush look (default): blush paper, wine serif, coral pinwheel, ivory wheel, wine SPIN pill, and its open teacher layout |
| `css/graphite.css` | The Graphite look: colour tokens only (graphite, ivory, yellow buzzer) |
| `css/clay.css` | The Clay look: colours, puffy buttons, mystery box, card backs |
| `fonts/` | Fraunces (Blush, soft serifs fixed on), Archivo (Graphite, Plum, Blush SPIN) and Fredoka (Clay) fonts, bundled for offline use (SIL Open Font License: `OFL-Fraunces.txt`, `OFL-Archivo.txt`, `OFL.txt`) |
| `splash/` | Loading screens for iPad and iPhone home-screen apps (one per screen size and orientation) |
| `img/` | Paper texture (Signature) and Clay artwork: mystery box (closed/open), card back |
| `js/app.js` | Main controller: pickers, spinning, results, history, lists, settings |
| `js/store.js` | Saved data (localStorage) and list helpers |
| `js/random.js` | Fair random picks with `crypto.getRandomValues` |
| `js/rules.js` | Rules: when picker 1 lands on X, picker 2 must be / can't be / is blank |
| `js/styles/` | Picker styles: `wheel.js`, `roller.js`, `cards.js`, `dip.js` (lucky dip), plus `shared.js` helpers. Each exports `render(items)` and `spin(index, durationMs)`; see the notes at the top of `wheel.js`. Register new ones in `styles/index.js` |
| `js/sound.js`, `js/confetti.js` | Optional tick/ding sounds and the confetti burst |
| `manifest.json` | PWA install settings |
| `sw.js` | Service worker for offline use (bump `CACHE_VERSION` on every release) |
| `icons/` | App icons (yellow pinwheel on plum) and `pinwheel.webp`, the brand mark used in the header, wheel hub and card backs |
| `wrangler.jsonc` | Cloudflare Worker config (static assets only) |
| `.assetsignore` | Files Cloudflare should not serve |

## Run locally

Any static server works, e.g. `npx serve .` or `npx wrangler dev`.
