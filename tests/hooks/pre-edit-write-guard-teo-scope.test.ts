// DRIFT-1 — passing (post-impl, CAD gate 2): TEO-context check added to
// pre-edit-write-guard.sh, marker created at repo root, blast-radius files
// updated (see below).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

// =============================================================================
// pre-edit-write-guard-teo-scope.test.ts — TEO-context scoping fix (DRIFT-1)
//
// BUG (docs/drift-analysis-and-plan-2026-07.md, "Problem A"):
//   pre-edit-write-guard.sh has ZERO check for whether it is running inside a
//   TEO-enabled project. It unconditionally blocks Edit/Write on protected
//   path prefixes (src/, docs/, packages/, package.json, tsconfig.json, etc.)
//   in ANY repo where the capo/TEO plugin happens to be active — even repos
//   that have nothing to do with TEO.
//
// FIX TO SPEC:
//   Add a TEO-context check near the top of the script (after the jq
//   infrastructure check, before path-protection logic runs): if
//   PROJECT_ROOT (the already-resolved variable — TEO_PROJECT_ROOT override
//   or `git rev-parse --show-toplevel`) does NOT contain a marker file named
//   `.teo-for-claude-version`, fail-open (exit 0) immediately — same
//   fail-open shape as the existing jq-missing / file_path-missing /
//   wrong-tool_name cases.
//
//   Marker presence, not content, is what gates the check. An empty marker
//   file still counts as "TEO-enabled" (see misuse test #4 below).
//
// ⚠️ BLAST RADIUS — changes required in OTHER files, same workstream ⚠️
//   This is a code comment / spec note only. Do NOT edit these files as part
//   of this QA pass — dev must handle them in the same diff or the guard will
//   regress to "always fail-open" and every existing protected-path
//   assertion in the two files below will start failing red:
//
//   1. tests/hooks/pre-edit-write-guard.test.ts
//      - Uses a single TEO_PROJECT_ROOT = "/tmp/teo-test-project" (does not
//        need to exist on disk today — realpath --canonicalize-missing works
//        against a nonexistent path). Once the TEO-context check lands, this
//        stops being true: the guard will need to `[[ -f
//        "$PROJECT_ROOT/.teo-for-claude-version" ]]`, which requires the
//        directory (and marker file) to actually exist on disk.
//      - ACTION FOR DEV: before any test in this file runs, create
//        "/tmp/teo-test-project/.teo-for-claude-version" with non-empty
//        content (e.g. a `beforeAll`/module-level `fs.mkdirSync(...,
//        {recursive:true}); fs.writeFileSync(...)`), OR add an explicit
//        `beforeAll` block. Every existing `toBe(2)` (blocked) assertion in
//        that file will otherwise silently flip to `0` (allowed) once the
//        scoping check ships, and the test file would need corresponding
//        updates — coordinate this in the same PR.
//
//   2. tests/hooks/pre-edit-write-guard-sync.test.ts
//      - Group A / Group E parse PROTECTED_PREFIXES statically from the
//        canonical script source (no script execution) — UNAFFECTED.
//      - Group B / Group C / Group D run under LOCAL_ONLY_TESTS=1 and only
//        read files (fs.readFileSync) for byte-identity / prefix-parsing —
//        they never execute the script, so they are UNAFFECTED by this fix.
//      - No action needed in this file for DRIFT-1, but flagging here so
//        dev/staff don't have to re-derive that conclusion.
//
//   3. This repo's own root:
//      - `.teo-for-claude-version` does NOT currently exist at repo root
//        (verified). If dev ships the TEO-context check WITHOUT also adding
//        this marker file, the guard becomes a permanent no-op in its own
//        repo — a regression, not a fix. Creating the marker at repo root
//        (non-empty content, e.g. a version string) is IN SCOPE for this
//        workstream. Test 5 below (golden path) asserts this.
//
// HOW THE SCRIPT IS INVOKED
//   Same convention as pre-edit-write-guard.test.ts: pipe a JSON payload
//   into the script via stdin, with TEO_PROJECT_ROOT pointed at a scratch
//   fixture directory. Exit code 0 = allowed, 2 = blocked.
//
// TEST ORDERING: misuse → boundary → golden path (ADR-064 critical-path policy)
// =============================================================================

const SCRIPT = path.join(__dirname, "../../src/plugin/hooks/pre-edit-write-guard.sh");
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const MARKER_NAME = ".teo-for-claude-version";

/**
 * Build the stdin JSON payload for an Edit tool invocation.
 */
function makeEditPayload(filePath: string): string {
  return JSON.stringify({
    tool_name: "Edit",
    tool_input: { file_path: filePath, old_string: "x", new_string: "y" },
  });
}

/**
 * Build the stdin JSON payload for a Write tool invocation.
 */
function makeWritePayload(filePath: string): string {
  return JSON.stringify({
    tool_name: "Write",
    tool_input: { file_path: filePath, content: "x" },
  });
}

/**
 * Run the hook script with the given payload on stdin, against a specific
 * TEO_PROJECT_ROOT. Returns the exit code (0 = allow, 2 = block).
 * Never throws — we capture the exit code explicitly.
 */
function runHook(payload: string, projectRoot: string): number {
  const escapedPayload = payload.replace(/'/g, "'\\''");
  const escapedRoot = projectRoot.replace(/'/g, "'\\''");
  try {
    execSync(`echo '${escapedPayload}' | TEO_PROJECT_ROOT='${escapedRoot}' bash "${SCRIPT}"`, {
      stdio: ["pipe", "pipe", "pipe"],
    });
    return 0;
  } catch (err: unknown) {
    const e = err as { status?: number };
    return e.status ?? 1;
  }
}

/**
 * Run the hook script with NO TEO_PROJECT_ROOT override, so it falls through
 * to `git rev-parse --show-toplevel` (real repo root) — used only by the
 * golden-path test against the real repo.
 */
function runHookRealRepoRoot(payload: string): number {
  const escapedPayload = payload.replace(/'/g, "'\\''");
  try {
    execSync(`echo '${escapedPayload}' | bash "${SCRIPT}"`, {
      stdio: ["pipe", "pipe", "pipe"],
      cwd: REPO_ROOT,
    });
    return 0;
  } catch (err: unknown) {
    const e = err as { status?: number };
    return e.status ?? 1;
  }
}

// Per-test scratch fixture directory. Created fresh in beforeEach, torn down
// in afterEach, so no test can leak marker-file state into another.
let fixtureRoot: string;

beforeEach(() => {
  fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), "teo-scope-guard-"));
});

afterEach(() => {
  fs.rmSync(fixtureRoot, { recursive: true, force: true });
});

// =============================================================================
// MISUSE — cases that must preserve/enforce blocking behavior
// =============================================================================

describe("pre-edit-write-guard.sh — misuse: marker present, protected path, no bypass (regression)", () => {
  it("blocks: src/core/sign.ts when .teo-for-claude-version exists in fixture root [existing behavior preserved]", () => {
    // Baseline regression guard: adding the TEO-context check must NOT change
    // behavior for a project that IS TEO-enabled. This is the case the
    // existing two test files implicitly relied on before this fix (they
    // just never had a marker file to prove it was intentional).
    fs.writeFileSync(path.join(fixtureRoot, MARKER_NAME), "1.0.0\n");
    expect(runHook(makeEditPayload("src/core/sign.ts"), fixtureRoot)).toBe(2);
  });

  it("blocks: Write package.json when .teo-for-claude-version exists in fixture root [existing behavior preserved]", () => {
    fs.writeFileSync(path.join(fixtureRoot, MARKER_NAME), "1.0.0\n");
    expect(runHook(makeWritePayload("package.json"), fixtureRoot)).toBe(2);
  });
});

describe("pre-edit-write-guard.sh — misuse: marker file present but empty (0 bytes)", () => {
  it("blocks: src/core/sign.ts when .teo-for-claude-version exists but is EMPTY", () => {
    // DECISION: presence, not content, is what gates the check. The marker's
    // job is to signal "this repo opted into TEO" — the version string
    // inside is informational, not a validity condition for the guard.
    // Requiring non-empty content would create a second silent fail-open
    // vector (an empty/corrupted marker write would neuter protection),
    // which is the same class of bug this fix is closing. An empty file
    // still satisfies a plain `[[ -f ... ]]` existence check, so the guard
    // must still fire.
    fs.writeFileSync(path.join(fixtureRoot, MARKER_NAME), "");
    expect(fs.statSync(path.join(fixtureRoot, MARKER_NAME)).size).toBe(0);
    expect(runHook(makeEditPayload("src/core/sign.ts"), fixtureRoot)).toBe(2);
  });
});

// =============================================================================
// BOUNDARY — no-marker no-op behavior, TEO_PROJECT_ROOT resolution, and edge
// shapes of the marker file itself
// =============================================================================

describe("pre-edit-write-guard.sh — boundary: no marker file means fail-open no-op", () => {
  it("allows: src/core/sign.ts when .teo-for-claude-version does NOT exist in fixture root, even with no bypass [THE FIX]", () => {
    // THE KEY FIX TEST.
    // After fix: PROJECT_ROOT has no marker -> guard fails open -> exit 0.
    expect(fs.existsSync(path.join(fixtureRoot, MARKER_NAME))).toBe(false);
    expect(runHook(makeEditPayload("src/core/sign.ts"), fixtureRoot)).toBe(0);
  });

  it("allows: Write package.json when .teo-for-claude-version does NOT exist in fixture root [THE FIX]", () => {
    expect(runHook(makeWritePayload("package.json"), fixtureRoot)).toBe(0);
  });

  it("allows: Write tsconfig.json when .teo-for-claude-version does NOT exist in fixture root [THE FIX]", () => {
    expect(runHook(makeWritePayload("tsconfig.json"), fixtureRoot)).toBe(0);
  });
});

describe("pre-edit-write-guard.sh — boundary: marker check resolves via TEO_PROJECT_ROOT override, not real repo root", () => {
  it("allows a protected path in a fixture root with no marker, even though the REAL repo root (cwd) DOES have TEO context expectations", () => {
    // Critical: existing tests already depend on TEO_PROJECT_ROOT overriding
    // git-derived root for path normalization. The new marker check MUST
    // read the same resolved PROJECT_ROOT variable (per the task spec: "the
    // script already computes PROJECT_ROOT ... reuse that same resolved
    // variable, don't re-derive it") rather than re-deriving root via `git
    // rev-parse` internally, which would silently ignore the override and
    // check the wrong directory (the real repo, which — post-fix — DOES
    // have a marker per test 5, causing a false negative here).
    expect(runHook(makeEditPayload("src/core/sign.ts"), fixtureRoot)).toBe(0);
  });

  it("blocks a protected path once a marker is added to the SAME overridden fixture root (proves the check reads TEO_PROJECT_ROOT, not real root)", () => {
    fs.writeFileSync(path.join(fixtureRoot, MARKER_NAME), "1.0.0\n");
    expect(runHook(makeEditPayload("src/core/sign.ts"), fixtureRoot)).toBe(2);
  });
});

describe("pre-edit-write-guard.sh — boundary: marker path is a directory, not a file", () => {
  it("does NOT treat a directory named .teo-for-claude-version as a valid marker (fails open / no-op)", () => {
    // Guards against a plain `[[ -e ... ]]` (exists, any type) check being
    // used instead of `[[ -f ... ]]` (regular file). A directory accidentally
    // named .teo-for-claude-version (e.g. from a bad merge or manual mkdir
    // typo) should NOT be treated as valid TEO-context evidence — recommend
    // dev use `[[ -f ... ]]` specifically. Guard should behave exactly as
    // the no-marker case: fail open, exit 0.
    fs.mkdirSync(path.join(fixtureRoot, MARKER_NAME));
    expect(runHook(makeEditPayload("src/core/sign.ts"), fixtureRoot)).toBe(0);
  });
});

describe("pre-edit-write-guard.sh — boundary: marker path is a symlink to a real file", () => {
  it("treats a symlink to a real marker file as valid TEO-context evidence (guard fires)", () => {
    // `[[ -f ... ]]` in bash follows symlinks by default (unlike `[[ -L ... ]]`),
    // so a symlinked marker should behave identically to a real file. This
    // documents/locks that expectation rather than leaving it as an
    // unverified assumption.
    const realMarker = path.join(fixtureRoot, "real-marker-target");
    fs.writeFileSync(realMarker, "1.0.0\n");
    fs.symlinkSync(realMarker, path.join(fixtureRoot, MARKER_NAME));
    expect(runHook(makeEditPayload("src/core/sign.ts"), fixtureRoot)).toBe(2);
  });

  it("does NOT treat a dangling symlink (target missing) as valid TEO-context evidence (fails open)", () => {
    // A symlink whose target does not exist should behave like "no marker"
    // for a `[[ -f ... ]]` check (bash `-f` is false for a dangling symlink).
    const danglingTarget = path.join(fixtureRoot, "does-not-exist-target");
    fs.symlinkSync(danglingTarget, path.join(fixtureRoot, MARKER_NAME));
    expect(runHook(makeEditPayload("src/core/sign.ts"), fixtureRoot)).toBe(0);
  });
});

// =============================================================================
// GOLDEN PATH — real repo root, after dev adds the marker, regression guard
// against "fix made the guard permanently inert in its own repo"
// =============================================================================

describe("pre-edit-write-guard.sh — golden path: this repo has TEO context and the guard still fires for real", () => {
  it("repo root contains .teo-for-claude-version with non-empty content", () => {
    // This is the regression guard called out in the task: the fix is only
    // correct if it is paired with creating the marker file at THIS repo's
    // root in the same workstream. Without it, this test — and the one
    // below — both fail, and the guard becomes a permanent no-op here.
    const markerPath = path.join(REPO_ROOT, MARKER_NAME);
    expect(fs.existsSync(markerPath)).toBe(true);
    const content = fs.readFileSync(markerPath, "utf8");
    expect(content.trim().length).toBeGreaterThan(0);
  });

  it("blocks a real protected path (src/core/sign.ts) when invoked from the real repo root with no TEO_PROJECT_ROOT override [PASSES pre-fix for the wrong reason — see note]", () => {
    // NOTE: this assertion alone actually PASSES on today's unfixed script,
    // because the guard currently blocks src/ unconditionally (no
    // TEO-context check exists yet, so it "blocks everywhere" including
    // here). It is not a red-today test on its own — it is the true
    // end-to-end regression guard that only becomes meaningful once the
    // TEO-context check ships AND the marker exists at repo root. The sibling
    // test above (marker existence) is what's red today and gates this
    // workstream; run together, this test protects against the fix landing
    // without the marker (which would flip this from "blocks — right
    // reason" to "blocks — no-op check, still 2 by coincidence... but the
    // no-marker boundary tests above would then also start failing, which is
    // the actual signal). Kept as an explicit end-to-end check for
    // completeness and because it exercises the un-overridden
    // `git rev-parse --show-toplevel` path, which no other test in this
    // suite covers.
    expect(runHookRealRepoRoot(makeEditPayload("src/core/sign.ts"))).toBe(2);
  });
});
