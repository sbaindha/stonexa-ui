import { money } from "../format";
import { useState, type FormEvent } from "react";
import { Plus, Save, Trash2, CircleAlert } from "lucide-react";
import type { Language, Role } from "../types";
import { canDo } from "../data";
import { isValidDateOnly } from "../blockPurchaseIntegrity";
import { isFutureDate, isPositiveNumber, isNonNegativeNumber } from "../validation";
import { draftBills, phase2Summary, validatePhase2, type GstTreatment, type Phase2Bill, type Phase2PurchaseDraft, type PurchaseReturn, type SupplierAdjustmentNote, type PurchaseTrip } from "../phase2Purchase";
import Modal from "./Modal";

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const uid = (prefix: string) => `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
type Tab = "bills" | "trips" | "returns" | "notes";
const emptyBill = (): Omit<Phase2Bill, "savedAt"> => ({ invoiceNo: "", billDate: today(), taxableAmount: "", discount: "0", roundOff: "0", gstRate: "0", gstMode: "rate", gstAmount: "0", gstTreatment: "taxable", itcEligible: true, tdsRate: "0", tdsSection: "", freightMode: "purchase_bill", freight: "0", loadingExpense: "0", royalty: "0", otherExpense: "0", notes: "" });
const emptyTrip = (): Omit<PurchaseTrip, "id"> => ({ date: today(), vehicleNo: "", grossWeightTon: "", tareWeightTon: "", freight: "0", royalty: "0", loadingExpense: "0", otherExpense: "0", blockIds: [], notes: "" });
const emptyReturn = (): Omit<PurchaseReturn, "id" | "createdAt"> => ({ date: today(), blockId: "", weightTon: "", amount: "", reason: "" });
const emptyNote = (): Omit<SupplierAdjustmentNote, "id" | "createdAt"> => ({ kind: "CREDIT", number: "", date: today(), billId: "", amount: "", reason: "" });

export function PurchasePhase2Panel({ language, role, draft, allDrafts, onSave, onClose }: {
  language: Language; role: Role; draft: Phase2PurchaseDraft; allDrafts: Phase2PurchaseDraft[];
  onSave: (next: Phase2PurchaseDraft) => void; onClose: () => void;
}) {
  const hi = language === "hi";
  const editable = canDo(role, "purchase", "add");
  const [tab, setTab] = useState<Tab>("bills");
  const [notice, setNotice] = useState("");
  const [bill, setBill] = useState(emptyBill);
  const [trip, setTrip] = useState(emptyTrip);
  const [ret, setRet] = useState(emptyReturn);
  const [note, setNote] = useState(emptyNote);
  const bills = draftBills(draft);
  const summary = phase2Summary(draft);
  const warnings = validatePhase2(draft, allDrafts);
  const blocks = draft.blocks || [];
  const fail = (message: string) => { setNotice(message); return false; };
  const validDate = (v: string) => v.trim() !== "" && isValidDateOnly(v) && !isFutureDate(v);
  const commit = (next: Phase2PurchaseDraft, message: string) => {
    const found = validatePhase2(next, allDrafts);
    if (found.length) return fail(hi ? `सेव नहीं हुआ: ${found[0]}` : `Not saved: ${found[0]}`);
    onSave({ ...next, supplierBill: (next.supplierBills && next.supplierBills.length) ? draftBills(next)[0] : (next.supplierBills ? undefined : next.supplierBill) });
    setNotice(message);
  };

  const addBill = (event: FormEvent) => {
    event.preventDefault();
    if (!editable) return;
    if (!bill.invoiceNo?.trim() || !validDate(bill.billDate || "") || !isPositiveNumber(bill.taxableAmount ?? "")) return fail(hi ? "Invoice नंबर, तारीख और सटीक Taxable राशि दर्ज करें।" : "Enter invoice number, valid date and positive taxable amount.");
    if (!isNonNegativeNumber(bill.gstRate ?? "0") || Number(bill.gstRate) > 100 || !isNonNegativeNumber(bill.gstAmount ?? "0") || !isNonNegativeNumber(bill.tdsRate || "0") || Number(bill.tdsRate || "0") > 100) return fail(hi ? "GST / TDS दर 0–100 के बीच होनी चाहिए।" : "GST and TDS rates must be between 0 and 100.");
    if (Number(bill.taxableAmount) > 100000000) return fail(hi ? "Taxable राशि बहुत अधिक है।" : "Taxable amount is too large.");
    const discountNum = Number(bill.discount || 0); const roundOffNum = Number(bill.roundOff || 0);
    if (!Number.isFinite(discountNum) || discountNum < 0 || discountNum > Number(bill.taxableAmount)) return fail(hi ? "Discount taxable राशि से अधिक नहीं हो सकता।" : "Discount cannot exceed taxable amount.");
    if (!Number.isFinite(roundOffNum) || Math.abs(roundOffNum) > 100000000) return fail(hi ? "Round-off राशि अमान्य है।" : "Round-off amount is invalid.");
    const nextBill: Phase2Bill = { ...bill, invoiceNo: bill.invoiceNo.trim(), savedAt: new Date().toISOString() };
    const nextBills = [...bills, nextBill];
    commit({ ...draft, supplierBills: nextBills }, hi ? "Supplier bill जोड़ दिया गया।" : "Supplier bill added.");
    if (!validatePhase2({ ...draft, supplierBills: nextBills }, allDrafts).length) setBill(emptyBill());
  };
  const addTrip = (event: FormEvent) => {
    event.preventDefault();
    if (!editable) return;
    if (!validDate(trip.date) || !trip.vehicleNo.trim() || !trip.blockIds.length) return fail(hi ? "Trip तारीख, गाड़ी नंबर और कम से कम एक ब्लॉक चुनें।" : "Enter trip date, vehicle number and select at least one block.");
    const next: PurchaseTrip = { ...trip, id: uid("TRIP"), vehicleNo: trip.vehicleNo.trim(), blockIds: trip.blockIds };
    commit({ ...draft, trips: [...(draft.trips || []), next] }, hi ? "Trip जोड़ दी गई।" : "Trip added.");
    if (!validatePhase2({ ...draft, trips: [...(draft.trips || []), next] }, allDrafts).length) setTrip(emptyTrip());
  };
  const addReturn = (event: FormEvent) => {
    event.preventDefault();
    if (!editable) return;
    if (!validDate(ret.date) || !ret.blockId || !isPositiveNumber(ret.weightTon) || !isPositiveNumber(ret.amount) || !ret.reason.trim()) return fail(hi ? "रिटर्न तारीख, ब्लॉक, वजन, राशि और कारण दर्ज करें।" : "Enter return date, block, weight, amount and reason.");
    const next: PurchaseReturn = { ...ret, id: uid("RET"), createdAt: new Date().toISOString() };
    commit({ ...draft, purchaseReturns: [...(draft.purchaseReturns || []), next] }, hi ? "Purchase return दर्ज हो गया।" : "Purchase return recorded.");
    if (!validatePhase2({ ...draft, purchaseReturns: [...(draft.purchaseReturns || []), next] }, allDrafts).length) setRet(emptyReturn());
  };
  const addNote = (event: FormEvent) => {
    event.preventDefault();
    if (!editable) return;
    if (!note.number.trim() || !validDate(note.date) || !isPositiveNumber(note.amount) || !note.reason.trim()) return fail(hi ? "नोट नंबर, तारीख, राशि और कारण दर्ज करें।" : "Enter note number, date, amount and reason.");
    const next: SupplierAdjustmentNote = { ...note, id: uid("NOTE"), number: note.number.trim(), createdAt: new Date().toISOString() };
    commit({ ...draft, supplierNotes: [...(draft.supplierNotes || []), next] }, hi ? "Debit/Credit note दर्ज हो गया।" : "Debit/Credit note recorded.");
    if (!validatePhase2({ ...draft, supplierNotes: [...(draft.supplierNotes || []), next] }, allDrafts).length) setNote(emptyNote());
  };
  const remove = (key: "supplierBills" | "trips" | "purchaseReturns" | "supplierNotes", id: string, label: string) => {
    if (!editable) return;
    const current = key === "supplierBills" ? bills : (draft[key] || []);
    const filtered = key === "supplierBills" ? bills.filter((_, i) => String(i) !== id) : current.filter(item => (item as { id: string }).id !== id);
    const nextDraft: Phase2PurchaseDraft = { ...draft, [key]: filtered };
    const nextSummary = phase2Summary(nextDraft);
    const supplierPaid = (draft.payments || []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const transporterPaid = (draft.transporterPayments || []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    if (nextSummary.netSupplierPayable + 0.005 < supplierPaid || nextSummary.transporterPayable + 0.005 < transporterPaid) return fail(hi ? "पहले से भुगतान राशि बिल राशि से अधिक हो जाएगी; हटाया नहीं गया।" : "Removing would make this bill less than the amount already paid; not removed.");
    if (!window.confirm(hi ? `${label} हटाएँ?` : `Remove ${label}?`)) return;
    commit(nextDraft, hi ? "रिकॉर्ड हटाया गया।" : "Record removed.");
  };

  const [helpOpen, setHelpOpen] = useState(false);

  const closePanel = () => {
    if ((bill.invoiceNo || "").trim() || trip.vehicleNo.trim() || ret.reason.trim() || note.number.trim()) {
      if (!window.confirm(hi ? "अधूरा फॉर्म बंद करने से दर्ज जानकारी खो जाएगी। बंद करें?" : "Closing will discard the incomplete form entry. Close?")) return;
    }
    onClose();
  };

  return <><Modal className="bp-bill-modal" title={hi ? "चरण 8 · बिल, ट्रिप, रिटर्न व नोट्स" : "Step 8 · Bills, Trips, Returns & Notes"} description={`${draft.id || ""} · ${draft.supplier || ""}`} labelledBy="bp-phase2-title" describedBy="bp-phase2-description" closeLabel={hi ? "बंद करें" : "Close"} onClose={closePanel} onHelp={() => setHelpOpen(true)} helpLabel={hi ? "मदद" : "Help"} footer={<button type="button" className="primary-btn" onClick={closePanel}>{hi ? "पूर्ण" : "Done"}</button>}>
    <nav className="bp-stepnav" aria-label={hi ? "बिल व ट्रिप टैब" : "Bills & Trips tabs"}>{(["bills", "trips", "returns", "notes"] as Tab[]).map(item => <button key={item} type="button" className={tab === item ? "active" : ""} onClick={() => { setTab(item); setNotice(""); }}>{hi ? { bills: "कई बिल", trips: "कई ट्रिप", returns: "रिटर्न", notes: "Debit / Credit" }[item] : { bills: "Multiple Bills", trips: "Multiple Trips", returns: "Purchase Returns", notes: "Debit / Credit Notes" }[item]}</button>)}</nav>
    <div className="bp-bill-summary">
      <span>{hi ? "बिल" : "Bills"}<strong>{bills.length}</strong></span>
      <span>{hi ? "कुल GST" : "Total GST"}<strong>{money(summary.gst)}</strong></span>
      <span>{hi ? "ट्रिप खर्च" : "Trip Expenses"}<strong>{money(summary.trips.sharedExpense)}</strong></span>
      <span>{hi ? "ITC" : "ITC"}<strong>{money(summary.itc)}</strong></span>
      <span>TDS<strong>{money(summary.tds)}</strong></span>
      <span>{hi ? "रिटर्न" : "Returns"}<strong>{money(summary.purchaseReturns)}</strong></span>
      <span>{hi ? "Debit / Credit" : "Debit / Credit"}<strong>{money(summary.debitNotes)} / {money(summary.creditNotes)}</strong></span>
      <span className="bp-bill-grand-total">{hi ? "शुद्ध देय / बकाया" : "Net Payable / Outstanding"}<strong>{money(summary.netSupplierPayable)} / {money(summary.supplierOutstanding)}</strong></span>
    </div>
    {warnings.length > 0 && <div className="module-notice" role="alert"><CircleAlert size={16}/><span>{warnings.join(" · ")}</span></div>}
    {notice && <p className="bp-inline-notice" role="status">{notice}</p>}

    {tab === "bills" && <>
      <form className="bp-bill-form-grid" onSubmit={addBill}>
        <label>{hi ? "Supplier Invoice No." : "Supplier Invoice No."} *<input value={bill.invoiceNo} maxLength={80} onChange={e => setBill(old => ({ ...old, invoiceNo: e.target.value }))}/></label>
        <label>{hi ? "बिल तारीख" : "Bill Date"} *<input type="date" value={bill.billDate} onChange={e => setBill(old => ({ ...old, billDate: e.target.value }))}/></label>
        <label>{bill.gstInclusive ? (hi ? "राशि (GST सहित ₹)" : "Amount incl. GST (₹)") : (hi ? "Taxable राशि (₹)" : "Taxable Amount (₹)")} *<input type="number" min="0.01" step="0.01" value={bill.taxableAmount} onChange={e => setBill(old => ({ ...old, taxableAmount: e.target.value }))}/></label>
        <label className="bp-checkbox-label"><input type="checkbox" checked={!!bill.gstInclusive} onChange={e => setBill(old => ({ ...old, gstInclusive: e.target.checked }))}/>{hi ? "राशि में GST शामिल है" : "Amount includes GST"}</label><label>{hi ? "Discount (₹)" : "Discount (₹)"}<input type="number" min="0" step="0.01" value={bill.discount || "0"} onChange={e => setBill(old => ({ ...old, discount: e.target.value }))}/></label>
        <label>{hi ? "Round Off (₹)" : "Round Off (₹)"}<input type="number" step="0.01" value={bill.roundOff || "0"} onChange={e => setBill(old => ({ ...old, roundOff: e.target.value }))}/></label>
        <label>GST Calculation<select value={bill.gstMode || "rate"} onChange={e => setBill(old => ({ ...old, gstMode: e.target.value as "rate" | "manual", gstInclusive: e.target.value === "manual" ? false : old.gstInclusive }))}><option value="rate">Calculate by GST %</option><option value="manual">Enter GST amount manually</option></select></label>{(bill.gstMode || "rate") === "manual" ? <label>GST Amount (₹)<input type="number" min="0" step="0.01" value={bill.gstAmount || "0"} onChange={e => setBill(old => ({ ...old, gstAmount: e.target.value }))}/></label> : <label>GST Rate (%)<input type="number" min="0" max="100" step="0.01" value={bill.gstRate} onChange={e => setBill(old => ({ ...old, gstRate: e.target.value }))}/></label>}
        <label>{hi ? "GST Treatment" : "GST Treatment"}<select value={bill.gstTreatment} onChange={e => setBill(old => ({ ...old, gstTreatment: e.target.value as GstTreatment }))}><option value="taxable">Taxable</option><option value="exempt">Exempt</option><option value="zero_rated">Zero-rated</option><option value="composition">Composition</option></select></label>
        <label>{hi ? "ITC पात्रता" : "ITC Eligibility"}<select value={String(bill.itcEligible ?? true)} onChange={e => setBill(old => ({ ...old, itcEligible: e.target.value === "true" }))}><option value="true">Eligible</option><option value="false">Blocked</option></select></label>
        <label>TDS Rate (%)<input type="number" min="0" max="100" step="0.01" value={bill.tdsRate || "0"} onChange={e => setBill(old => ({ ...old, tdsRate: e.target.value }))}/></label>
        <label>TDS Section<input value={bill.tdsSection || ""} maxLength={40} placeholder="194Q / 194C" onChange={e => setBill(old => ({ ...old, tdsSection: e.target.value }))}/></label>
        <label>{hi ? "Freight Billing" : "Freight Billing"}<select value={bill.freightMode || "purchase_bill"} onChange={e => setBill(old => ({ ...old, freightMode: e.target.value as "purchase_bill" | "transporter_bill" }))}><option value="purchase_bill">Included in Supplier Bill</option><option value="transporter_bill">Separate Transporter Bill</option></select></label>
        <label>Freight (₹)<input type="number" min="0" step="0.01" value={bill.freight || "0"} onChange={e => setBill(old => ({ ...old, freight: e.target.value }))}/></label>
        {bill.freightMode === "transporter_bill" && <>
          <label>{hi ? "Transporter नाम" : "Transporter Name"}<input value={bill.transporterName || ""} maxLength={120} onChange={e => setBill(old => ({ ...old, transporterName: e.target.value }))}/></label>
          <label>{hi ? "Transporter बिल नंबर" : "Transporter Bill No."}<input value={bill.transporterBillNo || ""} maxLength={80} onChange={e => setBill(old => ({ ...old, transporterBillNo: e.target.value }))}/></label>
        </>}
        <label>{hi ? "Loading खर्च (₹)" : "Loading Expense (₹)"}<input type="number" min="0" step="0.01" value={bill.loadingExpense || "0"} onChange={e => setBill(old => ({ ...old, loadingExpense: e.target.value }))}/></label>
        <label>{hi ? "Royalty (₹)" : "Royalty (₹)"}<input type="number" min="0" step="0.01" value={bill.royalty || "0"} onChange={e => setBill(old => ({ ...old, royalty: e.target.value }))}/></label>
        <label>{hi ? "अन्य खर्च (₹)" : "Other Expense (₹)"}<input type="number" min="0" step="0.01" value={bill.otherExpense || "0"} onChange={e => setBill(old => ({ ...old, otherExpense: e.target.value }))}/></label>
        <button type="submit" className="primary-btn" disabled={!editable}><Plus size={14}/>{hi ? "बिल जोड़ें" : "Add Bill"}</button>
      </form>
      <div className="bp-block-table-wrap"><table className="module-table"><thead><tr><th>Invoice</th><th>Date</th><th>Taxable</th><th>GST</th><th>ITC</th><th>TDS</th><th>{hi ? "शुद्ध देय" : "Net Payable"}</th><th>{hi ? "कार्रवाई" : "Action"}</th></tr></thead><tbody>{summary.bills.map((item, index) => <tr key={`${item.invoiceNo}-${index}`}><td>{item.invoiceNo}</td><td>{item.billDate}</td><td>{money(item.taxable)}</td><td>{money(item.gst)}</td><td>{money(item.itc)}</td><td>{money(item.tds)}</td><td>{money(item.supplierPayable)}</td><td><button type="button" className="text-link danger-link" disabled={!editable} onClick={() => remove("supplierBills", String(index), item.invoiceNo || "")}><Trash2 size={13}/>{hi ? "हटाएँ" : "Remove"}</button></td></tr>)}{!bills.length && <tr><td colSpan={8} className="module-no-results">{hi ? "अभी कोई supplier bill नहीं।" : "No supplier bills yet."}</td></tr>}</tbody></table></div>
    </>}

    {tab === "trips" && <>
      <form className="bp-bill-form-grid" onSubmit={addTrip}>
        <label>{hi ? "ट्रिप तारीख" : "Trip Date"} *<input type="date" value={trip.date} onChange={e => setTrip(old => ({ ...old, date: e.target.value }))}/></label>
        <label>{hi ? "गाड़ी नंबर" : "Vehicle No."} *<input value={trip.vehicleNo} maxLength={30} onChange={e => setTrip(old => ({ ...old, vehicleNo: e.target.value }))}/></label>
        <label>Gross (TON)<input type="number" min="0" step="0.001" value={trip.grossWeightTon || ""} onChange={e => setTrip(old => ({ ...old, grossWeightTon: e.target.value }))}/></label>
        <label>Tare (TON)<input type="number" min="0" step="0.001" value={trip.tareWeightTon || ""} onChange={e => setTrip(old => ({ ...old, tareWeightTon: e.target.value }))}/></label>
        <label>Freight (₹)<input type="number" min="0" step="0.01" value={trip.freight || "0"} onChange={e => setTrip(old => ({ ...old, freight: e.target.value }))}/></label>
        <label>Royalty (₹)<input type="number" min="0" step="0.01" value={trip.royalty || "0"} onChange={e => setTrip(old => ({ ...old, royalty: e.target.value }))}/></label>
        <label>Loading + Other (₹)<input type="number" min="0" step="0.01" value={trip.loadingExpense || "0"} onChange={e => setTrip(old => ({ ...old, loadingExpense: e.target.value }))}/></label>
        <label className="full-width">{hi ? "इस ट्रिप के ब्लॉक" : "Blocks on this trip"} *<div className="bp-trip-block-picker">{blocks.map(block => <label key={block.id}><input type="checkbox" checked={trip.blockIds.includes(block.id)} onChange={e => setTrip(old => ({ ...old, blockIds: e.target.checked ? [...old.blockIds, block.id] : old.blockIds.filter(id => id !== block.id) }))}/>{block.permanentBlockId || block.supplierMark || block.id} ({block.weightTon || "—"} TON)</label>)}</div></label>
        <button type="submit" className="primary-btn" disabled={!editable}><Plus size={14}/>{hi ? "ट्रिप जोड़ें" : "Add Trip"}</button>
      </form>
      <div className="bp-block-table-wrap"><table className="module-table"><thead><tr><th>ID</th><th>Date</th><th>Vehicle</th><th>TON</th><th>{hi ? "साझा खर्च" : "Shared Expense"}</th><th>{hi ? "मिलान" : "Weighment"}</th><th>{hi ? "कार्रवाई" : "Action"}</th></tr></thead><tbody>{summary.trips.trips.map(item => <tr key={item.id}><td>{item.id}</td><td>{item.date}</td><td>{item.vehicleNo}</td><td>{item.weightTon.toFixed(3)}</td><td>{money(item.sharedExpense)}</td><td>{item.weighmentValid ? "OK" : (hi ? "अंतर" : "Mismatch")}</td><td><button type="button" className="text-link danger-link" disabled={!editable} onClick={() => remove("trips", item.id || "", item.id || "")}><Trash2 size={13}/>{hi ? "हटाएँ" : "Remove"}</button></td></tr>)}{!summary.trips.trips.length && <tr><td colSpan={7} className="module-no-results">{hi ? "अभी कोई ट्रिप दर्ज नहीं।" : "No trips recorded yet."}</td></tr>}</tbody></table></div>
    </>}

    {tab === "returns" && <>
      <form className="bp-bill-form-grid" onSubmit={addReturn}>
        <label>{hi ? "रिटर्न तारीख" : "Return Date"} *<input type="date" value={ret.date} onChange={e => setRet(old => ({ ...old, date: e.target.value }))}/></label>
        <label>{hi ? "ब्लॉक" : "Block"} *<select value={ret.blockId} onChange={e => { const chosen = blocks.find(b => b.id === e.target.value); setRet(old => ({ ...old, blockId: e.target.value, amount: chosen && Number(draft.rate) > 0 ? String(((Number(chosen.weightTon) || 0) * Number(draft.rate)).toFixed(2)) : old.amount })); }}><option value="">—</option>{blocks.map(block => <option key={block.id} value={block.id}>{block.permanentBlockId || block.supplierMark || block.id} ({block.weightTon || "—"} TON)</option>)}</select></label>
        <label>{hi ? "वजन (TON)" : "Weight (TON)"} *<input type="number" min="0.001" step="0.001" value={ret.weightTon} onChange={e => setRet(old => ({ ...old, weightTon: e.target.value }))}/></label>
        <label>{hi ? "राशि (₹)" : "Amount (₹)"} *<input type="number" min="0.01" step="0.01" value={ret.amount} onChange={e => setRet(old => ({ ...old, amount: e.target.value }))}/></label>
        <label className="full-width">{hi ? "कारण" : "Reason"} *<input value={ret.reason} maxLength={200} onChange={e => setRet(old => ({ ...old, reason: e.target.value }))}/></label>
        <button type="submit" className="primary-btn" disabled={!editable}><Plus size={14}/>{hi ? "रिटर्न दर्ज करें" : "Record Return"}</button>
      </form>
      <div className="bp-block-table-wrap"><table className="module-table"><thead><tr><th>ID</th><th>Date</th><th>Block</th><th>TON</th><th>Amount</th><th>Reason</th><th>{hi ? "कार्रवाई" : "Action"}</th></tr></thead><tbody>{(draft.purchaseReturns || []).map(item => <tr key={item.id}><td>{item.id}</td><td>{item.date}</td><td>{item.blockId}</td><td>{item.weightTon}</td><td>{money(Number(item.amount) || 0)}</td><td>{item.reason}</td><td><button type="button" className="text-link danger-link" disabled={!editable} onClick={() => remove("purchaseReturns", item.id || "", item.id || "")}><Trash2 size={13}/>{hi ? "हटाएँ" : "Remove"}</button></td></tr>)}{!(draft.purchaseReturns || []).length && <tr><td colSpan={7} className="module-no-results">{hi ? "कोई रिटर्न नहीं।" : "No purchase returns."}</td></tr>}</tbody></table></div>
    </>}

    {tab === "notes" && <>
      <form className="bp-bill-form-grid" onSubmit={addNote}>
        <label>{hi ? "नोट प्रकार" : "Note Type"}<select value={note.kind} onChange={e => setNote(old => ({ ...old, kind: e.target.value as "DEBIT" | "CREDIT" }))}><option value="CREDIT">Credit Note (reduces payable)</option><option value="DEBIT">Debit Note (increases payable)</option></select></label>
        <label>{hi ? "नोट नंबर" : "Note No."} *<input value={note.number} maxLength={80} onChange={e => setNote(old => ({ ...old, number: e.target.value }))}/></label>
        <label>{hi ? "तारीख" : "Date"} *<input type="date" value={note.date} onChange={e => setNote(old => ({ ...old, date: e.target.value }))}/></label>
        <label>{hi ? "संदर्भ बिल" : "Linked Bill"}<select value={note.billId || ""} onChange={e => setNote(old => ({ ...old, billId: e.target.value }))}><option value="">{hi ? "सभी बिल" : "All bills"}</option>{bills.map(item => <option key={item.invoiceNo} value={item.invoiceNo}>{item.invoiceNo}</option>)}</select></label>
        <label>{hi ? "राशि (₹)" : "Amount (₹)"} *<input type="number" min="0.01" step="0.01" value={note.amount} onChange={e => setNote(old => ({ ...old, amount: e.target.value }))}/></label>
        <label className="full-width">{hi ? "कारण" : "Reason"} *<input value={note.reason} maxLength={200} onChange={e => setNote(old => ({ ...old, reason: e.target.value }))}/></label>
        <button type="submit" className="primary-btn" disabled={!editable}><Save size={14}/>{hi ? "नोट दर्ज करें" : "Record Note"}</button>
      </form>
      <div className="bp-block-table-wrap"><table className="module-table"><thead><tr><th>Kind</th><th>No.</th><th>Date</th><th>Bill</th><th>Amount</th><th>Reason</th><th>{hi ? "कार्रवाई" : "Action"}</th></tr></thead><tbody>{(draft.supplierNotes || []).map(item => <tr key={item.id}><td>{item.kind}</td><td>{item.number}</td><td>{item.date}</td><td>{item.billId || "—"}</td><td>{money(Number(item.amount) || 0)}</td><td>{item.reason}</td><td><button type="button" className="text-link danger-link" disabled={!editable} onClick={() => remove("supplierNotes", item.id || "", item.number || "")}><Trash2 size={13}/>{hi ? "हटाएँ" : "Remove"}</button></td></tr>)}{!(draft.supplierNotes || []).length && <tr><td colSpan={7} className="module-no-results">{hi ? "कोई Debit/Credit note नहीं।" : "No debit/credit notes."}</td></tr>}</tbody></table></div>
    </>}
    <p className="bp-measurement-footnote">{hi ? "GST treatment, ITC और TDS प्रति बिल कॉन्फ़िगर होते हैं; TDS केवल Taxable आधार पर कटता है। सभी डेटा इसी ब्राउज़र में सेव होता है; server/statutory filing नहीं होती।" : "GST treatment, ITC and TDS are configured per bill; TDS is deducted on the taxable base only. All records stay in this browser; no server or statutory filing occurs."}</p>
  </Modal>
    {helpOpen && <Modal className="bp-help-modal" title={hi ? "बिल व ट्रिप — मदद" : "Bills & Trips — Help"} description={hi ? "Bills & Trips ke 4 tabs ki simple jaankari" : "Simple guide to the 4 Bills & Trips tabs"} labelledBy="bp-help-title" describedBy="bp-help-description" closeLabel={hi ? "बंद करें" : "Close"} onClose={() => setHelpOpen(false)} footer={<button type="button" className="primary-btn" onClick={() => setHelpOpen(false)}>{hi ? "ठीक है" : "OK"}</button>}><div className="bp-submit-summary"><p>{hi ? "Bills & Trips matlab ek hi purchase par extra kaam — ye step optional hai. Bina Bills & Trips ke bhi Draft → Inward → Bill → Payment wala normal flow pura chalta hai." : "Bills & Trips means extra work on a single purchase — this step is optional. The normal Draft → Inward → Bill → Payment flow works fully without Bills & Trips."}</p><h3>{hi ? "4 tabs kya hain" : "What the 4 tabs are"}</h3><ul><li>✅ <strong>{hi ? "Multiple Bills" : "Multiple Bills"}</strong> — {hi ? "ek purchase ke kai supplier bills. Step 6 wala bill pehla bill hota hai; dusra bill yahan judta hai." : "several supplier bills for one purchase. The Step 6 bill is the first bill; add more bills here."}</li><li>✅ <strong>{hi ? "Multiple Trips" : "Multiple Trips"}</strong> — {hi ? "gaadi/trip ka record — gross/tare weight aur trip expenses. Freight/royalty/loading/other expense assigned blocks mein TON ke anupat se landed cost mein judte hain; isi kharch ko Supplier Bill mein dobara darj na karein. Trip se alag accounting voucher nahi banta." : "vehicle/trip record — gross/tare weight and trip expenses. Freight/royalty/loading/other expenses are allocated by TON to blocks assigned to that trip and added to landed cost; do not enter the same expense again in a supplier bill. The trip itself does not create an accounting voucher."}</li><li>✅ <strong>{hi ? "Purchase Returns" : "Purchase Returns"}</strong> — {hi ? "block supplier ko wapas. Dena kam ho jata hai (payable ↓), Block Yard me block 'Returned' ho jata hai, aur JV entry banti hai." : "a block sent back to the supplier. Amount payable reduces (payable ↓), the block is marked 'Returned' in Block Yard, and a JV entry is posted."}</li><li>✅ <strong>{hi ? "Debit / Credit Notes" : "Debit / Credit Notes"}</strong> — {hi ? "Credit Note = dena kam hota hai (daam kam hua). Debit Note = dena zyada hota hai (extra charge). Dono ki JV entries banti hain." : "Credit Note = amount payable reduces (price reduced). Debit Note = amount payable increases (extra charge). JV entries are posted for both."}</li></ul><p>{hi ? "Returns aur Notes ki entries accounting me post hoti hain; Trips se koi entry nahi banti." : "Returns and Notes post entries in accounting; Trips create no entry."}</p></div></Modal>}
  </>;
}
