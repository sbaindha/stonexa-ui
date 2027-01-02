import { useState, type CSSProperties } from "react";
import { ArrowUpRight, Blocks, Boxes, Check, CalendarDays, ClipboardCheck, ClipboardList, Factory, Gauge, Warehouse, Network, Play, Settings, ShieldCheck, ChartNoAxesCombined, Users } from "lucide-react";
import type { Language, Role } from "../types";
import type { T } from "../copy";
import { blockCostFromBlockPurchaseDrafts, blockCostFromPurchase, buildTrend, canDo, computeJobCost, computeYield, FALLBACK_BLOCK_COSTS, logActivity, readApprovals, readStoredRows, readStoredRowsOrSeed, setApprovalStatus, TREND_TARGET, moduleDemo, masterConfig } from "../data";
import { PageHeading, StatCard } from "./ui";
import { phase2Summary } from "../phase2Purchase";
import { decideProductionCompletionApproval } from "../productionCompletion";
import { decideStockAdjustment, decideStockTransfer } from "../erpTransactions";

function ApprovalPanel({role, language}:{role:Role; language:Language}) {
  const isHindi = language === "hi";
  const [, setTick] = useState(0);
  const [notice, setNotice] = useState("");
  if (!canDo(role, "dashboard", "approve")) return null;
  const pending = readApprovals().filter(a => a.status === "Pending");
  return <section id="today-approvals" className="panel mb-16">{notice && <p className="module-notice" role="alert">{notice}</p>}<div className="panel-heading"><div><h2>{isHindi ? "लंबित अनुमोदन" : "Pending approvals"}</h2><p>{pending.length} {isHindi ? "बाकी" : "pending"}</p></div></div>
    {pending.length === 0 ? <p className="muted-note">{isHindi ? "कोई लंबित अनुमोदन नहीं है।" : "No pending approvals."}</p> : pending.map(a => <div className="wf-row" key={a.id}><b>{a.entity}</b><span>{a.type} · {a.detail}{a.type === "Stock adjustment" && !a.inventoryAdjustment ? (isHindi ? " · Legacy request; item mapping जोड़ने के लिए edit करें" : " · Legacy request; edit to add item mapping") : ""}{a.type === "Stock transfer" && !a.inventoryTransfer ? (isHindi ? " · Legacy request; transfer details edit करें" : " · Legacy request; edit transfer details") : ""}{a.productionCost ? ` · ₹${a.productionCost.totalCost.toLocaleString("en-IN")} total (machine ₹${a.productionCost.machineCost.toLocaleString("en-IN")}, electricity ₹${a.productionCost.electricityCost.toLocaleString("en-IN")}, labour ₹${a.productionCost.labourCost.toLocaleString("en-IN")}, waste ₹${a.productionCost.wastageCost.toLocaleString("en-IN")})` : ""}</span><button type="button" className="wf-mini" disabled={(a.type === "Stock adjustment" && !a.inventoryAdjustment) || (a.type === "Stock transfer" && !a.inventoryTransfer)} onClick={()=>{try {
      if (a.type === "Stock transfer") {
        if (!a.inventoryTransfer) throw new Error(isHindi ? "इस पुराने transfer approval में inventory snapshot नहीं है। नया transfer request बनाएँ।" : "This legacy transfer approval has no inventory snapshot. Create a new transfer request.");
        decideStockTransfer(window.localStorage, a.inventoryTransfer, readApprovals(), "Approved");
      } else {
        if (a.type === "Stock adjustment") {
          if (!a.inventoryAdjustment) throw new Error(isHindi ? "इस पुराने adjustment में item-level snapshot नहीं है। नया mapped adjustment बनाएँ।" : "This legacy adjustment has no item-level snapshot. Create a new mapped adjustment.");
          decideStockAdjustment(window.localStorage, a.inventoryAdjustment, readApprovals(), "Approved");
        } else {
          if (a.type === "Production completion") {
            if (!a.productionCost) throw new Error(isHindi ? "इस पुराने अनुमोदन में लागत विवरण नहीं है। Worker में उत्पादन लागत जाँचकर नया completion approval बनाएँ।" : "This legacy approval has no cost snapshot. Verify the production cost in Worker and create a new completion approval.");
            decideProductionCompletionApproval(window.localStorage, a.id, a.entity, "Approved", a.productionCost, a.at.slice(0,10));
          } else if (!setApprovalStatus(a.id, "Approved")) {
            throw new Error(isHindi ? "अनुमोदन स्थिति सेव नहीं हुई। दोबारा प्रयास करें।" : "Approval status could not be saved. Please retry.");
          }
        }
      }
      logActivity(a.entity, `approval approved: ${a.type}`); setNotice(""); setTick(t => t + 1);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Approval could not be posted."); }}}>{isHindi ? "अनुमोदित करें" : "Approve"}</button><button type="button" className="wf-mini" disabled={(a.type === "Stock adjustment" && !a.inventoryAdjustment) || (a.type === "Stock transfer" && !a.inventoryTransfer)} onClick={()=>{try {
      if (a.type === "Stock transfer") {
        if (!a.inventoryTransfer) throw new Error(isHindi ? "इस पुराने transfer approval में inventory snapshot नहीं है।" : "This legacy transfer approval has no inventory snapshot.");
        decideStockTransfer(window.localStorage, a.inventoryTransfer, readApprovals(), "Rejected");
      } else if (a.type === "Stock adjustment") {
        if (!a.inventoryAdjustment) throw new Error(isHindi ? "इस पुराने adjustment में item-level snapshot नहीं है।" : "This legacy adjustment has no item-level snapshot.");
        decideStockAdjustment(window.localStorage, a.inventoryAdjustment, readApprovals(), "Rejected");
      } else {
        if (a.type === "Production completion") decideProductionCompletionApproval(window.localStorage, a.id, a.entity, "Rejected");
        else if (!setApprovalStatus(a.id, "Rejected")) throw new Error(isHindi ? "अस्वीकृति स्थिति सेव नहीं हुई। दोबारा प्रयास करें।" : "Rejection status could not be saved. Please retry.");
      }
      logActivity(a.entity, `approval rejected: ${a.type}`); setNotice(""); setTick(t => t + 1);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Approval could not be rejected."); }}}>{isHindi ? "अस्वीकार करें" : "Reject"}</button></div>)}
  </section>;
}

function IntelPanel({language}:{language:Language}) {
  const isHindi = language === "hi";
  const [job] = useState(() => { try { return JSON.parse(localStorage.getItem("stonexa-production-job-v1") ?? "{}") as { slabs?: { length?: unknown; width?: unknown; polishing?: unknown }[]; leftovers?: { size?: unknown }[]; waste?: { qty?: unknown }[]; machine?: unknown; blockCode?: unknown }; } catch { return {}; } });
  const slabs = Array.isArray(job.slabs) ? job.slabs : [];
  const areaOf = (l: unknown, w: unknown) => (parseFloat(String(l ?? "")) || 0) * (parseFloat(String(w ?? "")) || 0);
  const totalArea = slabs.reduce((s, x) => s + areaOf(x.length, x.width), 0);
  const polishedArea = slabs.filter(x => x.polishing === "Done").reduce((s, x) => s + areaOf(x.length, x.width), 0);
  const wasteKg = (Array.isArray(job.waste) ? job.waste : []).reduce((s, w) => s + (parseFloat(String(w?.qty ?? "")) || 0), 0);
  const leftoverArea = (Array.isArray(job.leftovers) ? job.leftovers : []).reduce((s, l) => { const n = String(l?.size ?? "").match(/\d+(?:\.\d+)?/g)?.map(Number) ?? []; return s + (n.length >= 2 ? n[0] * n[1] : 0); }, 0);
  const blockCode = typeof job.blockCode === "string" ? job.blockCode : "BLK-2026-0012";
  const blockPurchaseDrafts = (() => { try { return JSON.parse(localStorage.getItem("stonexa-block-purchase-drafts-v1") ?? "[]") as unknown; } catch { return []; } })();
  const blockCost = blockCostFromBlockPurchaseDrafts(blockPurchaseDrafts, blockCode) || blockCostFromPurchase(readStoredRows("stonexa-module-purchase-v1"), blockCode) || FALLBACK_BLOCK_COSTS[blockCode] || 0;
  const machine = typeof job.machine === "string" ? job.machine : "multi";
  const cost = computeJobCost({ blockCost, machine, totalArea, polishedArea, polishingAuto: false, wasteKg });
  const yld = computeYield(totalArea, leftoverArea, wasteKg);
  const cells: [string, string][] = [
    [isHindi ? "लागत प्रति वर्ग फुट" : "Cost per sq.ft", `₹${Math.round(cost.perSqFt).toLocaleString("en-IN")}`],
    [isHindi ? "स्लैब यील्ड" : "Slab yield", `${yld}%`],
    [isHindi ? "वेस्टेज" : "Wastage", `${wasteKg} kg`],
    [isHindi ? "बने स्लैब" : "Slabs produced", String(slabs.length)],
    [isHindi ? "ब्लॉक" : "Block", blockCode],
    [isHindi ? "मशीन" : "Machine", machine === "single" ? (isHindi ? "सिंगल ब्लेड" : "Single Blade") : (isHindi ? "मल्टी ब्लेड" : "Multi Blade")],
  ];
  return <section className="ref-panel mb-16"><div className="ref-panel-head"><h2><Gauge size={20}/> {isHindi ? "फैक्ट्री इंटेलिजेंस" : "Factory Intelligence"}</h2></div><div className="wf-summary">{cells.map(([l, v]) => <div key={l}><small>{l}</small><b>{v}</b></div>)}</div></section>;
}

function TodayCards({ language, onOpenModule }: { language: Language; onOpenModule?: (page: string) => void }) {
  const isHindi = language === "hi";
  const go = (p: string) => onOpenModule?.(p);
  const approvals = readApprovals().filter(a => a.status === "Pending").length;
  const billRows = readStoredRows("stonexa-module-supplierBills-v1");
  const bills = billRows.length ? billRows : (moduleDemo.supplierBills?.rows ?? []);
  const legacyPayments = bills.filter(r => r[6] === "Pending").length;
  const bpDrafts = (() => { try { const v: unknown = JSON.parse(localStorage.getItem("stonexa-block-purchase-drafts-v1") ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } })();
  const bpPending = bpDrafts.filter((d: unknown) => { const s = phase2Summary(d as Parameters<typeof phase2Summary>[0]); return s.supplierOutstanding > 0.005 || s.transporterOutstanding > 0.005; }).length;
  const payments = bpDrafts.length ? bpPending : legacyPayments;
  const productionRows = readStoredRowsOrSeed("stonexa-module-productionBatches-v1", (moduleDemo.productionBatches?.rows ?? []).map(row => [...row]));
  const productionJobs = productionRows.length ? productionRows : (moduleDemo.productionBatches?.rows ?? []);
  const jobsLeft = productionJobs.filter(row => !["Completed", "Complete"].includes(row[7] ?? "")).length;
  const machines = (() => {
    try {
      const raw = window.localStorage.getItem("stonexa-master-records-v1");
      if (!raw) return masterConfig.machines.seed;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return Array.isArray(parsed?.machines) ? parsed.machines as Array<Record<string, unknown>> : masterConfig.machines.seed;
    } catch { return masterConfig.machines.seed; }
  })();
  const activeMachines = machines.filter(machine => String(machine.status ?? "").toLowerCase() === "active").length;
  const card = (label: string, count: number | string, sub: string, onClick: () => void) => (
    <button type="button" className="today-card" onClick={onClick}><span>{label}</span><b>{count}</b><small>{sub}</small></button>
  );
  return (
    <section className="panel mb-16">
      <div className="panel-heading"><div><h2>{isHindi ? "आज क्या करना है" : "What needs attention today"}</h2></div></div>
      <div className="today-grid">
        {card(isHindi ? "लंबित अनुमोदन" : "Pending approvals", approvals, isHindi ? "Panel mein dekhein" : "Review in panel below", () => document.getElementById("today-approvals")?.scrollIntoView({ behavior: "smooth" }))}
        {card(isHindi ? "बकाया भुगतान" : "Pending payments", payments, "Supplier bills", () => go("supplierBills"))}
        {card(isHindi ? "अधूरे जॉब" : "Jobs not completed", jobsLeft, "Production batches", () => go("productionBatches"))}
        {card(isHindi ? "सक्रिय मशीनें" : "Active machines", `${activeMachines} / ${machines.length}`, isHindi ? "मशीन मास्टर रिकॉर्ड" : "Machine master records", () => go("productionDashboard"))}
      </div>
    </section>
  );
}

export function SupervisorDashboard({onOpenWorker,onOpenProduction,onOpenModule,language,role}:{onOpenWorker:()=>void;onOpenProduction:()=>void;onOpenModule?:(page:string)=>void;language:Language;role:Role}) {
  const isHindi = language === "hi";
  const productionRows = readStoredRows("stonexa-module-productionBatches-v1");
  const qualityRows = readStoredRowsOrSeed("stonexa-module-quality-v1", (moduleDemo.quality?.rows ?? []).map(row => [...row]));
  const safeMasters = (() => {
    try {
      const raw = window.localStorage.getItem("stonexa-master-records-v1");
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch { return null; }
  })();
  const employees = Array.isArray(safeMasters?.employees) ? safeMasters.employees as Array<Record<string, unknown>> : masterConfig.employees.seed;
  const machines = Array.isArray(safeMasters?.machines) ? safeMasters.machines as Array<Record<string, unknown>> : masterConfig.machines.seed;
  const jobs = productionRows;
  const qcRows = qualityRows;
  const completedJobs = jobs.filter(row => ["Completed", "Complete"].includes(row[7] ?? "")).length;
  const runningJobs = jobs.filter(row => ["Running", "In Progress"].includes(row[7] ?? "")).length;
  const activeMachines = machines.filter(row => String(row.status ?? "").toLowerCase() === "active").length;
  const pendingQc = qcRows.filter(row => ["Pending", "Rework", "Awaiting"].includes(row[4] ?? "")).length;
  const operators = employees.filter(row => /operator/i.test(String(row.role ?? "")));
  const displayJobs = jobs.filter(row => !["Completed", "Complete"].includes(row[7] ?? "")).slice(0, 4);
  return <div>
    <PageHeading icon={<ClipboardCheck size={14}/>} eyebrow={isHindi ? "शिफ्ट कंट्रोल" : "SHIFT CONTROL"} title={isHindi ? "सुपरवाइजर डैशबोर्ड" : "Supervisor Dashboard"} subtitle={isHindi ? "उपलब्ध प्रोडक्शन, मशीन और QC रिकॉर्ड की निगरानी करें।" : "Monitor available production, machine and QC records."}><button className="primary-btn" onClick={onOpenProduction}><Play size={16}/>{isHindi ? "प्रोडक्शन खोलें" : "Open production"}</button></PageHeading>
    <p className="dashboard-demo-note" role="note">{isHindi ? "आँकड़े उपलब्ध ब्राउज़र रिकॉर्ड पर आधारित हैं; उपस्थिति/लाइव मशीन टेलीमेट्री उपलब्ध नहीं है।" : "Figures use available browser records; attendance and live machine telemetry are not connected."}</p>
    <TodayCards language={language} onOpenModule={onOpenModule}/>
    <div className="stat-grid">
      <StatCard label={isHindi ? "प्रोडक्शन जॉब" : "Production jobs"} icon={<ClipboardList size={18}/>} tone="blue" value={jobs.length} foot={<><span className="positive">{completedJobs} {isHindi ? "पूरे" : "completed"}</span><span>· {runningJobs} {isHindi ? "चालू" : "running"}</span></>} />
      <StatCard label={isHindi ? "सक्रिय मशीनें" : "Active machines"} icon={<Factory size={18}/>} tone="green" value={`${activeMachines} / ${machines.length}`} foot={isHindi ? "मशीन मास्टर रिकॉर्ड" : "Machine master records"} />
      <StatCard label={isHindi ? "रजिस्टर्ड ऑपरेटर" : "Registered operators"} icon={<Users size={18}/>} tone="violet" value={operators.length} foot={isHindi ? "कर्मचारी मास्टर रिकॉर्ड" : "Employee master records"} />
      <StatCard label={isHindi ? "QC लंबित / रीवर्क" : "QC pending / rework"} icon={<ShieldCheck size={18}/>} tone="amber" value={pendingQc.toString().padStart(2,"0")} foot={isHindi ? "जाँच / रीवर्क आवश्यक" : "Inspection / rework required"} />
    </div>
    <div className="dashboard-grid">
      <section className="panel"><div className="panel-heading"><div><h2>{isHindi ? "प्रोडक्शन जॉब सूची" : "Production job queue"}</h2><p>{isHindi ? "उपलब्ध जॉब रिकॉर्ड" : "Available job records"}</p></div><span className="status-pill running">{jobs.length} {isHindi ? "जॉब" : "JOBS"}</span></div>
        {displayJobs.length ? displayJobs.map((job,index)=><div className="task-card" key={job[0] ?? index}><div className="task-card-icon blue"><Blocks size={20}/></div><div className="task-card-content"><div className="task-card-title"><b>{job[0] || "—"} · {job[2] || "—"}</b><span className={`status-pill ${["Running","In Progress"].includes(job[7] ?? "") ? "running" : "pending"}`}>{job[7] || (isHindi ? "निर्धारित" : "Scheduled")}</span></div><p>{job[3] || "—"} · {job[4] || "—"}</p><small>{isHindi ? "स्लैब मात्रा" : "Slabs"}: {job[6] || "0"}</small></div></div>) : <p className="muted-note">{isHindi ? "कोई प्रोडक्शन रिकॉर्ड नहीं है।" : "No production records available."}</p>}
        <button className="text-link" onClick={onOpenProduction}>{isHindi ? "सभी प्रोडक्शन जॉब देखें" : "View production jobs"} <ArrowUpRight size={14}/></button>
      </section>
      <section className="panel"><div className="panel-heading"><div><h2>{isHindi ? "कर्मचारी सूची" : "Registered operators"}</h2><p>{isHindi ? "कर्मचारी मास्टर से" : "From employee master"}</p></div><button className="select-btn" onClick={onOpenWorker}>{isHindi ? "वर्कस्पेस खोलें" : "Open workspace"}</button></div>
        {operators.slice(0,5).map((worker,index)=><div className="machine-row" key={String(worker.id ?? worker.name ?? index)}><div className="machine-symbol green"><Users size={17}/></div><div className="machine-info"><b>{String(worker.name ?? "—")}</b><small>{String(worker.role ?? "Operator")} · {String(worker.shift ?? "—")}</small></div><span className="status-pill pending">{isHindi ? "शिफ्ट स्थिति उपलब्ध नहीं" : "Shift status unavailable"}</span></div>)}
        {operators.length===0 && <p className="muted-note">{isHindi ? "ऑपरेटर रिकॉर्ड नहीं मिले।" : "No operator records found."}</p>}
      </section>
    </div>
    <section className="panel"><div className="panel-heading"><div><h2>{isHindi ? "सुपरवाइजर के जरूरी काम" : "Supervisor action queue"}</h2><p>{isHindi ? "उपलब्ध QC और मशीन डेटा के आधार पर" : "Based on available QC and machine records"}</p></div></div>
      {pendingQc>0 ? <div className="task-card"><div className="task-card-icon amber"><ClipboardCheck size={19}/></div><div className="task-card-content"><b>{pendingQc} {isHindi ? "QC रिकॉर्ड जाँच / रीवर्क के लिए लंबित" : "QC records pending inspection / rework"}</b><small>{isHindi ? "Quality module में विवरण देखें" : "Review details in Quality module"}</small></div><button className="secondary-btn" onClick={()=>onOpenModule?.("quality")}>{isHindi ? "जाँचें" : "Review"}</button></div> : <p className="muted-note">{isHindi ? "कोई लंबित QC रिकॉर्ड नहीं है।" : "No pending QC records."}</p>}
      <div className="task-card"><div className="task-card-icon violet"><Gauge size={19}/></div><div className="task-card-content"><b>{isHindi ? "मशीन रखरखाव" : "Machine maintenance"}</b><small>{isHindi ? "Maintenance module में due tickets देखें।" : "Review due tickets in the Maintenance module."}</small></div><button className="secondary-btn" onClick={()=>onOpenModule?.("maintenance")}>{isHindi ? "खोलें" : "Open"}</button></div>
    </section><ApprovalPanel role={role} language={language}/>
  </div>;
}

export function Dashboard({ t, onOpenProduction, onOpenModule, language, role }: {t:T; onOpenProduction:()=>void; onOpenModule?:(page:string)=>void; language:Language; role:Role}) {
  const [period, setPeriod] = useState("30D");
  const [last7, setLast7] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const isHindi = language === "hi";
  const rowsFor = (key: "blockYard" | "productionBatches" | "finishedSlabs" | "sales") => {
    const stored = readStoredRows(`stonexa-module-${key}-v1`);
    return stored.length ? stored : (moduleDemo[key]?.rows ?? []);
  };
  const hasSampleDashboardData = (["blockYard", "productionBatches", "finishedSlabs", "sales"] as const)
    .some(key => readStoredRows(`stonexa-module-${key}-v1`).length === 0);
  const blockRows = rowsFor("blockYard");
  const productionRows = rowsFor("productionBatches");
  const finishedRows = rowsFor("finishedSlabs");
  const salesRows = rowsFor("sales");
  const availableBlocks = blockRows.filter(row => row[5] === "Available").length;
  const producedSlabs = productionRows.reduce((sum, row) => sum + (Number(row[6]) || 0), 0);
  const readySlabs = finishedRows.filter(row => ["Available", "Available for Sale"].includes(row[6] ?? "")).length;
  const openOrders = salesRows.filter(row => !["Dispatched", "Delivered", "Cancelled"].includes(row[4] ?? "")).length;
  const stats = [
    { label: isHindi ? "उपलब्ध ब्लॉक" : "Available Blocks", value: availableBlocks.toLocaleString("en-IN"), unit: isHindi ? "ब्लॉक" : "blocks", tone: "blue", icon: Blocks },
    { label: isHindi ? "उत्पादित स्लैब" : "Produced Slabs", value: producedSlabs.toLocaleString("en-IN"), unit: isHindi ? "स्लैब" : "slabs", tone: "green", icon: Boxes },
    { label: isHindi ? "बिक्री योग्य स्लैब" : "Saleable Slabs", value: readySlabs.toLocaleString("en-IN"), unit: isHindi ? "स्लैब" : "slabs", tone: "orange", icon: Warehouse },
    { label: isHindi ? "खुले ऑर्डर" : "Open Orders", value: openOrders.toLocaleString("en-IN"), unit: "", tone: "purple", icon: ClipboardList }
  ];
  const batches = productionRows.slice(0, 5).map(row => [
    row[0] || "—",
    row[2] || "—",
    row[3] || "—",
    "—",
    row[7] || "—",
    row[5] || "—"
  ]);
  const trendByPeriod: Record<string, { values: number[]; labels: string[]; axis: string[] }> = {
    "7D": { values: [3210, 2950, 3100, 3380, 3750, 3620, 4820], labels: ["Dec 22", "Dec 23", "Dec 24", "Dec 25", "Dec 26", "Dec 27", "Dec 28"], axis: ["Dec 22", "Dec 25", "Dec 28"] },
    "30D": { values: [2050, 2380, 2260, 2820, 3050, 2890, 2670, 3100, 3210, 3380, 4820], labels: ["Nov 29", "Dec 02", "Dec 05", "Dec 08", "Dec 11", "Dec 14", "Dec 17", "Dec 20", "Dec 23", "Dec 26", "Dec 28"], axis: ["Nov 29", "Dec 05", "Dec 12", "Dec 19", "Dec 28"] },
    "3M": { values: [2900, 3100, 3350, 3200, 3600, 4050, 4200, 4820], labels: ["Oct 01", "Oct 22", "Nov 12", "Dec 03", "Dec 10", "Dec 17", "Dec 24", "Dec 31"], axis: ["Oct", "Nov", "Dec"] },
    "6M": { values: [2600, 2850, 3100, 3400, 3900, 4820], labels: ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], axis: ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] },
    "1Y": { values: [2200, 2500, 2750, 3000, 3300, 3600, 3950, 4200, 4400, 4600, 4750, 4820], labels: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], axis: ["Jan", "Apr", "Jul", "Oct", "Dec"] }
  };
  const trend = trendByPeriod[period] ?? trendByPeriod["30D"];
  const TARGET = TREND_TARGET;
  const built = buildTrend(trend.values);
  const trendPoints = built.points;
  const trendLine = built.line;
  const trendArea = built.area;
  const targetY = built.targetY;
  const yLabels = built.yLabels;
  const periodLabel: Record<string, string> = { "30D": "Dec 01, 2026 – Dec 31, 2026", "3M": "Oct – Dec 2026", "6M": "Jul – Dec 2026", "1Y": "Jan – Dec 2026" };
  const activeIdx = hoverIdx !== null && hoverIdx < trend.values.length ? hoverIdx : trend.values.length - 1;
  const [activeX, activeY] = trendPoints[activeIdx];
  const activeVal = trend.values[activeIdx];
  const activeDiff = activeVal - TARGET;
  const pickTrendPoint = (clientX: number, el: HTMLElement) => { const rect = el.getBoundingClientRect(); const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)); setHoverIdx(Math.round(ratio * (trend.values.length - 1))); };
  const moveTrendSelection = (delta: number) => setHoverIdx(current => Math.max(0, Math.min(trend.values.length - 1, (current ?? trend.values.length - 1) + delta)));
  const machines = [
    { en: "Single Blade Cutter", hi: "सिंगल ब्लेड कटर", pct: 82, delta: "↑ 6%", dot: "blue-dot", illoClass: "" },
    { en: "Multi Blade Cutter", hi: "मल्टी ब्लेड कटर", pct: 74, delta: "↑ 4%", dot: "green-dot", illoClass: "multi-machine" }
  ];
  const overallPct = Math.round(machines.reduce((s, m) => s + m.pct, 0) / machines.length);
  return <div className="reference-dashboard">
    <p className="dashboard-demo-note" role="note">{isHindi ? "जहाँ ब्राउज़र में सेव रिकॉर्ड उपलब्ध नहीं हैं, वहाँ नमूना डेटा दिखाया जाता है। प्रोडक्शन ट्रेंड और मशीन उपयोग के आँकड़े उदाहरण मात्र हैं।" : "Sample data is shown where saved browser records are unavailable. Production trend and machine-utilization figures are illustrative only."}</p>
    <div className="ref-welcome">
      <div><h1>{isHindi ? <>Stonexa ERP में आपका स्वागत है</> : <>Welcome to <span>Stonexa</span> ERP</>}</h1><p>{isHindi ? "आपके स्टोन व्यवसाय के प्रबंधन का संपूर्ण समाधान" : "Your Complete Stone Business Management Solution"}</p></div>
      <button className="ref-date" onClick={() => { const next = !last7; setLast7(next); setPeriod(next ? "7D" : "30D"); setHoverIdx(null); }}><CalendarDays size={17}/> {period === "7D" ? (isHindi ? "पिछले 7 दिन" : "Last 7 days") : periodLabel[period] ?? period} </button>
    </div>
    <div className="ref-kpis">
      {stats.map((item,idx)=>{const Icon=item.icon;return <div className={`ref-kpi ${item.tone}`} key={idx}>
        <div className="ref-kpi-icon"><Icon size={30}/></div>
        <div className="ref-kpi-content"><span>{item.label}</span><strong>{item.value} <small>{item.unit}</small></strong><p className="dashboard-kpi-source"><em>{hasSampleDashboardData ? (isHindi ? "ब्राउज़र रिकॉर्ड + नमूना डेटा" : "Browser records + sample data") : (isHindi ? "उपलब्ध ब्राउज़र रिकॉर्ड" : "From available browser records")}</em></p></div>
        
      </div>})}
    </div>
    <TodayCards language={language} onOpenModule={onOpenModule}/><IntelPanel language={language}/><ApprovalPanel role={role} language={language}/>
    <div className="ref-middle-grid">
      <section className="ref-panel">
        <div className="ref-panel-head"><div><h2><ChartNoAxesCombined size={21}/> {isHindi?"प्रोडक्शन ट्रेंड":"Production Trend"}</h2></div><div className="period-tabs">{["7D","30D","3M","6M","1Y"].map(p=><button key={p} aria-pressed={period===p} className={period===p?"selected":""} onClick={()=>{setPeriod(p); setHoverIdx(null); setLast7(p === "7D");}}>{p}</button>)}</div></div>
        <div className="trend-legend"><span><i className="blue-dot"/> {isHindi ? "प्रोडक्शन (वर्ग फुट)" : "Production (sq.ft)"}</span><span><i className="green-dot"/> {isHindi ? "लक्ष्य" : "Target"}</span></div>
        <div className="ref-chart">
          <div className="ref-y-axis">{yLabels.map(l => <span key={l}>{l}</span>)}</div>
          <div className="ref-chart-body" role="slider" tabIndex={0} aria-label={isHindi ? "प्रोडक्शन ट्रेंड डेटा पॉइंट चुनें" : "Select production trend data point"} aria-valuemin={0} aria-valuemax={trend.values.length - 1} aria-valuenow={activeIdx} aria-valuetext={`${trend.labels[activeIdx]}: ${activeVal.toLocaleString("en-IN")} ${t.area}`} onKeyDown={e=>{if(e.key==="ArrowLeft"){e.preventDefault();moveTrendSelection(-1);}else if(e.key==="ArrowRight"){e.preventDefault();moveTrendSelection(1);}else if(e.key==="Home"){e.preventDefault();setHoverIdx(0);}else if(e.key==="End"){e.preventDefault();setHoverIdx(trend.values.length-1);}}} onFocus={()=>setHoverIdx(current=>current ?? trend.values.length-1)} onBlur={()=>setHoverIdx(null)} onMouseMove={(e) => pickTrendPoint(e.clientX, e.currentTarget)} onTouchMove={(e) => pickTrendPoint(e.touches[0].clientX, e.currentTarget)} onTouchEnd={() => setHoverIdx(null)} onMouseLeave={() => setHoverIdx(null)}>
            <div className="ref-gridlines"><i/><i/><i/><i/><i/><i/></div>
            <svg viewBox="0 0 700 230" preserveAspectRatio="none" role="img" aria-label="Production trend chart">
              <defs><linearGradient id="refArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#1c70e8" stopOpacity=".22"/><stop offset="100%" stopColor="#1c70e8" stopOpacity=".015"/></linearGradient></defs>
              <path d={trendArea} fill="url(#refArea)"/>
              <path d={trendLine} fill="none" stroke="#176ce5" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
              <path d={`M0 ${targetY} L700 ${targetY}`} fill="none" stroke="#24b984" strokeWidth="2" strokeDasharray="10 8" vectorEffect="non-scaling-stroke"/>
              {hoverIdx !== null && <line x1={activeX} y1={0} x2={activeX} y2={230} stroke="#176ce5" strokeWidth="1.5" strokeDasharray="5 5" opacity=".4" vectorEffect="non-scaling-stroke"/>}
              {trendPoints.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" fill="#fff" stroke="#176ce5" strokeWidth="3"/>)}
              {hoverIdx !== null && <circle cx={activeX} cy={activeY} r="9" fill="#176ce5" fillOpacity=".18" stroke="none"/>}
              {hoverIdx !== null && <circle cx={activeX} cy={activeY} r="6" fill="#176ce5" stroke="#fff" strokeWidth="3"/>}
            </svg>
            <div className="ref-x-axis">{trend.axis.map(l => <span key={l}>{l}</span>)}</div>
            {hoverIdx !== null && <b className="chart-callout" style={{ left: `${(activeX / 700) * 100}%`, top: `${(activeY / 230) * 100}%`, right: "auto", transform: `translate(${activeIdx === 0 ? "-8%" : activeIdx === trend.values.length - 1 ? "-92%" : "-50%"}, ${activeY < 70 ? "45%" : "-150%"})` }}>{trend.labels[activeIdx]} · {activeVal.toLocaleString("en-IN")} {t.area} · {isHindi ? "लक्ष्य से" : "vs target"} {activeDiff >= 0 ? "+" : ""}{activeDiff.toLocaleString("en-IN")}</b>}
          </div>
        </div>
      </section>
      <section className="ref-panel utilization-panel">
        <div className="ref-panel-head"><h2><Settings size={21}/> {isHindi?"मशीन उपयोग":"Machine Utilization"}</h2><div className="machine-legend"><span><i className="blue-dot"/> {isHindi ? "सिंगल ब्लेड" : "Single Blade"}</span><span><i className="green-dot"/> {isHindi ? "मल्टी ब्लेड" : "Multi Blade"}</span></div></div>
        <div className="util-content">
          <div className="donut-wrap"><div className="donut" style={{ "--donut-pct": `${overallPct}%` } as CSSProperties}><div><strong>{overallPct}%</strong><span>{isHindi ? <>कुल<br/>उपयोग</> : <>Overall<br/>Utilization</>}</span></div></div></div>
          <div className="machine-util-list">
            {machines.map(m => <div className="machine-util-card" key={m.en}><div><span><i className={m.dot}/> {isHindi ? m.hi : m.en}</span><strong>{m.pct}% <small>{m.delta}</small></strong></div><div className={`machine-illustration ${m.illoClass}`}><Factory size={43}/></div></div>)}
          </div>
        </div>
      </section>
    </div>
    <div className="ref-bottom-grid">
      <section className="ref-panel">
        <div className="ref-panel-head"><h2><Factory size={20}/> {isHindi?"हाल के प्रोडक्शन बैच":"Recent Production Batches"}</h2><button className="ref-link" onClick={onOpenProduction}>{isHindi ? "सभी देखें" : "View All"} <ArrowUpRight size={15}/></button></div>
        <div className="ref-table-wrap"><table className="ref-table"><thead><tr><th scope="col">{isHindi ? "बैच नंबर" : "Batch No."}</th><th scope="col">{isHindi ? "ब्लॉक ID" : "Block ID"}</th><th scope="col">{isHindi ? "मशीन" : "Machine"}</th><th scope="col">{isHindi ? "आउटपुट क्षेत्र" : "Output Area"}</th><th scope="col">{isHindi ? "स्थिति" : "Status"}</th><th scope="col">{isHindi ? "तारीख" : "Date"}</th></tr></thead><tbody>{batches.map((row)=><tr key={row[0]}><td><b>{row[0]}</b></td><td>{row[1]}</td><td>{row[2]}</td><td>{row[3]}</td><td><span className={`ref-status ${row[4]==="Completed"?"done":row[4]==="In Progress"?"progressing":"qc"}`}><i/>{isHindi ? (row[4] === "Completed" ? "पूरा" : row[4] === "In Progress" ? "चालू" : "लंबित QC") : row[4]}</span></td><td>{row[5]}</td></tr>)}</tbody></table></div>
      </section>
      <section className="ref-panel">
        <div className="ref-panel-head"><h2><Network size={20}/> {isHindi ? "ब्लॉक-से-स्लैब प्रक्रिया" : "Block-to-Slab Process"}</h2><button className="ref-link" onClick={onOpenProduction}>{isHindi ? "विवरण देखें" : "View Details"} <ArrowUpRight size={15}/></button></div>
        <div className="process-track">
          {(isHindi ? ["ब्लॉक आवक","ब्लॉक कटिंग","स्लैब निर्माण","पॉलिशिंग","QC और स्टॉक"] : ["Block Inward","Block Cutting","Slab Generation","Polishing","QC & Stock"]).map((step,i)=><div className={`process-step ${i<3?"done":i===3?"current":""}`} key={step}><div className="step-node">{i<3?<Check size={16}/>:i===3?<span/>:null}</div><span>{step}</span></div>)}
        </div>
        <div className="process-notice"><div><Check size={18}/></div><p><b>{isHindi ? "डेमो बैच CUT-2026-0157 पॉलिशिंग चरण में है" : "Demo batch CUT-2026-0157 is in the polishing stage"}</b><small>{isHindi ? "नमूना डैशबोर्ड डेटा · वास्तविक मशीन या लाइव स्टॉक से कनेक्ट नहीं है।" : "Sample dashboard data · not connected to live machine or stock status."}</small></p></div>
      </section>
    </div>
  </div>;
}
