import { useEffect, useMemo, useState, type FormEvent } from "react";
import { BarChart3, Boxes, CalendarDays, FilePlus2, Mountain, Package, Plus, Printer, ReceiptText, Search, Trash2, Wallet, Pencil, X } from "lucide-react";
import type { Language, Role } from "../types";
import { BlockPurchaseWorkspace } from "./BlockPurchase";
import { createGeneralPurchaseJournal, generalPurchaseIsStockItem, postGeneralPurchaseAccounting, receiveGeneralPurchaseStock, returnGeneralPurchaseStock, reverseGeneralPurchasePostings, replaceGeneralPurchasePostings } from "../generalPurchaseIntegration";
import { readInventoryMovements, readJournal } from "../erpTransactions";
import { GeneralPurchaseSettlement } from "./GeneralPurchaseSettlement";
import { assignDocumentNumber, assignDocumentNumbers } from "../documentNumbering";

type GeneralPurchase = {
  id: string; documentNo?: string; date: string; supplier: string; billNo: string; category: string; item: string;
  quantity: number; unit: string; rate: number; gstMode: "rate" | "manual";
  gstRate: number; gstAmount: number; total: number; notes: string;
};
type GeneralForm = Omit<GeneralPurchase, "id" | "total">;
type PartyMasterRow = { id?: number; name?: string; type?: string; status?: string };
const GENERAL_KEY = "stonexa-general-purchases-v1";
const MASTER_KEY = "stonexa-master-records-v1";
const CATEGORIES = ["Raw Material", "Consumables", "Machine Spare Parts", "Tools & Equipment", "Fuel & Lubricants", "Packing Material", "Maintenance", "Office Supplies", "Services", "Other"];
const todayLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const validIsoDate = (value: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const parsed = new Date(`${value}T00:00:00.000Z`); return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value; };
const emptyForm = (): GeneralForm => ({
  date: todayLocal(), supplier: "", billNo: "", category: "Consumables", item: "",
  quantity: 1, unit: "Nos", rate: 0, gstMode: "rate", gstRate: 18, gstAmount: 0, notes: ""
});
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number.isFinite(value) ? value : 0);
function isStoredGeneralPurchaseArray(raw: string | null): boolean {
  if (raw === null) return true;
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) && value.every(row => !!row && typeof row === "object" &&
      typeof (row as GeneralPurchase).id === "string" && typeof (row as GeneralPurchase).date === "string" &&
      typeof (row as GeneralPurchase).supplier === "string" && Number.isFinite(Number((row as GeneralPurchase).total)));
  } catch { return false; }
}
function readGeneralPurchases(): GeneralPurchase[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(GENERAL_KEY) || "[]");
    if (!Array.isArray(value)) return [];
    const rows = value.filter((row): row is GeneralPurchase => !!row && typeof row === "object" &&
      typeof (row as GeneralPurchase).id === "string" && typeof (row as GeneralPurchase).date === "string" &&
      typeof (row as GeneralPurchase).supplier === "string" && Number.isFinite(Number((row as GeneralPurchase).total)));
    try {
      const numbered = assignDocumentNumbers(localStorage, rows, () => "GP");
      if (numbered.some((row, index) => row.documentNo !== rows[index]?.documentNo)) localStorage.setItem(GENERAL_KEY, JSON.stringify(numbered));
      return numbered;
    } catch { return rows; }
  } catch { return []; }
}
function readSupplierNames(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(MASTER_KEY) || "{}") as { parties?: PartyMasterRow[] };
    if (!Array.isArray(value.parties)) return [];
    return [...new Set(value.parties.filter(p => {
      const type = String(p.type || "").toLowerCase();
      return (type.includes("supplier") || type === "both") && String(p.status || "Active").toLowerCase() !== "inactive";
    }).map(p => String(p.name || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  } catch { return []; }
}
function readBlockPurchases() {
  try {
    const value: unknown = JSON.parse(localStorage.getItem("stonexa-block-purchase-drafts-v1") || "[]");
    return Array.isArray(value) ? value as Array<{id?:string;date?:string;rate?:string|number;blocks?:Array<{weightTon?:string|number}>}> : [];
  } catch { return []; }
}
export function PurchaseWorkspace({ language, role }: { language: Language; role: Role }) {
  const hi = language === "hi";
  const editable = role !== "worker";
  const [tab, setTab] = useState<"overview" | "block" | "general">("overview");
  const [generalRows, setGeneralRows] = useState<GeneralPurchase[]>(readGeneralPurchases);
  const [form, setForm] = useState<GeneralForm>(emptyForm);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [suppliers, setSuppliers] = useState<string[]>(readSupplierNames);
  const [integrationVersion, setIntegrationVersion] = useState(0);
  const [returnTarget, setReturnTarget] = useState<GeneralPurchase | null>(null);
  const [returnQuantity, setReturnQuantity] = useState("");
  const [returnDate, setReturnDate] = useState(todayLocal());
  const [inwardTarget, setInwardTarget] = useState<GeneralPurchase | null>(null);
  const [inwardQuantity, setInwardQuantity] = useState("");
  const blockRows = useMemo(readBlockPurchases, [tab]);
  useEffect(() => {
    if (!isStoredGeneralPurchaseArray(localStorage.getItem(GENERAL_KEY))) {
      setNotice(hi ? "General Purchase का पुराना डेटा पढ़ने में समस्या है। डेटा सुरक्षित रखने के लिए सेव रोक दिया गया है; पहले Backup लें और डेटा जाँचें।" : "Existing General Purchase data is invalid. Saving was stopped to protect it; back up and repair the stored data first.");
      return;
    }
    try { localStorage.setItem(GENERAL_KEY, JSON.stringify(generalRows)); }
    catch { setNotice(hi ? "ब्राउज़र स्टोरेज में रिकॉर्ड सेव नहीं हो पाया।" : "Could not save records to browser storage."); }
  }, [generalRows, hi]);
  useEffect(() => {
    const refresh = () => setSuppliers(readSupplierNames());
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => { window.removeEventListener("storage", refresh); window.removeEventListener("focus", refresh); };
  }, []);
  const blockValue = blockRows.reduce((sum, row) => sum + (row.blocks || []).reduce((subtotal, block) => subtotal + (Number(block.weightTon) || 0) * (Number(row.rate) || 0), 0), 0);
  const generalValue = generalRows.reduce((sum, row) => sum + (Number(row.total) || 0), 0);
  const month = todayLocal().slice(0, 7);
  const monthValue = blockRows.filter(row => row.date?.startsWith(month)).reduce((sum, row) => sum + (row.blocks || []).reduce((subtotal, block) => subtotal + (Number(block.weightTon) || 0) * (Number(row.rate) || 0), 0), 0)
    + generalRows.filter(row => row.date.startsWith(month)).reduce((sum, row) => sum + row.total, 0);
  const filteredRows = generalRows.filter(row => [row.id,row.documentNo,row.date,row.supplier,row.billNo,row.category,row.item].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const taxable = Math.max(0, Number(form.quantity) || 0) * Math.max(0, Number(form.rate) || 0);
  const gstRate = Math.min(100, Math.max(0, Number(form.gstRate) || 0));
  const gst = form.gstMode === "manual" ? Math.max(0, Number(form.gstAmount) || 0) : taxable * gstRate / 100;
  const total = taxable + gst;
  const update = <K extends keyof GeneralForm,>(key: K, value: GeneralForm[K]) => setForm(old => ({ ...old, [key]: value }));
  const openNew = () => { setEditingId(null); setForm(emptyForm()); setNotice(""); setFormOpen(true); };
  const getReversalImpact = (purchaseId: string) => {
    const journal = readJournal(localStorage);
    const movements = readInventoryMovements(localStorage);
    const activeJournalRows = journal.filter(entry =>
      (entry.sourceId === `GENERAL-PURCHASE:${purchaseId}` ||
        entry.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${purchaseId}:`) ||
        entry.sourceId.startsWith(`GENERAL-PURCHASE-PAYMENT:${purchaseId}:`) ||
        entry.sourceId.startsWith(`GENERAL-PURCHASE-ADVANCE-ALLOCATION:${purchaseId}:`)) &&
      !journal.some(reversal => reversal.reverses === entry.id)
    );
    const activeStockRows = movements.filter(entry =>
      (entry.sourceId.startsWith(`GENERAL-PURCHASE-INWARD:${purchaseId}`) ||
        entry.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${purchaseId}:`)) &&
      !movements.some(reversal => reversal.reverses === entry.id)
    );
    return {
      activeJournalCount: activeJournalRows.length,
      activeStockCount: activeStockRows.length,
      activeInwardQuantity: Math.max(0, activeStockRows.reduce((sum, entry) => sum + (entry.movement === "IN" ? entry.quantity : entry.movement === "OUT" ? -entry.quantity : 0), 0)),
    };
  };
  const getReversedStockQuantity = (purchaseId: string) => {
    const movements = readInventoryMovements(localStorage);
    const originalInwards = movements.filter(entry =>
      entry.sourceId.startsWith(`GENERAL-PURCHASE-INWARD:${purchaseId}`) && entry.movement === "IN"
    );
    return originalInwards.reduce((sum, original) => {
      const reversal = movements.find(entry => entry.reverses === original.id);
      return sum + (reversal ? reversal.quantity : 0);
    }, 0);
  };
  const getSupplierReturnedQuantity = (purchaseId: string) => {
    const movements = readInventoryMovements(localStorage);
    return movements.filter(entry => entry.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${purchaseId}:`) && entry.movement === "OUT" && !movements.some(reversal => reversal.reverses === entry.id)).reduce((sum, entry) => sum + entry.quantity, 0);
  };
  const edit = (row: GeneralPurchase) => {
    const impact = getReversalImpact(row.id);
    if ((impact.activeJournalCount || impact.activeStockCount) && !window.confirm(
      hi
        ? `पुरानी खरीद मात्रा: ${row.quantity} ${row.unit}\nअभी दर्ज Stock Inward: ${impact.activeInwardQuantity} ${row.unit}\nइस Edit पर Stock Reversal: ${impact.activeInwardQuantity} ${row.unit}\nAccounting entries का reversal: ${impact.activeJournalCount}\n\nनई मात्रा भरकर Update Purchase सेव करें। Reversal तभी दर्ज होगा। नई मात्रा का Stock Inward अलग से करना होगा। क्या आगे बढ़ें?`
        : `Previous purchase quantity: ${row.quantity} ${row.unit}\nCurrently recorded stock inward: ${impact.activeInwardQuantity} ${row.unit}\nStock quantity to reverse: ${impact.activeInwardQuantity} ${row.unit}\nAccounting postings to reverse: ${impact.activeJournalCount}\n\nEnter the revised quantity and save Update Purchase. Reversal occurs only on save. Stock for the revised quantity must be inwarded separately. Continue?`
    )) return;
    setEditingId(row.id);
    setForm({ date: row.date, supplier: row.supplier, billNo: row.billNo, category: row.category, item: row.item, quantity: row.quantity, unit: row.unit, rate: row.rate, gstMode: row.gstMode, gstRate: row.gstRate, gstAmount: row.gstAmount, notes: row.notes });
    setFormOpen(true); setNotice("");
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editable) return;
    const date = String(form.date ?? "").trim();
    const supplier = String(form.supplier ?? "").trim();
    const item = String(form.item ?? "").trim();
    const quantity = Number(form.quantity), rate = Number(form.rate), enteredGstRate = Number(form.gstRate), enteredGst = Number(form.gstAmount);
    let validationError = "";
    if (!validIsoDate(date)) validationError = hi ? "खरीद तारीख सही नहीं है। तारीख दोबारा चुनें।" : "Purchase date is invalid. Please select the date again.";
    else if (!supplier) validationError = hi ? "Supplier का नाम भरें।" : "Enter the supplier name.";
    else if (!item) validationError = hi ? "सामान / सेवा का नाम भरें।" : "Enter the item or service name.";
    else if (!Number.isFinite(quantity) || quantity <= 0) validationError = hi ? "Quantity शून्य से अधिक होनी चाहिए।" : "Quantity must be greater than zero.";
    else if (!Number.isFinite(rate) || rate < 0) validationError = hi ? "Rate सही नहीं है। शून्य या उससे अधिक दर भरें।" : "Rate is invalid. Enter zero or a positive amount.";
    else if (form.gstMode !== "rate" && form.gstMode !== "manual") validationError = hi ? "GST तरीका चुनें।" : "Select a valid GST mode.";
    else if (form.gstMode === "rate" && (!Number.isFinite(enteredGstRate) || enteredGstRate < 0 || enteredGstRate > 100)) validationError = hi ? "GST प्रतिशत 0 से 100 के बीच होना चाहिए।" : "GST rate must be between 0 and 100 percent.";
    else if (form.gstMode === "manual" && (!Number.isFinite(enteredGst) || enteredGst < 0)) validationError = hi ? "GST राशि सही नहीं है।" : "GST amount is invalid.";
    if (validationError) { setNotice(validationError); return; }
    const billNo = form.billNo.trim();
    const duplicate = billNo && generalRows.some(row => row.id !== editingId && row.supplier.trim().toLowerCase() === form.supplier.trim().toLowerCase() && row.billNo.trim().toLowerCase() === billNo.toLowerCase());
    if (duplicate) { setNotice(hi ? "इस सप्लायर का यह बिल नंबर पहले से दर्ज है।" : "This bill number is already recorded for this supplier."); return; }
    const computedTaxable = quantity * rate;
    const computedGst = form.gstMode === "manual" ? enteredGst : computedTaxable * enteredGstRate / 100;
    const existing = editingId ? generalRows.find(row => row.id === editingId) : undefined;
    const recordBase: GeneralPurchase = {
      ...form, id: editingId || `GP-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, documentNo: existing?.documentNo,
      date, supplier, billNo, item, notes: form.notes.trim(),
      quantity, rate, gstRate: form.gstMode === "rate" ? enteredGstRate : 0,
      gstAmount: computedGst, total: computedTaxable + computedGst
    };
    let record: GeneralPurchase;
    try {
      record = existing?.documentNo ? recordBase : assignDocumentNumber(localStorage, recordBase, "GP", generalRows);
      // Commit the purchase register and accounting together; edits also reverse prior linked postings atomically.
      createGeneralPurchaseJournal(record);
      const nextRows = editingId ? generalRows.map(row => row.id === editingId ? record : row) : [record, ...generalRows];
      if (editingId) replaceGeneralPurchasePostings(localStorage, record, { [GENERAL_KEY]: JSON.stringify(nextRows) });
      else postGeneralPurchaseAccounting(localStorage, record, { [GENERAL_KEY]: JSON.stringify(nextRows) });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Purchase accounting could not be posted.");
      return;
    }
    setIntegrationVersion(value => value + 1);
    setGeneralRows(editingId ? generalRows.map(row => row.id === editingId ? record : row) : [record, ...generalRows]);
    setForm(emptyForm()); setFormOpen(false); setEditingId(null);
    setNotice(hi ? (editingId ? "Purchase रिकॉर्ड अपडेट हो गया।" : "General Purchase रिकॉर्ड सेव हो गया।") : (editingId ? "Purchase record updated." : "General Purchase record saved."));
  };
  const printGeneralPurchaseRegister = () => {
    const bodyClass = "stonexa-printing-general-purchase-register";
    document.body.classList.add(bodyClass);
    const cleanup = () => document.body.classList.remove(bodyClass);
    window.addEventListener("afterprint", cleanup, { once: true });
    try { window.print(); } catch (error) { cleanup(); throw error; }
  };
  const remove = (id: string) => {
    if (!editable) return;
    const impact = getReversalImpact(id);
    const message = hi
      ? `क्या यह Purchase रिकॉर्ड हटाना है?\n\nइससे ${impact.activeJournalCount} Accounting posting(s) और ${impact.activeStockCount} Stock movements का append-only reversal दर्ज होगा। मूल entries delete नहीं होंगी।`
      : `Delete this purchase record?\n\nThis will append reversals for ${impact.activeJournalCount} accounting posting(s) and ${impact.activeStockCount} stock movement(s). Original entries will be retained.`;
    if (!window.confirm(message)) return;
    const nextRows = generalRows.filter(row => row.id !== id);
    try { reverseGeneralPurchasePostings(localStorage, id, { [GENERAL_KEY]: JSON.stringify(nextRows) }); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Purchase reversal failed."); return; }
    setIntegrationVersion(value => value + 1);
    setGeneralRows(nextRows);
    if (editingId === id) { setEditingId(null); setFormOpen(false); setForm(emptyForm()); }
    setNotice(hi ? "Purchase रिकॉर्ड और संबंधित entries का reversal दर्ज हो गया।" : "Purchase record deleted and related entries reversed.");
  };
  return <section className="purchase-hub">
    <header className="purchase-hub-heading">
      <div><span className="purchase-eyebrow">{hi ? "खरीद प्रबंधन" : "PURCHASE MANAGEMENT"}</span><h1>Purchase</h1><p>{hi ? "ब्लॉक खरीद और फैक्ट्री की अन्य खरीद को अलग-अलग व्यवस्थित करें।" : "Manage block purchases and all other factory purchases separately."}</p></div>
    </header>
    <div className="purchase-tabs" role="tablist" aria-label={hi ? "खरीद सेक्शन" : "Purchase sections"}>
      <button type="button" role="tab" aria-selected={tab === "overview"} className={tab === "overview" ? "selected" : ""} onClick={() => {setTab("overview");setNotice("");}}><BarChart3 size={17}/>Purchase Dashboard</button>
      <button type="button" role="tab" aria-selected={tab === "block"} className={tab === "block" ? "selected" : ""} onClick={() => {setTab("block");setNotice("");}}><Mountain size={17}/>Block Purchase</button>
      <button type="button" role="tab" aria-selected={tab === "general"} className={tab === "general" ? "selected" : ""} onClick={() => {setTab("general");setNotice("");}}><Package size={17}/>General Purchase</button>
    </div>
    {notice && <div className="purchase-hub-notice" role="status">{notice}</div>}
    {tab === "overview" && <div className="purchase-overview" role="tabpanel">
      <div className="purchase-overview-intro"><div><h2>Purchase Overview</h2><p>{hi ? "सभी खरीद का संक्षिप्त सारांश। रिकॉर्ड खोलने के लिए संबंधित सेक्शन चुनें।" : "A summary of purchase activity. Open the relevant section to view or manage records."}</p></div><span><CalendarDays size={15}/>{new Date().toLocaleDateString("en-IN", { day:"2-digit", month:"short", year:"numeric" })}</span></div>
      <div className="purchase-overview-grid">
        <article className="purchase-overview-card"><span><Wallet size={18}/>{hi ? "कुल खरीद मूल्य" : "Total Purchase Value"}</span><strong>{money(blockValue + generalValue)}</strong><small>{hi ? "Block + General Purchase" : "Block + General Purchase"}</small></article>
        <article className="purchase-overview-card"><span><Mountain size={18}/>{hi ? "Block Purchase (Base Value)" : "Block Purchase (Base Value)"}</span><strong>{money(blockValue)}</strong><small>{blockRows.length} {hi ? "रिकॉर्ड" : "records"} · {hi ? "GST / अतिरिक्त खर्च अलग" : "GST / additional expenses excluded"}</small></article>
        <article className="purchase-overview-card"><span><Package size={18}/>{hi ? "General Purchase" : "General Purchase"}</span><strong>{money(generalValue)}</strong><small>{generalRows.length} {hi ? "बिल / रिकॉर्ड" : "bills / records"}</small></article>
        <article className="purchase-overview-card"><span><ReceiptText size={18}/>{hi ? "इस माह की खरीद" : "Purchases This Month"}</span><strong>{money(monthValue)}</strong><small>{hi ? "वर्तमान माह" : "Current month"}</small></article>
        <article className="purchase-overview-card"><span><Boxes size={18}/>{hi ? "Block Purchase Entries" : "Block Purchase Entries"}</span><strong>{blockRows.length}</strong><small>{hi ? "खरीद ड्राफ्ट / रिकॉर्ड" : "Purchase drafts / records"}</small></article>
        <article className="purchase-overview-card"><span><FilePlus2 size={18}/>{hi ? "General Purchase Entries" : "General Purchase Entries"}</span><strong>{generalRows.length}</strong><small>{hi ? "दर्ज किए गए रिकॉर्ड" : "Saved records"}</small></article>
      </div>
      <div className="purchase-overview-actions"><button type="button" className="secondary-btn" onClick={() => setTab("block")}><Mountain size={16}/>{hi ? "Block Purchase खोलें" : "Open Block Purchase"}</button><button type="button" className="primary-btn" onClick={() => setTab("general")}><Plus size={16}/>{hi ? "General Purchase खोलें" : "Open General Purchase"}</button></div>
    </div>}
    {tab === "block" && <div role="tabpanel"><BlockPurchaseWorkspace language={language} role={role}/></div>}
    {tab === "general" && <div className="general-purchase-panel stonexa-general-purchase-print-root" role="tabpanel">
      <div className="general-purchase-heading"><div><h2>General Purchase Register</h2><p>{hi ? "ब्लॉक के अलावा फैक्ट्री के सामान और सेवाओं की खरीद।" : "Purchase of factory materials, supplies, equipment and services other than granite blocks."}</p></div><div className="general-purchase-heading-actions"><button type="button" className="secondary-btn" onClick={printGeneralPurchaseRegister}><Printer size={15}/>{hi ? "प्रिंट / PDF" : "Print / PDF"}</button>{editable && <button type="button" className="primary-btn" onClick={openNew}><Plus size={16}/>{hi ? "नई खरीद" : "New Purchase"}</button>}</div></div><div className="purchase-action-guide" role="note" aria-label={hi ? "Return और Reversal का अर्थ" : "Return and Reversal explanation"}><div><strong>{hi ? "Purchase Return — सामान सप्लायर को वापस करना" : "Purchase Return — Send goods back to the supplier"}</strong><p>{hi ? "जब खरीदा हुआ सामान खराब, अतिरिक्त या गलत हो और उसे सप्लायर को लौटाना हो। उदाहरण: 10 Bearing खरीदे और उनमें से 2 वापस कर दिए। इससे उपलब्ध स्टॉक और खरीद की संबंधित राशि घटती है।" : "Use this when purchased goods are damaged, excess or incorrect and are physically sent back to the supplier. Example: buy 10 bearings and return 2. Available stock and the related purchase amount are reduced."}</p></div><div><strong>{hi ? "Reversal — गलत खरीद एंट्री को निरस्त करना" : "Reversal — Cancel an incorrect purchase entry"}</strong><p>{hi ? "जब खरीद की एंट्री गलती से सेव हो गई हो या पूरी खरीद रद्द करनी हो। इससे मूल खरीद से जुड़ी Accounting और Stock entries की उल्टी entries दर्ज होती हैं; मूल रिकॉर्ड audit के लिए बना रहता है। Edit करने पर नई जानकारी सेव करते समय और Delete करने पर पुष्टि के बाद reversal अपने-आप होता है।" : "Use this when a purchase was entered by mistake or the entire purchase must be cancelled. Opposite Accounting and Stock entries are recorded; original records remain for audit. Reversal is automatic when an edit is saved or a deletion is confirmed."}</p></div></div>
      {formOpen && <form className="general-purchase-form" onSubmit={save}>
        <div className="general-purchase-core-fields">
          <label>{hi ? "खरीद तारीख" : "Purchase Date"}<input type="date" value={form.date} onChange={e=>update("date",e.target.value)} required/></label>
          <label>{hi ? "सप्लायर" : "Supplier"}<input list="general-purchase-suppliers" value={form.supplier} onChange={e=>update("supplier",e.target.value)} placeholder={hi ? "पार्टी मास्टर से चुनें या नाम लिखें" : "Select from Party Master or enter name"} required/><datalist id="general-purchase-suppliers">{suppliers.map(name=><option key={name} value={name}/>)}</datalist></label>
          <label className="general-purchase-wide">{hi ? "सामान / सेवा का नाम" : "Item / Service Name"}<input value={form.item} maxLength={160} onChange={e=>update("item",e.target.value)} placeholder={hi ? "जैसे: Cutting Blade, Diesel, Bearing" : "e.g. Cutting Blade, Diesel, Bearing"} required/></label>
          <label>{hi ? "मात्रा" : "Quantity"}<input type="number" min="0.001" step="0.001" value={form.quantity} onChange={e=>update("quantity",Number(e.target.value))} required/></label>
          <label>{hi ? "इकाई" : "Unit"}<select value={form.unit} onChange={e=>update("unit",e.target.value)}>{["Nos","Kg","Litre","Meter","Box","Set","Pack","Hour","Service"].map(unit=><option key={unit}>{unit}</option>)}</select></label>
          <label>{hi ? "दर (₹)" : "Rate (₹)"}<input type="number" min="0" step="0.01" value={form.rate} onChange={e=>update("rate",Number(e.target.value))} required/></label>
        </div>
        <details className="general-purchase-advanced">
          <summary>{hi ? "अतिरिक्त विवरण और GST" : "Additional details & GST"} <span>{hi ? "बिल नंबर, श्रेणी, GST और नोट्स" : "Bill number, category, GST and notes"}</span></summary>
          <div className="general-purchase-advanced-grid">
            <label>{hi ? "बिल नंबर" : "Bill Number"}<input value={form.billNo} maxLength={80} onChange={e=>update("billNo",e.target.value)} placeholder="Invoice / Bill No."/></label>
            <label>{hi ? "खरीद श्रेणी" : "Purchase Category"}<select value={form.category} onChange={e=>update("category",e.target.value)}>{CATEGORIES.map(category=><option key={category}>{category}</option>)}</select></label>
            <label>{hi ? "GST तरीका" : "GST Mode"}<select value={form.gstMode} onChange={e=>update("gstMode",e.target.value as GeneralForm["gstMode"])}><option value="rate">{hi ? "प्रतिशत से गणना" : "Calculate by percentage"}</option><option value="manual">{hi ? "GST राशि मैन्युअल" : "Enter GST amount manually"}</option></select></label>
            {form.gstMode === "rate" ? <label>{hi ? "GST %" : "GST Rate (%)"}<input type="number" min="0" max="100" step="0.01" value={form.gstRate} onChange={e=>update("gstRate",Number(e.target.value))}/></label> : <label>{hi ? "GST राशि (₹)" : "GST Amount (₹)"}<input type="number" min="0" step="0.01" value={form.gstAmount} onChange={e=>update("gstAmount",Number(e.target.value))}/></label>}
            <label className="general-purchase-wide">{hi ? "नोट्स" : "Notes"}<input value={form.notes} maxLength={500} onChange={e=>update("notes",e.target.value)} placeholder={hi ? "वैकल्पिक जानकारी" : "Optional notes"}/></label>
          </div>
        </details>
        <div className="general-purchase-total"><span>Taxable Amount <b>{money(taxable)}</b></span><span>GST <b>{money(gst)}</b></span><strong>{hi ? "कुल बिल राशि" : "Invoice Total"} <b>{money(total)}</b></strong></div>
        <div className="general-purchase-form-actions"><button type="button" className="secondary-btn" onClick={()=>{setFormOpen(false);setEditingId(null);setForm(emptyForm());}}><X size={15}/>{hi ? "रद्द करें" : "Cancel"}</button><button type="submit" className="primary-btn"><Plus size={15}/>{hi ? (editingId ? "अपडेट करें" : "खरीद सेव करें") : (editingId ? "Update Purchase" : "Save Purchase")}</button></div>
      </form>}
      <div className="general-purchase-list-head"><div><h3>{hi ? "खरीद रिकॉर्ड" : "Purchase Records"}</h3><p>{filteredRows.length} {hi ? "रिकॉर्ड" : "records"}</p></div><label className="general-purchase-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={hi ? "सप्लायर, बिल या सामान खोजें" : "Search supplier, bill or item"}/></label></div>
      {inwardTarget && <form className="general-purchase-form" onSubmit={event=>{event.preventDefault();try { const movement=receiveGeneralPurchaseStock(localStorage,inwardTarget,Number(inwardQuantity)); setIntegrationVersion(value=>value+1); setNotice(hi ? `Stock inward दर्ज: ${movement?.quantity} ${inwardTarget.unit}` : `Stock inward recorded: ${movement?.quantity} ${inwardTarget.unit}`); setInwardTarget(null); setInwardQuantity(""); } catch(error) { setNotice(error instanceof Error ? error.message : "Stock inward failed."); }}}>
        <h3>{hi ? "Stock Inward दर्ज करें" : "Record Stock Inward"}</h3><p>{inwardTarget.item} · {inwardTarget.supplier} · {inwardTarget.documentNo || inwardTarget.billNo || "—"}</p>
        <label>{hi ? "प्राप्त मात्रा" : "Received Quantity"}<input type="number" min="0.001" max={Math.max(0,inwardTarget.quantity-getReversalImpact(inwardTarget.id).activeInwardQuantity)} step="0.001" value={inwardQuantity} onChange={event=>setInwardQuantity(event.target.value)} required/></label>
        <div className="general-purchase-form-actions"><button type="button" className="secondary-btn" onClick={()=>setInwardTarget(null)}>{hi ? "रद्द करें" : "Cancel"}</button><button type="submit" className="primary-btn">{hi ? "Inward सेव करें" : "Save Inward"}</button></div>
      </form>}
      {returnTarget && <form className="general-purchase-form" onSubmit={event=>{event.preventDefault();try { const result=returnGeneralPurchaseStock(localStorage,returnTarget,Number(returnQuantity),returnDate); setIntegrationVersion(value=>value+1); setNotice(hi ? `Purchase Return दर्ज: ${returnQuantity} ${returnTarget.unit} · ${money(result.returnAmount)}` : `Purchase return recorded: ${returnQuantity} ${returnTarget.unit} · ${money(result.returnAmount)}`); setReturnTarget(null); setReturnQuantity(""); } catch(error) { setNotice(error instanceof Error ? error.message : "Purchase return failed."); }}}>
        <h3>{hi ? "Purchase Return — सामान सप्लायर को वापस करें" : "Purchase Return — Send goods back to supplier"}</h3><p>{hi ? "यह विकल्प तभी चुनें जब सामान वास्तव में सप्लायर को लौटाया जा रहा हो। इससे स्टॉक OUT होगा और खरीद/GST की संबंधित राशि अनुपात में घटेगी।" : "Choose this only when goods are physically being returned to the supplier. Stock is moved OUT and the related purchase/GST amount is reduced proportionately."}</p><p>{returnTarget.item} · {returnTarget.supplier} · {returnTarget.documentNo || returnTarget.billNo || "—"} · {hi ? "उपलब्ध स्टॉक" : "Available stock"}: {getReversalImpact(returnTarget.id).activeInwardQuantity} {returnTarget.unit}</p>
        <label>{hi ? "Return तारीख" : "Return Date"}<input type="date" value={returnDate} onChange={event=>setReturnDate(event.target.value)} required/></label>
        <label>{hi ? "Return मात्रा" : "Return Quantity"}<input type="number" min="0.001" max={getReversalImpact(returnTarget.id).activeInwardQuantity} step="0.001" value={returnQuantity} onChange={event=>setReturnQuantity(event.target.value)} required/></label>
        <div className="general-purchase-total"><span>{hi ? "अनुमानित Return राशि" : "Estimated Return Amount"} <b>{money(Number(returnQuantity)>0 ? Number(returnQuantity)*returnTarget.rate + returnTarget.gstAmount*Number(returnQuantity)/returnTarget.quantity : 0)}</b></span></div>
        <div className="general-purchase-form-actions"><button type="button" className="secondary-btn" onClick={()=>setReturnTarget(null)}>{hi ? "रद्द करें" : "Cancel"}</button><button type="submit" className="primary-btn">{hi ? "Return सेव करें" : "Save Return"}</button></div>
      </form>}
      <div className="general-purchase-table-wrap"><table className="general-purchase-table stonexa-general-purchase-register-table"><thead><tr><th>{hi ? "तारीख" : "Date"}</th><th>{hi ? "सप्लायर" : "Supplier"}</th><th>{hi ? "खरीद / बिल नंबर" : "Purchase / Bill No."}</th><th>{hi ? "श्रेणी / सामान" : "Category / Item"}</th><th>{hi ? "मात्रा" : "Qty"}</th><th>{hi ? "कुल राशि" : "Total"}</th><th>{hi ? "एक्शन" : "Action"}</th></tr></thead><tbody>{filteredRows.map(row=><tr key={row.id}><td>{row.date}</td><td>{row.supplier}</td><td><b>{row.documentNo || "—"}</b><small>{row.billNo || (hi ? "Supplier Bill No. नहीं" : "No supplier bill number")}</small></td><td><b>{row.category}</b><small>{row.item}</small></td><td>{row.quantity} {row.unit}{getReversedStockQuantity(row.id) > 0 && <small className="general-purchase-qty-history">{hi ? `पुराना reversal: ${getReversedStockQuantity(row.id)} ${row.unit}` : `Previously reversed: ${getReversedStockQuantity(row.id)} ${row.unit}`}</small>}{getSupplierReturnedQuantity(row.id) > 0 && <small className="general-purchase-qty-history">{hi ? `Supplier को Return: ${getSupplierReturnedQuantity(row.id)} ${row.unit}` : `Supplier returned: ${getSupplierReturnedQuantity(row.id)} ${row.unit}`}</small>}</td><td>{money(row.total)}</td><td><div className="general-purchase-row-actions">{generalPurchaseIsStockItem(row) && (() => { const movements = readInventoryMovements(localStorage); const inwardRows = movements.filter(m => m.sourceId.startsWith(`GENERAL-PURCHASE-INWARD:${row.id}`) && m.movement === "IN" && !movements.some(reversal => reversal.reverses === m.id)); const received = inwardRows.reduce((sum,m)=>sum+m.quantity,0); const remaining = Math.max(0, row.quantity-received); return <button type="button" className="secondary-btn" disabled={remaining <= 0.0001} title={remaining <= 0.0001 ? (hi ? "पूरी मात्रा प्राप्त हो चुकी है" : "Full quantity received") : (hi ? `शेष मात्रा: ${remaining} ${row.unit}` : `Remaining: ${remaining} ${row.unit}`)} onClick={()=>{setInwardTarget(row);setInwardQuantity(String(remaining));}}>{remaining <= 0.0001 ? "Inward Done" : (hi ? "Stock Inward" : "Stock Inward")}</button>; })()}{generalPurchaseIsStockItem(row) && <button type="button" className="secondary-btn" disabled={getReversalImpact(row.id).activeInwardQuantity <= 0} onClick={()=>{setReturnTarget(row);setReturnQuantity("");setReturnDate(todayLocal());}} title={hi ? "खरीदा हुआ सामान सप्लायर को वापस करें — यह गलत एंट्री का Reversal नहीं है।" : "Return purchased goods to the supplier; this is not a reversal of an incorrect entry."}>{hi ? "सामान वापस करें" : "Purchase Return"}</button>}<button type="button" className="general-purchase-delete" onClick={()=>edit(row)} disabled={!editable} aria-label={hi ? "रिकॉर्ड एडिट करें" : "Edit purchase record"} title={hi ? "एडिट" : "Edit"}><Pencil size={14}/></button><button type="button" className="general-purchase-delete" onClick={()=>remove(row.id)} disabled={!editable} aria-label={hi ? "रिकॉर्ड हटाएँ" : "Delete purchase record"} title={hi ? "हटाएँ" : "Delete"}><Trash2 size={15}/></button></div></td></tr>)}</tbody></table>{filteredRows.length === 0 && <div className="general-purchase-empty"><Package size={24}/><b>{hi ? "अभी कोई General Purchase रिकॉर्ड नहीं है" : "No general purchase records yet"}</b><span>{hi ? "पहली खरीद दर्ज करने के लिए नई खरीद चुनें।" : "Choose New Purchase to add the first record."}</span></div>}</div>
      <GeneralPurchaseSettlement purchases={generalRows} suppliers={suppliers} language={language} role={role} version={integrationVersion} />\n      <p className="general-purchase-footnote">{hi ? "Accounting और अलग Stock Inward अब इस ब्राउज़र के transaction journal से जुड़े हैं। Services का stock नहीं बनेगा। Backend / multi-user connection अभी बाकी है।" : "Accounting voucher and explicit Stock Inward are now linked to the local browser transaction journal. Services do not create stock. Backend / multi-user persistence is not connected yet."}</p>
    </div>}
  </section>;
}
