# Playbook — orchestrate a spec

Use a **fresh session per spec** to avoid reprocessing an entire campaign's context.

## Session start

1. Read the auto-loaded `AGENTS.md`.
2. Read the relevant ADR(s), the current `wiki/specs/NNN-*.md`, and the last verdict at `wiki/evidence/NNN-<round>-REPORT.md`.
3. Run the models-catalog check; note routing changes in `wiki/models.md` only if needed.
4. Confirm scope, file ownership, and whether spec-attack is required (geometry/algorithms/data/build = yes; trivial UI/CSS = optional).

## Dispatch

- One self-contained worker brief per disjoint file set; point to the spec instead of restating it.
- Parallelize only disjoint work; never run two writers against the same generated file.
- Worker = implement + targeted check. Tester = pinned gates only. Phase close = full pipeline once.

## Close

- Tester returns `CLEAN`; run phase-close playbook; update spec status + evidence; start the next spec in a fresh session.
