---
name: database-change-review
description: "Review schema and data integrity, indexing, SQL query performance, database transactions, deployments, and data cleanup proposals."
---

# Database change review

1. Map tables or collections, references, write paths, and access patterns. Check for ambiguous ownership, duplicates, orphans, nullability, drift, and inappropriate types. Use aggregate or redacted diagnostics when evidence outside code is needed.
2. Specify keys, references, uniqueness, and checks that enforce actual business rules. Confirm their scope and the database engine's null and concurrency semantics. For competing writes, identify where isolation, locking, conditional updates, or atomic operations enforce the invariant.
3. Tie every proposed index to a query and inspect an execution plan on representative test data when available. Account for write cost, table size, locks, and engine-specific online migration behavior.
4. For existing data, audit violations before enforcing constraints. For incompatible schema changes, plan expansion, resumable backfill with progress, validation, cutover, and later removal after older app versions are retired. Use the existing migration tooling.
5. For cleanup, define the authoritative record and an auditable repair rule before modifying anything. Validate counts and invariants before and after a dry run on test data. Specify a tested restore or forward-recovery path before destructive work.
6. Review database privilege boundaries, including normal application access, migrations, and backups. Record what needs verification in the target environment. Deliver affected queries, migration order, lock and recovery considerations, and validation commands.
