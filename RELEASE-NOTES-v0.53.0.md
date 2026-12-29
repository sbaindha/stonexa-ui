# Stonexa v0.53.0

## Focus
Block Purchase data integrity and workflow validation.

## Changes
- Strict real-calendar date validation for purchase, bill and payment entries.
- Duplicate temporary block ID checks on draft save and inward.
- Case-insensitive permanent block ID uniqueness checks across purchases.
- Case-insensitive supplier invoice uniqueness checks.
- Safer browser-local data hydration for nested bills and payments, duplicate purchase IDs and duplicate block IDs.
- New reusable integrity helper and Vitest tests.

## Scope
Frontend only. No backend, PostgreSQL, accounting ledger posting or multi-user locking was introduced.
