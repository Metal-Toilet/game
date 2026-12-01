# Playbook — fix round

## Prompt skeleton

- Fix EXACTLY the numbered findings from the tester report at <path>, nothing else.
- For each finding: implement the suggested fix — or, if the finding is invalid, say why with evidence (do not silently ignore it).
- Re-run ONLY the targeted check for each finding (one QA-harness config or one Playwright file). The full pipeline runs once at phase close, not per fix round.
- Do not expand scope; do not refactor beyond the findings; do not touch files the findings don't involve.

## Escalation

Two consecutive failed rounds on the same finding → escalate model tier (with user approval) or adjudicate the spec clause.
