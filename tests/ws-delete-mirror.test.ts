// =============================================================================
// ws-delete-mirror.test.ts — QA spec for ws-delete-mirror workstream
//
// WORKSTREAM SUMMARY:
//   Delete the hand-maintained .claude/agents/, .claude/skills/, .claude/shared/
//   mirror directories (gitignored, never in CI). Update hooks and tests that
//   referenced the mirror paths. Add local-dev-install tooling so devs can
//   reinstall the plugin from source instead of maintaining the mirror manually.
//
// WHAT THESE TESTS VERIFY:
//   T-01 (misuse):    capo-activation.sh must NOT reference .claude/agents/capo.md
//   T-02 (misuse):    pre-edit-write-guard.sh must NOT list ".claude/agents" in PROTECTED_PREFIXES
//   T-03 (boundary):  capo-activation.sh DOES reference agents/capo.md (canonical path)
//   T-04 (boundary):  tests/ws-00-pre-relay-kill.test.ts no longer exists on disk
//   T-05 (golden):    package.json has a dev:install script
//   T-06 (golden):    scripts/local-dev-install.sh exists and contains "claude plugin"
//   T-07 (golden):    .gitignore still contains the .claude entry (regression guard)
//
// IMPLEMENTATION STATUS (ws-delete-mirror complete):
//   T-01: PASSES — hooks/capo-activation.sh updated to reference "agents/capo.md"
//   T-02: PASSES — ".claude/agents" removed from PROTECTED_PREFIXES in pre-edit-write-guard.sh
//   T-03: PASSES — hook contains "agents/capo.md" (canonical plugin source path, no .claude/ prefix)
//   T-04: PASSES — tests/ws-00-pre-relay-kill.test.ts deleted entirely by DRIFT-4
//     (see docs/drift-analysis-and-plan-2026-07.md); this superseded the original T-04 intent
//     (checking the file's content no longer contained a stale "T-02 mirror-parity" block) —
//     with the whole file gone, the check is now "the file must not exist."
//   T-05: PASSES — package.json scripts["dev:install"] added
//   T-06: PASSES — scripts/local-dev-install.sh created with "claude plugin" commands
//   T-07: PASSES — .gitignore has `.claude/agents/` + `.claude/skills/` (blanket replaced by ws-clean-claude-mirrors)
//
// Test order: misuse-first → boundary → golden-path  (QA ADR-064 policy)
// All tests wrapped in describe.skip — standard QA pre-impl pattern for this repo.
// Remove skip when dev signals implementation complete.
// =============================================================================

import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

// ---------------------------------------------------------------------------
// Path resolution — always from repo root; never hardcoded /tmp or /Users
// This file lives at tests/ws-delete-mirror.test.ts.
// ---------------------------------------------------------------------------
const REPO_ROOT = path.resolve(__dirname, "..");

const CAPO_ACTIVATION_PATH = path.join(REPO_ROOT, "src", "plugin", "hooks", "capo-activation.sh");
const PRE_EDIT_GUARD_PATH = path.join(
  REPO_ROOT,
  "src",
  "plugin",
  "hooks",
  "pre-edit-write-guard.sh"
);
const RELAY_KILL_TEST_PATH = path.join(REPO_ROOT, "tests", "ws-00-pre-relay-kill.test.ts");
const PACKAGE_JSON_PATH = path.join(REPO_ROOT, "package.json");
const LOCAL_DEV_INSTALL_PATH = path.join(REPO_ROOT, "scripts", "local-dev-install.sh");
const GITIGNORE_PATH = path.join(REPO_ROOT, ".gitignore");

// =============================================================================
// T-01 — MISUSE / NEGATIVE-PATH
// capo-activation.sh must NOT reference the deleted mirror path.
//
// The mirror .claude/agents/capo.md is being deleted. If the hook continues to
// instruct the session to read from the mirror path, the SessionStart hook will
// point at a non-existent file, silently degrading Capo's persona load on every
// session start. This is the highest-priority fix in the workstream.
// =============================================================================
describe("ws-delete-mirror", () => {
  describe("T-01 misuse — capo-activation.sh must NOT reference .claude/agents/capo.md", () => {
    it("T-01: hooks/capo-activation.sh does NOT contain the string '.claude/agents/capo.md'", () => {
      // PASSES: line 4 of capo-activation.sh now references "agents/capo.md" (canonical
      //   plugin source path). Updated by ws-delete-mirror — mirror path removed.
      const content = fs.readFileSync(CAPO_ACTIVATION_PATH, "utf8");
      expect(content).not.toContain(".claude/agents/capo.md");
    });
  });

  // =============================================================================
  // T-02 — MISUSE / NEGATIVE-PATH
  // pre-edit-write-guard.sh must NOT list ".claude/agents" in PROTECTED_PREFIXES.
  //
  // After mirror deletion, .claude/agents/ no longer exists on disk. Keeping it in
  // PROTECTED_PREFIXES is misleading: the guard would block writes to a path that
  // can never be written to (the dir is gone), and it implies the mirror is still
  // a maintained artifact. The entry must be removed.
  // =============================================================================
  describe('T-02 misuse — pre-edit-write-guard.sh must NOT list ".claude/agents" in PROTECTED_PREFIXES', () => {
    it('T-02: hooks/pre-edit-write-guard.sh PROTECTED_PREFIXES does NOT contain ".claude/agents"', () => {
      // PASSES: ".claude/agents" removed from PROTECTED_PREFIXES in pre-edit-write-guard.sh
      //   by ws-delete-mirror — the mirror directory no longer exists on disk.
      //   Note: ".claude/scripts", ".claude/hooks", ".claude/shared", and ".claude/settings.json"
      //   may legitimately remain — only ".claude/agents" is being removed because the mirror
      //   directory is deleted. The assertion is scoped to the exact string '".claude/agents"'
      //   (with surrounding quotes as it appears in the bash array literal) to avoid false
      //   positives on ".claude/agents/" or the hook comment prose.
      const content = fs.readFileSync(PRE_EDIT_GUARD_PATH, "utf8");
      // Match the bash array element form — either quoted standalone or with trailing whitespace
      // The exact line is:  `  ".claude/agents"`
      // We check for the string with surrounding quotes to avoid matching the script's own
      // comment lines that mention the protected paths in prose.
      expect(content).not.toMatch(/^\s*"\.claude\/agents"\s*$/m);
    });
  });

  // =============================================================================
  // T-03 — BOUNDARY (UPDATED — WS-STARTUP-CLEANUP)
  // capo-activation.sh must NOT reference agents/capo.md or .claude/agents/capo.md.
  //
  // Previous state (ws-delete-mirror): hook read agents/capo.md to load Capo's persona.
  // Current state (WS-STARTUP-CLEANUP): the plugin system loads agents automatically.
  // The hook no longer needs to manually read any agent file. This test now verifies
  // that both the mirror path AND the canonical read instruction are gone.
  // =============================================================================
  describe("T-03 boundary — capo-activation.sh must NOT reference agents/capo.md (plugin loads agents now)", () => {
    it("T-03: hooks/capo-activation.sh does NOT contain 'agents/capo.md' (canonical or mirror)", () => {
      // UPDATED: ws-delete-mirror tested that agents/capo.md was present (canonical path).
      // WS-STARTUP-CLEANUP updates the hook to emit only a version banner; the plugin
      // system now loads agents automatically — no manual read is needed.
      const content = fs.readFileSync(CAPO_ACTIVATION_PATH, "utf8");
      expect(content).not.toContain("agents/capo.md");
      expect(content).not.toContain(".claude/agents/capo.md");
    });
  });

  // =============================================================================
  // T-04 — BOUNDARY (UPDATED — DRIFT-4)
  // tests/ws-00-pre-relay-kill.test.ts must no longer exist on disk.
  //
  // Original ws-delete-mirror intent: the T-02 mirror-parity describe block inside
  // ws-00-pre-relay-kill.test.ts tested that .claude/agents/capo.md matched
  // agents/capo.md when the mirror was present. After mirror deletion, that block
  // was removed (content-level fix) rather than the whole file.
  //
  // DRIFT-4 (docs/drift-analysis-and-plan-2026-07.md) subsequently deletes the
  // entire ws-00-pre-relay-kill.test.ts file: it characterized the OLD named
  // relay/GATEWAY_SPAWN_REQUEST machinery, which has since been fully removed from
  // the codebase. A content-level assertion against a file that no longer exists
  // would throw ENOENT rather than fail cleanly, so the check is now existential:
  // the file must be absent. This also acts as a regression guard against
  // accidentally re-adding the file with stale relay-model content.
  // =============================================================================
  describe("T-04 boundary — tests/ws-00-pre-relay-kill.test.ts must not exist (deleted by DRIFT-4)", () => {
    it("T-04: tests/ws-00-pre-relay-kill.test.ts does NOT exist on disk", () => {
      // PASSES: ws-00-pre-relay-kill.test.ts was deleted entirely by DRIFT-4 — it
      //   characterized the old named relay/GATEWAY_SPAWN_REQUEST machinery, which
      //   has been fully removed from the codebase. See docs/drift-analysis-and-plan-2026-07.md.
      const exists = fs.existsSync(RELAY_KILL_TEST_PATH);
      expect(
        exists,
        `tests/ws-00-pre-relay-kill.test.ts must not exist at ${RELAY_KILL_TEST_PATH} — ` +
          "it was deleted by DRIFT-4 as obsolete relay-architecture characterization tests."
      ).toBe(false);
    });
  });

  // =============================================================================
  // T-05 — GOLDEN-PATH
  // package.json must have a dev:install script for local plugin reinstall.
  //
  // With the mirror gone, devs who want to test Capo persona changes locally need
  // a way to reinstall the plugin from source. The dev:install npm script provides
  // a one-command workflow that replaces the manual mirror-sync step.
  // =============================================================================
  describe("T-05 golden-path — package.json has a dev:install script", () => {
    it('T-05a: package.json scripts["dev:install"] exists', () => {
      // PASSES: package.json now has "dev:install" in scripts, added by ws-delete-mirror.
      const raw = fs.readFileSync(PACKAGE_JSON_PATH, "utf8");
      const pkg = JSON.parse(raw) as { scripts?: Record<string, string> };
      expect(pkg.scripts, "package.json must have a scripts object").toBeDefined();
      expect(
        pkg.scripts!["dev:install"],
        'package.json must have a "dev:install" key in scripts'
      ).toBeDefined();
    });

    it('T-05b: package.json scripts["dev:install"] is non-empty', () => {
      // PASSES: dev:install is "bash scripts/local-dev-install.sh" — non-empty string.
      const raw = fs.readFileSync(PACKAGE_JSON_PATH, "utf8");
      const pkg = JSON.parse(raw) as { scripts?: Record<string, string> };
      const devInstall = pkg.scripts?.["dev:install"];
      expect(
        typeof devInstall === "string" && devInstall.trim().length > 0,
        'package.json scripts["dev:install"] must be a non-empty string'
      ).toBe(true);
    });
  });

  // =============================================================================
  // T-06 — GOLDEN-PATH
  // scripts/local-dev-install.sh must exist and contain a real plugin install command.
  //
  // The dev:install npm script (T-05) should delegate to this shell script so devs
  // can also run it directly. The presence of "claude plugin" in the script body
  // confirms it is a real install script and not a placeholder or empty file.
  // =============================================================================
  describe("T-06 golden-path — scripts/local-dev-install.sh exists and is a real install script", () => {
    it("T-06a: scripts/local-dev-install.sh exists on disk", () => {
      // PASSES: scripts/local-dev-install.sh created by ws-delete-mirror.
      const exists = fs.existsSync(LOCAL_DEV_INSTALL_PATH);
      expect(exists, `scripts/local-dev-install.sh must exist at ${LOCAL_DEV_INSTALL_PATH}`).toBe(
        true
      );
    });

    it("T-06b: scripts/local-dev-install.sh contains 'claude plugin'", () => {
      // PASSES: scripts/local-dev-install.sh contains "claude plugin marketplace add" and
      //   "claude plugin install" invocations — a real install script, not a placeholder.
      if (!fs.existsSync(LOCAL_DEV_INSTALL_PATH)) {
        throw new Error(
          `scripts/local-dev-install.sh does not exist at ${LOCAL_DEV_INSTALL_PATH}. ` +
            "Create the file as part of ws-delete-mirror before this test can pass."
        );
      }
      const content = fs.readFileSync(LOCAL_DEV_INSTALL_PATH, "utf8");
      expect(
        content,
        'scripts/local-dev-install.sh must contain "claude plugin" — confirms it is a real install script'
      ).toContain("claude plugin");
    });
  });

  // =============================================================================
  // T-07 — GOLDEN-PATH (regression guard)
  // .gitignore must still protect .claude/ plugin cache dirs after this workstream.
  //
  // ws-clean-claude-mirrors (a later workstream) replaced the blanket `.claude` rule
  // with precise scoped entries `.claude/agents/` and `.claude/skills/`. The intent
  // of the original T-07 guard (don't accidentally make .claude/ trackable) is
  // preserved by those explicit cache-dir entries. This test now asserts the precise
  // entries are present rather than the blanket — matching the post-ws-clean state.
  // =============================================================================
  describe("T-07 golden-path — .gitignore still ignores .claude plugin cache dirs (regression guard)", () => {
    it("T-07: .gitignore contains '.claude/agents/' and '.claude/skills/' as precise cache-dir entries", () => {
      // UPDATED (ws-clean-claude-mirrors): the blanket `.claude` rule was replaced with
      //   precise `.claude/agents/` and `.claude/skills/` entries. The guard intent is
      //   preserved — plugin cache dirs are still ignored — but now via scoped rules.
      const content = fs.readFileSync(GITIGNORE_PATH, "utf8");
      expect(content).toContain(".claude/agents/");
      expect(content).toContain(".claude/skills/");
    });
  });
});
