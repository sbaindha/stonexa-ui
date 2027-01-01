# Production Cost Voucher Reconciliation

## Accounting treatment
Production completion credits **Production Cost Clearing** for processing-cost absorption. Reconciliation reclassifies an already-posted source expense by debiting Production Cost Clearing and crediting the exact expense account originally debited. The original voucher is not edited and no second expense is posted.

## Workflow
1. Approve production completion so the job has a Production Cost Clearing credit.
2. Open Finance → Production Cost Reconciliation.
3. Select the approved production job, posted accounting voucher, the expense account debited by that voucher, and the amount attributable to the job.
4. Post the reconciliation. The journal register records the clearing debit and expense-account credit.
5. Repeat with partial amounts until the job's clearing credit is exhausted.

## Guardrails
- Only approved production completion jobs and posted accounting journal entries from the accounting module are accepted.
- Allocation must reference a positive debit balance on the exact source voucher/account.
- Partial allocations are supported. Voucher/account allocations are tracked across jobs to prevent reuse beyond the source debit.
- Changing the production job, source voucher, or expense account clears downstream selections and the entered amount so a stale amount cannot be posted against a different allocation.
- Allocation metadata is validated for non-empty voucher/account identifiers and finite positive amounts.
- Existing legacy reconciliation entries without source-allocation metadata fail closed. Review/migrate those records before creating further reconciliations; the system must not assume their source allocation was zero.
- Legacy single-entry job source IDs are included when calculating already-consumed clearing credit.
- The frontend uses browser localStorage. This is a local/demo workflow, not a server-atomic, multi-device accounting control. Backend persistence and concurrency locking remain required before production deployment.

## Verification
Automated coverage includes normal reclassification, partial reconciliation, cross-job voucher limits, malformed/legacy metadata rejection, invalid amounts, invalid source references, and source-debit over-allocation.
