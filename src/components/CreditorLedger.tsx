import { useMemo, useState } from "react";
import { Download, Printer, Search, Wallet } from "lucide-react";
import type { Language } from "../types";
import { PageHeading, StatCard } from "./ui";
import { isDateRangeValid } from "../validation";
import { useDebouncedValue } from "../performance";

type Payment = { id?: string; date?: string; amount?: string; mode?: string; reference?: string };
type Party = { id: number; name: string; type?: string; openingBalance?: string };
type Draft = { id?: string; date?: string; supplier?: string; status?: string; supplierBill?: { invoiceNo?: string; billDate?: string; taxableAmount?: string; gstRate?: string; freight?: string; freightMode?: string; loadingExpense?: string; royalty?: string; otherExpense?: string; transporterBillNo?: string; transporterName?: string }; payments?: Payment[]; transporterPayments?: Payment[] };
type Entry = { date: string; party: string; partyId: string; type: "Supplier" | "Transporter"; ref: string; narration: string; debit: number; credit: number; purchaseId: string; mode: string; opening?: boolean };
const KEY = "stonexa-block-purchase-drafts-v1";
const PARTY_KEY = "stonexa-master-records-v1";
const money = (v: number) => `₹${v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (v: unknown) => { const n = Number(v ?? 0); return Number.isFinite(n) ? n : 0; };
const norm = (v: string) => v.trim().toLocaleLowerCase().replace(/\s+/g, " ");
function loadDrafts(): Draft[] { try { const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(parsed) ? parsed.filter(x => x && typeof x === "object") as Draft[] : []; } catch { return []; } }
function loadParties(): Party[] { try { const parsed = JSON.parse(localStorage.getItem(PARTY_KEY) ?? "null") as { parties?: unknown } | null; return Array.isArray(parsed?.parties) ? parsed!.parties!.filter((p): p is Party => !!p && typeof p === "object" && typeof (p as Party).id === "number" && typeof (p as Party).name === "string") : []; } catch { return []; } }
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
    if (d.status !== "Inwarded" || !d.supplierBill) continue;
    const b = d.supplierBill; const base = Math.max(0, num(b.taxableAmount)); const gst = base * Math.min(100, Math.max(0, num(b.gstRate))) / 100;
    const expenses = Math.max(0, num(b.loadingExpense)) + Math.max(0, num(b.royalty)) + Math.max(0, num(b.otherExpense));
    const freight = Math.max(0, num(b.freight));
    const supplierFreight = b.freightMode === "transporter_bill" ? 0 : freight;
    const transporterPayable = b.freightMode === "transporter_bill" ? freight : 0;
    const supplier = d.supplier || "Unknown supplier"; const sp = findParty(supplier, "Supplier");
    const supplierId = sp ? `Supplier:${sp.id}` : `Supplier:name:${norm(supplier)}`;
    const date = b.billDate || d.date || "";
    out.push({ date, party: supplier, partyId: supplierId, type: "Supplier", ref: b.invoiceNo || d.id || "—", narration: `Purchase bill · ${d.id || ""}`, debit: 0, credit: base + gst + expenses + supplierFreight, purchaseId: d.id || "", mode: "Bill" });
    if (transporterPayable > 0) {
      const transporter = b.transporterName?.trim() || "Unmapped transporter"; const tp = b.transporterName ? findParty(transporter, "Transporter") : undefined;
      const transporterId = tp ? `Transporter:${tp.id}` : `Transporter:name:${norm(transporter)}`;
      out.push({ date, party: transporter, partyId: transporterId, type: "Transporter", ref: b.transporterBillNo || d.id || "—", narration: `Freight bill · ${d.id || ""}`, debit: 0, credit: transporterPayable, purchaseId: d.id || "", mode: "Bill" });
      for (const payment of d.transporterPayments || []) out.push({ date: payment.date || "", party: transporter, partyId: transporterId, type: "Transporter", ref: payment.reference || payment.id || "—", narration: `Freight payment · ${d.id || ""}`, debit: Math.max(0, num(payment.amount)), credit: 0, purchaseId: d.id || "", mode: payment.mode || "Payment" });
    }
    for (const payment of d.payments || []) out.push({ date: payment.date || "", party: supplier, partyId: supplierId, type: "Supplier", ref: payment.reference || payment.id || "—", narration: `Payment · ${d.id || ""}`, debit: Math.max(0, num(payment.amount)), credit: 0, purchaseId: d.id || "", mode: payment.mode || "Payment" });
  }
  return out.sort((a,b) => Number(!!b.opening) - Number(!!a.opening) || a.date.localeCompare(b.date) || a.purchaseId.localeCompare(b.purchaseId) || (a.debit-b.debit));
}
export function CreditorLedger({ language }: { language: Language }) {
  const hi = language === "hi";
  const [refresh, setRefresh] = useState(0);
  const [kind, setKind] = useState<"All" | "Supplier" | "Transporter">("All");
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query);
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [selectedParty, setSelectedParty] = useState("All");
  const entries = useMemo(() => makeEntries(loadDrafts(), loadParties()), [refresh]);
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
  const queryText = debouncedQuery.toLowerCase();
  const matchingTransactions = periodEntries.filter(e => !e.opening && `${e.party} ${e.ref} ${e.purchaseId} ${e.narration}`.toLowerCase().includes(queryText));
  const matchingIds = new Set(matchingTransactions.map(e => e.partyId));
  const openingEntries = periodEntries.filter(e => e.opening && (!queryText || matchingIds.has(e.partyId) || `${e.party} ${e.ref}`.toLowerCase().includes(queryText)));
  const transactionScope = queryText ? matchingTransactions : periodEntries.filter(e => !e.opening);
  const beforePeriod = transactionScope.filter(e => from && e.date && e.date < from);
  const visibleEntries = transactionScope.filter(e => (!from || !e.date || e.date >= from) && (!to || !e.date || e.date <= to));
  const carry = [...openingEntries, ...beforePeriod];
  const carryBalances = new Map<string, number>();
  carry.forEach(e => carryBalances.set(e.partyId, (carryBalances.get(e.partyId) || 0) + e.credit - e.debit));
  const carryRows = [...carryBalances.entries()].map(([partyId,balance]) => {
    const party = partyOptions.find(p => p.id === partyId);
    return { date: from || "Opening", party: party?.name || "Unknown", partyId, type: (party?.type || "Supplier") as "Supplier" | "Transporter", ref: "B/F", narration: "Opening / balance brought forward", debit: balance < 0 ? Math.abs(balance) : 0, credit: balance > 0 ? balance : 0, purchaseId: "", mode: "B/F", opening: true };
  });
  const statementEntries = [...carryRows, ...visibleEntries].sort((a,b) => a.partyId.localeCompare(b.partyId) || a.date.localeCompare(b.date) || a.purchaseId.localeCompare(b.purchaseId));
  const balances = new Map<string, number>();
  const rows = statementEntries.map(e => { const balance = (balances.get(e.partyId) || 0) + e.credit - e.debit; balances.set(e.partyId,balance); return { ...e, balance }; });
  const payable = visibleEntries.reduce((sum,e)=>sum+e.credit,0);
  const paid = visibleEntries.reduce((sum,e)=>sum+e.debit,0);
  const openingTotal = carryRows.reduce((sum,e)=>sum+e.credit-e.debit,0);
  const outstanding = openingTotal + payable - paid;
  const exportCsv = () => { const head = ["Date","Creditor Type","Party","Party ID / Mapping","Reference","Purchase ID","Narration","Debit","Credit","Running Balance","Mode"]; const data = rows.map(r=>[r.date,r.type,r.party,r.partyId,r.ref,r.purchaseId,r.narration,r.debit.toFixed(2),r.credit.toFixed(2),r.balance.toFixed(2),r.mode]); const csv = [head,...data].map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(",")).join("\r\n"); const blob = new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}); const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download=selectedParty==="All"?"stonexa-creditor-ledger.csv":`stonexa-party-statement-${selectedParty.replace(/[^a-z0-9-]/gi,"-")}.csv`; a.click(); URL.revokeObjectURL(url); };
  return <div className="module-workspace"><PageHeading icon={<Wallet size={14}/>} eyebrow="STONEXA / ACCOUNTS" title={hi ? "Supplier एवं Transporter Ledger" : "Supplier & Transporter Ledger"} subtitle={hi ? "Party Master के Opening Balance और purchase bills/payments से party-wise statement." : "Party-wise statements from master opening balances, inwarded purchase bills and recorded payments."}><button className="secondary-btn" onClick={() => setRefresh(v => v + 1)}>{hi ? "Refresh" : "Refresh data"}</button></PageHeading>
    <div className="module-stat-grid"><StatCard label={hi ? "कुल क्रेडिट" : "Total Credit"} value={money(payable)} foot={<>{visibleEntries.filter(e => e.credit > 0).length} credit entries</>} /><StatCard label={hi ? "कुल डेबिट / भुगतान" : "Total Debit / Payments"} value={money(paid)} foot={<>{visibleEntries.filter(e => e.debit > 0).length} debit entries</>} /><StatCard label={hi ? "शुद्ध बकाया" : "Net Outstanding"} value={money(outstanding)} foot={outstanding < 0 ? (hi ? "अग्रिम / अधिक भुगतान" : "Advance / overpayment") : (hi ? "Opening सहित चयनित अवधि" : "Selected period incl. opening")} /></div>
    <section className="panel module-records"><div className="module-records-head"><div><h2>{selectedParty === "All" ? (hi?"Ledger Register":"Ledger Register") : (hi?"Party Ledger Statement":"Party Ledger Statement")}</h2><p>{rows.length} {hi?"लेन-देन":"transactions"} · {hi?"अवधि का शुरुआती शेष आगे लाया गया है":"Opening balance is carried forward into the selected period"}{!isDateRangeValid(from, to) && <span className="master-form-error"> {hi ? "From date, To date से पहले होनी चाहिए।" : "From date must be on or before To date."}</span>}</p></div><label className="module-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={hi?"Party / Bill / Purchase खोजें":"Search party / bill / purchase"}/></label><select className="filter-select" value={selectedParty} aria-label={hi?"Party चुनें":"Select party"} onChange={e=>setSelectedParty(e.target.value)}><option value="All">{hi?"सभी Parties":"All parties"}</option>{partyOptions.map(p=><option key={p.id} value={p.id}>{p.name} · {p.type}</option>)}</select><select className="filter-select" value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="All">All creditors</option><option value="Supplier">Supplier</option><option value="Transporter">Transporter</option></select><label className="filter-date">From <input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="filter-date">To <input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><button className="secondary-btn" onClick={exportCsv}><Download size={15}/> CSV</button><button className="secondary-btn" onClick={()=>window.print()}><Printer size={15}/> {hi?"Print / PDF":"Print / PDF"}</button></div>
    <div className="module-table-wrap"><table className="module-table"><thead><tr><th>Date</th><th>Creditor</th><th>Party</th><th>Party ID / Mapping</th><th>Reference</th><th>Purchase ID</th><th>Narration</th><th>Debit (₹)</th><th>Credit (₹)</th><th>Running Balance (₹)</th><th>Mode</th></tr></thead><tbody>{rows.map((r,i)=><tr key={`${r.partyId}-${r.purchaseId}-${r.type}-${r.ref}-${i}`}><td>{r.opening ? "Opening" : r.date}</td><td>{r.type}</td><td>{r.party}</td><td>{r.partyId}</td><td>{r.ref}</td><td>{r.purchaseId}</td><td>{r.narration}</td><td>{r.debit?money(r.debit):"—"}</td><td>{r.credit?money(r.credit):"—"}</td><td>{money(r.balance)}</td><td>{r.mode}</td></tr>)}{!rows.length&&<tr><td colSpan={11} className="module-no-results">{hi?"कोई party opening balance या वास्तविक purchase bill/payment record नहीं मिला।":"No party opening balance or inwarded purchase bill/payment records found."}</td></tr>}</tbody></table></div><div className="module-records-foot"><span>{hi?"B/F में Opening Balance और चयनित From Date से पहले के लेन-देन शामिल हैं। Print में ब्राउज़र से Save as PDF चुनें।":"B/F includes the master opening balance plus all transactions before the selected From date. Choose Save as PDF in the browser print dialog."}</span><span>{hi?"कुल रिकॉर्ड":"Records"}: {rows.length}</span></div></section></div>;
}
