# Stonexa ERP — Change History PR #26–#70

Concise index of material merged work. The original PR #44 was superseded by PR #60 and is not part of the merged baseline.

| PR | Area | Delivered change |
|---:|---|---|
| #26 | Accounting | Central voucher register and account-wise ledger foundations with selected purchase, sales, payroll and inventory integrations. |
| #27 | Navigation/UI | Split Accounting into dedicated pages instead of a single tab-only workspace. |
| #28 | Purchase UX | Simplified General Purchase form. |
| #29 | Supplier advances | Improved advance reversal safety. |
| #30 | Block Purchase | Linked journal reversal handling. |
| #31 | Purchase reconciliation | Improved purchase/transporter voucher reconciliation. |
| #32 | Sales | Integrated Sales Invoice and Receipt posting. |
| #33 | Dispatch | Added dispatch stock-out and COGS accounting with stock/cost validation. |
| #34 | Payroll | Made payroll voucher identity period-specific. |
| #35 | Sales GST | Separated taxable sales revenue and output GST payable. |
| #36 | Data integrity | Protected posted invoices, paid payroll and dispatched sales from unsafe edits/deletes. |
| #37 | Sales cancellation | Added invoice cancellation with credit-note, GST, receipt and ledger reversals. |
| #38 | Payroll accounting | Posted gross salary expense, deductions payable and net cash correctly in an atomic localStorage transaction. |
| #39 | Manual vouchers | Made voucher, party ledger and journal posting atomic; added controlled reversal workflow. |
| #40 | Print/PDF | Fixed print page orientation and improved Supplier Bill PDF layout and popup-blocked feedback. |
| #41 | Payroll reversal | Added safe reversal of paid payroll with gross, deductions and net-pay accounting. |
| #42 | Sales receipts | Captured actual payment date, mode and reference for paid invoices and receipt reversals. |
| #43 | Document numbering | Corrected historical document years and repaired duplicate numbers within series/year. |
| #44 | Sales invoice UX | Superseded by PR #60; not merged separately. |
| #45 | Sales GST | Fixed GST aggregation when a pending invoice is first issued, avoiding missed or repeated aggregation. |
| #46 | Payroll precision | Preserved paise in payroll voucher/reversal amounts and tightened journal mapping tolerance. |
| #47 | Expense reversal | Preserved paise in expense reversal vouchers. |
| #48 | Numbering | Validated document numbers against expected series and record year. |
| #49 | Journal reversal | Prevented multiple reversals of the same original journal entry, including batch posting paths. |
| #50 | Documentation | Added architecture, roadmap, page inventory, role navigation, current-state, accounting-state and testing documentation. |
| #51 | Accounting print | Added dedicated Accounting page print/PDF layout and removed conflicting global page orientation behavior. |
| #52 | Accounting print | Hid interactive controls and form elements from Accounting print output. |
| #53 | Voucher Register | Improved A4 landscape Voucher Register PDF layout and column readability. |
| #54 | General Purchase | Added Print/PDF support to the General Purchase Register. |
| #55 | Party Ledger | Improved Supplier/Transporter Ledger PDF layout, column sizing and multi-page table behavior. |
| #56 | Generic registers | Added Print/PDF output for generic module registers, including all filtered/sorted records rather than only the visible page. |
| #57 | Audit Log | Added Audit Log Print/PDF output with a dedicated print layout. |
| #58 | Master Data | Added Master Data Print/PDF output for all records in the active category, respecting search and status filters. |
| #59 | Documentation | Synchronized current-state, roadmap and consolidated change history after print/PDF work. |
| #60 | Sales invoice UX | Clarified that invoice input is taxable value before GST; superseded stale PR #44 with a current-main implementation. |
| #61 | Inventory approvals | Linked stock transfer and one-piece negative write-off approvals to actual inventory, movements and register status with rollback-protected local commits. |
| #62 | Documentation | Synchronized current-state, roadmap and testing evidence after stock transfer approval work. |
| #63 | Inventory | Added approval-based +1 new Block/Slab creation, unique-ID validation, inbound movement posting and Pending Inspection/QC Pending safeguards; retained -1 write-off. |
| #64 | Documentation | Updated current state, roadmap and testing report after positive stock adjustment. |
| #65 | Accounting/inventory | Posted positive and negative stock adjustments to balanced journals atomically; preserved recorded slab cost and used it for stock valuation. |
| #66 | Inventory movements | Made Stock Movements a read-only canonical ledger; atomically posted Block Purchase inward per block and Sales Dispatch per slab; protected moved inventory records from generic edits/deletes. |
| #67 | Documentation | Updated current state, roadmap and testing evidence after canonical movement ledger work. |
| #68 | Production safety | Prevented stale ProductionTask state from deleting unrelated slab/remnant inventory; preserved QC/cost/dispatched facts, held new slabs at QC Pending and required an Available source block before cutting. |
| #69 | Documentation | Updated production safety state and test evidence after PR #68. |
| #70 | Production accounting | Added supervisor-gated production completion; atomically consumed source Block, posted each Slab/Remnant movement, allocated block and processing cost by physical volume, expensed waste and posted a balanced production journal. |
| #72 | Production costing | Added verified granite-specific density to Granite Master; production completion requires positive density and uses it consistently for waste volume and slab/remnant weight. |
| #74 | Production costing/accounting | Required actual Worker-entered cutting, labour, polishing, consumable, electricity, overhead and waste processing costs; added electricity/overhead to the cost pool and avoided duplicate clearing credits. |

## Verification and limitations
- PRs #26–#43 and #45–#74 are merged; the original PR #44 was superseded by PR #60.
- PR #70 merge commit: `f7a9087e005ffaf973c66cfe4cde14f5d515a3de`; PR #72 merge commit: `782dd8ce788ba6aefc7503f949a8792fc48f9e48`.
- PR #70 and #72 CI, Source ZIP and PR deployment passed. Main CI and GitHub Pages deployment for both merges succeeded.
- PR #72 adds per-granite verified density; actual machine-hour/electricity/labour capture and reconciliation remain open.
- Print actions and styles are implemented for the listed areas. Browser Print Preview / Save as PDF visual verification across browsers and long multi-page data remains a manual check.
- Browser-local data and workflows are not equivalent to a server-backed multi-user ERP.
