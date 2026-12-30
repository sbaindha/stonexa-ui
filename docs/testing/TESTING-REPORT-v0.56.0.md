# Testing Report — v0.56.0

- Added deterministic calculation helpers for GST, royalty and transport formulas.
- Added unit test cases for all three formulas and invalid negative/rate inputs.
- Source archive integrity is checked after packaging.
- Full npm/Vitest, TypeScript project build, lint and browser E2E are not run because node_modules are not present in the supplied source environment.
