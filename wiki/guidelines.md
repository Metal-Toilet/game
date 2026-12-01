# Guidelines

- Gates: `npm run check` (syntax), `npm run format:check` (prettier), `npm test` (**17 Playwright tests** = 4 map / 8 shell / 3 state / 2 grid), `npm run test:offline` (build + smoke), `npm run world` (regenerate data; must log `unmatched modern country names: none`), `npm run qa -- <config>` and `npm run qa:grid` (built-artifact geometry/probes/screenshots).
- Build prerequisite: Chromium via `npx playwright install chromium` — `npm run world` / `npm run build` rasterize the grid in headless Chromium and fail with an explicit message if it is missing.
- Phase close = `npm run verify` (it already ends in build + publish) + `npm run qa:grid` against `dist/` (G4 → G2 → G3 → G5). Do NOT run `npm run build` a second time. Verify the built file once; dev-server tests alone do not refresh the shipped artifact.
- Generated artifacts (`src/world-data.js`, `dist/`, root `index.html`) are only ever written by builds — never hand-edit.
- Tests keep counts data-driven (compare rendered elements against `AtlasDebug` metrics), never literals.
- Build-script data tables are transcribed from verified research; every polity/nation needs `name, kind, controller, group, region, capital, note` + geometry.
- Color changes are verified numerically (chip vs on-map pixel samples, ≤6 RGB/channel gate), never by eye.
- Fast loop: workers run targeted checks only; testers re-measure pinned gates only; the full pipeline runs once at phase close. Use the reusable `scripts/qa/` harness for geometry/probes/screenshots when available.
- Scratch/QA work lives in `/tmp/opencode/`; final evidence reports are archived under `wiki/evidence/` at phase close.
- This repo is not under git; the wiki (specs status + evidence) is the durable record of what happened and why.
