# Testing Report — v0.58.0

## Added automated test cases
1. Freight included in purchase bill: supplier payable includes freight; transporter payable is zero.
2. Separate transporter bill: supplier payable excludes freight; transporter payable includes it.
3. Total payable and outstanding remain identical between the two modes when the underlying purchase and freight amounts are identical.
4. Negative and non-finite amounts are rejected.

## Execution status
- ZIP integrity: to be verified after packaging.
- Vitest: not executed; local `node_modules` does not contain the Vitest executable.
- TypeScript typecheck: attempted but blocked by incomplete/missing installed type definitions (`react`, `react-dom`, Babel and other ambient types).
- Production build: not executed because the local dependency installation is incomplete.
- Browser end-to-end: not executed.

Do not interpret the added test source as a passing test run. Run `npm ci`, `npm test`, `npm run typecheck`, and `npm run build` in an environment with package registry access before deployment.
