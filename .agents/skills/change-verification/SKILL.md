---
name: change-verification
description: "Independently verify a website change with repository checks and focused coverage for compatibility, failures, concurrency, and business invariants."
---

# Change verification

1. Read the exact revision, acceptance criteria, architecture decisions, and prior fixes. Check whether a regression test would actually fail with the faulty behavior.
2. Run the applicable lint, type, unit, integration, and build commands using isolated development configuration. Exercise the real entry points of high-impact changes with synthetic data and payment sandbox fixtures where available.
3. For data changes, check migration from the previous schema on representative data and compatibility during rollout when versions overlap. For payments, use the payment-correctness scenarios that apply. For access control, check unauthorized users and attempts to access another user's records through the affected endpoints using test fixtures.
4. Inspect partial failures, concurrency, retries, and error handling for paths that can leave inconsistent state. Verify observable outcomes in persisted state and in the customer's response, not only the returned status code.
5. Report blockers first, each with file and line, impact, and the expectation that failed. Report command outcomes and unverified cases. Recommend holding merge for uncovered or failing critical scenarios and distinguish that judgment from actual branch-protection enforcement.
