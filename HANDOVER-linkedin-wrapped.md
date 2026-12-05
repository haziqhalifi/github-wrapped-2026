# Handover: LinkedIn Wrapped

Branch `feat/linkedin-wrapped`, PR against `main`.

## What changed
- New page `/linkedin` (`dist/linkedin.html|css|mjs`), parsers in `dist/linkedin-parse.mjs` (CSV, dates, ZIP via DecompressionStream, stats, persona).
- `worker/index.js`: 5 new GET routes. `scripts/build.mjs`: embeds the new assets, generates `dist/linkedin-theme.css`, and uses a replacer function so `$` in assets cannot corrupt output.
- GitHub page: only a GitHub|LinkedIn tab link in the header, tab CSS appended to `wrapped.css`, cache version bumped to v18. No GitHub logic changed.
- `package.json` (scripts only, no dependencies), `scripts/lint.mjs` (node --check), `tests/linkedin-parse.test.mjs` (9 tests, fake fixtures), `.github/workflows/ci.yml`.

## Verified
lint, 9 tests, build pass locally (Node 26). Worker smoke: new routes and `/` return the exact asset text. Headless Edge: demo mode renders 7 slides, card canvas draws, CSV upload via the file input lists the file, no console errors, GitHub page shows tabs and still loads.

## Not verified
- A real LinkedIn export (column names follow LinkedIn's documented export; exports vary).
- Real ZIP from LinkedIn (tested with generated ZIPs only), ZIP64 unsupported.
- PNG download click in a real browser (canvas draws; toBlob path untested), Safari/Firefox, mobile layout, screen reader.
- GitHub signed-in flow (not touched, not run).
- Preview deploy: none made. Deploy is Cloudflare Worker based: `npm run build`, then deploy `dist/server/index.js` as a preview/non-production Worker version. No production deploy was done.

## Notes
- Repo is a Cloudflare Worker, not Vercel serverless as issue #1 says; routes `/api/github/login` and `wrapped.css` match.
- Portfolio card and OG tags in the I-am-Haziq repo are not updated (other repo).
- Sign in with LinkedIn (name/avatar) not built.
