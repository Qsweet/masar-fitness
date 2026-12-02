---
name: application-security-review
description: "Defensively review access control, sensitive data, credentials, database access, provider verification, and logging against applicable OWASP ASVS controls."
---

# Application security review

1. Identify trust boundaries and sensitive operations. Review authentication and server-side authorization for reads and writes, order ownership, tenant isolation where applicable, and restricted actions such as refunds. Verify the normal and unauthorized paths.
2. Inspect input validation, parameterized data access, credential handling, environment separation, and least-privilege identities for the application, migration jobs, and webhooks.
3. Review where sensitive fields could appear, including logs, errors, exports, and backups. Keep card data and payment secrets out of application storage and logs when the integration uses hosted payment entry. Confirm the actual data flow before describing PCI DSS scope.
4. Use the applicable requirements in [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard). Consider Level 2 as an initial target for sensitive web applications and choose the level with the team based on risk. Confirm the applicable PCI validation approach with the acquirer or relevant payment brand when card payments are in scope. [PCI SSC guidance](https://blog.pcisecuritystandards.org/faq-clarifies-new-saq-a-eligibility-criteria-for-e-commerce-merchants)
5. Report each finding with the affected path, impact, evidence, remediation, and a defensive check that would confirm the fix. Record what was unverified.
