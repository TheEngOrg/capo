# TEO Drift Analysis & Prioritized Plan (2026-07)

**Status:** Analysis complete. No code changes made. Plan for review/sequencing.
**North star:** Get Claude as close to intent as possible with the highest success rate and the LEAST friction. Prompt structure over mechanical enforcement. See memory `teo-north-star-intent-over-enforcement`.

---

## One-sentence finding

The process machinery TEO added to force reliability is itself the largest source of drift, friction, and bugs. The path forward is: **rewrite capo.md to positive-first structure, scope the write guard, clean stale artifacts** — not more gates.

## Evidence base (verified, not from memory)

| Source | What it shows |
|--------|---------------|
| GH issues (#69 open, #56 closed) | 100% are write-guard friction — locks files users/agents legitimately need to write; bypass (`teo-apply-edit`) never ported |
| capo.md rewritten 13× | Prose constraints patched 13 times and still don't hold |
| Commit history | Recurring `remove stale hooks`, `retire Dispatcher`, `remove relay model` — a trail of add-then-remove process |
| This session | Capo fabricated CAD (0 spawns), refused relays repeatedly, direct-to-main 3×, spawn-guard field wrong twice |

---

## The core insight (SPIKE-A)

The `/teo` skill routes reliably because its instruction is a **positive first-action directive**: "your FIRST tool call MUST be Task(teo:capo)." By contrast, capo.md is **~58% prohibition prose** (24 NEVER/CANNOT/MUST NOT statements) and fails *because* of that structure.

**Mechanism:** Prohibitions apply *after* the model drafts an action, as a filter. A goal-focused model reads "orchestrate this feature" + "NEVER execute," reasons "I'm orchestrating, not executing," then does the work itself — satisfying both in its own interpretation. You cannot prohibit your way to adherence; you need a positive happy-path the model wants to follow. This is why Capo fabricated pipelines despite 13 rewrites of escalating MUST/NEVER language.

**Fix:** Rewrite capo.md to a mandatory Step-0-first decision-tree structure (~200 lines, ~2 prohibitions instead of 24). Low dev weight, one PR. Skeleton in Appendix A.

## The relay-refusal cause (CORRECTED — this is the real trigger)

SPIKE-B concluded the relay model was "already deleted." That was INCOMPLETE — it searched for the old *named* machinery (`relay_authorization`, `GATEWAY_SPAWN_REQUEST`), which is indeed gone. But the live trigger for the refusals is still in capo.md:

**The `directive_gate` block (capo.md lines 10-31):** `drift_signals` list + `on_drift: "halt_and_alert"`, combined with identity constraint "I am NOT the main Claude Code session."

When Capo receives a SendMessage/relay stamped by the harness as "not from your user / no user authority," it pattern-matches that to a drift/authority violation and executes `halt_and_alert` — surfacing as "I can't act on this, it carries no user authority." The relay *field* was deleted; the *reflex that produces the refusal* was left in the drift-gate.

This is the same prohibition-prose failure mode as SPIKE-A: a `drift_signals` + `halt_and_alert` gate is the maximal "define the agent by what's forbidden" pattern, so the agent halts defensively on anything ambiguous — including legitimate messages. **Removing the `directive_gate` block (part of the SPIKE-A rewrite) kills the refusal reflex.**

---

## Prioritized plan

| Pri | Item | Weight | Notes |
|-----|------|--------|-------|
| **P0** | **DRIFT-3: Rewrite capo.md positive-first; DELETE the `directive_gate`/`drift_signals`/`halt_and_alert` block** | Low (2-3h, 1 PR) | Highest leverage. Fixes BOTH the fabrication drift AND the relay-refusal reflex. Skeleton in Appendix A. |
| **P0** | DRIFT-2: Delete orphaned `temp_github_*` cache clone; investigate why reload/install leaves orphans | Trivial | Implicated in the hook-fires-when-disabled bug |
| **P0** | DRIFT-1: Scope write guard to TEO-marker context (e.g. `.teo-for-claude-version` in root); fire only in TEO projects | Low | DECIDED: scope, not remove. Also port `teo-apply-edit` bypass (#56) + plugin-vs-project-local agent split (#69) |
| **P2** | DRIFT-4: Delete 2 obsolete relay regression tests (`ws-00-pre-relay-kill.test.ts`, `skill-teo-relay-fix.test.ts`) | Trivial | Optional; note these guard against the OLD named machinery, not the live `halt_and_alert` trigger |
| **P2** | DRIFT-6: Verify-first checklist (don't claim before empirical check) | Trivial | Mostly behavioral / memory-captured |
| ✓ | DRIFT-5: Branch protection on main | DONE | The model for "good" low-friction enforcement |

## The hook bug (Part 1, verified with code)

Two distinct problems behind "hooks block non-TEO sessions and fire when disabled":

- **Problem A — no TEO scoping:** `pre-edit-write-guard.sh` has ZERO session/TEO-context check. It blocks any Edit/Write to `src/`, `docs/`, `packages/`, `.claude/`, `package.json`, `tsconfig.json` in ANY repo where the plugin is active. Non-invasive violation by design-omission. (→ DRIFT-1 fix)
- **Problem B — orphaned cache clone:** `~/.claude/plugins/cache/temp_github_1782453391271_xo3zjl/` — a full leftover plugin clone with its own `hooks.json`, unreferenced by `installed_plugins.json`. Likely why hooks fire with the plugin disabled. (→ DRIFT-2 fix)

## The reframe

Your instinct was right on every count. Evidence is unanimous: both GH issues = guard friction; 13 capo.md rewrites = prohibition prose doesn't work; the relay-refusals = the `halt_and_alert` gate (a constitution problem, as you said — not stale artifacts alone); the one thing that reliably works (`/teo` routing) = a single positive directive. Path to "close to intent, low friction": rewrite capo.md positive-first, scope the guard, clean stale artifacts. No new engine, no more gates.

---

## Appendix A — capo.md lean skeleton (from SPIKE-A)

Positive-first, decision-tree, minimal prohibitions. Full detail in the SPIKE-A report; key structure:

- **Delete** the `directive_gate` YAML block entirely (identity_constraints, drift_signals, on_drift) — this is what causes both the defensive halts and the relay-refusals.
- **Step 0 — MANDATORY FIRST ACTION:** check rotation threshold → read project memory → determine mode (PLAN_ARTIFACT present → spawn teo-build; workstream request → Step 1; utility → route). "Do NOT proceed past Step 0 without executing it."
- **Step 1 — Classify Intent** (PLAN/BUILD/FIX/REVIEW/IMPROVE/SHIP), record to memory.
- **Step 2 — Pipeline type** (MECHANICAL vs ARCHITECTURAL) with explicit spawn sequences.
- **Step 3 — Emit PLAN_ARTIFACT, delegate to teo-build.** "Do NOT execute the pipeline yourself — teo-build reads the PLAN_ARTIFACT and drives the loop."
- **Step 4 — On teo-build return:** surface output, write state, post PR trace comment (or surface GATE_BLOCKED).
- Roster / memory / rotation / visual sections kept as-is.

Net: ~200 lines vs 320; ~2 prohibitions vs 24; identity is implicit in the positive step structure rather than a NEVER-list.

## Appendix B — Spike execution note

Both spikes ran as read-only Explore agents (Capo plugin was disabled this session, so no CAD routing available). SPIKE-A (prompt structure) findings are strong and directly actionable. SPIKE-B (relay) reached an incomplete conclusion — corrected above by direct read of capo.md: the live refusal trigger is the `directive_gate`'s `halt_and_alert`, which SPIKE-B's name-based search did not catch.
