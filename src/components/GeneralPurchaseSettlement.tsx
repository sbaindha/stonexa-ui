import { useMemo, useState } from "react";
import { Download, Printer } from "lucide-react";
import type { Language, Role } from "../types";
import { generalPurchaseTotalOutstanding, returnGeneralPurchaseStock, reverseGeneralPurchaseReturn, type GeneralPurchasePosting } from "../generalPurchaseIntegration";
import { canDo } from "../data";
import { readInventoryMovements, readJournal, isEffectivelyReversed } from "../erpTransactions";
import { buildCsv } from "../csvExport";
import { hasCorruptFinanceStorage } from "../financeStorageIntegrity";
import { getBrowserStorage, readBrowserStorageItem } from "../browserStorage";
const showDate = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : iso;

import {
  allocateGeneralPurchaseAdvance, generalPurchaseOutstanding, generalPurchaseSupplierAdvanceBalance,
  listGeneralPurchaseAdvances, listGeneralPurchasePayments, postGeneralPurchaseAdvance, postGeneralPurchasePayment, reverseGeneralPurchaseSettlement,
  type GeneralPurchasePaymentMode,
} from "../generalPurchasePayments";

type PurchaseRow = GeneralPurchasePosting & { gstMode?: "rate" | "manual"; gstRate?: number; notes?: string };
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number.isFinite(value) ? value : 0);
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

export function GeneralPurchaseSettlement({ purchases, suppliers: supplierNames = [], language, role }: { purchases: PurchaseRow[]; suppliers?: string[]; language: Language; role: Role }) {
  const hi = language === "hi", editable = canDo(role, "purchase", "add"), canReverse = canDo(role, "purchase", "delete");
  const [, setRefresh] = useState(0), [activeId, setActiveId] = useState("");
  const [date, setDate] = useState(today), [amount, setAmount] = useState("");
  const [mode, setMode] = useState<GeneralPurchasePaymentMode>("Bank"), [reference, setReference] = useState("");
  const [notice, setNotice] = useState(""), [saving, setSaving] = useState(false);
  const [advanceOpen, setAdvanceOpen] = useState(false), [advanceSupplier, setAdvanceSupplier] = useState("");
  const [advanceAmount, setAdvanceAmount] = useState(""), [advanceMode, setAdvanceMode] = useState<GeneralPurchasePaymentMode>("Bank");
  const [advanceReference, setAdvanceReference] = useState("");
  const [adjustId, setAdjustId] = useState(""), [adjustAmount, setAdjustAmount] = useState("");
  const [returnId, setReturnId] = useState(""), [returnQuantity, setReturnQuantity] = useState("");
  // Re-read local records on each render so local refresh/version updates are reflected.
  const storage = getBrowserStorage();
  const journalStorageCorrupt = hasCorruptFinanceStorage(readBrowserStorageItem("stonexa-accounting-journal-v1", storage ?? undefined), "journal");
  const journal = journalStorageCorrupt || !storage ? [] : readJournal(storage);
  const movements = storage ? readInventoryMovements(storage) : [];
  const returns = useMemo(() => journal.filter(entry => entry.sourceModule === "general-purchase" && entry.type === "PURCHASE_RETURN" && !isEffectivelyReversed(journal, entry.id)), [journal]);
  const payments = useMemo(() => listGeneralPurchasePayments(journal), [journal]);
  const advances = useMemo(() => listGeneralPurchaseAdvances(journal), [journal]);
  const suppliers = [...new Set([...supplierNames, ...purchases.map(p => p.supplier.trim())].map(name=>name.trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const outstandingRows = purchases.map(purchase => {
    const inwardRows = movements.filter(row => row.itemId === purchase.id && row.sourceId.startsWith(`GENERAL-PURCHASE-INWARD:${purchase.id}`) && row.movement === "IN" && !isEffectivelyReversed(movements, row.id));
    const received = inwardRows.reduce((sum, row) => sum + row.quantity, 0);
    const returnRows = movements.filter(row => row.itemId === purchase.id && row.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${purchase.id}:`));
    const returned = returnRows.reduce((sum, row) => sum + (row.movement === "OUT" ? row.quantity : row.movement === "IN" ? -row.quantity : 0), 0);
    const stockAvailable = purchase.category.trim().toLowerCase() === "services" || purchase.unit.toLowerCase() === "service" ? 0 : Math.max(0, received - returned);
    return { purchase, outstanding: generalPurchaseOutstanding(journal, purchase.id), advance: generalPurchaseSupplierAdvanceBalance(journal, purchase.supplier), stockAvailable };
  });
  const totalOutstanding = generalPurchaseTotalOutstanding(journal);
  const returnTotal = returns.reduce((sum, entry) => sum + (entry.lines.find(line => line.account.startsWith("Accounts Payable - "))?.debit ?? 0), 0);
  const paymentTotal = payments.reduce((sum, entry) => sum + (entry.lines.find(line => line.account.startsWith("Accounts Payable - "))?.debit ?? 0), 0);
  const advanceTotal = advances.reduce((sum, entry) => sum + (entry.lines.find(line => line.account.startsWith("Supplier Advances - "))?.debit ?? 0), 0);
  const exportCsv = (kind: "returns" | "payments" | "advances" | "history") => {
    const entries = kind === "returns" ? returns : kind === "payments" ? payments : kind === "advances" ? advances : journal.filter(entry => entry.sourceModule === "general-purchase");
    const header = ["Date", "Journal No.", "Type", "Supplier", "Purchase No.", "Description", "Debit", "Credit"];
    const data = entries.map(entry => {
      const line = entry.lines.find(item => item.account.startsWith("Accounts Payable - ") || item.account.startsWith("Supplier Advances - "));
      return [entry.date, journalNumber(entry.id), entry.type, line?.account.replace(/^Accounts Payable - |^Supplier Advances - /, "") ?? "", purchaseNumberForSource(entry.sourceId), entry.description, (line?.debit ?? 0).toFixed(2), (line?.credit ?? 0).toFixed(2)];
    });
    const csv = buildCsv([header, ...data]);
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `stonexa-general-purchase-${kind}.csv`; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const printReturnRegister = () => {
    document.body.classList.add("stonexa-printing-return-register");
    const cleanup = () => document.body.classList.remove("stonexa-printing-return-register");
    window.addEventListener("afterprint", cleanup, { once: true });
    try { window.print(); } catch (error) { cleanup(); throw error; }
  };
  const printPurchaseHistory = () => {
    document.body.classList.add("stonexa-printing-purchase-history");
    const cleanup = () => document.body.classList.remove("stonexa-printing-purchase-history");
    window.addEventListener("afterprint", cleanup, { once: true });
    try { window.print(); } catch (error) { cleanup(); throw error; }
  };
  const printReport = (report: "advances" | "payments" | "stock") => {
    const bodyClass = `stonexa-printing-purchase-${report}`;
    document.body.classList.add(bodyClass);
    const cleanup = () => document.body.classList.remove(bodyClass);
    window.addEventListener("afterprint", cleanup, { once: true });
    try { window.print(); } catch (error) { cleanup(); throw error; }
  };
  const savePayment = () => {
    if (saving) return; setSaving(true);
    const purchase = purchases.find(row => row.id === activeId);
    if (!purchase) { setSaving(false); return; }
    try {
      const entry = postGeneralPurchasePayment(localStorage, purchase, { date, amount: Number(amount), mode, reference });
      setNotice(`${hi ? "भुगतान दर्ज हुआ" : "Payment recorded"} · ${money(Number(amount))} · ${journalNumber(entry.id)}`);
      setActiveId(""); setAmount(""); setReference(""); setRefresh(value => value + 1);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Payment could not be recorded."); }
    finally { setSaving(false); }
  };
  const saveAdvance = () => {
    if (saving) return; setSaving(true);
    try {
      const entry = postGeneralPurchaseAdvance(localStorage, { supplier: advanceSupplier, date, amount: Number(advanceAmount), mode: advanceMode, reference: advanceReference });
      setNotice(`Supplier advance recorded · ${money(Number(advanceAmount))} · ${journalNumber(entry.id)}`);
      setAdvanceOpen(false); setAdvanceAmount(""); setAdvanceReference(""); setRefresh(value => value + 1);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Advance could not be recorded."); }
    finally { setSaving(false); }
  };
  const saveAdjustment = () => {
    if (saving) return; setSaving(true);
    const purchase = purchases.find(row => row.id === adjustId);
    if (!purchase) { setSaving(false); return; }
    try {
      const entry = allocateGeneralPurchaseAdvance(localStorage, purchase, Number(adjustAmount), date);
      setNotice(`Advance adjusted against ${purchase.billNo || purchaseNumbers.get(purchase.id) || "—"} · ${money(Number(adjustAmount))} · ${journalNumber(entry.id)}`);
      setAdjustId(""); setAdjustAmount(""); setRefresh(value => value + 1);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Advance adjustment failed."); }
    finally { setSaving(false); }
  };
  const saveReturn = () => {
    if (saving) return;
    const purchase = purchases.find(row => row.id === returnId);
    if (!purchase) return;
    setSaving(true);
    try {
      const result = returnGeneralPurchaseStock(localStorage, purchase, Number(returnQuantity), date);
      setNotice(`Supplier return recorded · ${money(result.returnAmount)} · ${journalNumber(result.journal.id)}`);
      setReturnId(""); setReturnQuantity(""); setRefresh(value => value + 1);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Supplier return could not be recorded."); }
    finally { setSaving(false); }
  };
  const reverseSettlement = (entryId: string) => {
    if (!canReverse || saving) return;
    if (!window.confirm(hi ? "इस transaction को reverse करना है? Original entry delete नहीं होगी; reversal audit history में दर्ज होगा।" : "Reverse this transaction? The original entry will remain and the reversal will be added to the audit history.")) return;
    setSaving(true);
    try {
      const original = journal.find(entry => entry.id === entryId);
      const reversalNo = original?.type === "PURCHASE_RETURN"
        ? reverseGeneralPurchaseReturn(localStorage, entryId, today()).journal.documentNo
        : reverseGeneralPurchaseSettlement(localStorage, entryId, today()).documentNo;
      setNotice(`Transaction reversed · ${journalNumber(entryId)} · ${reversalNo || "RV"}`);
      setRefresh(value => value + 1);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Transaction reversal failed."); }
    finally { setSaving(false); }
  };
  const purchaseForEntry = (sourceId: string) => sourceId.match(/^GENERAL-PURCHASE-(?:RETURN|PAYMENT|ADVANCE-ALLOCATION):([^:]+):/)?.[1] ?? sourceId.match(/^GENERAL-PURCHASE:(.+?)(?::REV:|$)/)?.[1] ?? sourceId.replace(/^GENERAL-PURCHASE:/, "");
  const accountLine = (entry: typeof journal[number]) => entry.lines.find(line => line.account.startsWith("Accounts Payable - ") || line.account.startsWith("Supplier Advances - "));
  // Human-readable numbers are presentation-only; original IDs remain unchanged for accounting links.
  const purchaseNumbers = useMemo(() => new Map(purchases.map(purchase => [purchase.id, purchase.documentNo || "—"])), [purchases]);
  const journalNumbers = useMemo(() => new Map(journal.map(entry => [entry.id, entry.documentNo ?? "—"])), [journal]);
  const journalNumber = (id: string) => journalNumbers.get(id) ?? "—";
  const purchaseNumberForSource = (sourceId: string) => purchaseNumbers.get(purchaseForEntry(sourceId)) ?? "—";
  if (journalStorageCorrupt) return <div className="general-purchase-settlement"><div className="module-notice" role="alert">Accounting journal data is malformed. General Purchase settlement, returns, advances and payment history are temporarily blocked. Original browser data has not been overwritten; restore a verified backup before continuing.</div></div>;
  return <div className="general-purchase-settlement">
    {notice && <div className="module-notice" role="status">{notice}<button type="button" onClick={() => setNotice("")}>×</button></div>}
    <div className="module-stat-grid">
      <div className="stat-card"><span>General Purchase Outstanding</span><strong>{money(totalOutstanding)}</strong></div>
      <div className="stat-card"><span>Supplier Returns</span><strong>{money(returnTotal)}</strong></div>
      <div className="stat-card"><span>Supplier Payments</span><strong>{money(paymentTotal)}</strong></div>
      <div className="stat-card"><span>Supplier Advances Paid</span><strong>{money(advanceTotal)}</strong></div>
    </div>
    <section className="panel module-records">
      <div className="module-records-head"><div><h2>Supplier Payment / भुगतान</h2><p>Record partial or full payment against an outstanding General Purchase bill.</p></div>
        {editable && <button type="button" className="secondary-btn" onClick={() => {setAdvanceOpen(value=>!value);setAdvanceSupplier(suppliers[0]??"");}}> {advanceOpen ? "Close Advance" : "Record Supplier Advance"} </button>}
      </div>
      {advanceOpen && <div className="module-form-grid">
        <label>Supplier<input list="general-purchase-supplier-suggestions" value={advanceSupplier} onChange={event=>setAdvanceSupplier(event.target.value)} placeholder="Enter supplier name" maxLength={120} required/><datalist id="general-purchase-supplier-suggestions">{suppliers.map(name=><option key={name} value={name}/>)}</datalist></label>
        <label>Advance Date<input type="date" max={today()} value={date} onChange={event=>setDate(event.target.value)}/></label>
        <label>Advance Amount (₹)<input type="number" min="0.01" step="0.01" value={advanceAmount} onChange={event=>setAdvanceAmount(event.target.value)}/></label>
        <label>Mode<select value={advanceMode} onChange={event=>setAdvanceMode(event.target.value as GeneralPurchasePaymentMode)}>{["Cash","Bank","UPI","Cheque","NEFT/RTGS"].map(value=><option key={value}>{value}</option>)}</select></label>
        <label>Reference / UTR<input value={advanceReference} maxLength={100} required={advanceMode !== "Cash"} onChange={event=>setAdvanceReference(event.target.value)}/></label>
        <button type="button" className="primary-btn" onClick={saveAdvance} disabled={saving || !advanceSupplier.trim()}>{saving?"Saving…":"Save Supplier Advance"}</button>
      </div>}
      {activeId && <div className="module-form-grid">
        <label>Payment Date<input type="date" min={purchases.find(row=>row.id===activeId)?.date} max={today()} value={date} onChange={event=>setDate(event.target.value)}/></label>
        <label>Amount (₹)<input type="number" min="0.01" step="0.01" value={amount} onChange={event=>setAmount(event.target.value)}/></label>
        <label>Mode<select value={mode} onChange={event=>setMode(event.target.value as GeneralPurchasePaymentMode)}>{["Cash","Bank","UPI","Cheque","NEFT/RTGS"].map(value=><option key={value}>{value}</option>)}</select></label>
        <label>Reference / UTR<input value={reference} maxLength={100} required={mode !== "Cash"} onChange={event=>setReference(event.target.value)}/></label>
        <button type="button" className="primary-btn" onClick={savePayment} disabled={saving}>{saving?"Saving…":"Save Payment"}</button>
        <button type="button" className="secondary-btn" onClick={()=>setActiveId("")}>Cancel</button>
      </div>}
      <div className="module-table-wrap"><table className="module-table num-3 num-4 num-5"><thead><tr><th>Date</th><th>Supplier / Bill</th><th>Bill Total</th><th>Outstanding</th><th>Advance Available</th><th>Action</th></tr></thead><tbody>
        {outstandingRows.map(({purchase,outstanding,advance,stockAvailable})=><tr key={purchase.id}><td className="cell-date">{showDate(purchase.date)}</td><td>{purchase.supplier}<br/><small>{purchase.billNo || purchaseNumbers.get(purchase.id) || "—"} · {purchase.item}</small></td><td>{money(purchase.total)}</td><td>{money(outstanding)}</td><td>{money(advance)}</td><td>{editable ? <div className="module-action-group">
          {outstanding>0.005 && <button type="button" className="secondary-btn" onClick={()=>{setActiveId(purchase.id);setAmount(outstanding.toFixed(2));setDate(today());setNotice("");}}>Record Payment</button>}
          {advance>0.005 && outstanding>0.005 && <button type="button" className="secondary-btn" onClick={()=>{setAdjustId(purchase.id);setAdjustAmount(Math.min(advance,outstanding).toFixed(2));setDate(today());}}>Adjust Advance</button>}
          {stockAvailable>0.0005 && <button type="button" className="secondary-btn" onClick={()=>{setReturnId(purchase.id);setReturnQuantity(stockAvailable.toFixed(3));setDate(today());setNotice("");}}>Return Stock · {stockAvailable} {purchase.unit}</button>}
          {outstanding<=0.005 && stockAvailable<=0.0005 ? "Paid / Settled" : null}
        </div> : "View only"}</td></tr>)}
        {!outstandingRows.length&&<tr><td colSpan={6} className="module-no-results">No General Purchase bills found.</td></tr>}
      </tbody></table></div>
      {returnId && <div className="module-form-grid">
        <label>Return Date<input type="date" min={purchases.find(row=>row.id===returnId)?.date} max={today()} value={date} onChange={event=>setDate(event.target.value)}/></label>
        <label>Return Quantity<input type="number" min="0.001" step="0.001" value={returnQuantity} onChange={event=>setReturnQuantity(event.target.value)}/></label>
        <button type="button" className="primary-btn" onClick={saveReturn} disabled={saving || !(Number(returnQuantity)>0)}>{saving?"Saving…":"Record Supplier Return"}</button>
        <button type="button" className="secondary-btn" onClick={()=>{setReturnId("");setReturnQuantity("");}}>Cancel</button>
      </div>}
      {adjustId && <div className="module-form-grid">
        <label>Adjustment Date<input type="date" min={purchases.find(row=>row.id===adjustId)?.date} max={today()} value={date} onChange={event=>setDate(event.target.value)}/></label>
        <label>Adjustment Amount (₹)<input type="number" min="0.01" step="0.01" value={adjustAmount} onChange={event=>setAdjustAmount(event.target.value)}/></label>
        <button type="button" className="primary-btn" onClick={saveAdjustment} disabled={saving}>{saving?"Saving…":"Apply Advance to Bill"}</button>
        <button type="button" className="secondary-btn" onClick={()=>setAdjustId("")}>Cancel</button>
      </div>}
    </section>
    <section className="panel module-records stonexa-print-target-advances">
      <div className="module-records-head"><div><h2>Supplier Advance Register</h2><p>{advances.length} active advance entries</p></div><button type="button" className="secondary-btn" onClick={()=>exportCsv("advances")}><Download size={15}/> Export CSV</button><button type="button" className="secondary-btn" onClick={()=>printReport("advances")}><Printer size={15}/> Print / PDF</button></div>
      <div className="module-table-wrap"><table className="module-table num-5 num-6"><thead><tr><th>Date</th><th>Advance No.</th><th>Supplier</th><th>Narration / Mode / Ref</th><th>Advance Amount</th><th>Supplier Available Balance</th></tr></thead><tbody>
        {advances.map(entry=>{const line=accountLine(entry);const supplier=line?.account.replace("Supplier Advances - ","")??"";return <tr key={entry.id}><td className="cell-date">{showDate(entry.date)}</td><td>{journalNumber(entry.id)}</td><td>{supplier}</td><td>{entry.description}</td><td>{money(line?.debit??0)}</td><td>{money(generalPurchaseSupplierAdvanceBalance(journal,supplier))}</td></tr>;})}
        {!advances.length&&<tr><td colSpan={6} className="module-no-results">No supplier advances recorded.</td></tr>}
      </tbody></table></div>
    </section>
    <section className="panel module-records stonexa-print-target">
      <div className="module-records-head"><div><h2>Purchase Return Register</h2><p>{returns.length} active supplier return vouchers</p></div><button type="button" className="secondary-btn" onClick={()=>exportCsv("returns")}><Download size={15}/> Export CSV</button><button type="button" className="secondary-btn" onClick={printReturnRegister}><Printer size={15}/> Print / PDF</button></div>
      <div className="module-table-wrap"><table className="module-table num-6"><thead><tr><th>Return Date</th><th>Return No.</th><th>Supplier</th><th>Purchase No.</th><th>Return Details</th><th>Return Amount</th></tr></thead><tbody>
        {returns.map(entry=>{const line=accountLine(entry);return <tr key={entry.id}><td className="cell-date">{showDate(entry.date)}</td><td>{journalNumber(entry.id)}</td><td>{line?.account.replace("Accounts Payable - ","")}</td><td>{purchaseNumberForSource(entry.sourceId)}</td><td>{entry.description}</td><td>{money(line?.debit??0)}</td></tr>;})}
        {!returns.length&&<tr><td colSpan={6} className="module-no-results">No supplier returns recorded.</td></tr>}
      </tbody></table></div>
    </section>
    <section className="panel module-records stonexa-print-target-payments">
      <div className="module-records-head"><div><h2>Supplier Payment Register</h2><p>{payments.length} active payment entries</p></div><button type="button" className="secondary-btn" onClick={()=>exportCsv("payments")}><Download size={15}/> Export CSV</button><button type="button" className="secondary-btn" onClick={()=>printReport("payments")}><Printer size={15}/> Print / PDF</button></div>
      <div className="module-table-wrap"><table className="module-table num-6"><thead><tr><th>Date</th><th>Payment No.</th><th>Supplier</th><th>Purchase No.</th><th>Narration / Mode / Ref</th><th>Amount</th></tr></thead><tbody>
        {payments.map(entry=>{const line=accountLine(entry);return <tr key={entry.id}><td className="cell-date">{showDate(entry.date)}</td><td>{journalNumber(entry.id)}</td><td>{line?.account.replace("Accounts Payable - ","")}</td><td>{purchaseNumberForSource(entry.sourceId)}</td><td>{entry.description}</td><td>{money(line?.debit??0)}</td></tr>;})}
        {!payments.length&&<tr><td colSpan={6} className="module-no-results">No supplier payments recorded.</td></tr>}
      </tbody></table></div>
    </section>
    <section className="panel module-records stonexa-print-target-history">
      <div className="module-records-head"><div><h2>Complete Purchase Transaction History</h2><p>Original bills, returns, payments, advance adjustments and reversals · {journal.filter(entry=>entry.sourceModule==="general-purchase").length} journal entries</p></div><button type="button" className="secondary-btn" onClick={()=>exportCsv("history")}><Download size={15}/> Export Full History</button><button type="button" className="secondary-btn" onClick={printPurchaseHistory}><Printer size={15}/> Print / PDF</button></div>
      <div className="module-table-wrap"><table className="module-table num-7 num-8"><thead><tr><th>Date</th><th>Type</th><th>Journal No.</th><th>Purchase / Source</th><th>Supplier / Account</th><th>Description</th><th>Debit</th><th>Credit</th><th>Action</th></tr></thead><tbody>
        {journal.filter(entry=>entry.sourceModule==="general-purchase").slice().sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt.localeCompare(a.createdAt)).map(entry=>{const line=accountLine(entry);const reversible=["PURCHASE_PAYMENT","PURCHASE_ADVANCE","PURCHASE_ADVANCE_ADJUSTMENT","PURCHASE_RETURN"].includes(entry.type);const reversed=isEffectivelyReversed(journal,entry.id);return <tr key={entry.id}><td className="cell-date">{showDate(entry.date)}</td><td>{entry.type}</td><td>{journalNumber(entry.id)}</td><td>{purchaseNumberForSource(entry.sourceId)}</td><td>{line?.account??"—"}</td><td>{entry.description}</td><td>{money(line?.debit??0)}</td><td>{money(line?.credit??0)}</td><td>{canReverse&&reversible&&!reversed?<button type="button" className="secondary-btn" disabled={saving} onClick={()=>reverseSettlement(entry.id)}>Reverse</button>:reversed?"Reversed":"—"}</td></tr>;})}
        {!journal.some(entry=>entry.sourceModule==="general-purchase")&&<tr><td colSpan={9} className="module-no-results">No General Purchase history found.</td></tr>}
      </tbody></table></div>
    </section>
    <section className="panel module-records stonexa-print-target-stock">
      <div className="module-records-head"><div><h2>Stock Reconciliation</h2><p>General Purchase inward and supplier-return movement totals.</p></div><button type="button" className="secondary-btn" onClick={()=>setRefresh(value=>value+1)}>Refresh</button><button type="button" className="secondary-btn" onClick={()=>printReport("stock")}><Printer size={15}/> Print / PDF</button></div>
      <div className="module-table-wrap"><table className="module-table num-3 num-4 num-5"><thead><tr><th>Purchase No.</th><th>Item</th><th>Inward</th><th>Supplier Return</th><th>Net Stock</th></tr></thead><tbody>
        {purchases.filter(p=>p.category.trim().toLowerCase()!=="services"&&p.unit.toLowerCase()!=="service").map(p=>{const rows=movements.filter(m=>m.itemId===p.id&&(m.sourceId.startsWith(`GENERAL-PURCHASE-INWARD:${p.id}`)||m.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${p.id}:`)));const net=rows.reduce((sum,m)=>sum+(m.movement==="IN"?m.quantity:m.movement==="OUT"?-m.quantity:0),0);const inward=rows.filter(m=>m.sourceId.startsWith(`GENERAL-PURCHASE-INWARD:${p.id}`)).reduce((sum,m)=>sum+(m.movement==="IN"?m.quantity:m.movement==="OUT"?-m.quantity:0),0);const returned=rows.filter(m=>m.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${p.id}:`)).reduce((sum,m)=>sum+(m.movement==="OUT"?m.quantity:m.movement==="IN"?-m.quantity:0),0);return <tr key={p.id}><td>{purchaseNumbers.get(p.id) ?? "—"}</td><td>{p.item}</td><td>{inward} {p.unit}</td><td>{returned} {p.unit}</td><td>{net} {p.unit}</td></tr>;})}
        {!purchases.length&&<tr><td colSpan={5} className="module-no-results">No purchase stock records.</td></tr>}
      </tbody></table></div>
    </section>
  </div>;
}
