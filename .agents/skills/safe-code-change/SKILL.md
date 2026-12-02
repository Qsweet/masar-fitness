---
name: safe-code-change
description: "Implement, refactor, or fix website code while preserving existing contracts and verifying behavior through the normal entry points."
---

# Safe code change

1. Inspect the current behavior, repository conventions, and available test commands. Record the relevant baseline or any pre-existing failure you encounter.
2. Implement the smallest change that satisfies the agreed behavior. Preserve compatibility with current callers and older data. Keep shared rules in their existing authoritative module when practical.
3. Cover the failure or behavior with a regression test when the existing suite misses it. Exercise real entry points, including provider or database boundaries using test services where useful.
4. Run the applicable formatting checks, linter, type checks, tests, and build with the repository's configured tools. Record which checks are available, their commands, and outcomes.
5. Review your final diff for unrelated edits, accidental data exposure, and behavior changes. Hand off the exact revision, affected behavior, risks, and test evidence to the independent reviewer.
