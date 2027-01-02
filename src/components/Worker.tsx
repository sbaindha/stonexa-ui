import { useEffect, useState } from "react";
import { Activity, Blocks, Check, ClipboardCheck, Factory, Play, Plus, ScanLine, Pencil, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import type { Language, Page, Role } from "../types";
import type { T } from "../copy";
import { blockCostFromBlockPurchaseDrafts, blockCostFromPurchase, computeJobCost, createApproval, FALLBACK_BLOCK_COSTS, ftInToFt, splitFtIn, logActivity, machineProfile, nextSlabCodeFrom, thicknessTolerance, thicknessWarning, slabMeasurements, slabCostInr, formatThickness, masterConfig, moduleDemo, readStoredRowsOrSeed, upsertRowById, writeStoredRows } from "../data";
import Modal from "./Modal";
import { PageHeading } from "./ui";
import { isBlank, isPositiveNumber, isNonNegativeNumber, isNumberBelow, flagInvalid, fieldByLabel } from "../validation";
import { availableMachinesForStage, calculateMachineStageCost, type MachineCostProfile } from "../productionMachineCost";
import { appendWorkerReport } from "../workerReports";

export function WorkerHome({t,onOpenTask,onOpenModule,language,role}:{t:T;onOpenTask:()=>void;onOpenModule:(p:Page)=>void;language:Language;role:Role}) {
  const [notice, setNotice] = useState("");
  const [noticeError, setNoticeError] = useState(false);
  const [modal, setModal] = useState<null | "scan" | "report">(null);
  const [scanCode, setScanCode] = useState("");
  const [scanResult, setScanResult] = useState("");
  const [scanDetail,setScanDetail]=useState<[string,string][]>([]);
  const [reportText, setReportText] = useState("");
  const isHindi = language === "hi";
  const productionRows = readStoredRowsOrSeed("stonexa-module-productionBatches-v1", (moduleDemo.productionBatches?.rows ?? []).map(row => [...row]));
  const polishingRows = readStoredRowsOrSeed("stonexa-module-polishing-v1", (moduleDemo.polishing?.rows ?? []).map(row => [...row]));
  const qualityRows = readStoredRowsOrSeed("stonexa-module-quality-v1", (moduleDemo.quality?.rows ?? []).map(row => [...row]));
  const slabRows = readStoredRowsOrSeed("stonexa-module-slabInventory-v1", (moduleDemo.slabInventory?.rows ?? []).map(row => [...row]));
  const productionTasks = productionRows.filter(row => !["Completed", "Complete"].includes(row[7] ?? "")).map(row => ({id:row[0] ?? "—",title:t.cutting,detail:`${row[2] ?? "—"} · ${row[3] ?? "—"}`,status:row[7] || (isHindi ? "निर्धारित" : "Scheduled"),page:"production" as Page,done:false}));
  const polishingTasks = polishingRows.filter(row => ["Pending","In Progress","Running","Rework Required"].includes(row[5] ?? "")).map(row => ({id:row[0] ?? "—",title:t.polishing,detail:`${row[1] ?? "—"} · ${row[3] ?? "—"}`,status:row[5] ?? "Pending",page:"polishing" as Page,done:false}));
  const qcTasks = qualityRows.filter(row => ["Pending","Rework"].includes(row[4] ?? "")).map(row => ({id:row[0] ?? "—",title:t.quality,detail:`${row[1] ?? "—"} · ${row[2] ?? "—"}`,status:row[4] ?? "Pending",page:"quality" as Page,done:false}));
  const taskQueue = [...productionTasks,...polishingTasks,...qcTasks];
  const completedCount = productionRows.filter(row => ["Completed","Complete"].includes(row[7] ?? "")).length + polishingRows.filter(row => ["Passed","Completed","Complete"].includes(row[5] ?? "")).length + qualityRows.filter(row => row[4] === "Passed").length;
  const recordedSlabs = productionRows.reduce((sum,row)=>sum+(Number(row[6])||0),0);
  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setModal(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal]);
  const knownCodes: [string, string][] = [...productionRows.map(row=>[row[0] ?? "",t.cutting] as [string,string]),...polishingRows.map(row=>[row[0] ?? "",t.polishing] as [string,string]),...qualityRows.map(row=>[row[0] ?? "",t.quality] as [string,string]),...slabRows.map(row=>[row[0] ?? "",t.slabInventory] as [string,string])];
  const checkScan = () => {
    const code = scanCode.trim().toUpperCase();
    const invRows = code.startsWith("SLB-") ? readStoredRowsOrSeed("stonexa-module-slabInventory-v1", (moduleDemo.slabInventory?.rows ?? []).map(r => [...r])) : [];
    const slabRow = invRows.find(r => r[0] === code);
    const hit = knownCodes.find(([c]) => c === code) ?? (slabRow ? [code, t.slabInventory] as [string, string] : undefined);
    setScanResult(isBlank(code) ? "" : hit ? `${isHindi ? "मिला" : "Found"}: ${hit[0]} — ${hit[1]}` : isHindi ? "इस कोड का कोई रिकॉर्ड नहीं मिला।" : "No record found for this code.");
    if (slabRow) {
      const thickVal = parseFloat((slabRow[4] ?? "").replace(/[^0-9.]/g, "")) || 0;
      setScanDetail([
        [isHindi ? "स्लैब ID" : "Slab ID", slabRow[0] ?? code],
        [isHindi ? "मूल ब्लॉक" : "Original Block", slabRow[6] ?? "—"],
        [isHindi ? "प्रोडक्शन बैच" : "Production Batch", slabRow[7] ?? "—"],
        [isHindi ? "कटिंग मशीन" : "Cutting Machine", "Multi Blade Cutter 01"],
        [isHindi ? "वास्तविक माप" : "Actual Dimensions", slabRow[3] ?? "—"],
        [isHindi ? "मोटाई" : "Thickness", `${slabRow[4] ?? "—"} (${formatThickness(thickVal, "cm")})`],
        [isHindi ? "पॉलिशिंग स्थिति" : "Polishing Status", (slabRow[2] ?? "").startsWith("Polished") ? (isHindi ? `${slabRow[8] ?? "मैन्युअल"} · पूर्ण` : `${slabRow[8] ?? "Manual"} · Done`) : slabRow[8] ?? "—"],
        [isHindi ? "क्वालिटी ग्रेड" : "Quality Grade", slabRow[9] ?? "—"],
        [isHindi ? "मौजूदा लोकेशन" : "Current Location", slabRow[10] ?? "—"],
        [isHindi ? "लागत प्रति वर्ग फुट" : "Cost per Sq.ft", slabRow[12] ?? "—"],
        [isHindi ? "बिक्री स्थिति" : "Sale / Reservation Status", (slabRow[5] ?? "") === "Available" ? (isHindi ? "उपलब्ध" : "Available") : slabRow[5] ?? "—"],
      ]);
    } else setScanDetail(code === "SLB-0421" ? [
      [isHindi ? "स्लैब ID" : "Slab ID", "SLB-0421"],
      [isHindi ? "मूल ब्लॉक" : "Original Block", "BLK-0012"],
      [isHindi ? "प्रोडक्शन बैच" : "Production Batch", "CUT-2026-0141"],
      [isHindi ? "कटिंग मशीन" : "Cutting Machine", "Multi Blade Cutter 01"],
      [isHindi ? "वास्तविक माप" : "Actual Dimensions", "10.2 × 5.4 ft"],
      [isHindi ? "मोटाई" : "Thickness", "18 mm (1.8 cm)"],
      [isHindi ? "पॉलिशिंग स्थिति" : "Polishing Status", isHindi ? "मैन्युअल · पूर्ण" : "Manual · Done"],
      [isHindi ? "क्वालिटी ग्रेड" : "Quality Grade", "A"],
      [isHindi ? "मौजूदा लोकेशन" : "Current Location", "Row-A · Rack A1"],
      [isHindi ? "लागत प्रति वर्ग फुट" : "Cost per Sq.ft", "₹111"],
      [isHindi ? "बिक्री स्थिति" : "Sale / Reservation Status", isHindi ? "उपलब्ध" : "Available"]
    ] : []);
  };
  const saveReport = () => {
    if (isBlank(reportText)) {
      flagInvalid(fieldByLabel(document.querySelector(".app-modal") ?? document, "Issue", "समस्या"));
      setNoticeError(true);
      setNotice(isHindi ? "रिपोर्ट में समस्या लिखना जरूरी है।" : "Please describe the issue before saving the report.");
      return;
    }
    try {
      appendWorkerReport(window.localStorage, reportText);
      setModal(null);
      setReportText("");
      setNoticeError(false);
      setNotice(isHindi ? "रिपोर्ट इस ब्राउज़र में सेव हो गई।" : "Report saved in this browser.");
    } catch (error) {
      setNoticeError(true);
      setNotice(error instanceof Error ? error.message : (isHindi ? "रिपोर्ट सेव नहीं हो सकी।" : "The report could not be saved."));
    }
  };
  const closeModal = () => { setModal(null); setScanResult(""); setScanDetail([]); };
  return <div className="worker-page">
    <PageHeading icon={<Activity size={14}/>} eyebrow={isHindi ? "वर्कर वर्कस्पेस" : "WORKER WORKSPACE"} title={t.workerTitle} subtitle={<>{t.assigned} · Shift A · 08:00–17:00</>}><span className="online-pill"><i/> {t.online}</span></PageHeading>
    <p className="dashboard-demo-note" role="note">{isHindi ? "टास्क उपलब्ध ब्राउज़र रिकॉर्ड से दिखाए गए हैं। ये लॉग-इन कर्मचारी के व्यक्तिगत असाइनमेंट नहीं हैं।" : "Tasks are drawn from available browser records; they are not personal assignments to an authenticated employee."}</p>
    <div className="worker-stats"><div><span>{t.tasks}</span><b>{taskQueue.length.toLocaleString("en-IN")}</b></div><div><span>{t.done}</span><b className="green-text">{completedCount.toLocaleString("en-IN")}</b></div><div><span>{isHindi ? "रिकॉर्डेड स्लैब" : "Recorded slabs"}</span><b>{recordedSlabs.toLocaleString("en-IN")} <small>{t.area}</small></b></div></div>
    <div className="quick-actions"><button onClick={onOpenTask}><span className="quick-icon blue"><Play size={20}/></span><b>{t.start}</b></button><button onClick={() => setModal("scan")}><span className="quick-icon green"><ScanLine size={20}/></span><b>{t.scan}</b></button><button onClick={() => { setNotice(""); setNoticeError(false); setModal("report"); }}><span className="quick-icon amber"><ClipboardCheck size={20}/></span><b>{t.report}</b></button></div>
    {notice && <div className={`master-notice mt-14 ${noticeError ? "is-error" : ""}`} role={noticeError ? "alert" : "status"}>{!noticeError && <Check size={15} />}{notice}</div>}
    <section className="panel task-panel"><div className="panel-heading"><div><h2>{isHindi ? "उपलब्ध कार्य सूची" : "Available work queue"}</h2><p>{isHindi ? "Production, polishing और QC रिकॉर्ड" : "Production, polishing and QC records"}</p></div><span className="count-badge">{taskQueue.length}</span></div>
      {taskQueue.length ? taskQueue.slice(0,8).map((task,index)=><div className="task-card" key={`${task.page}-${task.id}-${index}`}><div className={`task-card-icon ${task.page==="production"?"blue":task.page==="polishing"?"violet":"green"}`}>{task.page==="production"?<Blocks size={20}/>:task.page==="polishing"?<Sparkles size={20}/>:<ShieldCheck size={20}/>}</div><div className="task-card-content"><div className="task-card-title"><b>{task.title}</b><span className={`status-pill ${["Running","In Progress"].includes(task.status)?"running":"pending"}`}>{task.status}</span></div><p>{task.id} · {task.detail}</p></div><button className="round-arrow" onClick={()=>task.page==="production"?onOpenTask():task.page==="quality"&&role==="worker"?setNotice(t.qualityRestricted):onOpenModule(task.page)} aria-label={t.open}>›</button></div>) : <p className="muted-note">{isHindi ? "अभी कोई खुला कार्य रिकॉर्ड नहीं है।" : "There are no open work records right now."}</p>}
    </section>
    {modal === "scan" ? <Modal title={t.scan} description={isHindi ? "ब्लॉक/बैच/स्लैब कोड डालकर चेक करें।" : "Enter a block, batch or slab code to check."} ariaLabel={t.scan} closeLabel={isHindi ? "बंद करें" : "Close"} onClose={closeModal} onSubmit={e=>{e.preventDefault();checkScan();}} footer={<><button type="button" className="secondary-btn" onClick={closeModal}>{isHindi ? "रद्द करें" : "Cancel"}</button><button type="submit" className="primary-btn"><ScanLine size={15}/>{isHindi ? "चेक करें" : "Check"}</button></>} footerNote={isHindi ? "डेमो: असाइन किए गए टास्क के कोड यहाँ चेक होते हैं।" : "Demo: checks codes of your assigned tasks."}><div className="master-form-grid"><label>{isHindi ? "कोड" : "Code"}<input autoFocus value={scanCode} placeholder="BLK-2026-0012" onChange={e=>setScanCode(e.target.value)} required/></label></div>{scanResult && <p className="master-form-error" role="status">{scanResult}</p>}{scanDetail.length>0 && <div className="detail-list">{scanDetail.map(([k,v])=><div key={k}><span>{k}</span><b>{v}</b></div>)}</div>}</Modal>
      : modal === "report" ? <Modal title={t.report} description={isHindi ? "समस्या लिखें, यह ब्राउज़र में सेव होगी।" : "Describe the issue; it is saved in this browser."} ariaLabel={t.report} closeLabel={isHindi ? "बंद करें" : "Close"} onClose={closeModal} onSubmit={e=>{e.preventDefault();saveReport();}} footer={<><button type="button" className="secondary-btn" onClick={closeModal}>{isHindi ? "रद्द करें" : "Cancel"}</button><button type="submit" className="primary-btn"><ClipboardCheck size={15}/>{isHindi ? "सेव करें" : "Save report"}</button></>}><div className="master-form-grid"><label>{isHindi ? "समस्या" : "Issue"}<textarea autoFocus rows={4} value={reportText} onChange={e=>setReportText(e.target.value)} required/></label></div></Modal> : null}
  </div>;
}

type Slab = { code: string; length: string; width: string; thickness: string; grade: string; polishing: string; qc: string; stock: string; block: string; batch: string; saleable?: string; nominal?: string; actual?: string };
const BLOCKS = [
  { code: "BLK-2026-0012", granite: "Black Galaxy" },
  { code: "BLK-2026-0015", granite: "Absolute Black" },
  { code: "BLK-2026-0018", granite: "Tan Brown" },
];
type Leftover = { id: string; size: string; note: string; block: string };
type WasteEntry = { qty: string; reason: string };
type MachineMasterRow = { id: number; code?: string; name?: string; category?: string; status?: string; powerUnitsPerHour?: string; electricityRatePerUnit?: string; depreciationPerHour?: string; maintenancePerHour?: string; consumablesPerHour?: string };
function productionMachineRows(stage: "Block Cutting" | "Polishing"): MachineMasterRow[] {
  try {
    const raw = JSON.parse(localStorage.getItem("stonexa-master-records-v1") ?? "null") as { machines?: unknown } | null;
    const seed = masterConfig.machines.seed as MachineMasterRow[];
    const rows = Array.isArray(raw?.machines) ? raw.machines as MachineMasterRow[] : seed;
    return availableMachinesForStage(rows, stage);
  } catch { return availableMachinesForStage(masterConfig.machines.seed as MachineMasterRow[], stage); }
}
function machineCostProfile(row: MachineMasterRow): MachineCostProfile {
  const number = (v: unknown) => v === undefined || v === null || v === "" ? 0 : typeof v === "string" ? Number(v.replace(/,/g, "")) : Number.NaN;
  return { powerUnitsPerHour: number(row.powerUnitsPerHour), electricityRatePerUnit: number(row.electricityRatePerUnit), depreciationPerHour: number(row.depreciationPerHour), maintenancePerHour: number(row.maintenancePerHour), consumablesPerHour: number(row.consumablesPerHour) };
}

export function ProductionTask({t,onBack,language}:{t:T;onBack:()=>void;language:Language}) {
  const hi = language === "hi";
  const [saved] = useState(() => {
    const empty = { slabs: [] as Slab[], leftovers: [] as Leftover[], waste: [] as WasteEntry[], started: false, paused: false, completed: false, machine: "multi", blockCode: "BLK-2026-0012", operator: "", cuttingMachineCode: "MACH-002", polishingMachineCode: "MACH-003", cuttingHours: "0", polishingHours: "0" };
    try {
      const raw = JSON.parse(localStorage.getItem("stonexa-production-job-v1") ?? "null") as { slabs?: unknown; leftovers?: unknown; waste?: unknown; started?: unknown; paused?: unknown; completed?: unknown; machine?: unknown; blockCode?: unknown; operator?: unknown; cuttingMachineCode?: unknown; polishingMachineCode?: unknown; cuttingHours?: unknown; polishingHours?: unknown } | null;
      if (!raw || typeof raw !== "object") return empty;
      const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
      return {
        slabs: Array.isArray(raw.slabs) ? raw.slabs.flatMap((r): Slab[] => {
          if (!isObj(r) || typeof r.code !== "string") return [];
          if (typeof r.length === "string" && typeof r.width === "string" && typeof r.thickness === "string" && typeof r.grade === "string") return [{ code: r.code, length: r.length, width: r.width, thickness: r.thickness, grade: r.grade, polishing: typeof r.polishing === "string" ? r.polishing : "Pending", qc: typeof r.qc === "string" ? r.qc : "Pending", stock: typeof r.stock === "string" ? r.stock : "Available", block: typeof r.block === "string" ? r.block : "BLK-2026-0012", batch: typeof r.batch === "string" ? r.batch : "BAT-2026-0048", saleable: typeof r.saleable === "string" ? r.saleable : "", nominal: typeof r.nominal === "string" ? r.nominal : "", actual: typeof r.actual === "string" ? r.actual : "" }];
          if (typeof r.size === "string" && typeof r.quality === "string") { const nums = r.size.match(/\d+(?:\.\d+)?/g) ?? []; return [{ code: r.code, length: nums[0] ?? "", width: nums[1] ?? "", thickness: "18", grade: r.quality, polishing: "Pending", qc: r.quality === "Reject" ? "Rejected" : "Pending", stock: "Available", block: "BLK-2026-0012", batch: "BAT-2026-0048", saleable: "", nominal: "18", actual: "" }]; }
          return [];
        }) : [],
        leftovers: Array.isArray(raw.leftovers) ? raw.leftovers.flatMap((r, i) => isObj(r) && typeof r.size === "string" && typeof r.note === "string" ? [{ id: typeof r.id === "string" ? r.id : `REM-${String(i + 1).padStart(3, "0")}`, size: r.size, note: r.note, block: typeof r.block === "string" ? r.block : "BLK-2026-0012" }] : []) : [],
        waste: Array.isArray(raw.waste) ? raw.waste.filter((r): r is WasteEntry => isObj(r) && typeof r.qty === "string" && typeof r.reason === "string") : [],
        started: raw.started === true,
        paused: raw.paused === true,
        completed: raw.completed === true,
        machine: raw.machine === "single" ? "single" : "multi",
        blockCode: typeof raw.blockCode === "string" && /^BLK-/.test(raw.blockCode) ? raw.blockCode : "BLK-2026-0012",
        operator: typeof raw.operator === "string" && raw.operator ? raw.operator : "",
        cuttingMachineCode: typeof raw.cuttingMachineCode === "string" ? raw.cuttingMachineCode : "MACH-002",
        polishingMachineCode: typeof raw.polishingMachineCode === "string" ? raw.polishingMachineCode : "MACH-003",
        cuttingHours: typeof raw.cuttingHours === "string" ? raw.cuttingHours : "0",
        polishingHours: typeof raw.polishingHours === "string" ? raw.polishingHours : "0",
      };
    } catch { return empty; }
  });
  const [started,setStarted] = useState(saved.started);
  const [paused,setPaused] = useState(saved.paused);
  const [completed,setCompleted] = useState(saved.completed);
  const [machine,setMachine] = useState(saved.machine);
  const [cuttingMachineCode,setCuttingMachineCode] = useState(saved.cuttingMachineCode);
  const [polishingMachineCode,setPolishingMachineCode] = useState(saved.polishingMachineCode);
  const [cuttingHours,setCuttingHours] = useState(saved.cuttingHours);
  const [polishingHours,setPolishingHours] = useState(saved.polishingHours);
  const [blockCode,setBlockCode] = useState(saved.blockCode);
  const OPERATORS = masterConfig.employees.seed.map(r => String(r.name ?? "Operator"));
  const [operator,setOperator] = useState(saved.operator && OPERATORS.includes(saved.operator) ? saved.operator : (OPERATORS[0] ?? "Operator"));
  const cuttingMachines = productionMachineRows("Block Cutting");
  const polishingMachines = productionMachineRows("Polishing");
  const cuttingMachine = cuttingMachines.find(r => r.code === cuttingMachineCode) ?? cuttingMachines[0];
  const polishingMachine = polishingMachines.find(r => r.code === polishingMachineCode) ?? polishingMachines[0];
  const zeroProfile: MachineCostProfile = { powerUnitsPerHour: 0, electricityRatePerUnit: 0, depreciationPerHour: 0, maintenancePerHour: 0, consumablesPerHour: 0 };
  const machineSelectionValid = Boolean(cuttingMachine && polishingMachine);
  const machineHoursValid = [cuttingHours, polishingHours].every(value => value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0);
  const safeStageCost = (hours: string, profile: MachineCostProfile) => { try { return calculateMachineStageCost({ hours: Number(hours), profile }); } catch { return { hours: 0, machineCost: 0, electricityUnits: 0, electricityCost: 0, totalCost: 0 }; } };
  const cuttingMachineCost = safeStageCost(cuttingHours, cuttingMachine ? machineCostProfile(cuttingMachine) : zeroProfile);
  const polishingMachineCost = safeStageCost(polishingHours, polishingMachine ? machineCostProfile(polishingMachine) : zeroProfile);
  const machineAndElectricityCost = cuttingMachineCost.machineCost + polishingMachineCost.machineCost + cuttingMachineCost.electricityCost + polishingMachineCost.electricityCost;
  const [slabs,setSlabs] = useState<Slab[]>(saved.slabs);
  const [leftovers,setLeftovers] = useState<Leftover[]>(saved.leftovers);
  const [waste,setWaste] = useState<WasteEntry[]>(saved.waste);
  const [lenFt,setLenFt] = useState(""); const [lenIn,setLenIn] = useState("");
  const [widFt,setWidFt] = useState(""); const [widIn,setWidIn] = useState("");
  const [saleableArea,setSaleableArea] = useState("");
  const [slabThickness,setSlabThickness] = useState("18");
  const [thickUnit,setThickUnit]=useState<"mm"|"cm">("mm");
  const [actualThickness,setActualThickness] = useState("");
  const [slabGrade,setSlabGrade] = useState("Good");
  const [editingCode,setEditingCode] = useState<string | null>(null);
  const [leftSize,setLeftSize] = useState("");
  const [leftNote,setLeftNote] = useState("");
  const [wasteQty,setWasteQty] = useState("");
  const [wasteReason,setWasteReason] = useState("Trimming");
  const [message,setMessage] = useState("");
  const [blockOptions] = useState(() => {
    const rows = readStoredRowsOrSeed("stonexa-module-blockYard-v1", (moduleDemo.blockYard?.rows ?? []).map(r => [...r])).filter(r => /^BLK-/.test(r[0]) && (r[5] === "Available" || r[0] === saved.blockCode));
    const opts = rows.map(r => ({ code: r[0], granite: r[1] || "Black Galaxy" }));
    return opts.length ? opts : BLOCKS;
  });
  const [purchaseRows] = useState(() => readStoredRowsOrSeed("stonexa-module-purchase-v1", (moduleDemo.purchase?.rows ?? []).map(r => [...r])));
  useEffect(()=>{
    try { localStorage.setItem("stonexa-production-job-v1", JSON.stringify({ slabs, leftovers, waste, started, paused, completed, machine, blockCode, operator, cuttingMachineCode, polishingMachineCode, cuttingHours, polishingHours })); } catch { /* storage unavailable */ }
    // Finished slab inventory is written only after production approval.
    // Leftover flow: usable remnants return to Block Yard stock
    try {
      const ykey = "stonexa-module-blockYard-v1";
      let yrows = readStoredRowsOrSeed(ykey, (moduleDemo.blockYard?.rows ?? []).map(r => [...r]));
      const lids = new Set(leftovers.map(l => l.id));
      yrows = yrows.filter(r => !(r[0].startsWith("REM-") && !lids.has(r[0])));
      for (const l of leftovers) yrows = upsertRowById(yrows, [l.id, blockOptions.find(b => b.code === l.block)?.granite ?? "Black Galaxy", l.size, "—", "Yard B · Remnant", "Available"]);
      writeStoredRows(ykey, yrows);
    } catch { /* storage unavailable */ }
  },[slabs,leftovers,waste,started,paused,completed,machine,blockCode,operator,cuttingMachineCode,polishingMachineCode,cuttingHours,polishingHours,blockOptions]);
  const locked = !started || paused || completed;
  const blockPurchaseDrafts = (() => { try { return JSON.parse(localStorage.getItem("stonexa-block-purchase-drafts-v1") ?? "[]") as unknown; } catch { return []; } })();
  const blockCost = blockCostFromBlockPurchaseDrafts(blockPurchaseDrafts, blockCode) || blockCostFromPurchase(purchaseRows, blockCode) || FALLBACK_BLOCK_COSTS[blockCode] || 0;
  const blockGranite = blockOptions.find(b => b.code === blockCode)?.granite ?? BLOCKS[0].granite;
  const setBlockStatus = (code: string, status: string) => {
    const key = "stonexa-module-blockYard-v1";
    const rows = readStoredRowsOrSeed(key, (moduleDemo.blockYard?.rows ?? []).map(r => [...r]));
    if (rows.some(r => r[0] === code)) writeStoredRows(key, rows.map(r => r[0] === code ? [...r.slice(0, 5), status, ...r.slice(6)] : r));
  };
  const slabArea = (s: Slab) => { const ov = parseFloat(s.saleable ?? ""); return (Number.isFinite(ov) && ov > 0 ? ov : (parseFloat(s.length) || 0) * (parseFloat(s.width) || 0)).toFixed(2); };
  const totalArea = slabs.reduce((sum,s) => sum + (parseFloat(slabArea(s)) || 0), 0);
  const totalWasteKg = waste.reduce((sum,w) => sum + (parseFloat(w.qty) || 0), 0);
  const polishedArea = slabs.filter(s => s.polishing === "Done").reduce((sum,s) => sum + (parseFloat(slabArea(s)) || 0), 0);
  const baseJobCost = computeJobCost({ blockCost, machine, totalArea, polishedArea, polishingAuto: false, wasteKg: totalWasteKg });
  const jobCost = { ...baseJobCost, cutting: cuttingMachineCost.machineCost, polishing: polishingMachineCost.machineCost, electricity: cuttingMachineCost.electricityCost + polishingMachineCost.electricityCost, consumable: 0, total: blockCost + machineAndElectricityCost + baseJobCost.labour + baseJobCost.wastage, perSqFt: totalArea > 0 ? (blockCost + machineAndElectricityCost + baseJobCost.labour + baseJobCost.wastage) / totalArea : 0 };
  const profile = machineProfile(machine);
  const THICKNESS_OPTIONS = (() => { const supported: string[] = profile.thicknesses.match(/\d+/g) ?? []; const active = masterConfig.thicknesses.seed.filter(r => r.status === "Active").map(r => String(r.nominal)); const both = active.filter(n => supported.includes(n)); return both.length ? both : (supported.length ? supported : ["18"]); })();
  const outOfTol = actualThickness.trim() !== "" && thicknessWarning(parseFloat(slabThickness), parseFloat(actualThickness), thicknessTolerance(slabThickness));
  const nextSlabCode = () => nextSlabCodeFrom(slabs.map(s => s.code));
  const resetSlabForm = () => { setLenFt(""); setLenIn(""); setWidFt(""); setWidIn(""); setSaleableArea(""); setActualThickness(""); setEditingCode(null); };
  const startEditSlab = (s: Slab) => { const [lf, li] = splitFtIn(parseFloat(s.length) || 0); const [wf, wi] = splitFtIn(parseFloat(s.width) || 0); setLenFt(String(lf)); setLenIn(String(li)); setWidFt(String(wf)); setWidIn(String(wi)); setSaleableArea(s.saleable ?? ""); setSlabThickness(s.nominal || s.thickness); setActualThickness(s.actual ?? ""); setSlabGrade(s.grade); setEditingCode(s.code); };
  const addSlab = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    if (!machineSelectionValid) { setMessage(hi ? "कटिंग और पॉलिशिंग के लिए सक्रिय मशीन मास्टर रिकॉर्ड चुनें।" : "Configure an active Cutting and Polishing machine in Machine Master before recording production."); return; }
    if (!machineHoursValid) { setMessage(hi ? "मशीन घंटे शून्य या उससे अधिक सही संख्या में दर्ज करें।" : "Enter valid non-negative machine running hours."); return; }
    const length = ftInToFt(Number(lenFt), Number(lenIn || 0));
    const width = ftInToFt(Number(widFt), Number(widIn || 0));
    const nominal = Number(slabThickness);
    const actual = actualThickness.trim() ? Number(actualThickness) : nominal;
    const override = saleableArea.trim() ? Number(saleableArea) : 0;
    if (!isPositiveNumber(length) || !isPositiveNumber(width)) {
      setMessage(hi ? "लंबाई और चौड़ाई शून्य से अधिक होनी चाहिए।" : "Length and width must be greater than zero."); return;
    }
    const lengthInches = Number(lenIn || 0);
    const widthInches = Number(widIn || 0);
    if (!isNonNegativeNumber(lengthInches) || !isNonNegativeNumber(widthInches) ||
        !isNumberBelow(lengthInches, 12) || !isNumberBelow(widthInches, 12)) {
      setMessage(hi ? "इंच का मान 0 से 12 के बीच होना चाहिए।" : "Inches must be between 0 and 12."); return;
    }
    if (!isPositiveNumber(nominal) || !isPositiveNumber(actual)) {
      setMessage(hi ? "मोटाई का मान सही दर्ज करें।" : "Enter a valid positive thickness."); return;
    }
    if (saleableArea.trim() && !isPositiveNumber(override)) {
      setMessage(hi ? "बिक्री योग्य क्षेत्र शून्य से अधिक होना चाहिए।" : "Saleable area must be greater than zero."); return;
    }
    const fields = { length: String(length), width: String(width), saleable: saleableArea.trim(), thickness: String(actual), nominal: String(nominal), actual: actualThickness.trim(), grade: slabGrade };
    if (editingCode) {
      setSlabs(old => old.map(x => x.code === editingCode ? { ...x, ...fields, qc: slabGrade === "Reject" ? "Rejected" : x.qc } : x));
      logActivity(editingCode, "slab updated");
    } else {
      const code = nextSlabCode();
      setSlabs(old => [...old, { code, ...fields, polishing: "Pending", qc: slabGrade === "Reject" ? "Rejected" : "Pending", stock: "Available", block: blockCode, batch: "BAT-2026-0048" }]);
      logActivity(code, "slab created");
    }
    setMessage(hi ? "स्लैब रिकॉर्ड सेव हो गया।" : "Slab record saved.");
    resetSlabForm();
  };
  const nextRemId = () => {
    const maxOf = (ids: string[]) => ids.reduce((m, id) => { const n = parseInt(id.replace(/^REM-/, ""), 10); return Number.isNaN(n) ? m : Math.max(m, n); }, 0);
    const yardRows = readStoredRowsOrSeed("stonexa-module-blockYard-v1", (moduleDemo.blockYard?.rows ?? []).map(r => [...r]));
    const n = Math.max(maxOf(leftovers.map(l => l.id)), maxOf(yardRows.map(r => r[0]))) + 1;
    return `REM-${String(n).padStart(3, "0")}`;
  };
  const addLeftover = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const size = leftSize.trim();
    if (isBlank(size)) {
      setMessage(hi ? "बचे हुए हिस्से का माप दर्ज करें।" : "Enter the leftover dimensions.");
      return;
    }
    const id = nextRemId();
    setLeftovers(old => [...old, { id, size, note: leftNote.trim(), block: blockCode }]);
    logActivity(id, "leftover returned to stock");
    setLeftSize("");
    setLeftNote("");
    setMessage(hi ? "बचा हिस्सा स्टॉक में दर्ज हुआ।" : "Leftover recorded in stock.");
  };
  const addWaste = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const qty = Number(wasteQty);
    if (!isPositiveNumber(qty)) { setMessage(hi ? "वेस्ट की मात्रा शून्य से अधिक होनी चाहिए।" : "Waste quantity must be greater than zero."); return; }
    setWaste(old => [...old, { qty: String(qty), reason: wasteReason }]);
    setWasteQty("");
  };
  const steps: { label: string; state: string }[] = [
    { label: hi ? "ब्लॉक" : "Block", state: "done" },
    { label: hi ? "कटिंग" : "Cutting", state: completed ? "done" : started ? "current" : "" },
    { label: hi ? "स्लैब" : "Slabs", state: slabs.length ? "done" : started ? "current" : "" },
    { label: hi ? "बचा हिस्सा" : "Leftover", state: leftovers.length ? "done" : "" },
    { label: hi ? "वेस्ट" : "Waste", state: waste.length ? "done" : "" },
  ];
  const delBtn = (label: string, onClick: () => void) => <button type="button" className="wf-del" onClick={onClick} aria-label={`${hi ? "हटाएं" : "Delete"}: ${label}`}><Trash2 size={14}/></button>;
  return <div className="task-detail-page">
    <button className="back-link" onClick={onBack}>← {t.back}</button>
    <PageHeading icon={<Factory size={14}/>} eyebrow="PRODUCTION / CUTTING" title={t.taskTitle} subtitle={t.taskSub}><span className={`status-pill ${completed || (started && !paused) ? "running" : "pending"}`}>{completed ? t.completed : paused ? (hi ? "रुका हुआ" : "Paused") : started ? t.running : t.pendingStatus}</span></PageHeading>
    <section className="panel detail-panel"><div className="panel-heading"><div><h2>{t.jobDetails}</h2><p>Production Order: PO-CUT-2026-0048 · Job ID: JOB-2026-0048</p></div><span className="status-pill pending">{t.due}</span></div>
      <div className="detail-grid"><div><small>{t.assignedBlock}</small><select aria-label={t.assignedBlock} value={blockCode} disabled={started || completed} onChange={e=>setBlockCode(e.target.value)}>{blockOptions.map(b=><option key={b.code} value={b.code}>{b.code}</option>)}</select></div><div><small>{t.graniteType}</small><b>{blockGranite}</b></div><div><small>{t.machineType}</small><select aria-label={t.machineType} value={machine} disabled={started || completed} onChange={e=>setMachine(e.target.value)}><option value="single">{t.single}</option><option value="multi">{t.multi}</option></select></div><div><small>{hi ? "ऑपरेटर" : "Operator"}</small><select aria-label={hi ? "ऑपरेटर" : "Operator"} value={operator} disabled={started || completed} onChange={e=>setOperator(e.target.value)}>{OPERATORS.map(o=><option key={o} value={o}>{o}</option>)}</select></div><div><small>{hi ? "बैच" : "Batch"}</small><b>BAT-2026-0048</b></div><div><small>{t.planned}</small><b>{t.slabsCount}</b></div></div>
      <div className="machine-config"><b>{profile.code} · {profile.name}</b><span>{hi ? "ब्लेड" : "Blades"}: {profile.blades}</span><span>{hi ? "उत्पादन विधि" : "Method"}: {profile.method === "multiple" ? (hi ? "एक साथ कई स्लैब" : "Multiple slabs") : (hi ? "क्रमशः स्लैब" : "Sequential slabs")}</span><span>{hi ? "मोटाई" : "Thickness"}: {profile.thicknesses}</span><span>{hi ? "अधिकतम ब्लॉक" : "Max block"}: {profile.maxBlock}</span><span>{hi ? "लागत/घंटा" : "Cost/hour"}: {profile.costPerHour}</span>{profile.blades > 1 && <span>{hi ? "ब्लेड अंतर" : "Spacing"}: {profile.spacing}</span>}</div>
      <div className="wf-section"><h3>{hi ? "मशीन रनिंग घंटे और लागत" : "Machine running hours & cost"}</h3>
        <div className="wf-form">
          <label>{hi ? "कटिंग मशीन" : "Cutting machine"}<select value={cuttingMachine?.code ?? ""} disabled={locked || !cuttingMachines.length} onChange={e=>setCuttingMachineCode(e.target.value)}>{cuttingMachines.map(r=><option key={r.code} value={r.code}>{r.code} · {r.name}</option>)}</select></label>
          <label>{hi ? "कटिंग घंटे" : "Cutting hours"}<input type="number" min="0" step="0.01" value={cuttingHours} disabled={locked} onChange={e=>setCuttingHours(e.target.value)} /></label>
          <label>{hi ? "पॉलिशिंग मशीन" : "Polishing machine"}<select value={polishingMachine?.code ?? ""} disabled={locked || !polishingMachines.length} onChange={e=>setPolishingMachineCode(e.target.value)}>{polishingMachines.map(r=><option key={r.code} value={r.code}>{r.code} · {r.name}</option>)}</select></label>
          <label>{hi ? "पॉलिशिंग घंटे" : "Polishing hours"}<input type="number" min="0" step="0.01" value={polishingHours} disabled={locked} onChange={e=>setPolishingHours(e.target.value)} /></label>
        </div>
        {!machineSelectionValid && <div className="wf-warning" role="alert">{hi ? "उत्पादन शुरू करने से पहले Machine Master में Cutting और Polishing की कम-से-कम एक Active मशीन दर्ज करें।" : "Add at least one Active Cutting machine and one Active Polishing machine in Machine Master before starting production."}</div>}
        {!machineHoursValid && <div className="wf-warning" role="alert">{hi ? "कटिंग और पॉलिशिंग के घंटे शून्य या उससे अधिक सही संख्या में भरें।" : "Enter finite non-negative running hours for both stages."}</div>}
        <div className="wf-summary">
          <div><small>{hi ? "कटिंग मशीन लागत" : "Cutting machine-only"}</small><b>₹{cuttingMachineCost.machineCost.toLocaleString("en-IN")}</b></div>
          <div><small>{hi ? "कटिंग बिजली" : "Cutting electricity"}</small><b>₹{cuttingMachineCost.electricityCost.toLocaleString("en-IN")} · {cuttingMachineCost.electricityUnits} units</b></div>
          <div><small>{hi ? "पॉलिशिंग मशीन लागत" : "Polishing machine-only"}</small><b>₹{polishingMachineCost.machineCost.toLocaleString("en-IN")}</b></div>
          <div><small>{hi ? "पॉलिशिंग बिजली" : "Polishing electricity"}</small><b>₹{polishingMachineCost.electricityCost.toLocaleString("en-IN")} · {polishingMachineCost.electricityUnits} units</b></div>
          <div><small>{hi ? "कुल मशीन + बिजली" : "Total machine + electricity"}</small><b>₹{machineAndElectricityCost.toLocaleString("en-IN")}</b></div>
        </div>
        <p className="demo-disclaimer">{hi ? "मशीन दरें Machine Master से आती हैं। Labour अलग रहता है; बिजली को दोबारा expense voucher में जोड़ने से बचें।" : "Rates are read from Machine Master. Labour remains separate; do not add electricity again through an expense voucher."}</p>
      </div>
      <div className="wf-steps" aria-label={hi ? "प्रोडक्शन चरण" : "Production steps"}>{steps.map((s,i)=><span key={s.label} className={`wf-step ${s.state}`}>{s.state === "done" && <Check size={12}/>}{i + 1}. {s.label}</span>)}</div>
      <div className="instruction-box"><div className="instruction-icon"><ClipboardCheck size={19}/></div><div><b>{t.instructions}</b><p>{t.instructionText}</p></div></div>
      <div className="wf-section"><h3>{t.producedSlabs} ({slabs.length} / 10)</h3>
        <div className="slab-progress"><i style={{width:`${Math.min(100, slabs.length * 10)}%`}}/></div>
        <form className="wf-form" onSubmit={addSlab}><label>{hi ? "लंबाई (ft)" : "Length (ft)"}<input type="number" inputMode="decimal" min="0" step="any" aria-label={hi ? "लंबाई फीट" : "Length in feet"} value={lenFt} disabled={locked} placeholder="10" onChange={e=>setLenFt(e.target.value)} required/></label><label>{hi ? "लंबाई (in)" : "Length (in)"}<input type="number" inputMode="decimal" min="0" max="11.9" step="any" aria-label={hi ? "लंबाई इंच" : "Length in inches"} value={lenIn} disabled={locked} placeholder="2" onChange={e=>setLenIn(e.target.value)}/></label><label>{hi ? "चौड़ाई (ft)" : "Width (ft)"}<input type="number" inputMode="decimal" min="0" step="any" aria-label={hi ? "चौड़ाई फीट" : "Width in feet"} value={widFt} disabled={locked} placeholder="5" onChange={e=>setWidFt(e.target.value)} required/></label><label>{hi ? "चौड़ाई (in)" : "Width (in)"}<input type="number" inputMode="decimal" min="0" max="11.9" step="any" aria-label={hi ? "चौड़ाई इंच" : "Width in inches"} value={widIn} disabled={locked} placeholder="0" onChange={e=>setWidIn(e.target.value)}/></label><label>{hi ? "मोटाई इकाई" : "Thickness unit"}<select value={thickUnit} disabled={locked} onChange={e=>setThickUnit(e.target.value as "mm"|"cm")}><option value="mm">mm</option><option value="cm">cm</option></select></label><label>{hi ? "मोटाई (mm)" : "Thickness (mm)"}<select value={slabThickness} disabled={locked} onChange={e=>setSlabThickness(e.target.value)}>{THICKNESS_OPTIONS.map(th=><option key={th} value={th}>{formatThickness(parseFloat(th), thickUnit)}</option>)}</select></label><label>{hi ? "वास्तविक मोटाई (mm)" : "Actual thickness (mm)"}<input type="number" min="0" step="any" value={actualThickness} disabled={locked} placeholder={hi ? "वैकल्पिक" : "Optional"} onChange={e=>setActualThickness(e.target.value)}/></label><label>{hi ? "वास्तविक क्षेत्र (sq.ft)" : "Saleable area (sq.ft)"}<input type="number" min="0" step="any" value={saleableArea} disabled={locked} placeholder={hi ? "वैकल्पिक" : "Optional"} onChange={e=>setSaleableArea(e.target.value)}/></label><label>{hi ? "ग्रेड" : "Grade"}<select value={slabGrade} disabled={locked} onChange={e=>setSlabGrade(e.target.value)}><option value="Good">{hi ? "अच्छी" : "Good"}</option><option value="Standard">{hi ? "ठीक" : "Standard"}</option><option value="Reject">{hi ? "खराब" : "Reject"}</option></select></label><button type="submit" className="secondary-btn" disabled={locked}><Plus size={14}/>{editingCode ? (hi ? "अपडेट करें" : "Update slab") : (hi ? "स्लैब जोड़ें" : "Add slab")}</button>{editingCode && <button type="button" className="secondary-btn" disabled={locked} onClick={()=>resetSlabForm()}>{hi ? "रद्द करें" : "Cancel"}</button>}</form>
        {outOfTol && <div className="wf-warning" role="alert">⚠ {hi ? "वास्तविक मोटाई निर्धारित सहनशीलता (±" + thicknessTolerance(slabThickness) + " mm, नाममात्र " + slabThickness + " mm) से बाहर है — QC में चेतावनी आएगी।" : "Actual thickness is outside tolerance (±" + thicknessTolerance(slabThickness) + " mm for nominal " + slabThickness + " mm) — QC warning will be raised."}</div>}
        {slabs.length > 0 && <div className="wf-list">{slabs.map((s,i)=><div className="wf-row" key={s.code}><b>{s.code}</b><span>{s.length} × {s.width} ft · {formatThickness(parseFloat(s.thickness) || 0, thickUnit)} · {slabArea(s)} sq.ft · {slabMeasurements(parseFloat(s.length) || 0, parseFloat(s.width) || 0, parseFloat(s.thickness) || 0).volumeCft.toFixed(2)} cft · {Math.round(slabMeasurements(parseFloat(s.length) || 0, parseFloat(s.width) || 0, parseFloat(s.thickness) || 0).weightKg)} kg</span><span className={`status-pill ${s.grade === "Good" ? "running" : s.grade === "Reject" ? "qc" : "pending"}`}>{s.grade}</span>{s.actual && s.nominal && thicknessWarning(parseFloat(s.nominal), parseFloat(s.actual), thicknessTolerance(s.nominal)) && <span className="wf-warn-chip">⚠ {hi ? "मोटाई चेतावनी" : "Thickness warning"}</span>}<span>{s.polishing} · QC: {s.qc} · {s.stock} · {s.block} · {hi ? "लागत" : "Cost"} ₹{slabCostInr(parseFloat(slabArea(s)) || 0).toLocaleString("en-IN")}</span>{s.polishing !== "Done" && <button type="button" className="wf-mini" onClick={()=>{setSlabs(old=>old.map((x,k)=>k===i?{...x,polishing:"Done"}:x)); logActivity(s.code, "polishing completed");}} disabled={locked}>{hi ? "पॉलिश हुआ" : "Mark polished"}</button>}{s.qc === "Pending" && <button type="button" className="wf-mini" onClick={()=>{setSlabs(old=>old.map((x,k)=>k===i?{...x,qc:s.grade==="Reject"?"Rejected":"Approved"}:x)); logActivity(s.code, "QC approved");}} disabled={locked}>{hi ? "QC अप्रूव" : "Approve QC"}</button>}<button type="button" className="wf-mini" disabled={locked} onClick={()=>startEditSlab(s)} aria-label={(hi ? "संपादित करें" : "Edit") + ": " + s.code}><Pencil size={13}/></button>{delBtn(s.code, ()=>{setSlabs(old=>old.filter((_,k)=>k!==i)); if (editingCode === s.code) resetSlabForm(); })}</div>)}</div>}
        {started && slabs.length === 0 && <small className="wf-hint">{t.completeHint}</small>}
      </div>
      <div className="wf-section"><h3>{hi ? "बचा हिस्सा (Leftover)" : "Leftover"} ({leftovers.length})</h3>
        <form className="wf-form" onSubmit={addLeftover}><label>{hi ? "माप (फीट)" : "Size (ft)"}<input value={leftSize} disabled={locked} placeholder="4 × 2" onChange={e=>setLeftSize(e.target.value)} required/></label><label>{hi ? "नोट" : "Note"}<input value={leftNote} disabled={locked} placeholder={hi ? "उपयोगी टुकड़ा" : "Usable piece"} onChange={e=>setLeftNote(e.target.value)}/></label><button type="submit" className="secondary-btn" disabled={locked}><Plus size={14}/>{hi ? "जोड़ें" : "Add"}</button></form>
        {leftovers.length > 0 && <div className="wf-list">{leftovers.map((l,i)=><div className="wf-row" key={l.id}><b>{l.id}</b><span>{l.size}</span><span>{l.note || "—"}</span>{delBtn(l.size, ()=>setLeftovers(old=>old.filter((_,k)=>k!==i)))}</div>)}</div>}
      </div>
      <div className="wf-section"><h3>{hi ? "वेस्ट (Waste)" : "Waste"} ({waste.length})</h3>
        <form className="wf-form" onSubmit={addWaste}><label>{hi ? "मात्रा (kg)" : "Qty (kg)"}<input type="number" min="0.01" step="any" value={wasteQty} disabled={locked} placeholder="25" onChange={e=>setWasteQty(e.target.value)} required/></label><label>{hi ? "कारण" : "Reason"}<select value={wasteReason} disabled={locked} onChange={e=>setWasteReason(e.target.value)}><option value="Trimming">{hi ? "कटाई अपशिष्ट" : "Trimming"}</option><option value="Damage">{hi ? "क्षति" : "Damage"}</option><option value="Off-size">{hi ? "छोटा टुकड़ा" : "Off-size"}</option></select></label><button type="submit" className="secondary-btn" disabled={locked}><Plus size={14}/>{hi ? "जोड़ें" : "Add"}</button></form>
        {waste.length > 0 && <div className="wf-list">{waste.map((w,i)=><div className="wf-row" key={i}><b>{w.qty} kg</b><span>{w.reason}</span>{delBtn(w.qty, ()=>setWaste(old=>old.filter((_,k)=>k!==i)))}</div>)}</div>}
      </div>
      <div className="wf-summary"><div><small>{t.producedSlabs}</small><b>{slabs.length}</b></div><div><small>{hi ? "कुल क्षेत्र (sq.ft)" : "Total area (sq.ft)"}</small><b>{totalArea.toFixed(2)}</b></div><div><small>{hi ? "बचा हिस्सा" : "Leftover entries"}</small><b>{leftovers.length}</b></div><div><small>{hi ? "वेस्ट (kg)" : "Waste (kg)"}</small><b>{totalWasteKg}</b></div><div><small>{hi ? "ब्लॉक लागत" : "Block cost"}</small><b>₹{blockCost.toLocaleString("en-IN")}</b></div><div><small>{hi ? "प्रति स्लैब लागत (औसत)" : "Cost per slab (avg)"}</small><b>₹{(slabs.length ? Math.round(jobCost.total / slabs.length) : 0).toLocaleString("en-IN")}</b></div><div><small>{hi ? "लागत प्रति वर्ग फुट" : "Cost per sq.ft"}</small><b>₹{Math.round(jobCost.perSqFt).toLocaleString("en-IN")}</b></div></div>
      {message && <div className="success-message" role="status"><Check size={16}/>{message}</div>}
      <div className="task-actions"><button className="primary-btn large" onClick={()=>{setStarted(true); setBlockStatus(blockCode, "Reserved"); logActivity(blockCode, "cutting started"); setMessage(t.started);}} disabled={started || completed || !machineSelectionValid}><Play size={17}/>{completed ? t.completed : started ? t.running : t.start}</button>{started && !completed && (paused ? <button className="secondary-btn large" onClick={()=>{setPaused(false); logActivity(blockCode, "cutting resumed"); setMessage(hi ? "कटिंग फिर शुरू हुई।" : "Cutting resumed.");}}>{hi ? "फिर शुरू करें" : "Resume"}</button> : <button className="secondary-btn large" onClick={()=>{setPaused(true); logActivity(blockCode, "cutting paused"); setMessage(hi ? "कटिंग रोकी गई।" : "Cutting paused.");}}>{hi ? "रोकें" : "Pause"}</button>)}<button className="secondary-btn large" onClick={()=>{if (!machineSelectionValid) { setMessage(hi ? "सक्रिय कटिंग और पॉलिशिंग मशीन चुनें।" : "Select active Cutting and Polishing machines."); return; } if (!machineHoursValid) { setMessage(hi ? "मशीन घंटे सही दर्ज करें।" : "Enter valid machine running hours."); return; } if (!createApproval("Production completion", blockCode, `${slabs.length} slabs · ${totalArea.toFixed(2)} sq.ft`, { blockCost, processingCost: machineAndElectricityCost + baseJobCost.labour + baseJobCost.wastage, totalCost: jobCost.total, slabCount: slabs.length, totalArea, machineCost: cuttingMachineCost.machineCost + polishingMachineCost.machineCost, electricityCost: cuttingMachineCost.electricityCost + polishingMachineCost.electricityCost, labourCost: baseJobCost.labour, wastageCost: baseJobCost.wastage })) { setMessage(hi ? "अनुमोदन सेव नहीं हुआ। ब्राउज़र स्टोरेज जाँचकर दोबारा प्रयास करें।" : "Approval could not be saved. Check browser storage and try again."); return; } setCompleted(true); setBlockStatus(blockCode, "Completed"); logActivity(blockCode, "cutting completed"); setMessage(t.taskCompleted);}} disabled={!started || paused || completed || slabs.length===0 || !machineSelectionValid}>{t.markComplete}</button><button className="secondary-btn large" onClick={()=>setMessage(started ? t.progressSaved : t.startFirst)}>{t.save}</button></div>
      <p className="demo-disclaimer">{t.demoDisclaimer}</p>
    </section>
  </div>;
}
