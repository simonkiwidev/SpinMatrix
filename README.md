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
| `css/theme.css` | The design every look shares, plus each look's colour set (Blush is the default) |
| `css/app.css` | Base styles and the lesson/teacher view layouts |
| `fonts/` | Fraunces (soft serifs fixed on) and Archivo for the SPIN label, bundled for offline use (SIL Open Font License: `OFL-Fraunces.txt`, `OFL-Archivo.txt`) |
| `splash/` | Loading screens for iPad and iPhone home-screen apps (one per screen size and orientation) |
| `img/` | Blush paper texture |
| `js/back.js` | Makes the phone’s Back button go back one screen |
| `js/account.js` | Optional sign-in (Google or email) and saving lists to Firebase |
| `js/firebase-config.js` | Which Firebase project to use (public values) |
| `js/vendor/firebase/` | Firebase’s browser files, bundled so there is no build step |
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
