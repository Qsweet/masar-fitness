---
trigger: always_on
description: "Engineering and verification rules for a website that handles orders, payments, and customer data."
---

# Engineering rules for this website

- Learn the actual stack, database engine, payment provider, module boundaries, and project checks from the repository. Ground claims in files, test outputs, or verified documentation.
- Scope changes to the request and keep existing application contracts, data, and failure behavior compatible unless an approved change requires otherwise.
- Treat money movement, order state, access control, and schema changes as high-impact. Identify the applicable invariants before editing. Have the appropriate domain specialists and an independent reviewer evaluate the final diff.
- For audits, inspect the codebase without editing files. Use synthetic data, isolated databases, and the payment provider's test mode for verification. Keep secrets, card details, and customer records out of prompts, reports, logs, fixtures, and commits.
- Keep actual production changes, payment operations, and destructive data actions outside routine coding tasks. Surface the evidence, recovery plan, and unresolved issues to the person responsible for release.
- Use repository-defined checks. Report blockers, exact commands and outcomes, and anything that could not be verified. Propose required CI checks for critical flows if the repository lacks them.
