# Playbook — spec attack

Purpose: falsify a spec BEFORE dispatch (cheap pass on DeepSeek Flash). Runs after the spec is written, before workers touch code.

## Prompt skeleton

- You are a spec attacker. Read `wiki/specs/NNN.md` plus the evidence it cites. You may run throwaway scripts under `/tmp/opencode/` to test numeric claims (e.g. `projection.invert` probes), but MUST NOT edit the repo.
- For every pinned numeric claim: derive or measure it independently; report agreement or mismatch with the corrected value if derivable.
- For every gate: state how it would be measured; flag any gate that is unmeasurable or self-contradictory with the rest of the spec (e.g. a wrap period smaller than a lattice period).
- For every pinned value: check internal consistency (palette vs kinds, priors vs regions, periods vs transforms).
- Verdict: `SOUND`, or a numbered list of spec defects with corrections.

## Rule

Never fix the spec yourself; the orchestrator amends it.
