# Playbook — verify (tester)

## Prompt skeleton

- You are an independent verifier for `wiki/specs/NNN.md` at <repo>. Verify; never implement. The `tester` agent type enforces read-only (edit/write denied).
- Re-measure every claimed result yourself with fresh scripts under `/tmp/opencode/qa-<phase>/`, or the repo's `scripts/qa/` harness when it covers the gate. Never trust the implementer's numbers.
- **Fix round:** run only the pinned gate checks + required screenshots; do not repeat the full pipeline; do not widen scans beyond the spec's boxes/probes.
- **Phase close:** run the full pipeline once + built-artifact check.
- Verdict: `CLEAN`, or a severity-ordered numbered issue list (file + line + what + suggested fix). List all evidence paths. Kill any server you start.

## Notes

60-step cap. If a finding is ambiguous, state both readings instead of choosing.
