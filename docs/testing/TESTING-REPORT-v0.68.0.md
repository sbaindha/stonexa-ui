# Testing report – v0.68.0

- Added `advanceAdjustments.test.ts` covering advance received/adjusted/available balances, capacity limits, non-advance payments and invalid adjustment amounts.
- Full TypeScript build and Vitest suite were not run: `npm ci` exceeded the available execution time twice.
- Manual browser verification is still required for recording a pre-bill advance, saving the first supplier bill, applying a partial adjustment, and verifying the adjustment history.
