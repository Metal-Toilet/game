# Playbook — phase close

Run **once per spec**, after the fix loop returns `CLEAN`.

1. Full pipeline: `npm run verify` (it already ends in `test:offline` = build + publish — do NOT run `npm run build` again).
2. Confirm root `index.html` == `dist/index.html`, mtimes are fresh, and the build log contains `unmatched modern country names: none`.
3. Built-artifact QA: serve `dist/` and run the relevant `scripts/qa/` config (screenshots + probes); never rely only on the dev server.
4. Archive: copy the QA report/summary into `wiki/evidence/`, update the spec status to `clean`, and append any non-gating residuals.
5. Report: one concise table of gates + paths; no re-running the pipeline in every fix round.
