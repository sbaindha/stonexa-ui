import { useMemo, useState } from "react";
import { Download, Printer } from "lucide-react";
import type { Language, Role } from "../types";
import type { GeneralPurchasePosting } from "../generalPurchaseIntegration";
import { readInventoryMovements, readJournal } from "../erpTransactions";
import { generalPurchaseOutstanding, listGeneralPurchasePayments, postGeneralPurchasePayment, type GeneralPurchasePaymentMode } from "../generalPurchasePayments";

type PurchaseRow = GeneralPurchasePosting & { gstMode?: "rate" | "manual"; gstRate?: number; notes?: string };
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number.isFinite(value) ? value : 0);
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

export function GeneralPurchaseSettlement({ purchases, language, role, version }: { purchases: PurchaseRow[]; language: Language; role: Role; version: number }) {
  const hi = language === "hi";
  const editable = role !== "worker";
  const [refresh, setRefresh] = useState(0);
  const [activeId, setActiveId] = useState("");
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState<GeneralPurchasePaymentMode>("Bank");
  const [reference, setReference] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const journal = useMemo(() => readJournal(localStorage), [refresh, version]);
  const movements = useMemo(() => readInventoryMovements(localStorage), [refresh, version]);
  const returns = useMemo(() => journal.filter(entry => entry.type === "PURCHASE_RETURN" && !journal.some(reversal => reversal.type === "REVERSAL" && reversal.reverses === entry.id)), [journal]);
  const payments = useMemo(() => listGeneralPurchasePayments(journal), [journal]);
  const outstandingRows = purchases.map(purchase => ({ purchase, outstanding: generalPurchaseOutstanding(journal, purchase.id) }));
  const totalOutstanding = outstandingRows.reduce((sum, row) => sum + row.outstanding, 0);
  const returnTotal = returns.reduce((sum, entry) => sum + (entry.lines.find(line => line.account.startsWith("Accounts Payable - "))?.debit ?? 0), 0);
  const paymentTotal = payments.reduce((sum, entry) => sum + (entry.lines.find(line => line.account.startsWith("Accounts Payable - "))?.debit ?? 0), 0);
  const exportCsv = (kind: "returns" | "payments") => {
    const entries = kind === "returns" ? returns : payments;
    const header = ["Date", "Voucher / Journal ID", "Supplier", "Description", "Debit", "Credit"];
    const data = entries.map(entry => {
      const line = entry.lines.find(item => item.account.startsWith("Accounts Payable - "));
      return [entry.date, entry.id, line?.account.replace("Accounts Payable - ", "") ?? "", entry.description, (line?.debit ?? 0).toFixed(2), (line?.credit ?? 0).toFixed(2)];
    });
    const csv = [header, ...data].map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\\r\\n");
    const url = URL.createObjectURL(new Blob(["\\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `stonexa-general-purchase-${kind}.csv`; link.click(); URL.revokeObjectURL(url);
  };
  const savePayment = () => {
    if (saving) return;
    setSaving(true);
    const purchase = purchases.find(row => row.id === activeId);
    if (!purchase) { setSaving(false); return; }
    try {
      const entry = postGeneralPurchasePayment(localStorage, purchase, { date, amount: Number(amount), mode, reference });
      setNotice(`${hi ? "भुगतान दर्ज हुआ" : "Payment recorded"} · ${money(Number(amount))} · ${entry.id}`);
      setActiveId(""); setAmount(""); setReference(""); setRefresh(value => value + 1);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Payment could not be recorded.");
    } finally {
      setSaving(false);
    }
  };
  const purchaseForEntry = (sourceId: string) => sourceId.match(/^GENERAL-PURCHASE-(?:RETURN|PAYMENT):([^:]+):/)?.[1] ?? sourceId.replace(/^GENERAL-PURCHASE:/, "");
  return <div className="general-purchase-settlement">
    {notice && <div className="module-notice" role="status">{notice}<button type="button" onClick={() => setNotice("")}>×</button></div>}
    <div className="module-stat-grid">
      <div className="stat-card"><span>General Purchase Outstanding</span><strong>{money(totalOutstanding)}</strong></div>
      <div className="stat-card"><span>Supplier Returns</span><strong>{money(returnTotal)}</strong></div>
      <div className="stat-card"><span>Supplier Payments</span><strong>{money(paymentTotal)}</strong></div>
    </div>
    <section className="panel module-records">
      <div className="module-records-head"><div><h2>{hi ? "Supplier Payment / भुगतान" : "Supplier Payments"}</h2><p>{hi ? "बिल के बकाये के विरुद्ध आंशिक या पूरा भुगतान दर्ज करें।" : "Record partial or full payment against an outstanding General Purchase bill."}</p></div></div>
      {activeId && <div className="module-form-grid">
        <label>Payment Date<input type="date" value={date} onChange={event => setDate(event.target.value)}/></label>
        <label>Amount (₹)<input type="number" min="0.01" step="0.01" value={amount} onChange={event => setAmount(event.target.value)}/></label>
        <label>Mode<select value={mode} onChange={event => setMode(event.target.value as GeneralPurchasePaymentMode)}>{["Cash","Bank","UPI","Cheque","NEFT/RTGS"].map(value => <option key={value}>{value}</option>)}</select></label>
        <label>Reference / UTR<input value={reference} maxLength={100} onChange={event => setReference(event.target.value)}/></label>
        <button type="button" className="primary-btn" onClick={savePayment} disabled={saving}>{saving ? "Saving…" : "Save Payment"}</button>
        <button type="button" className="secondary-btn" onClick={() => setActiveId("")}>Cancel</button>
      </div>}
      <div className="module-table-wrap"><table className="module-table"><thead><tr><th>Date</th><th>Supplier / Bill</th><th>Bill Total</th><th>Outstanding</th><th>Action</th></tr></thead><tbody>
        {outstandingRows.map(({purchase, outstanding}) => <tr key={purchase.id}><td>{purchase.date}</td><td>{purchase.supplier}<br/><small>{purchase.billNo || purchase.id} · {purchase.item}</small></td><td>{money(purchase.total)}</td><td>{money(outstanding)}</td><td>{editable && outstanding > 0.005 ? <button type="button" className="secondary-btn" onClick={() => { setActiveId(purchase.id); setAmount(outstanding.toFixed(2)); setDate(today()); setNotice(""); }}>Record Payment</button> : outstanding <= 0.005 ? "Paid / Settled" : "View only"}</td></tr>)}
        {!outstandingRows.length && <tr><td colSpan={5} className="module-no-results">No General Purchase bills found.</td></tr>}
      </tbody></table></div>
    </section>
    <section className="panel module-records">
      <div className="module-records-head"><div><h2>Purchase Return Register</h2><p>{returns.length} active supplier return vouchers</p></div><button type="button" className="secondary-btn" onClick={() => exportCsv("returns")}><Download size={15}/> Export CSV</button><button type="button" className="secondary-btn" onClick={() => window.print()}><Printer size={15}/> Print / PDF</button></div>
      <div className="module-table-wrap"><table className="module-table"><thead><tr><th>Return Date</th><th>Voucher</th><th>Supplier</th><th>Purchase ID</th><th>Return Details</th><th>Return Amount</th></tr></thead><tbody>
        {returns.map(entry => { const line = entry.lines.find(item => item.account.startsWith("Accounts Payable - ")); return <tr key={entry.id}><td>{entry.date}</td><td>{entry.id}</td><td>{line?.account.replace("Accounts Payable - ", "")}</td><td>{purchaseForEntry(entry.sourceId)}</td><td>{entry.description}</td><td>{money(line?.debit ?? 0)}</td></tr>; })}
        {!returns.length && <tr><td colSpan={6} className="module-no-results">No supplier returns recorded.</td></tr>}
      </tbody></table></div>
    </section>
    <section className="panel module-records">
      <div className="module-records-head"><div><h2>Supplier Payment Register</h2><p>{payments.length} active payment entries</p></div><button type="button" className="secondary-btn" onClick={() => exportCsv("payments")}><Download size={15}/> Export CSV</button></div>
      <div className="module-table-wrap"><table className="module-table"><thead><tr><th>Date</th><th>Payment ID</th><th>Supplier</th><th>Purchase ID</th><th>Narration / Mode / Ref</th><th>Amount</th></tr></thead><tbody>
        {payments.map(entry => { const line = entry.lines.find(item => item.account.startsWith("Accounts Payable - ")); return <tr key={entry.id}><td>{entry.date}</td><td>{entry.id}</td><td>{line?.account.replace("Accounts Payable - ", "")}</td><td>{purchaseForEntry(entry.sourceId)}</td><td>{entry.description}</td><td>{money(line?.debit ?? 0)}</td></tr>; })}
        {!payments.length && <tr><td colSpan={6} className="module-no-results">No supplier payments recorded.</td></tr>}
      </tbody></table></div>
    </section>
    <section className="panel module-records">
      <div className="module-records-head"><div><h2>Stock Reconciliation</h2><p>General Purchase inward and supplier-return movement totals.</p></div><button type="button" className="secondary-btn" onClick={() => setRefresh(value => value + 1)}>Refresh</button></div>
      <div className="module-table-wrap"><table className="module-table"><thead><tr><th>Purchase ID</th><th>Item</th><th>Inward</th><th>Supplier Return</th><th>Net Stock</th></tr></thead><tbody>
        {purchases.filter(p => p.category.trim().toLowerCase() !== "services" && p.unit.toLowerCase() !== "service").map(p => {
          const rows = movements.filter(m => m.itemId === p.id && (m.sourceId.startsWith(`GENERAL-PURCHASE-INWARD:${p.id}`) || m.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${p.id}:`)));
          const net = rows.reduce((sum, m) => sum + (m.movement === "IN" ? m.quantity : m.movement === "OUT" ? -m.quantity : 0), 0);
          const inward = rows.filter(m => m.sourceId.startsWith(`GENERAL-PURCHASE-INWARD:${p.id}`)).reduce((sum,m)=>sum+(m.movement === "IN" ? m.quantity : m.movement === "OUT" ? -m.quantity : 0),0);
          const returned = rows.filter(m => m.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${p.id}:`)).reduce((sum,m)=>sum+(m.movement === "OUT" ? m.quantity : m.movement === "IN" ? -m.quantity : 0),0);
          return <tr key={p.id}><td>{p.id}</td><td>{p.item}</td><td>{inward} {p.unit}</td><td>{returned} {p.unit}</td><td>{net} {p.unit}</td></tr>;
        })}
        {!purchases.length && <tr><td colSpan={5} className="module-no-results">No purchase stock records.</td></tr>}
      </tbody></table></div>
    </section>
  </div>;
}
