import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

// =============================================================================
// capo-directive-gate-removal.test.ts — RED specs for fix/capo-remove-directive-gate
//
// These tests are RED by design (the removal assertions). Dev makes them green
// by DELETING the `directive_gate` fenced ```yaml block at the top of
// src/plugin/agents/capo.md (lines ~10-31). DO NOT implement the fix here.
//
// ROOT CAUSE (verified): the directive_gate block — with its identity_constraints,
// drift_signals list, and `on_drift: "halt_and_alert"` — is what makes Capo REFUSE
// legitimate relayed messages. When the harness stamps a relayed message as
// "carries no user authority", Capo's loaded constitution pattern-matches it to a
// drift/authority violation via this block and HALTS (the documented relay-refusal
// loop). The "no user authority" string is injected by the harness, NOT our code;
// the directive_gate is the reflex that REACTS to it.
//
// THE FIX (surgical): delete ONLY the directive_gate fenced yaml block. The
// behavioral guidance it carried is redundant — the `## Constitution` section and
// the `## Forbidden: Execution` section below it already state the same
// orchestrate-don't-execute rules in prose. Removing the block removes the halt
// reflex WITHOUT losing the real behavioral guidance. The rest of capo.md is
// unchanged in this PR.
//
// Test ordering: misuse -> boundary -> golden path (ADR-064 critical-path policy)
//
// =============================================================================

// ---------------------------------------------------------------------------
// Path helpers (mirrors sibling tests in tests/agents/)
// ---------------------------------------------------------------------------

/** Resolve a path relative to the project root (two levels up from tests/agents/) */
function root(...segments: string[]): string {
  return path.resolve(__dirname, "..", "..", ...segments);
}

function readFile(relPath: string): string {
  return fs.readFileSync(root(relPath), "utf8");
}

const CAPO_PATH = "src/plugin/agents/capo.md";

// =============================================================================
// MISUSE / CORE — assertions that fire when the directive_gate block (the halt
// reflex) is still present. These are the highest-severity failures: as long as
// any of these strings survive, the relay-refusal loop can still trigger.
//
// These are RED now and go GREEN once dev deletes the directive_gate block.
// =============================================================================

describe("misuse(directive-gate): capo.md must not retain 'directive_gate'", () => {
  it("capo.md does NOT contain the string 'directive_gate'", () => {
    // MISUSE: the directive_gate block is the machinery that makes Capo halt on a
    // relayed "no user authority" message. If the string survives, the block (and
    // therefore the relay-refusal reflex) is still loaded into Capo's constitution.
    // This test FAILS until the entire block is removed.
    const content = readFile(CAPO_PATH);
    expect(content).not.toContain("directive_gate");
  });
});

describe("misuse(directive-gate): capo.md must not retain 'on_drift'", () => {
  it("capo.md does NOT contain 'on_drift'", () => {
    // MISUSE: `on_drift: "halt_and_alert"` is the specific directive that turns a
    // misread relayed message into a hard HALT. Removing the key removes the
    // reflex. Its survival means the halt behavior is still declared.
    // This test FAILS until the block is removed.
    const content = readFile(CAPO_PATH);
    expect(content).not.toContain("on_drift");
  });
});

describe("misuse(directive-gate): capo.md must not retain 'halt_and_alert'", () => {
  it("capo.md does NOT contain 'halt_and_alert'", () => {
    // MISUSE: 'halt_and_alert' is the exact value that triggers the refusal.
    // As long as the constitution instructs Capo to halt-and-alert on drift, a
    // relayed message misclassified as drift produces a refusal loop.
    // This test FAILS until the block is removed.
    const content = readFile(CAPO_PATH);
    expect(content).not.toContain("halt_and_alert");
  });
});

describe("misuse(directive-gate): capo.md must not retain 'drift_signals'", () => {
  it("capo.md does NOT contain 'drift_signals'", () => {
    // MISUSE: the drift_signals list is the pattern set Capo matches an incoming
    // relayed message against. It is the classifier half of the halt reflex — the
    // list of things that count as "drift" and thus warrant a halt.
    // This test FAILS until the block is removed.
    const content = readFile(CAPO_PATH);
    expect(content).not.toContain("drift_signals");
  });
});

describe("misuse(directive-gate): capo.md must not retain the 'identity_constraints' key", () => {
  it("capo.md does NOT contain 'identity_constraints'", () => {
    // MISUSE: identity_constraints includes "I am NOT the main Claude Code session".
    // Combined with a "no user authority" harness stamp, this constraint is what
    // Capo cites to justify refusing a relayed instruction. Removing the key
    // removes the self-justification for the refusal.
    // This test FAILS until the block is removed.
    const content = readFile(CAPO_PATH);
    expect(content).not.toContain("identity_constraints");
  });
});

// =============================================================================
// BOUNDARY — regression guards. These verify the fix is SURGICAL: only the
// directive_gate block is removed and the real behavioral guidance (which lives
// in prose sections) survives. These must PASS both before AND after the fix —
// they guard against over-deletion.
// =============================================================================

describe("boundary(directive-gate): capo.md retains the '## Constitution' section", () => {
  it("capo.md STILL contains '## Constitution'", () => {
    // BOUNDARY: the Constitution section carries the real orchestrate-don't-execute
    // rules in prose. It must survive — removing the directive_gate must NOT remove
    // the actual behavioral guidance. Over-deletion that took this section would
    // strip Capo of its core rules.
    const content = readFile(CAPO_PATH);
    expect(content).toContain("## Constitution");
  });
});

describe("boundary(directive-gate): capo.md retains the '## Forbidden: Execution' section", () => {
  it("capo.md STILL contains '## Forbidden: Execution'", () => {
    // BOUNDARY: this section is the prose that carries the real behavioral rules
    // the directive_gate duplicated (route Edit/Write to specialists, don't commit
    // prematurely, don't answer directly). It is the reason the directive_gate is
    // redundant and safe to delete. It must survive the edit.
    const content = readFile(CAPO_PATH);
    expect(content).toContain("## Forbidden: Execution");
  });
});

describe("boundary(directive-gate): capo.md retains constitution item 1", () => {
  it("capo.md STILL contains 'Orchestrate, don't execute'", () => {
    // BOUNDARY: the first constitution item is the single most important rule for
    // Capo. It is prose, not part of the directive_gate, and must be untouched by
    // the surgical removal.
    const content = readFile(CAPO_PATH);
    expect(content).toContain("Orchestrate, don't execute");
  });
});

describe("boundary(directive-gate): capo.md retains heading and frontmatter identity", () => {
  it("capo.md STILL contains the '# The Capo' heading", () => {
    // BOUNDARY: the '# The Capo' heading is the start of the real agent body,
    // immediately after the directive_gate block. It must survive; the removal
    // stops at (does not consume) this heading.
    const content = readFile(CAPO_PATH);
    expect(content).toContain("# The Capo");
  });

  it("capo.md STILL contains the frontmatter 'name: capo'", () => {
    // BOUNDARY: the YAML frontmatter (delimited by --- ... ---) is what registers
    // the agent. It is distinct from the directive_gate fenced code block and must
    // be untouched, or the agent fails to load entirely.
    const content = readFile(CAPO_PATH);
    const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---/);
    const frontmatter = frontmatterMatch ? frontmatterMatch[1] : "";
    expect(frontmatter).toContain("name: capo");
  });
});

describe("boundary(directive-gate): capo.md retains Task() dispatch language", () => {
  it("capo.md STILL contains 'Task()'", () => {
    // BOUNDARY: Task() is how Capo dispatches specialists — the core mechanic of
    // the orchestrator. It appears in prose, not in the directive_gate block, and
    // must survive the removal.
    const content = readFile(CAPO_PATH);
    expect(content).toContain("Task()");
  });
});

// =============================================================================
// GOLDEN PATH — post-removal structural invariant.
//
// After the fix, the only fenced ```yaml block in the file (the directive_gate)
// is gone. Verify no ```yaml fence remains in the top of the file before the
// '# The Capo' heading. This is RED now (the directive_gate is a ```yaml fence at
// line 10) and GREEN after removal.
// =============================================================================

describe("golden(directive-gate): no ```yaml fence remains before the '# The Capo' heading", () => {
  it("capo.md has no '```yaml' fence in the first 35 lines / before '# The Capo'", () => {
    // GOLDEN: the directive_gate was the only fenced ```yaml block at the top of
    // capo.md (frontmatter uses --- delimiters, not a ```yaml fence). After the
    // surgical removal there must be no ```yaml fence between the frontmatter and
    // the '# The Capo' heading. We check the region before the heading (and, as a
    // belt-and-suspenders bound, the first 35 lines).
    const content = readFile(CAPO_PATH);

    // Region before the body heading.
    const headingIdx = content.indexOf("# The Capo");
    expect(headingIdx, "'# The Capo' heading must be present").toBeGreaterThan(-1);
    const preamble = content.slice(0, headingIdx);
    expect(preamble).not.toContain("```yaml");

    // Belt-and-suspenders: also assert on the first 35 lines explicitly, matching
    // the acceptance-criteria wording ("no ```yaml fence in the first 35 lines").
    const first35 = content.split("\n").slice(0, 35).join("\n");
    expect(first35).not.toContain("```yaml");
  });
});
