import { money } from "../format";
import { useMemo, useState } from "react";
import { Download, Printer, Search, Wallet } from "lucide-react";
import type { Language } from "../types";
import { buildCsv } from "../csvExport";
import { PageHeading, StatCard } from "./ui";
import { isDateRangeValid } from "../validation";
import { useDebouncedValue } from "../performance";
import { auditDuplicatePurchaseAndSupplierMappings, auditPurchaseJournalCrossReferences, buildPurchaseReconciliation, buildReconciliationExceptions, buildSupplierAdvances, buildSupplierLedgerMatches, verifyJournalBalance } from "../purchaseReconciliation";
import { generalPurchaseSupplierAdvanceBalance, listGeneralPurchaseAdvances } from "../generalPurchasePayments";
import { readJournal, type JournalEntry } from "../erpTransactions";
import { buildGeneralPurchaseSupplierReconciliation } from "../generalPurchaseIntegration";
import { readStoredRowsOrSeed } from "../data";
import { billStatutoryAmounts, draftBills, type GstTreatment, type Phase2PurchaseDraft } from "../phase2Purchase";

type Payment = { id?: string; date?: string; amount?: string; mode?: string; reference?: string; isAdvance?: boolean; party?: string };
type Party = { id: number; name: string; type?: string; openingBalance?: string };
type BillLike = { invoiceNo?: string; billDate?: string; taxableAmount?: string; gstRate?: string; freight?: string; freightMode?: string; loadingExpense?: string; royalty?: string; otherExpense?: string; transporterBillNo?: string; transporterName?: string; gstTreatment?: GstTreatment; itcEligible?: boolean; tdsRate?: string; tdsSection?: string };
type Draft = { id?: string; documentNo?: string; date?: string; supplier?: string; status?: string; supplierBill?: BillLike; supplierBills?: BillLike[]; purchaseReturns?: { id?: string; date?: string; amount?: string | number; blockId?: string }[]; supplierNotes?: { id?: string; kind?: string; number?: string; date?: string; amount?: string | number }[]; payments?: Payment[]; transporterPayments?: Payment[]; advanceAdjustments?: { amount?: string; reversedAt?: string }[] };
type Entry = { date: string; party: string; partyId: string; type: "Supplier" | "Transporter"; ref: string; narration: string; debit: number; credit: number; purchaseId: string; mode: string; opening?: boolean };
const KEY = "stonexa-block-purchase-drafts-v1";
const PARTY_KEY = "stonexa-master-records-v1";
const num = (v: unknown) => { const n = Number(v ?? 0); return Number.isFinite(n) ? n : 0; };
const norm = (v: string) => v.trim().toLocaleLowerCase().replace(/\s+/g, " ");
function loadDrafts(): Draft[] { try { const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(parsed) ? parsed.filter(x => x && typeof x === "object") as Draft[] : []; } catch { return []; } }
function loadParties(): Party[] { try { const parsed = JSON.parse(localStorage.getItem(PARTY_KEY) ?? "null") as { parties?: unknown } | null; return Array.isArray(parsed?.parties) ? parsed!.parties!.filter((p): p is Party => !!p && typeof p === "object" && typeof (p as Party).id === "number" && typeof (p as Party).name === "string") : []; } catch { return []; } }
function loadGeneralPurchaseNumbers(): Map<string, string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem("stonexa-general-purchases-v1") || "[]");
    if (!Array.isArray(value)) return new Map();
    return new Map(value.filter((row): row is { id: string; documentNo?: string } => !!row && typeof row === "object" && typeof (row as { id?: unknown }).id === "string")
      .map(row => [row.id, row.documentNo || row.id]));
  } catch { return new Map(); }
}
function makeGeneralPurchaseJournalEntries(journal: JournalEntry[], purchaseNumbers: Map<string, string>, parties: Party[]): Entry[] {
  const out: Entry[] = [];
  for (const entry of journal) {
    if (entry.sourceModule !== "general-purchase") continue;
    const payableLine = entry.lines.find(line => line.account.startsWith("Accounts Payable - "));
    if (!payableLine) continue;
    const supplier = payableLine.account.slice("Accounts Payable - ".length).trim();
    if (!supplier) continue;
    const originalEntry = entry.type === "REVERSAL" ? journal.find(candidate => candidate.id === entry.reverses) : undefined;
    const originalSourceId = originalEntry?.sourceId ?? entry.sourceId;
    const mappedParty = parties.find(p => norm(p.name) === norm(supplier) && (String(p.type || "").toLowerCase().includes("supplier") || String(p.type || "").toLowerCase() === "both"));
    const match = originalSourceId.match(/^GENERAL-PURCHASE-(?:RETURN|PAYMENT):([^:]+):/) ?? originalSourceId.match(/^GENERAL-PURCHASE:(.+?)(?::REV:|$)/);
    const purchaseId = match?.[1] || entry.sourceId;
    const debit = Math.max(0, payableLine.debit);
    const credit = Math.max(0, payableLine.credit);
    out.push({
      date: entry.date, party: supplier, partyId: mappedParty ? `Supplier:${mappedParty.id}` : `Supplier:name:${norm(supplier)}`,
      type: "Supplier", ref: entry.documentNo || entry.id, narration: entry.type === "REVERSAL"
        ? `General Purchase reversal · ${journal.find(candidate => candidate.id === entry.reverses)?.documentNo || "related voucher"}`
        : entry.type === "PURCHASE_RETURN" ? `Supplier return · ${entry.description}` : entry.type === "PURCHASE_PAYMENT" ? `Supplier payment · ${entry.description}` : `General Purchase bill · ${entry.description}`,
      debit, credit, purchaseId: purchaseNumbers.get(purchaseId) || "Legacy purchase", mode: entry.type === "REVERSAL" ? "Reversal" : entry.type === "PURCHASE_RETURN" ? "Purchase Return" : entry.type === "PURCHASE_PAYMENT" ? "Payment" : "Bill",
    });
  }
  return out;
}
function makeEntries(drafts: Draft[], parties: Party[]): Entry[] {
  const out: Entry[] = [];
  const findParty = (name: string, type: "Supplier" | "Transporter") => parties.find(p => norm(p.name) === norm(name) && (String(p.type || "").toLowerCase().includes(type.toLowerCase()) || String(p.type || "").toLowerCase() === "both"));
  for (const p of parties) {
    const partyType = String(p.type || "").toLowerCase();
    if (!partyType.includes("supplier") && !partyType.includes("transporter") && partyType !== "both") continue;
    const type = partyType.includes("transporter") && !partyType.includes("supplier") ? "Transporter" : "Supplier";
    const balance = num(p.openingBalance);
    if (balance !== 0) out.push({ date: "0000-00-00", party: p.name, partyId: `${type}:${p.id}`, type, ref: "OPENING", narration: "Opening balance", debit: balance < 0 ? Math.abs(balance) : 0, credit: balance > 0 ? balance : 0, purchaseId: "", mode: "Opening", opening: true });
  }
  for (const d of drafts) {
    if (d.status !== "Inwarded") continue;
    const bills = draftBills(d as unknown as Phase2PurchaseDraft);
    if (!bills.length && !(d.payments || []).length && !(d.transporterPayments || []).length) continue;
    const supplier = d.supplier || "Unknown supplier"; const sp = findParty(supplier, "Supplier");
    const supplierId = sp ? `Supplier:${sp.id}` : `Supplier:name:${norm(supplier)}`;
    let firstTransporter: { name: string; id: string } | null = null;
    for (const b of bills) {
      const a = billStatutoryAmounts(b);
      const date = b.billDate || d.date || "";
      out.push({ date, party: supplier, partyId: supplierId, type: "Supplier", ref: b.invoiceNo || d.id || "—", narration: `Purchase bill · ${d.documentNo || b.invoiceNo || "Supplier invoice"}`, debit: 0, credit: a.supplierPayable, purchaseId: d.documentNo || b.invoiceNo || "—", mode: "Bill" });
      if (a.transporterPayable > 0) {
        const transporter = b.transporterName?.trim() || "Unmapped transporter"; const tp = b.transporterName ? findParty(transporter, "Transporter") : undefined;
        const transporterId = tp ? `Transporter:${tp.id}` : `Transporter:name:${norm(transporter)}`;
        if (!firstTransporter) firstTransporter = { name: transporter, id: transporterId };
        out.push({ date, party: transporter, partyId: transporterId, type: "Transporter", ref: b.transporterBillNo || d.id || "—", narration: `Freight bill · ${d.documentNo || b.transporterBillNo || b.invoiceNo || "Transporter bill"}`, debit: 0, credit: a.transporterPayable, purchaseId: d.documentNo || b.transporterBillNo || b.invoiceNo || "—", mode: "Bill" });
      }
    }
    for (const payment of d.transporterPayments || []) { const partyName = (payment.party || "").trim(); const tp2 = partyName ? findParty(partyName, "Transporter") : undefined; const tName = partyName || firstTransporter?.name || "Unmapped transporter"; const tId = tp2 ? `Transporter:${tp2.id}` : (firstTransporter && norm(tName) === norm(firstTransporter.name) ? firstTransporter.id : `Transporter:name:${norm(tName)}`); out.push({ date: payment.date || "", party: tName, partyId: tId, type: "Transporter", ref: payment.reference || payment.id || "—", narration: `Freight payment · ${d.id || ""}`, debit: Math.max(0, num(payment.amount)), credit: 0, purchaseId: d.id || "", mode: payment.mode || "Payment" }); }
    for (const ret of d.purchaseReturns || []) { const amount = Math.max(0, num(ret.amount)); if (amount > 0) out.push({ date: ret.date || d.date || "", party: supplier, partyId: supplierId, type: "Supplier", ref: ret.blockId || ret.id || "—", narration: `Purchase return · ${d.id || ""}`, debit: amount, credit: 0, purchaseId: d.id || "", mode: "Return" }); }
    for (const note of d.supplierNotes || []) { const amount = Math.max(0, num(note.amount)); if (amount <= 0) continue; const isCredit = note.kind === "CREDIT"; out.push({ date: note.date || d.date || "", party: supplier, partyId: supplierId, type: "Supplier", ref: note.number || note.id || "—", narration: `${isCredit ? "Credit" : "Debit"} note · ${d.id || ""}`, debit: isCredit ? amount : 0, credit: isCredit ? 0 : amount, purchaseId: d.id || "", mode: "Note" }); }
    for (const payment of d.payments || []) out.push({ date: payment.date || "", party: supplier, partyId: supplierId, type: "Supplier", ref: payment.reference || payment.id || "—", narration: `Payment · ${d.id || ""}`, debit: Math.max(0, num(payment.amount)), credit: 0, purchaseId: d.id || "", mode: payment.mode || "Payment" });
  }
  return out.sort((a,b) => Number(!!b.opening) - Number(!!a.opening) || a.date.localeCompare(b.date) || a.purchaseId.localeCompare(b.purchaseId) || (a.debit-b.debit));
}
export function CreditorLedger({ language }: { language: Language }) {
  const hi = language === "hi";
  const [refresh, setRefresh] = useState(0);
  const [activeView, setActiveView] = useState<"ledger" | "reconciliation">("ledger");
  const [kind, setKind] = useState<"All" | "Supplier" | "Transporter">("All");
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query);
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [selectedParty, setSelectedParty] = useState("All");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh is the localStorage reload trigger (Refresh button)
  const drafts = useMemo(() => loadDrafts(), [refresh]);
  const entries = useMemo(() => [...makeEntries(drafts, loadParties()), ...makeGeneralPurchaseJournalEntries(readJournal(localStorage), loadGeneralPurchaseNumbers(), loadParties())].sort((a,b) => a.date.localeCompare(b.date) || a.purchaseId.localeCompare(b.purchaseId)), [drafts, refresh]);
  const reconciliation = useMemo(() => buildPurchaseReconciliation(drafts), [drafts]);
  const reconciliationTotals = useMemo(() => reconciliation.reduce((a, r) => ({ supplierPayable: a.supplierPayable + r.supplierPayable, supplierPaid: a.supplierPaid + r.supplierPaid, supplierOutstanding: a.supplierOutstanding + r.supplierOutstanding, transporterPayable: a.transporterPayable + r.transporterPayable, transporterPaid: a.transporterPaid + r.transporterPaid, transporterOutstanding: a.transporterOutstanding + r.transporterOutstanding }), { supplierPayable: 0, supplierPaid: 0, supplierOutstanding: 0, transporterPayable: 0, transporterPaid: 0, transporterOutstanding: 0 }), [reconciliation]);
  const warningCount = reconciliation.reduce((sum, row) => sum + row.warnings.length, 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh is the localStorage reload trigger (Refresh button)
  const journal = useMemo(() => { try { return readJournal(localStorage); } catch { return []; } }, [refresh]);
  const supplierAdvances = useMemo(() => {
    const merged = new Map(buildSupplierAdvances(drafts).map(row => [row.supplier.toLocaleLowerCase().replace(/\s+/g, " "), { ...row }]));
    const general = new Map<string, { supplier: string; received: number }>();
    for (const entry of listGeneralPurchaseAdvances(journal)) {
      const account = entry.lines.find(line => line.account.startsWith("Supplier Advances - "));
      const supplier = account?.account.slice("Supplier Advances - ".length).trim();
      if (!supplier) continue;
      const key = supplier.toLocaleLowerCase().replace(/\s+/g, " ");
      const row = general.get(key) ?? { supplier, received: 0 };
      row.received += account?.debit ?? 0;
      general.set(key, row);
    }
    for (const [key, advance] of general) {
      const row = merged.get(key) ?? { supplier: advance.supplier, purchases: 0, advanceReceived: 0, advanceAdjusted: 0, advanceAvailable: 0 };
      const available = generalPurchaseSupplierAdvanceBalance(journal, advance.supplier);
      row.advanceReceived += advance.received;
      row.advanceAvailable += available;
      row.advanceAdjusted += Math.max(0, advance.received - available);
      merged.set(key, row);
    }
    return [...merged.values()].sort((a,b)=>a.supplier.localeCompare(b.supplier));
  }, [drafts, journal]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh is the localStorage reload trigger (Refresh button)
  const moduleLedgerRows = useMemo(() => readStoredRowsOrSeed("stonexa-module-ledger-v1", []), [refresh]);
  const generalPurchaseReconciliation = useMemo(() => buildGeneralPurchaseSupplierReconciliation(journal), [journal]);
  const ledgerMatches = useMemo(() => buildSupplierLedgerMatches(reconciliation, journal, moduleLedgerRows, generalPurchaseReconciliation), [reconciliation, journal, moduleLedgerRows, generalPurchaseReconciliation]);
  const generalPurchaseTotals = useMemo(() => generalPurchaseReconciliation.reduce((sum, row) => ({ bills: sum.bills + row.billCredits, reversals: sum.reversals + row.reversalDebits, reversalCredits: sum.reversalCredits + row.reversalCredits, returns: sum.returns + row.purchaseReturnDebits, payments: sum.payments + row.paymentDebits, advanceAdjustments: sum.advanceAdjustments + row.advanceAdjustments, net: sum.net + row.netPayable }), { bills: 0, reversals: 0, reversalCredits: 0, returns: 0, payments: 0, advanceAdjustments: 0, net: 0 }), [generalPurchaseReconciliation]);
  const journalVerification = useMemo(() => verifyJournalBalance(journal), [journal]);
  const purchaseCrossReferenceIssues = useMemo(() => auditPurchaseJournalCrossReferences(reconciliation, journal), [reconciliation, journal]);
  const duplicateAndMappingIssues = useMemo(() => {
    let general: Array<{ id: string; supplier: string; invoiceNo: string; module: "General Purchase" }> = [];
    try {
      const value: unknown = JSON.parse(localStorage.getItem("stonexa-general-purchases-v1") || "[]");
      if (Array.isArray(value)) general = value.filter(row => !!row && typeof row === "object" && typeof row.id === "string" && typeof row.supplier === "string" && typeof row.billNo === "string")
        .map(row => ({ id: row.id, supplier: row.supplier, invoiceNo: row.billNo, module: "General Purchase" as const }));
    } catch { /* invalid local register is handled by its own module */ }
    return auditDuplicatePurchaseAndSupplierMappings(reconciliation, general, journal);
  }, [reconciliation, journal, refresh]);
  const exceptions = useMemo(() => buildReconciliationExceptions(reconciliation, ledgerMatches, journalVerification, [...purchaseCrossReferenceIssues, ...duplicateAndMappingIssues]), [reconciliation, ledgerMatches, journalVerification, purchaseCrossReferenceIssues, duplicateAndMappingIssues]);
  const partyOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; type: string }>();
    entries.forEach(e => map.set(e.partyId, { id: e.partyId, name: e.party, type: e.type }));
    loadParties().forEach(p => {
      const t = String(p.type || "").toLowerCase();
      if (t.includes("supplier") || t.includes("transporter") || t === "both") {
        const type = t.includes("transporter") && !t.includes("supplier") ? "Transporter" : "Supplier";
        map.set(`${type}:${p.id}`, { id: `${type}:${p.id}`, name: p.name, type });
      }
    });
    return [...map.values()].sort((a,b) => a.name.localeCompare(b.name));
  }, [entries]);
  const periodEntries = entries.filter(e => (kind === "All" || e.type === kind) && (selectedParty === "All" || e.partyId === selectedParty));
  const queryText = debouncedQuery.trim().toLocaleLowerCase();
  const rangeValid = isDateRangeValid(from, to);
  const openingEntries = periodEntries.filter(e => e.opening);
  const transactionScope = periodEntries.filter(e => !e.opening);
  const beforePeriod = rangeValid ? transactionScope.filter(e => from && e.date && e.date < from) : [];
  const visibleEntries = rangeValid ? transactionScope.filter(e => (!from || !e.date || e.date >= from) && (!to || !e.date || e.date <= to)) : [];
  const carry = [...openingEntries, ...beforePeriod];
  const carryBalances = new Map<string, number>();
  carry.forEach(e => carryBalances.set(e.partyId, (carryBalances.get(e.partyId) || 0) + e.credit - e.debit));
  const carryRows = [...carryBalances.entries()].map(([partyId,balance]) => {
    const party = partyOptions.find(p => p.id === partyId);
    return { date: from || "Opening", party: party?.name || "Unknown", partyId, type: (party?.type || "Supplier") as "Supplier" | "Transporter", ref: "B/F", narration: "Opening / balance brought forward", debit: balance < 0 ? Math.abs(balance) : 0, credit: balance > 0 ? balance : 0, purchaseId: "", mode: "B/F", opening: true };
  });
  const statementEntries = [...carryRows, ...visibleEntries].sort((a,b) => a.partyId.localeCompare(b.partyId) || a.date.localeCompare(b.date) || a.purchaseId.localeCompare(b.purchaseId));
  const balances = new Map<string, number>();
  const calculatedRows = statementEntries.map(e => { const balance = (balances.get(e.partyId) || 0) + e.credit - e.debit; balances.set(e.partyId,balance); return { ...e, balance }; });
  const rows = queryText ? calculatedRows.filter(r => `${r.party} ${r.ref} ${r.purchaseId} ${r.narration} ${r.mode}`.toLocaleLowerCase().includes(queryText)) : calculatedRows;
  const payable = visibleEntries.reduce((sum,e)=>sum+e.credit,0);
  const paid = visibleEntries.reduce((sum,e)=>sum+e.debit,0);
  const openingTotal = carryRows.reduce((sum,e)=>sum+e.credit-e.debit,0);
  const outstanding = openingTotal + payable - paid;
  const printLedger = () => {
    const className = "stonexa-printing-creditor-ledger";
    document.body.classList.add(className);
    const cleanup = () => document.body.classList.remove(className);
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
  };
  const exportCsv = () => { const head = ["Date","Creditor Type","Party","Reference","Purchase / Bill No.","Narration","Debit","Credit","Running Balance","Mode"]; const data = rows.map(r=>[r.date,r.type,r.party,r.ref,r.purchaseId,r.narration,r.debit.toFixed(2),r.credit.toFixed(2),r.balance.toFixed(2),r.mode]); const csv = buildCsv([head,...data]); const blob = new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}); const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download=selectedParty==="All"?"stonexa-creditor-ledger.csv":"stonexa-party-statement-"+selectedParty.replace(/[^a-z0-9-]/gi,"-")+".csv"; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); };
  return <div className="module-workspace creditor-ledger-print-root"><PageHeading icon={<Wallet size={14}/>} eyebrow="STONEXA / ACCOUNTS" title={hi ? "Supplier एवं Transporter Ledger" : "Supplier & Transporter Ledger"} subtitle={hi ? "Party Master के Opening Balance और purchase bills/payments से party-wise statement." : "Party-wise statements from master opening balances, inwarded purchase bills and recorded payments."}><button className="secondary-btn" onClick={() => setRefresh(v => v + 1)}>{hi ? "Refresh" : "Refresh data"}</button></PageHeading>
    <div className="reconcile-tabs" role="tablist" aria-label={hi ? "Ledger views" : "Ledger views"}><button type="button" role="tab" aria-selected={activeView === "ledger"} className={activeView === "ledger" ? "active" : ""} onClick={() => setActiveView("ledger")}>{hi ? "Party Ledger" : "Party Ledger"}</button><button type="button" role="tab" aria-selected={activeView === "reconciliation"} className={activeView === "reconciliation" ? "active" : ""} onClick={() => setActiveView("reconciliation")}>{hi ? "Bill Reconciliation" : "Bill Reconciliation"}{warningCount > 0 && <span className="reconcile-tab-count">{warningCount}</span>}</button></div>
    {activeView === "ledger" ? <><div className="module-stat-grid"><StatCard label={hi ? "कुल क्रेडिट" : "Total Credit"} value={money(payable)} foot={<>{visibleEntries.filter(e => e.credit > 0).length} credit entries</>} /><StatCard label={hi ? "कुल डेबिट / भुगतान" : "Total Debit / Payments"} value={money(paid)} foot={<>{visibleEntries.filter(e => e.debit > 0).length} debit entries</>} /><StatCard label={hi ? "शुद्ध बकाया" : "Net Outstanding"} value={money(outstanding)} foot={outstanding < 0 ? (hi ? "अग्रिम / अधिक भुगतान" : "Advance / overpayment") : (hi ? "Opening सहित चयनित अवधि" : "Selected period incl. opening")} /></div>
    <section className="panel module-records"><div className="module-records-head"><div><h2>{selectedParty === "All" ? (hi?"Ledger Register":"Ledger Register") : (hi?"Party Ledger Statement":"Party Ledger Statement")}</h2><p>{rows.length} {hi?"लेन-देन":"transactions"} · {hi?"अवधि का शुरुआती शेष आगे लाया गया है":"Opening balance is carried forward into the selected period"}{!isDateRangeValid(from, to) && <span className="master-form-error"> {hi ? "From date, To date से पहले होनी चाहिए।" : "From date must be on or before To date."}</span>}</p></div><label className="module-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={hi?"Party / Bill / Purchase खोजें":"Search party / bill / purchase"}/></label><select className="filter-select" value={selectedParty} aria-label={hi?"Party चुनें":"Select party"} onChange={e=>setSelectedParty(e.target.value)}><option value="All">{hi?"सभी Parties":"All parties"}</option>{partyOptions.map(p=><option key={p.id} value={p.id}>{p.name} · {p.type}</option>)}</select><select className="filter-select" value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="All">All creditors</option><option value="Supplier">Supplier</option><option value="Transporter">Transporter</option></select><label className="filter-date">From <input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="filter-date">To <input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><button className="secondary-btn" onClick={exportCsv}><Download size={15}/> CSV</button><button className="secondary-btn" onClick={printLedger}><Printer size={15}/> {hi?"Print / PDF":"Print / PDF"}</button></div>
    <div className="module-table-wrap"><table className="module-table creditor-ledger-register-table"><thead><tr><th>Date</th><th>Creditor</th><th>Party</th><th>Reference / Voucher No.</th><th>Purchase / Bill No.</th><th>Narration</th><th>Debit (₹)</th><th>Credit (₹)</th><th>Running Balance (₹)</th><th>Mode</th></tr></thead><tbody>{rows.map((r,i)=><tr key={`${r.partyId}-${r.purchaseId}-${r.type}-${r.ref}-${i}`}><td>{r.opening ? "Opening" : r.date}</td><td>{r.type}</td><td>{r.party}</td><td>{r.ref}</td><td>{r.purchaseId}</td><td>{r.narration}</td><td>{r.debit?money(r.debit):"—"}</td><td>{r.credit?money(r.credit):"—"}</td><td>{money(r.balance)}</td><td>{r.mode}</td></tr>)}{!rows.length&&<tr><td colSpan={10} className="module-no-results">{hi?"कोई party opening balance या वास्तविक purchase bill/payment record नहीं मिला।":"No party opening balance or inwarded purchase bill/payment records found."}</td></tr>}</tbody></table></div><div className="module-records-foot"><span>{hi?"B/F में Opening Balance और चयनित From Date से पहले के लेन-देन शामिल हैं। Print में ब्राउज़र से Save as PDF चुनें।":"B/F includes the master opening balance plus all transactions before the selected From date. Choose Save as PDF in the browser print dialog."}</span><span>{hi?"कुल रिकॉर्ड":"Records"}: {rows.length}</span></div></section></> : <><div className="module-stat-grid"><StatCard label="Supplier Payable" value={money(reconciliationTotals.supplierPayable + generalPurchaseTotals.bills + generalPurchaseTotals.reversalCredits - generalPurchaseTotals.reversals)} foot={`Block + General Purchase bills · Returns ${money(generalPurchaseTotals.returns)}`} /><StatCard label="Supplier Outstanding" value={money(reconciliationTotals.supplierOutstanding + generalPurchaseTotals.net)} foot={`Block + General Purchase · GP net ${money(generalPurchaseTotals.net)}`} /><StatCard label="Transporter Outstanding" value={money(reconciliationTotals.transporterOutstanding)} foot={`Payable ${money(reconciliationTotals.transporterPayable)} · Paid ${money(reconciliationTotals.transporterPaid)}`} /></div><section className="panel module-records"><div className="module-records-head"><div><h2>Block Purchase Bill Reconciliation</h2><p>{reconciliation.length} inwarded Block Purchase bills · {warningCount} validation warnings · General Purchase bills are reconciled in the separate section below</p></div><button className="secondary-btn" type="button" onClick={() => setRefresh(v => v + 1)}>{hi ? "Refresh" : "Refresh data"}</button></div>{warningCount > 0 && <div className="reconcile-notice" role="status">{warningCount} {hi ? "जाँच चेतावनियाँ मिलीं। नीचे संबंधित बिल देखें।" : "reconciliation warnings found. Review the affected bills below."}</div>}<div className="module-table-wrap"><table className="module-table reconcile-table"><thead><tr><th>Purchase / Date</th><th>Supplier / Invoice</th><th>Supplier Payable</th><th>Supplier Paid</th><th>Supplier Outstanding</th><th>Advance Received</th><th>Advance Adjusted</th><th>Advance Available</th><th>Transporter / Bill No.</th><th>Transporter Payable</th><th>Transporter Paid</th><th>Transporter Outstanding</th><th>Warnings</th></tr></thead><tbody>{reconciliation.map((r, i) => <tr key={`${r.purchaseId}-${i}`}><td><strong>{r.purchaseId}</strong><br/><small>{r.date || "—"}</small></td><td>{r.supplier}<br/><small>{r.invoiceNo || "Missing invoice no."}</small></td><td>{money(r.supplierPayable)}</td><td>{money(r.supplierPaid)}</td><td className={r.supplierOutstanding < -0.005 ? "reconcile-overpaid" : ""}>{money(r.supplierOutstanding)}</td><td>{r.advanceReceived ? money(r.advanceReceived) : "—"}</td><td>{r.advanceAdjusted ? money(r.advanceAdjusted) : "—"}</td><td>{money(r.advanceAvailable)}</td><td>{r.transporter}<br/><small>{r.transporterBillNo || (r.transporterPayable ? "Missing bill no." : "—")}</small></td><td>{money(r.transporterPayable)}</td><td>{money(r.transporterPaid)}</td><td className={r.transporterOutstanding < -0.005 ? "reconcile-overpaid" : ""}>{money(r.transporterOutstanding)}</td><td>{r.warnings.length ? <div className="reconcile-issues">{r.warnings.map(w => <span className="status-badge status-warning" key={w}>{w}</span>)}</div> : <span className="status-badge status-success">OK</span>}</td></tr>)}{!reconciliation.length && <tr><td colSpan={13} className="module-no-results">No inwarded Block Purchase bills are available. General Purchase entries are listed below.</td></tr>}</tbody></table></div><div className="module-records-foot"><span>Outstanding = payable − recorded payments. Negative outstanding indicates an overpayment/advance. No purchase or payment record is changed by this view.</span><span>Inwarded bills: {reconciliation.length}</span></div></section><section className="panel module-records"><div className="module-records-head"><div><h2>{hi ? "General Purchase Reconciliation" : "General Purchase Reconciliation"}</h2><p>{generalPurchaseReconciliation.length} suppliers · bill, return, reversal, payment and advance-adjustment postings from General Purchase accounting journal</p></div></div><div className="module-stat-grid"><StatCard label="General Purchase Bills" value={money(generalPurchaseTotals.bills)} foot="Gross posted supplier credits" /><StatCard label="Purchase Reversals" value={money(generalPurchaseTotals.reversals)} foot="Debit reversals against earlier bills" /><StatCard label="Reversal Credits" value={money(generalPurchaseTotals.reversalCredits)} foot="Credits from reversing a prior return" /><StatCard label="Supplier Returns" value={money(generalPurchaseTotals.returns)} foot="Purchase return debit notes" /><StatCard label="Supplier Payments" value={money(generalPurchaseTotals.payments)} foot="Cash / bank payments posted" /><StatCard label="Advance Adjustments" value={money(generalPurchaseTotals.advanceAdjustments)} foot="Supplier advances applied to bills" /><StatCard label="Net General Purchase Payable" value={money(generalPurchaseTotals.net)} foot="After returns, reversals and payments" /></div><div className="module-table-wrap"><table className="module-table"><thead><tr><th>Supplier</th><th>Bill Credits (₹)</th><th>Reversal Debits (₹)</th><th>Reversal Credits (₹)</th><th>Purchase Returns (₹)</th><th>Payments (₹)</th><th>Advance Adjustments (₹)</th><th>Net Payable (₹)</th><th>Journal Entries</th><th>Status</th></tr></thead><tbody>{generalPurchaseReconciliation.map(row => <tr key={row.supplier}><td>{row.supplier}</td><td>{money(row.billCredits)}</td><td>{money(row.reversalDebits)}</td><td>{money(row.reversalCredits)}</td><td>{money(row.purchaseReturnDebits)}</td><td>{money(row.paymentDebits)}</td><td>{money(row.advanceAdjustments)}</td><td>{money(row.netPayable)}</td><td>{row.entries}</td><td><span className="status-badge status-success">Journal reconciled</span></td></tr>)}{!generalPurchaseReconciliation.length && <tr><td colSpan={10} className="module-no-results">No General Purchase accounting entries found.</td></tr>}</tbody></table></div><div className="module-records-foot"><span>Net payable = bill credits + reversal credits − reversal debits − supplier returns − supplier payments − supplier advance adjustments.</span></div></section><section className="panel module-records"><div className="module-records-head"><div><h2>Supplier Advances Ledger</h2><p>Advances received from suppliers, amount adjusted against bills, and balance still available.</p></div></div><div className="module-table-wrap"><table className="module-table"><thead><tr><th>Supplier</th><th>Purchases</th><th>Advance Received</th><th>Adjusted to Bills</th><th>Available</th></tr></thead><tbody>{supplierAdvances.map((a) => <tr key={a.supplier}><td>{a.supplier}</td><td>{a.purchases}</td><td>{money(a.advanceReceived)}</td><td>{money(a.advanceAdjusted)}</td><td>{money(a.advanceAvailable)}</td></tr>)}{!supplierAdvances.length && <tr><td colSpan={5} className="module-no-results">No supplier advances recorded.</td></tr>}</tbody></table></div></section><section className="panel module-records"><div className="module-records-head"><div><h2>Supplier Payable vs Ledger</h2><p>Bill-wise payable outstanding matched against the Accounts Payable journal ledger per supplier.</p></div></div><div className="module-table-wrap"><table className="module-table"><thead><tr><th>Supplier</th><th>Bill Payable</th><th>Paid / Adjusted / Returned</th><th>Bill Outstanding</th><th>Ledger Net (Cr – Dr)</th><th>Difference</th><th>Module Ledger Difference</th><th>Status</th></tr></thead><tbody>{ledgerMatches.map((m) => <tr key={m.supplier}><td>{m.supplier}</td><td>{money(m.billPayable)}</td><td>{money(m.billPaid)}</td><td>{money(m.billOutstanding)}</td><td>{money(m.ledgerNet)}</td><td className={m.matched ? "" : "reconcile-overpaid"}>{money(m.difference)}</td><td className={m.moduleLedgerMatched ? "" : "reconcile-overpaid"}>{m.moduleLedgerNet === 0 && m.moduleLedgerMatched ? "—" : money(m.moduleLedgerDifference)}</td><td>{m.matched && m.moduleLedgerMatched ? <span className="status-badge status-success">Matched</span> : <span className="status-badge status-warning">Mismatch</span>}</td></tr>)}{!ledgerMatches.length && <tr><td colSpan={8} className="module-no-results">No supplier payables to match.</td></tr>}</tbody></table></div></section><section className="panel module-records"><div className="module-records-head"><div><h2>Debit / Credit Verification &amp; Exceptions</h2><p>{journalVerification.entries} journal entries · Total Debit {money(journalVerification.totalDebit)} · Total Credit {money(journalVerification.totalCredit)} · {journalVerification.balanced ? <span className="status-badge status-success">Balanced</span> : <span className="status-badge status-warning">Unbalanced</span>}</p></div></div><div className="module-table-wrap"><table className="module-table"><thead><tr><th>Supplier</th><th>Purchase</th><th>Exception</th></tr></thead><tbody>{exceptions.map((e, i) => <tr key={`${e.supplier}-${e.purchaseId}-${i}`}><td>{e.supplier}</td><td>{e.purchaseId}</td><td>{e.issue}</td></tr>)}{!exceptions.length && <tr><td colSpan={3} className="module-no-results">No exceptions found.</td></tr>}</tbody></table></div></section></>}</div>;
}
