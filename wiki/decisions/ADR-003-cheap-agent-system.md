# ADR-003 — Cheap-agent operating system

**Status:** accepted · **Date:** 2026-11-26

## Decision

Run the whole agent system on the cheapest validated models. DeepSeek V4.1 Flash (free endpoint `opencode/deepseek-v4.1-flash-free`) is the default for ALL roles including orchestration; build defaults to DeepSeek Flash; a free trial-pool model may take the build role once trials prove it effective. Expensive escalators (`deepseek-v4-pro`, `glm-5.3` full) require explicit user approval and fire only after 2 failed fix rounds on the same finding, or for novel-math adjudication.

## Why (measured this session)

DeepSeek Flash executed Phase-1 data transcription, the full Phase-2 frontend implementation, a fix round, and independent verification cleanly — because specs pinned every value and demanded numeric evidence. The one real defect originated in the planner's spec and was caught by the tester's independent re-measurement. Economics: intelligence concentrates at spec-time (small token volume, high leverage); cheapness at run-time (high volume, gated); the loop is the safety net.

## Structure

- `~/.config/opencode/AGENTS.md` — constitution (auto-loaded), incl. model policy + discipline rules.
- `~/.config/opencode/agents/worker.md`, `agents/tester.md` — pinned to the free DeepSeek endpoint; tester is edit-denied (structurally read-only); `steps` caps prevent runaway loops.
- Per-repo `wiki/` — goals, guidelines, lessons, decisions, playbooks, specs (statused), evidence, models log.
- Loop: spec → spec-attack → implement → verify → fix rounds until `CLEAN`; findings loop back verbatim; session-start catalog check sets routing.
- Fallback: if dedicated agent types fail to resolve, `general` agents carry the role brief.
