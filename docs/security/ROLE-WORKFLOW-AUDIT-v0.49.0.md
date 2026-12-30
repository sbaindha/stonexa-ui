# Stonexa v0.49.0 – Block Purchase Role Workflow Audit

## Change
- Purchase Inward approval now uses the dedicated `purchase:approve` permission rather than `purchase:add`.
- `completeInward` also checks the permission internally before issuing permanent Block IDs, so the action is protected even if the handler is invoked outside the visible button state.
- Owner and supervisor roles are eligible under the current `canDo` policy; worker roles are not.

## Scope
This is a frontend role-gating correction only. It does not provide server-side authorization, transactional ID allocation, multi-user locking, or persistent warehouse stock posting. Browser-local storage remains the data store.

## Validation
- Source-level permission check and button gate inspected.
- Full TypeScript build, lint, unit tests, browser testing and multi-role E2E testing were not completed because dependency installation timed out in this environment.
