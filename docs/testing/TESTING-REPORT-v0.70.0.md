# Testing and Verification Report — v0.70.0 baseline

**Baseline commit:** `aa07fc7789408f83efb40f2d7d43cf2cebf7b7b9`  
**Scope:** PR #49 duplicate journal reversal protection and post-merge workflow evidence.

## PR #49 automated checks
- CI workflow run `53072105149`: completed successfully.
- Source ZIP workflow run `53072105107`: completed successfully.
- PR deployment workflow run `53072105129`: completed successfully.

## Main post-merge checks
- Main CI workflow run `53074677096`: completed successfully.
- Main GitHub Pages deployment run `53074677088`: completed successfully.

## Change covered
- Rejects a second reversal of the same original journal entry even when the second reversal uses a different voucher reference.
- Applies duplicate-reversal protection to single journal posting and atomic batch posting paths.
- Regression tests cover duplicate reversal rejection and ensure a rejected batch does not partially commit.

## Scope limitations
- These workflow results do not prove every manual user journey or visual layout.
- No real-browser print/PDF visual verification is claimed here.
- No physical Android/mobile device test is claimed here.
- The full application test suite's coverage is distinct from the specific PR regression tests above; consult the CI job logs for exact executed commands and results.
