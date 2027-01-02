import { useEffect, useMemo, useState, type FormEvent } from "react";
import { BarChart3, Boxes, CalendarDays, FilePlus2, Mountain, Package, Pencil, Plus, ReceiptText, Search, Trash2, Wallet } from "lucide-react";
import type { Language, Role } from "../types";
import { BlockPurchaseWorkspace } from "./BlockPurchase";
import { GeneralPurchaseSettlement } from "./GeneralPurchaseSettlement";
import { postGeneralPurchaseAccounting, receiveGeneralPurchaseStock, replaceGeneralPurchasePostings, reverseGeneralPurchasePostings } from "../generalPurchaseIntegration";
import { assignDocumentNumber } from "../documentNumbering";
import { readInventoryMovements, isEffectivelyReversed } from "../erpTransactions";
import { hasCorruptGeneralPurchaseStorage, hasDuplicateGeneralPurchaseBill, isValidGeneralPurchaseDate, isValidGeneralPurchaseRecord } from "../generalPurchaseStorage";
import { canDo } from "../data";
import { getBrowserStorage, readBrowserStorageItem } from "../browserStorage";
import { isValidGeneralPurchaseGstInput } from "../generalPurchaseTax";
const showDate = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : iso;


type GeneralPurchase = {
  id: string;
  documentNo?: string;
  date: string;
  supplier: string;
  billNo: string;
  category: string;
  item: string;
  quantity: number;
  unit: string;
  rate: number;
  gstMode: "rate" | "manual";
  gstRate: number;
  gstAmount: number;
  total: number;
  notes: string;
};
type GeneralForm = Omit<GeneralPurchase, "id" | "total">;
const GENERAL_KEY = "stonexa-general-purchases-v1";
const CATEGORIES = ["Raw Material", "Consumables", "Machine Spare Parts", "Tools & Equipment", "Fuel & Lubricants", "Packing Material", "Maintenance", "Office Supplies", "Services", "Other"];
const todayLocal = () => { const date = new Date(); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); return date.toISOString().slice(0, 10); };
const emptyForm = (): GeneralForm => ({
  date: todayLocal(), supplier: "", billNo: "", category: "Consumables",
  item: "", quantity: 1, unit: "Nos", rate: 0, gstMode: "rate", gstRate: 18, gstAmount: 0, notes: ""
});
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number.isFinite(value) ? value : 0);
function isGeneralPurchaseStorageCorrupt(): boolean {
  return hasCorruptGeneralPurchaseStorage(readBrowserStorageItem(GENERAL_KEY));
}
function readGeneralPurchases(): GeneralPurchase[] {
  try {
    const value: unknown = JSON.parse(readBrowserStorageItem(GENERAL_KEY) || "[]");
    return Array.isArray(value) ? value.filter(isValidGeneralPurchaseRecord) as GeneralPurchase[] : [];
  } catch { return []; }
}
function readBlockPurchases() {
  try {
    const value: unknown = JSON.parse(readBrowserStorageItem("stonexa-block-purchase-drafts-v1") || "[]");
    return Array.isArray(value) ? value as Array<{id?:string;date?:string;rate?:string|number;blocks?:Array<{weightTon?:string|number}>}> : [];
  } catch { return []; }
}
function generalPurchaseRemainingStock(purchase: GeneralPurchase): number | null {
  try {
    const storage = getBrowserStorage();
    if (!storage) return null;
    const movements = readInventoryMovements(storage);
    const activeInwards = movements.filter(movement =>
      movement.itemId === purchase.id &&
      movement.sourceId.startsWith(`GENERAL-PURCHASE-INWARD:${purchase.id}`) &&
      movement.movement === "IN" &&
      !isEffectivelyReversed(movements, movement.id)
    );
    const received = activeInwards.reduce((sum, movement) => sum + movement.quantity, 0);
    return Math.max(0, Math.round((purchase.quantity - received) * 1000) / 1000);
  } catch { return null; }
}
export function PurchaseWorkspace({ language, role }: { language: Language; role: Role }) {
  const hi = language === "hi";
  const canAdd = canDo(role, "purchase", "add");
  const canEdit = canDo(role, "purchase", "edit");
  const canDelete = canDo(role, "purchase", "delete");
  const [tab, setTab] = useState<"overview" | "block" | "general">("overview");
  const [generalRows, setGeneralRows] = useState<GeneralPurchase[]>(readGeneralPurchases);
  const [storageCorrupt, setStorageCorrupt] = useState(isGeneralPurchaseStorageCorrupt);
  const [, setGeneralVersion] = useState(0);
  const [form, setForm] = useState<GeneralForm>(emptyForm);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [inwardForm, setInwardForm] = useState<{ purchaseId: string; quantity: string } | null>(null);
  const blockRows = useMemo(readBlockPurchases, [tab]);
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== GENERAL_KEY) return;
      const corrupt = isGeneralPurchaseStorageCorrupt();
      setStorageCorrupt(corrupt);
      if (!corrupt) setGeneralRows(readGeneralPurchases());
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);
  useEffect(() => {
    if (storageCorrupt || isGeneralPurchaseStorageCorrupt()) {
      setStorageCorrupt(true);
      return;
    }
    const latestRows = readGeneralPurchases();
    if (JSON.stringify(latestRows) !== JSON.stringify(generalRows)) {
      setGeneralRows(latestRows);
      return;
    }
    try { localStorage.setItem(GENERAL_KEY, JSON.stringify(generalRows)); }
    catch { setNotice(hi ? "ब्राउज़र स्टोरेज में रिकॉर्ड सेव नहीं हो पाया।" : "Could not save the record to browser storage."); }
  }, [generalRows, hi, storageCorrupt]);
  const blockValue = blockRows.reduce((sum, row) => sum + (row.blocks || []).reduce((subtotal, block) => subtotal + (Number(block.weightTon) || 0) * (Number(row.rate) || 0), 0), 0);
  const generalValue = generalRows.reduce((sum, row) => sum + (Number(row.total) || 0), 0);
  const month = todayLocal().slice(0, 7);
  const monthValue = blockRows.filter(row => row.date?.startsWith(month)).reduce((sum, row) => sum + (row.blocks || []).reduce((subtotal, block) => subtotal + (Number(block.weightTon) || 0) * (Number(row.rate) || 0), 0), 0)
    + generalRows.filter(row => row.date.startsWith(month)).reduce((sum, row) => sum + row.total, 0);
  const filteredRows = generalRows.filter(row => [row.id,row.date,row.supplier,row.billNo,row.category,row.item].join(" ").toLowerCase().includes(query.toLowerCase()));
  const taxable = Math.max(0, Number(form.quantity) || 0) * Math.max(0, Number(form.rate) || 0);
  const gst = form.gstMode === "manual" ? Math.max(0, Number(form.gstAmount) || 0) : taxable * Math.max(0, Number(form.gstRate) || 0) / 100;
  const total = taxable + gst;
  const update = <K extends keyof GeneralForm,>(key: K, value: GeneralForm[K]) => setForm(old => ({ ...old, [key]: value }));
  const hasExternalStorageConflict = () => {
    if (isGeneralPurchaseStorageCorrupt()) {
      setStorageCorrupt(true);
      setNotice(hi ? "General Purchase डेटा खराब है। Backup restore किए बिना बदलाव नहीं किया गया।" : "General Purchase storage is malformed. No changes were made; restore a verified backup first.");
      return true;
    }
    const latestRows = readGeneralPurchases();
    if (JSON.stringify(latestRows) !== JSON.stringify(generalRows)) {
      setGeneralRows(latestRows);
      setNotice(hi ? "दूसरे टैब में Purchase डेटा बदला है। नवीनतम सूची जाँचकर फिर प्रयास करें।" : "Purchase data changed in another tab. The latest list has been loaded; review it and retry.");
      return true;
    }
    return false;
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!(editingId ? canEdit : canAdd)) {
      setNotice(hi ? "आपको इस खरीद को सेव या संपादित करने की अनुमति नहीं है।" : "You do not have permission to create or edit this purchase.");
      return;
    }
    if (storageCorrupt || hasExternalStorageConflict()) {
      if (storageCorrupt) setNotice(hi ? "पुराना General Purchase डेटा पढ़ा नहीं जा रहा। डेटा overwrite से बचाने के लिए पहले backup restore करें।" : "Existing General Purchase data is unreadable. Restore a backup before saving to avoid overwriting it.");
      return;
    }
    const quantity = Number(form.quantity), rate = Number(form.rate), gstRate = Number(form.gstRate), manualGst = Number(form.gstAmount);
    if (!isValidGeneralPurchaseDate(form.date) || !form.supplier.trim() || !form.item.trim() || !Number.isFinite(quantity) || quantity <= 0 ||
        !Number.isFinite(rate) || rate < 0 || !isValidGeneralPurchaseGstInput(form.gstMode, gstRate, manualGst) ||
        !Number.isFinite(total) || total <= 0) {
      setNotice(hi ? "तारीख, सप्लायर, सामान, मात्रा, दर और GST की सही राशि भरें।" : "Enter valid date, supplier, item, quantity, rate and GST values.");
      return;
    }
    const existing = editingId ? generalRows.find(row => row.id === editingId) : undefined;
    if (editingId && !existing) {
      setNotice(hi ? "संपादन वाला रिकॉर्ड नहीं मिला।" : "The purchase record being edited was not found.");
      return;
    }
    if (hasDuplicateGeneralPurchaseBill(generalRows, form.supplier, form.billNo, editingId)) {
      setNotice(hi ? "इस सप्लायर का यह बिल नंबर पहले से दर्ज है।" : "This supplier invoice number is already recorded.");
      return;
    }
    const id = editingId || `GP-${Date.now()}`;
    const record = assignDocumentNumber(localStorage, { ...form, id, documentNo: existing?.documentNo }, "GP", generalRows) as GeneralPurchase;
    Object.assign(record, { supplier: form.supplier.trim(), billNo: form.billNo.trim(), item: form.item.trim(), quantity, rate, gstRate, gstAmount: gst, total, notes: form.notes.trim() });
    try {
      const nextRows = editingId ? generalRows.map(row => row.id === editingId ? record : row) : [record, ...generalRows];
      if (editingId) {
        replaceGeneralPurchasePostings(localStorage, record, { [GENERAL_KEY]: JSON.stringify(nextRows) });
      } else {
        postGeneralPurchaseAccounting(localStorage, record, { [GENERAL_KEY]: JSON.stringify(nextRows) });
      }
      setGeneralRows(nextRows);
      setGeneralVersion(value => value + 1);
      setForm(emptyForm()); setFormOpen(false); setEditingId("");
      setNotice(hi ? (editingId ? "खरीद अपडेट हुई। पुरानी linked payment, return और stock entries reverse हुईं; जरूरत अनुसार दोबारा दर्ज करें।" : "General Purchase रिकॉर्ड और Accounting Voucher सेव हुआ।") : (editingId ? "Purchase updated. Previous linked payments, returns and stock entries were reversed; re-enter them if applicable." : "General Purchase and accounting voucher saved."));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "General Purchase could not be saved.");
    }
  };
  const remove = (id: string) => {
    if (!canDelete) { setNotice(hi ? "आपको Purchase रिकॉर्ड हटाने की अनुमति नहीं है।" : "You do not have permission to delete purchase records."); return; }
    if (storageCorrupt || hasExternalStorageConflict()) { if (storageCorrupt) setNotice(hi ? "डेटा में खराब रिकॉर्ड हैं। पहले backup restore करें; कोई रिकॉर्ड overwrite नहीं किया गया।" : "Malformed purchase data detected. Restore a backup before changing records; stored data has been preserved."); return; }
    if (!window.confirm(hi ? "क्या यह Purchase रिकॉर्ड हटाना है? संबंधित accounting और stock entries reverse होंगी।" : "Delete this purchase record? Linked accounting and stock entries will be reversed.")) return;
    try {
      const nextRows = generalRows.filter(row => row.id !== id);
      reverseGeneralPurchasePostings(localStorage, id, { [GENERAL_KEY]: JSON.stringify(nextRows) });
      setGeneralRows(nextRows);
      setGeneralVersion(value => value + 1);
      setNotice(hi ? "Purchase हटाई गई; संबंधित entries reverse कर दी गईं।" : "Purchase deleted; linked entries were reversed.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Purchase could not be deleted.");
    }
  };
  const receiveStock = (purchase: GeneralPurchase, receivedQuantity: number) => {
    if (!canAdd) { setNotice(hi ? "आपको Stock Inward दर्ज करने की अनुमति नहीं है।" : "You do not have permission to record stock inward."); return; }
    try {
      receiveGeneralPurchaseStock(localStorage, purchase, receivedQuantity);
      setGeneralVersion(value => value + 1);
      setInwardForm(null);
      setNotice(hi ? `Stock inward दर्ज हुआ: ${receivedQuantity} ${purchase.unit}.` : `Stock inward recorded: ${receivedQuantity} ${purchase.unit}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Stock inward failed.");
    }
  };
  const saveStockInward = () => {
    if (!canAdd || !inwardForm) return;
    const purchase = generalRows.find(row => row.id === inwardForm.purchaseId);
    const remaining = purchase ? generalPurchaseRemainingStock(purchase) : null;
    const quantity = Number(inwardForm.quantity);
    if (!purchase || remaining === null || !Number.isFinite(quantity) || quantity <= 0 || quantity > remaining + 0.0005) {
      setNotice(hi ? "शेष मात्रा के भीतर सही Stock Inward मात्रा दर्ज करें।" : "Enter a valid inward quantity within the remaining purchase quantity.");
      return;
    }
    receiveStock(purchase, quantity);
  };
  return <section className="purchase-hub">
    <header className="purchase-hub-heading">
      <div><span className="purchase-eyebrow">{hi ? "खरीद प्रबंधन" : "PURCHASE MANAGEMENT"}</span><h1>{hi ? "Purchase" : "Purchase"}</h1><p>{hi ? "ब्लॉक खरीद और फैक्ट्री की अन्य खरीद को अलग-अलग व्यवस्थित करें।" : "Manage block purchases and all other factory purchases separately."}</p></div>
    </header>
    <div className="purchase-tabs" role="tablist" aria-label={hi ? "खरीद सेक्शन" : "Purchase sections"}>
      <button type="button" role="tab" aria-selected={tab === "overview"} className={tab === "overview" ? "selected" : ""} onClick={() => {setTab("overview");setNotice("");}}><BarChart3 size={17}/>{hi ? "Purchase Dashboard" : "Purchase Dashboard"}</button>
      <button type="button" role="tab" aria-selected={tab === "block"} className={tab === "block" ? "selected" : ""} onClick={() => {setTab("block");setNotice("");}}><Mountain size={17}/>{hi ? "Block Purchase" : "Block Purchase"}</button>
      <button type="button" role="tab" aria-selected={tab === "general"} className={tab === "general" ? "selected" : ""} onClick={() => {setTab("general");setNotice("");}}><Package size={17}/>{hi ? "General Purchase" : "General Purchase"}</button>
    </div>
    {notice && <div className="purchase-hub-notice" role="status">{notice}</div>}
    {storageCorrupt && <div className="purchase-hub-notice" role="alert">{hi ? "General Purchase का पुराना browser data corrupt है। Backup restore किए बिना नया रिकॉर्ड सेव नहीं किया जाएगा।" : "Existing General Purchase browser data is corrupted. New records are blocked until a backup is restored."}</div>}
    {tab === "overview" && <div className="purchase-overview" role="tabpanel">
      <div className="purchase-overview-intro"><div><h2>{hi ? "Purchase Overview" : "Purchase Overview"}</h2><p>{hi ? "सभी खरीद का संक्षिप्त सारांश। रिकॉर्ड खोलने के लिए संबंधित सेक्शन चुनें।" : "A summary of purchase activity. Open the relevant section to view or manage records."}</p></div><span><CalendarDays size={15}/>{new Date().toLocaleDateString(hi ? "en-IN" : "en-IN", { day:"2-digit", month:"short", year:"numeric" })}</span></div>
      <div className="purchase-overview-grid">
        <article className="purchase-overview-card"><span><Wallet size={18}/>{hi ? "कुल खरीद मूल्य" : "Total Purchase Value"}</span><strong>{money(blockValue + generalValue)}</strong><small>{hi ? "Block + General Purchase" : "Block + General Purchase"}</small></article>
        <article className="purchase-overview-card"><span><Mountain size={18}/>{hi ? "Block Purchase" : "Block Purchase"}</span><strong>{money(blockValue)}</strong><small>{blockRows.length} {hi ? "रिकॉर्ड" : "records"}</small></article>
        <article className="purchase-overview-card"><span><Package size={18}/>{hi ? "General Purchase" : "General Purchase"}</span><strong>{money(generalValue)}</strong><small>{generalRows.length} {hi ? "बिल / रिकॉर्ड" : "bills / records"}</small></article>
        <article className="purchase-overview-card"><span><ReceiptText size={18}/>{hi ? "इस माह की खरीद" : "Purchases This Month"}</span><strong>{money(monthValue)}</strong><small>{hi ? "वर्तमान माह" : "Current month"}</small></article>
        <article className="purchase-overview-card"><span><Boxes size={18}/>{hi ? "Block Purchase Entries" : "Block Purchase Entries"}</span><strong>{blockRows.length}</strong><small>{hi ? "खरीद ड्राफ्ट / रिकॉर्ड" : "Purchase drafts / records"}</small></article>
        <article className="purchase-overview-card"><span><FilePlus2 size={18}/>{hi ? "General Purchase Entries" : "General Purchase Entries"}</span><strong>{generalRows.length}</strong><small>{hi ? "दर्ज किए गए रिकॉर्ड" : "Saved records"}</small></article>
      </div>
      <div className="purchase-overview-actions"><button type="button" className="secondary-btn" onClick={() => setTab("block")}><Mountain size={16}/>{hi ? "Block Purchase खोलें" : "Open Block Purchase"}</button><button type="button" className="primary-btn" onClick={() => setTab("general")}><Plus size={16}/>{hi ? "General Purchase खोलें" : "Open General Purchase"}</button></div>
    </div>}
    {tab === "block" && <div role="tabpanel"><BlockPurchaseWorkspace language={language} role={role}/></div>}
    {tab === "general" && <div className="general-purchase-panel" role="tabpanel">
      <div className="general-purchase-heading"><div><h2>{hi ? "General Purchase Register" : "General Purchase Register"}</h2><p>{hi ? "ब्लॉक के अलावा फैक्ट्री के सामान और सेवाओं की खरीद।" : "Purchase of factory materials, supplies, equipment and services other than granite blocks."}</p></div>{canAdd && <button type="button" className="primary-btn" onClick={() => {setEditingId("");setForm(emptyForm());setFormOpen(v => !v);}}><Plus size={16}/>{hi ? "नई खरीद" : "New Purchase"}</button>}</div>
      {formOpen && (editingId ? canEdit : canAdd) && <form className="general-purchase-form" onSubmit={save}>
        <label>{hi ? "खरीद तारीख" : "Purchase Date"}<input type="date" max={todayLocal()} value={form.date} onChange={e=>update("date",e.target.value)} required/></label>
        <label>{hi ? "सप्लायर" : "Supplier"}<input value={form.supplier} onChange={e=>update("supplier",e.target.value)} placeholder={hi ? "सप्लायर का नाम" : "Supplier name"} required/></label>
        <label>{hi ? "बिल नंबर" : "Bill Number"}<input value={form.billNo} onChange={e=>update("billNo",e.target.value)} placeholder="Invoice / Bill No."/></label>
        <label>{hi ? "खरीद श्रेणी" : "Purchase Category"}<select value={form.category} onChange={e=>update("category",e.target.value)}>{CATEGORIES.map(category=><option key={category}>{category}</option>)}</select></label>
        <label className="general-purchase-wide">{hi ? "सामान / सेवा का नाम" : "Item / Service Name"}<input value={form.item} onChange={e=>update("item",e.target.value)} placeholder={hi ? "जैसे: Cutting Blade, Diesel, Bearing" : "e.g. Cutting Blade, Diesel, Bearing"} required/></label>
        <label>{hi ? "मात्रा" : "Quantity"}<input type="number" min="0.001" step="0.001" value={form.quantity} onChange={e=>update("quantity",Number(e.target.value))} required/></label>
        <label>{hi ? "इकाई" : "Unit"}<select value={form.unit} onChange={e=>update("unit",e.target.value)}>{["Nos","Kg","Litre","Meter","Box","Set","Pack","Hour","Service"].map(unit=><option key={unit}>{unit}</option>)}</select></label>
        <label>{hi ? "दर (₹)" : "Rate (₹)"}<input type="number" min="0" step="0.01" value={form.rate} onChange={e=>update("rate",Number(e.target.value))} required/></label>
        <label>{hi ? "GST तरीका" : "GST Mode"}<select value={form.gstMode} onChange={e=>update("gstMode",e.target.value as GeneralForm["gstMode"])}><option value="rate">{hi ? "प्रतिशत से गणना" : "Calculate by percentage"}</option><option value="manual">{hi ? "GST राशि मैन्युअल" : "Enter GST amount manually"}</option></select></label>
        {form.gstMode === "rate" ? <label>{hi ? "GST %" : "GST Rate (%)"}<input type="number" min="0" max="100" step="0.01" value={form.gstRate} onChange={e=>update("gstRate",Number(e.target.value))}/></label> : <label>{hi ? "GST राशि (₹)" : "GST Amount (₹)"}<input type="number" min="0" step="0.01" value={form.gstAmount} onChange={e=>update("gstAmount",Number(e.target.value))}/></label>}
        <label className="general-purchase-wide">{hi ? "नोट्स" : "Notes"}<input value={form.notes} onChange={e=>update("notes",e.target.value)} placeholder={hi ? "वैकल्पिक जानकारी" : "Optional notes"}/></label>
        <div className="general-purchase-total"><span>{hi ? "Taxable Amount" : "Taxable Amount"} <b>{money(taxable)}</b></span><span>GST <b>{money(gst)}</b></span><strong>{hi ? "कुल बिल राशि" : "Invoice Total"} <b>{money(total)}</b></strong></div>
        <div className="general-purchase-form-actions"><button type="button" className="secondary-btn" onClick={()=>{setFormOpen(false);setEditingId("");setForm(emptyForm());}}>{hi ? "रद्द करें" : "Cancel"}</button><button type="submit" className="primary-btn">{editingId ? <Pencil size={15}/> : <Plus size={15}/>}{editingId ? (hi ? "खरीद अपडेट करें" : "Update Purchase") : (hi ? "खरीद सेव करें" : "Save Purchase")}</button></div>
      </form>}
      <div className="general-purchase-list-head"><div><h3>{hi ? "खरीद रिकॉर्ड" : "Purchase Records"}</h3><p>{filteredRows.length} {hi ? "रिकॉर्ड" : "records"}</p></div><label className="general-purchase-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={hi ? "सप्लायर, बिल या सामान खोजें" : "Search supplier, bill or item"}/></label></div>
      <div className="general-purchase-table-wrap"><table className="general-purchase-table"><thead><tr><th>{hi ? "तारीख" : "Date"}</th><th>{hi ? "सप्लायर" : "Supplier"}</th><th>{hi ? "बिल नंबर" : "Bill No."}</th><th>{hi ? "श्रेणी / सामान" : "Category / Item"}</th><th>{hi ? "मात्रा" : "Qty"}</th><th>{hi ? "कुल राशि" : "Total"}</th><th>{hi ? "एक्शन" : "Action"}</th></tr></thead><tbody>{filteredRows.map(row=><tr key={row.id}><td className="cell-date">{showDate(row.date)}</td><td>{row.supplier}</td><td>{row.billNo || "—"}</td><td><b>{row.category}</b><small>{row.item}</small></td><td>{row.quantity} {row.unit}</td><td>{money(row.total)}</td><td><div className="module-action-group">
            {canAdd && row.category.toLowerCase() !== "services" && row.unit.toLowerCase() !== "service" && (generalPurchaseRemainingStock(row) ?? 0) > 0.0005 && <button type="button" className="secondary-btn" onClick={()=>setInwardForm({purchaseId:row.id,quantity:(generalPurchaseRemainingStock(row) ?? 0).toFixed(3)})}>Stock Inward · {(generalPurchaseRemainingStock(row) ?? 0).toFixed(3)} {row.unit} left</button>}
            {canEdit && <button type="button" className="secondary-btn" onClick={()=>{setEditingId(row.id);setForm({date:row.date,supplier:row.supplier,billNo:row.billNo,category:row.category,item:row.item,quantity:row.quantity,unit:row.unit,rate:row.rate,gstMode:row.gstMode,gstRate:row.gstRate,gstAmount:row.gstAmount,notes:row.notes});setFormOpen(true);setNotice("");}} aria-label={hi ? "खरीद संपादित करें" : "Edit purchase"}><Pencil size={15}/></button>}
            {canDelete && <button type="button" className="general-purchase-delete" onClick={()=>remove(row.id)} aria-label={hi ? "रिकॉर्ड हटाएँ" : "Delete purchase record"}><Trash2 size={15}/></button>}
          </div></td></tr>)}</tbody>{filteredRows.length > 0 && <tfoot><tr><td colSpan={5}>{hi ? "कुल" : "Total"} ({filteredRows.length})</td><td>{money(filteredRows.reduce((sum,row)=>sum+row.total,0))}</td><td></td></tr></tfoot>}</table>{filteredRows.length === 0 && <div className="general-purchase-empty"><Package size={24}/><b>{hi ? "अभी कोई General Purchase रिकॉर्ड नहीं है" : "No general purchase records yet"}</b><span>{hi ? "पहली खरीद दर्ज करने के लिए नई खरीद चुनें।" : "Choose New Purchase to add the first record."}</span></div>}</div>
      {inwardForm && (() => {
        const purchase = generalRows.find(row => row.id === inwardForm.purchaseId);
        const remaining = purchase ? generalPurchaseRemainingStock(purchase) : null;
        return purchase ? <div className="module-form-grid general-purchase-inward-form">
          <label>Stock Inward Quantity ({purchase.unit})<input type="number" min="0.001" max={remaining ?? undefined} step="0.001" value={inwardForm.quantity} onChange={event=>setInwardForm(current=>current?{...current,quantity:event.target.value}:current)}/></label>
          <span>{hi ? "शेष मात्रा" : "Remaining quantity"}: {remaining === null ? "Unavailable" : `${remaining} ${purchase.unit}`}</span>
          <button type="button" className="primary-btn" disabled={remaining === null || remaining <= 0.0005 || !(Number(inwardForm.quantity)>0) || Number(inwardForm.quantity)>remaining+0.0005} onClick={saveStockInward}>Confirm Stock Inward</button>
          <button type="button" className="secondary-btn" onClick={()=>setInwardForm(null)}>Cancel</button>
        </div> : null;
      })()}
      <GeneralPurchaseSettlement purchases={generalRows} suppliers={[...new Set(generalRows.map(row => row.supplier))]} language={language} role={role} />
      <p className="general-purchase-footnote">{hi ? "खरीद बिल Accounting में post होता है; वास्तविक माल प्राप्ति अलग Stock Inward से दर्ज होती है।" : "Purchase bills post to Accounting; physical receipt is recorded separately through Stock Inward."}</p>
    </div>}
  </section>;
}
