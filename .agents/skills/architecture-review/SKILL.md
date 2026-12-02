---
name: architecture-review
description: "Map an existing website before refactoring or changing cross-module contracts, ownership of state, or environment-sensitive behavior."
---

# Architecture review

1. Locate the request entry points, domain logic, persistence adapters, background jobs, provider integration, and tests relevant to the request. Trace actual callers and write paths.
2. Identify the canonical owner of each rule or state. Record public interfaces and existing behaviors, including error handling, authorization, and old-client or old-schema compatibility.
3. Compare feasible changes against current conventions, release risk, maintainability, and testability. Add an abstraction only when it solves a concrete issue.
4. For orders and funds, state the invariants and relevant database or provider boundaries. Identify decisions such as when an order becomes fulfillable or when a refund is allowed. Escalate missing business rules before implementing them.
5. Deliver a small ordered change plan, evidence by file or symbol, acceptance criteria, and deployment dependencies. Distinguish confirmed observations from assumptions.
