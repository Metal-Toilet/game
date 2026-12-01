# Playbook — implement (worker)

## Prompt skeleton

- Read: `AGENTS.md` (auto-loaded) + `wiki/specs/NNN.md` + `wiki/guidelines.md`. You own ONLY these files: <list>.
- Execute the spec's numbered items IN ORDER; after each item capture the evidence it names.
- Values are pinned — implement as written. Impossible or unpinned item → STOP-and-REPORT for that item; never substitute or "improve".
- Finish: `npx prettier --write` on touched files; run ONLY the targeted checks the brief names (syntax + one QA/test command). Do NOT run the full `npm test` / `test:offline` / build pipeline unless the brief explicitly says "phase close"; report per-item PASS/FAIL with evidence lines, then a one-line verdict.
- Scratch/QA under `/tmp/opencode/`; never hand-edit build artifacts (`src/world-data.js`, `dist/`, root `index.html`).

## Notes

Use the `worker` agent type (pinned to the free DeepSeek endpoint, 100-step cap). Fallback: `general` + this brief.
