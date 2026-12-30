# Stonexa v0.47.1 – Runtime crash fix

## Fixed
- Fixed a temporal-dead-zone initialization bug in `src/components/Masters.tsx`.
- The pagination-clamping `useEffect` referenced `visible.length` before the `visible` variable was initialized. The effect is now declared after the `visible` memo, preserving the hook's unconditional execution.

## Validation
- ZIP integrity checked with `unzip -t`.
- Source-level ordering verified.
- Browser runtime and full production build have not been executed in this environment; verify the Masters page in the browser after replacing the project files and restarting Vite.
