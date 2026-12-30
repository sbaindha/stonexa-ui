# UI/UX Audit — v0.48.9

- Draft deletion is no longer offered for inwarded purchases.
- Invalid persisted purchase structures are filtered during load to reduce runtime rendering failures from malformed browser data.
- Duplicate permanent block identifiers stop inward completion with a visible notice.
- CSV download URL cleanup is deferred briefly after triggering the browser download.

## Remaining UX / product work
- Add an explicit read-only inward detail view and amendment/reversal workflow rather than editing finalized records.
- Add a visible audit trail for every bill/payment change and deletion.
- Add clear partial/fully-paid states and payment reversal handling.
- Add server-backed permissions and transactional sequence allocation before multi-user rollout.
