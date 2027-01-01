import { useEffect, useState } from "react";
import { Activity, Blocks, Check, ClipboardCheck, Factory, Play, Plus, ScanLine, Pencil, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import type { Language, Page, Role } from "../types";
import type { T } from "../copy";
import { blockCostFromBlockPurchaseDrafts, blockCostFromPurchase, computeJobCost, FALLBACK_BLOCK_COSTS, ftInToFt, splitFtIn, logActivity, machineProfile, nextSlabCodeFrom, thicknessTolerance, thicknessWarning, slabMeasurements, slabCostInr, formatThickness, masterConfig, moduleDemo, readStoredRowsOrSeed, writeStoredRows, graniteDensityFromRecords } from "../data";
import type { ProductionApprovalSnapshot } from "../data";
import { createProductionApproval } from "../productionApprovals";
import Modal from "./Modal";
import { PageHeading } from "./ui";
import { isBlank, isPositiveNumber, isNonNegativeNumber, isNumberBelow, flagInvalid, fieldByLabel } from "../validation";
import { calculateProductionMachineCosts, type MachineCostConfig } from "../machineCosting";

export function WorkerHome({t,onOpenTask,onOpenModule,language,role}:{t:T;onOpenTask:()=>void;onOpenModule:(p:Page)=>void;language:Language;role:Role}) {
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState<null | "scan" | "report">(null);
  const [scanCode, setScanCode] = useState("");
  const [scanResult, setScanResult] = useState("");
  const [scanDetail,setScanDetail]=useState<[string,string][]>([]);
  const [reportText, setReportText] = useState("");
  const isHindi = language === "hi";
  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setModal(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal]);
  const knownCodes: [string, string][] = [["BLK-2026-0012", t.cutting], ["BAT-2026-0138", t.polishing], ["QC-2026-0092", t.quality], ["SLB-0421", t.slabInventory]];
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
    if (isBlank(reportText)) { flagInvalid(fieldByLabel(document.querySelector(".app-modal") ?? document, "Issue", "समस्या")); setNotice(isHindi ? "रिपोर्ट में समस्या लिखना जरूरी है।" : "Please describe the issue before saving the report."); return; }
    try {
      const raw = JSON.parse(localStorage.getItem("stonexa-reports-v1") ?? "[]") as unknown;
      const list: { text: string; at: string }[] = Array.isArray(raw) ? raw.filter(r => typeof r === "object" && r !== null && "text" in r && "at" in r) as { text: string; at: string }[] : [];
      list.push({ text: reportText.trim(), at: new Date().toISOString() });
      localStorage.setItem("stonexa-reports-v1", JSON.stringify(list));
    } catch { /* storage unavailable */ }
    setModal(null);
    setReportText("");
    setNotice(isHindi ? "रिपोर्ट इस ब्राउज़र में सेव हो गई।" : "Report saved in this browser.");
  };
  const closeModal = () => { setModal(null); setScanResult(""); setScanDetail([]); };
  return <div className="worker-page">
    <PageHeading icon={<Activity size={14}/>} eyebrow={isHindi ? "वर्कर वर्कस्पेस" : "WORKER WORKSPACE"} title={t.workerTitle} subtitle={<>{t.assigned} · Shift A · 08:00–17:00</>}><span className="online-pill"><i/> {t.online}</span></PageHeading>
    <div className="worker-stats"><div><span>{t.tasks}</span><b>03</b></div><div><span>{t.done}</span><b className="green-text">01</b></div><div><span>{t.todayProduction}</span><b>286 <small>{t.area}</small></b></div></div>
    <div className="quick-actions"><button onClick={onOpenTask}><span className="quick-icon blue"><Play size={20}/></span><b>{t.start}</b></button><button onClick={() => setModal("scan")}><span className="quick-icon green"><ScanLine size={20}/></span><b>{t.scan}</b></button><button onClick={() => setModal("report")}><span className="quick-icon amber"><ClipboardCheck size={20}/></span><b>{t.report}</b></button></div>
    {notice && <div className="master-notice mt-14" role="status"><Check size={15}/>{notice}</div>}
    <section className="panel task-panel"><div className="panel-heading"><div><h2>{t.myTasks}</h2><p>{t.assignedActivities}</p></div><span className="count-badge">3</span></div>
      <div className="task-card"><div className="task-card-icon blue"><Blocks size={20}/></div><div className="task-card-content"><div className="task-card-title"><b>{t.cutting}</b><span className="status-pill pending">{t.due}</span></div><p>BLK-2026-0012 · Multi Blade Cutter 01</p><small>{isHindi ? "ब्लैक गैलेक्सी · 8–10 स्लैब की योजना" : "Black Galaxy · 8–10 slabs planned"}</small></div><button className="round-arrow" onClick={onOpenTask} aria-label={t.open}>›</button></div>
      <div className="task-card"><div className="task-card-icon violet"><Sparkles size={20}/></div><div className="task-card-content"><div className="task-card-title"><b>{t.polishing}</b><span className="status-pill running">{t.running}</span></div><p>BAT-2026-0138 · Auto Polishing</p><small>{isHindi ? "12 स्लैब पूरा होने की प्रतीक्षा में" : "12 slabs waiting for completion"}</small></div><button className="round-arrow" onClick={() => onOpenModule("polishing")} aria-label={t.open}>›</button></div>
      <div className="task-card"><div className="task-card-icon green"><ShieldCheck size={20}/></div><div className="task-card-content"><div className="task-card-title"><b>{t.quality}</b><span className="status-pill pending">{t.due}</span></div><p>QC-2026-0092 · {isHindi ? "अंतिम निरीक्षण" : "Final inspection"}</p><small>{isHindi ? "6 स्लैब निरीक्षण की प्रतीक्षा में" : "6 slabs awaiting inspection"}</small></div><button className="round-arrow" onClick={() => role === "worker" ? setNotice(t.qualityRestricted) : onOpenModule("quality")} aria-label={t.open}>›</button></div>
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
type Leftover = { id: string; size: string; note: string; block: string; thickness: string };
type WasteEntry = { qty: string; reason: string };
type ProductionCostInputs = { cutting: string; labour: string; polishing: string; consumable: string; electricity: string; other: string; wastage: string };
const EMPTY_PRODUCTION_COSTS: ProductionCostInputs = { cutting: "", labour: "", polishing: "", consumable: "", electricity: "", other: "", wastage: "" };

export function ProductionTask({t,onBack,language}:{t:T;onBack:()=>void;language:Language}) {
  const hi = language === "hi";
  const [saved] = useState(() => {
    const empty = { slabs: [] as Slab[], leftovers: [] as Leftover[], waste: [] as WasteEntry[], started: false, paused: false, completed: false, machine: "multi", blockCode: "BLK-2026-0012", operator: "", cuttingHours: "", polishingHours: "", productionCosts: EMPTY_PRODUCTION_COSTS };
    try {
      const raw = JSON.parse(localStorage.getItem("stonexa-production-job-v1") ?? "null") as { slabs?: unknown; leftovers?: unknown; waste?: unknown; started?: unknown; paused?: unknown; completed?: unknown; machine?: unknown; blockCode?: unknown; operator?: unknown; productionCosts?: unknown; cuttingHours?: unknown; polishingHours?: unknown } | null;
      if (!raw || typeof raw !== "object") return empty;
      const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
      return {
        slabs: Array.isArray(raw.slabs) ? raw.slabs.flatMap((r): Slab[] => {
          if (!isObj(r) || typeof r.code !== "string") return [];
          if (typeof r.length === "string" && typeof r.width === "string" && typeof r.thickness === "string" && typeof r.grade === "string") return [{ code: r.code, length: r.length, width: r.width, thickness: r.thickness, grade: r.grade, polishing: typeof r.polishing === "string" ? r.polishing : "Pending", qc: typeof r.qc === "string" ? r.qc : "Pending", stock: typeof r.stock === "string" ? (r.qc === "Pending" && r.stock === "Available" ? "QC Pending" : r.stock) : (r.qc === "Approved" ? "Available" : r.qc === "Rejected" ? "Rejected" : "QC Pending"), block: typeof r.block === "string" ? r.block : "BLK-2026-0012", batch: typeof r.batch === "string" ? r.batch : "BAT-2026-0048", saleable: typeof r.saleable === "string" ? r.saleable : "", nominal: typeof r.nominal === "string" ? r.nominal : "", actual: typeof r.actual === "string" ? r.actual : "" }];
          if (typeof r.size === "string" && typeof r.quality === "string") { const nums = r.size.match(/\d+(?:\.\d+)?/g) ?? []; return [{ code: r.code, length: nums[0] ?? "", width: nums[1] ?? "", thickness: "18", grade: r.quality, polishing: "Pending", qc: r.quality === "Reject" ? "Rejected" : "Pending", stock: "Available", block: "BLK-2026-0012", batch: "BAT-2026-0048", saleable: "", nominal: "18", actual: "" }]; }
          return [];
        }) : [],
        leftovers: Array.isArray(raw.leftovers) ? raw.leftovers.flatMap((r, i) => isObj(r) && typeof r.size === "string" && typeof r.note === "string" ? [{ id: typeof r.id === "string" ? r.id : `REM-${String(i + 1).padStart(3, "0")}`, size: r.size, note: r.note, block: typeof r.block === "string" ? r.block : "BLK-2026-0012", thickness: typeof r.thickness === "string" ? r.thickness : "" }] : []) : [],
        waste: Array.isArray(raw.waste) ? raw.waste.filter((r): r is WasteEntry => isObj(r) && typeof r.qty === "string" && typeof r.reason === "string") : [],
        started: raw.started === true,
        paused: raw.paused === true,
        completed: raw.completed === true,
        machine: raw.machine === "single" ? "single" : "multi",
        blockCode: typeof raw.blockCode === "string" && /^BLK-/.test(raw.blockCode) ? raw.blockCode : "BLK-2026-0012",
        operator: typeof raw.operator === "string" && raw.operator ? raw.operator : "",
        productionCosts: raw.productionCosts && typeof raw.productionCosts === "object" ? Object.fromEntries(Object.keys(EMPTY_PRODUCTION_COSTS).map(key => [key, typeof (raw.productionCosts as Record<string, unknown>)[key] === "string" ? (raw.productionCosts as Record<string, string>)[key] : ""])) as ProductionCostInputs : EMPTY_PRODUCTION_COSTS,
        cuttingHours: typeof raw.cuttingHours === "string" ? raw.cuttingHours : "",
        polishingHours: typeof raw.polishingHours === "string" ? raw.polishingHours : "",
      };
    } catch { return empty; }
  });
  const [started,setStarted] = useState(saved.started);
  const [paused,setPaused] = useState(saved.paused);
  const [completed,setCompleted] = useState(saved.completed);
  const [machine,setMachine] = useState(saved.machine);
  const [blockCode,setBlockCode] = useState(saved.blockCode);
  const OPERATORS = masterConfig.employees.seed.map(r => String(r.name ?? "Operator"));
  const [operator,setOperator] = useState(saved.operator && OPERATORS.includes(saved.operator) ? saved.operator : (OPERATORS[0] ?? "Operator"));
  const [slabs,setSlabs] = useState<Slab[]>(saved.slabs);
  const [leftovers,setLeftovers] = useState<Leftover[]>(saved.leftovers);
  const [waste,setWaste] = useState<WasteEntry[]>(saved.waste);
  const [actualCosts,setActualCosts] = useState<ProductionCostInputs>(saved.productionCosts);
  const [cuttingHours,setCuttingHours] = useState(saved.cuttingHours);
  const [polishingHours,setPolishingHours] = useState(saved.polishingHours);
  const [lenFt,setLenFt] = useState(""); const [lenIn,setLenIn] = useState("");
  const [widFt,setWidFt] = useState(""); const [widIn,setWidIn] = useState("");
  const [saleableArea,setSaleableArea] = useState("");
  const [slabThickness,setSlabThickness] = useState("18");
  const [thickUnit,setThickUnit]=useState<"mm"|"cm">("mm");
  const [actualThickness,setActualThickness] = useState("");
  const [slabGrade,setSlabGrade] = useState("Good");
  const [editingCode,setEditingCode] = useState<string | null>(null);
  const [leftSize,setLeftSize] = useState("");
  const [leftThickness,setLeftThickness] = useState("18");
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
    try { localStorage.setItem("stonexa-production-job-v1", JSON.stringify({ slabs, leftovers, waste, started, paused, completed, machine, blockCode, operator, productionCosts: actualCosts, cuttingHours, polishingHours })); } catch { /* storage unavailable */ }
  },[slabs,leftovers,waste,started,paused,completed,machine,blockCode,operator,actualCosts,cuttingHours,polishingHours]);
  const locked = !started || paused || completed;
  const blockPurchaseDrafts = (() => { try { return JSON.parse(localStorage.getItem("stonexa-block-purchase-drafts-v1") ?? "[]") as unknown; } catch { return []; } })();
  const blockCost = blockCostFromBlockPurchaseDrafts(blockPurchaseDrafts, blockCode) || blockCostFromPurchase(purchaseRows, blockCode) || FALLBACK_BLOCK_COSTS[blockCode] || 0;
  const blockGranite = blockOptions.find(b => b.code === blockCode)?.granite ?? BLOCKS[0].granite;
  const graniteDensity = (() => { try { const masters = JSON.parse(localStorage.getItem("stonexa-master-records-v1") ?? "{}") as { granite?: unknown }; return graniteDensityFromRecords(blockGranite, masters.granite); } catch { return 0; } })();
  const startProduction = () => {
    const rows = readStoredRowsOrSeed("stonexa-module-blockYard-v1", (moduleDemo.blockYard?.rows ?? []).map(r => [...r]));
    const selected = rows.find(row => row[0] === blockCode);
    if (!selected || selected[5] !== "Available") { setMessage(hi ? "कटिंग शुरू करने के लिए उपलब्ध Block चुनें।" : "Select a block with Available status before starting cutting."); return; }
    setStarted(true); setBlockStatus(blockCode, "Reserved"); logActivity(blockCode, "cutting started"); setMessage(t.started);
  };
  const setBlockStatus = (code: string, status: string) => {
    const key = "stonexa-module-blockYard-v1";
    const rows = readStoredRowsOrSeed(key, (moduleDemo.blockYard?.rows ?? []).map(r => [...r]));
    if (rows.some(r => r[0] === code)) writeStoredRows(key, rows.map(r => r[0] === code ? [...r.slice(0, 5), status, ...r.slice(6)] : r));
  };
  const slabArea = (s: Slab) => { const ov = parseFloat(s.saleable ?? ""); return (Number.isFinite(ov) && ov > 0 ? ov : (parseFloat(s.length) || 0) * (parseFloat(s.width) || 0)).toFixed(2); };
  const totalArea = slabs.reduce((sum,s) => sum + (parseFloat(slabArea(s)) || 0), 0);
  const totalWasteKg = waste.reduce((sum,w) => sum + (parseFloat(w.qty) || 0), 0);
  const polishedArea = slabs.filter(s => s.polishing === "Done").reduce((sum,s) => sum + (parseFloat(slabArea(s)) || 0), 0);
  const jobCost = computeJobCost({ blockCost, machine, totalArea, polishedArea, polishingAuto: false, wasteKg: totalWasteKg });
  const profile = machineProfile(machine);
  const THICKNESS_OPTIONS = (() => { const supported: string[] = profile.thicknesses.match(/\d+/g) ?? []; const active = masterConfig.thicknesses.seed.filter(r => r.status === "Active").map(r => String(r.nominal)); const both = active.filter(n => supported.includes(n)); return both.length ? both : (supported.length ? supported : ["18"]); })();
  const outOfTol = actualThickness.trim() !== "" && thicknessWarning(parseFloat(slabThickness), parseFloat(actualThickness), thicknessTolerance(slabThickness));
  const nextSlabCode = () => nextSlabCodeFrom(slabs.map(s => s.code));
  const resetSlabForm = () => { setLenFt(""); setLenIn(""); setWidFt(""); setWidIn(""); setSaleableArea(""); setActualThickness(""); setEditingCode(null); };
  const startEditSlab = (s: Slab) => { const [lf, li] = splitFtIn(parseFloat(s.length) || 0); const [wf, wi] = splitFtIn(parseFloat(s.width) || 0); setLenFt(String(lf)); setLenIn(String(li)); setWidFt(String(wf)); setWidIn(String(wi)); setSaleableArea(s.saleable ?? ""); setSlabThickness(s.nominal || s.thickness); setActualThickness(s.actual ?? ""); setSlabGrade(s.grade); setEditingCode(s.code); };
  const addSlab = (e: { preventDefault: () => void }) => {
    e.preventDefault();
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
      setSlabs(old => old.map(x => x.code === editingCode ? { ...x, ...fields, qc: slabGrade === "Reject" ? "Rejected" : x.qc, stock: slabGrade === "Reject" ? "Rejected" : x.stock } : x));
      logActivity(editingCode, "slab updated");
    } else {
      const code = nextSlabCode();
      setSlabs(old => [...old, { code, ...fields, polishing: "Pending", qc: slabGrade === "Reject" ? "Rejected" : "Pending", stock: slabGrade === "Reject" ? "Rejected" : "QC Pending", block: blockCode, batch: "BAT-2026-0048" }]);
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
    const thickness = Number(leftThickness);
    const dimensions = size.match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    if (dimensions.length < 2 || dimensions[0] <= 0 || dimensions[1] <= 0 || !isPositiveNumber(thickness)) {
      setMessage(hi ? "बचे हुए हिस्से की लंबाई, चौड़ाई और मोटाई (mm) सही दर्ज करें।" : "Enter valid remnant length, width and thickness (mm).");
      return;
    }
    const id = nextRemId();
    setLeftovers(old => [...old, { id, size, note: leftNote.trim(), block: blockCode, thickness: String(thickness) }]);
    logActivity(id, "leftover recorded for production approval");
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
  const submitProduction = () => {
    try {
      if ((cuttingHours.trim() === "") !== (polishingHours.trim() === "")) throw new Error(hi ? "कटिंग और पॉलिशिंग दोनों के मशीन घंटे दर्ज करें, या दोनों खाली छोड़ें।" : "Enter both cutting and polishing machine hours, or leave both blank.");
      if (cuttingHours.trim() !== "" && (!Number.isFinite(Number(cuttingHours)) || Number(cuttingHours) < 0 || !Number.isFinite(Number(polishingHours)) || Number(polishingHours) < 0)) throw new Error(hi ? "मशीन घंटे शून्य या उससे अधिक होने चाहिए।" : "Machine hours must be valid non-negative numbers.");
      if (cuttingHours.trim() !== "" && (!cuttingMachineRow || !polishingMachineRow || Number(cuttingMachineRow.powerUnitsPerHour ?? 0) <= 0 || Number(polishingMachineRow.powerUnitsPerHour ?? 0) <= 0)) throw new Error(hi ? "Machine Master में दोनों मशीनों की बिजली खपत (यूनिट/घंटा) कॉन्फ़िगर करें।" : "Configure power consumption (units/hour) for both machines in Machine Master.");
      const costKeys = Object.keys(EMPTY_PRODUCTION_COSTS) as (keyof ProductionCostInputs)[];
      const missingCost = costKeys.find(key => effectiveActualCosts[key].trim() === "" || !Number.isFinite(Number(effectiveActualCosts[key])) || Number(effectiveActualCosts[key]) < 0);
      if (missingCost) throw new Error(hi ? "Approval से पहले सभी वास्तविक Production Cost heads भरें (शून्य भी दर्ज करें)।" : "Enter every actual production cost head before approval (enter 0 where not applicable).");
      const snapshot: ProductionApprovalSnapshot = {
        jobId: "JOB-2026-0048", batch: "BAT-2026-0048", blockCode, granite: blockGranite, machine, operator,
        slabs: slabs.map(s => ({ code: s.code, length: s.length, width: s.width, thickness: s.thickness, grade: s.grade, polishing: s.polishing, qc: s.qc, saleable: s.saleable })),
        leftovers: leftovers.map(l => ({ ...l })), waste: waste.map(w => ({ ...w })), blockCost,
        densityKgPerCft: graniteDensity,
        processingCosts: { cutting: Number(effectiveActualCosts.cutting), labour: Number(effectiveActualCosts.labour), polishing: Number(effectiveActualCosts.polishing), consumable: Number(effectiveActualCosts.consumable), electricity: Number(effectiveActualCosts.electricity), other: Number(effectiveActualCosts.other), wastage: Number(effectiveActualCosts.wastage) },
        machineUsage: machineCostResult && cuttingMachineRow && polishingMachineRow ? {
          cutting: { machineCode: String(cuttingMachineRow.code ?? ""), machineName: String(cuttingMachineRow.name ?? ""), runningHours: machineCostResult.cutting.runningHours, powerUnits: machineCostResult.cutting.powerUnits },
          polishing: { machineCode: String(polishingMachineRow.code ?? ""), machineName: String(polishingMachineRow.name ?? ""), runningHours: machineCostResult.polishing.runningHours, powerUnits: machineCostResult.polishing.powerUnits },
        } : undefined,
        submittedAt: new Date().toISOString(),
      };
      if (!(snapshot.densityKgPerCft > 0)) throw new Error(hi ? `${blockGranite} के लिए Granite Master में verified Density (kg/cft) दर्ज करें।` : `Enter a verified Density (kg/cft) for ${blockGranite} in Granite Master before submitting production.`);
      createProductionApproval(window.localStorage, snapshot);
      setCompleted(true);
      logActivity(snapshot.jobId, "production completion submitted for supervisor approval");
      setMessage(hi ? "Production completion Supervisor approval के लिए भेजा गया।" : "Production completion sent for supervisor approval.");
    } catch (error) { setMessage(error instanceof Error ? error.message : (hi ? "Approval request सेव नहीं हुआ।" : "Approval request could not be saved.")); }
  };
  const steps: { label: string; state: string }[] = [
    { label: hi ? "ब्लॉक" : "Block", state: "done" },
    { label: hi ? "कटिंग" : "Cutting", state: completed ? "done" : started ? "current" : "" },
    { label: hi ? "स्लैब" : "Slabs", state: slabs.length ? "done" : started ? "current" : "" },
    { label: hi ? "बचा हिस्सा" : "Leftover", state: leftovers.length ? "done" : "" },
    { label: hi ? "वेस्ट" : "Waste", state: waste.length ? "done" : "" },
  ];
  const delBtn = (label: string, onClick: () => void) => <button type="button" className="wf-del" onClick={onClick} aria-label={`${hi ? "हटाएं" : "Delete"}: ${label}`}><Trash2 size={14}/></button>;
  const machineRows = (() => { try { const raw = JSON.parse(localStorage.getItem("stonexa-master-records-v1") ?? "{}") as { machines?: unknown }; return Array.isArray(raw.machines) ? raw.machines.filter((r): r is Record<string, unknown> => !!r && typeof r === "object") : masterConfig.machines.seed; } catch { return masterConfig.machines.seed; } })();
  const toMachineConfig = (row: Record<string, unknown>, category: "Cutting" | "Polishing"): MachineCostConfig => ({
    code: String(row.code ?? ""), name: String(row.name ?? ""), category,
    powerUnitsPerHour: Number(row.powerUnitsPerHour ?? 0), electricityRatePerUnit: Number(row.electricityRatePerUnit ?? 0),
    depreciationPerHour: Number(row.depreciationPerHour ?? 0), maintenancePerHour: Number(row.maintenancePerHour ?? 0),
    consumablesPerHour: Number(row.consumablesPerHour ?? 0), labourIncluded: false,
  });
  const cuttingMachineRow = machineRows.find(row => String(row.category ?? "").toLowerCase().includes("cutting") && String(row.type ?? "").toLowerCase().startsWith(machine === "single" ? "single" : "multi")) ?? machineRows.find(row => String(row.category ?? "").toLowerCase().includes("cutting"));
  const polishingMachineRow = machineRows.find(row => String(row.category ?? "").toLowerCase().includes("polishing"));
  const machineHoursEntered = cuttingHours.trim() !== "" && polishingHours.trim() !== "";
  const machineCostResult = machineHoursEntered && cuttingMachineRow && polishingMachineRow
    ? calculateProductionMachineCosts({ config: toMachineConfig(cuttingMachineRow, "Cutting"), hours: Number(cuttingHours) }, { config: toMachineConfig(polishingMachineRow, "Polishing"), hours: Number(polishingHours) })
    : null;
  const effectiveActualCosts: ProductionCostInputs = machineCostResult ? {
    ...actualCosts,
    cutting: machineCostResult.cutting.machineCost.toFixed(2),
    polishing: machineCostResult.polishing.machineCost.toFixed(2),
    electricity: machineCostResult.totalElectricity.toFixed(2),
    consumable: "0",
  } : actualCosts;
  const actualCostFields: { key: keyof ProductionCostInputs; en: string; hi: string; estimate: number }[] = [
    { key: "cutting", en: "Cutting / machine", hi: "कटिंग / मशीन", estimate: jobCost.cutting },
    { key: "labour", en: "Labour", hi: "श्रम", estimate: jobCost.labour },
    { key: "polishing", en: "Polishing", hi: "पॉलिशिंग", estimate: jobCost.polishing },
    { key: "consumable", en: "Consumables", hi: "उपभोग सामग्री", estimate: jobCost.consumable },
    { key: "electricity", en: "Electricity", hi: "बिजली", estimate: 0 },
    { key: "other", en: "Other overhead", hi: "अन्य खर्च", estimate: 0 },
    { key: "wastage", en: "Waste processing / disposal", hi: "वेस्ट प्रोसेसिंग / निस्तारण", estimate: jobCost.wastage },
  ];
  const actualCostTotal = actualCostFields.reduce((sum, field) => sum + (Number(effectiveActualCosts[field.key]) || 0), 0);
  return <div className="task-detail-page">
    <button className="back-link" onClick={onBack}>← {t.back}</button>
    <PageHeading icon={<Factory size={14}/>} eyebrow="PRODUCTION / CUTTING" title={t.taskTitle} subtitle={t.taskSub}><span className={`status-pill ${completed || (started && !paused) ? "running" : "pending"}`}>{completed ? t.completed : paused ? (hi ? "रुका हुआ" : "Paused") : started ? t.running : t.pendingStatus}</span></PageHeading>
    <section className="panel detail-panel"><div className="panel-heading"><div><h2>{t.jobDetails}</h2><p>Production Order: PO-CUT-2026-0048 · Job ID: JOB-2026-0048</p></div><span className="status-pill pending">{t.due}</span></div>
      <div className="detail-grid"><div><small>{t.assignedBlock}</small><select aria-label={t.assignedBlock} value={blockCode} disabled={started || completed} onChange={e=>setBlockCode(e.target.value)}>{blockOptions.map(b=><option key={b.code} value={b.code}>{b.code}</option>)}</select></div><div><small>{t.graniteType}</small><b>{blockGranite}</b></div><div><small>{t.machineType}</small><select aria-label={t.machineType} value={machine} disabled={started || completed} onChange={e=>setMachine(e.target.value)}><option value="single">{t.single}</option><option value="multi">{t.multi}</option></select></div><div><small>{hi ? "ऑपरेटर" : "Operator"}</small><select aria-label={hi ? "ऑपरेटर" : "Operator"} value={operator} disabled={started || completed} onChange={e=>setOperator(e.target.value)}>{OPERATORS.map(o=><option key={o} value={o}>{o}</option>)}</select></div><div><small>{hi ? "बैच" : "Batch"}</small><b>BAT-2026-0048</b></div><div><small>{t.planned}</small><b>{t.slabsCount}</b></div></div>
      <div className="machine-config"><b>{profile.code} · {profile.name}</b><span>{hi ? "ब्लेड" : "Blades"}: {profile.blades}</span><span>{hi ? "उत्पादन विधि" : "Method"}: {profile.method === "multiple" ? (hi ? "एक साथ कई स्लैब" : "Multiple slabs") : (hi ? "क्रमशः स्लैब" : "Sequential slabs")}</span><span>{hi ? "मोटाई" : "Thickness"}: {profile.thicknesses}</span><span>{hi ? "अधिकतम ब्लॉक" : "Max block"}: {profile.maxBlock}</span><span>{hi ? "लागत/घंटा" : "Cost/hour"}: {profile.costPerHour}</span>{profile.blades > 1 && <span>{hi ? "ब्लेड अंतर" : "Spacing"}: {profile.spacing}</span>}</div>
      <div className="wf-steps" aria-label={hi ? "प्रोडक्शन चरण" : "Production steps"}>{steps.map((s,i)=><span key={s.label} className={`wf-step ${s.state}`}>{s.state === "done" && <Check size={12}/>}{i + 1}. {s.label}</span>)}</div>
      <div className="instruction-box"><div className="instruction-icon"><ClipboardCheck size={19}/></div><div><b>{t.instructions}</b><p>{t.instructionText}</p></div></div>
      <div className="wf-section"><h3>{t.producedSlabs} ({slabs.length} / 10)</h3>
        <div className="slab-progress"><i style={{width:`${Math.min(100, slabs.length * 10)}%`}}/></div>
        <form className="wf-form" onSubmit={addSlab}><label>{hi ? "लंबाई (ft)" : "Length (ft)"}<input type="number" inputMode="decimal" min="0" step="any" aria-label={hi ? "लंबाई फीट" : "Length in feet"} value={lenFt} disabled={locked} placeholder="10" onChange={e=>setLenFt(e.target.value)} required/></label><label>{hi ? "लंबाई (in)" : "Length (in)"}<input type="number" inputMode="decimal" min="0" max="11.9" step="any" aria-label={hi ? "लंबाई इंच" : "Length in inches"} value={lenIn} disabled={locked} placeholder="2" onChange={e=>setLenIn(e.target.value)}/></label><label>{hi ? "चौड़ाई (ft)" : "Width (ft)"}<input type="number" inputMode="decimal" min="0" step="any" aria-label={hi ? "चौड़ाई फीट" : "Width in feet"} value={widFt} disabled={locked} placeholder="5" onChange={e=>setWidFt(e.target.value)} required/></label><label>{hi ? "चौड़ाई (in)" : "Width (in)"}<input type="number" inputMode="decimal" min="0" max="11.9" step="any" aria-label={hi ? "चौड़ाई इंच" : "Width in inches"} value={widIn} disabled={locked} placeholder="0" onChange={e=>setWidIn(e.target.value)}/></label><label>{hi ? "मोटाई इकाई" : "Thickness unit"}<select value={thickUnit} disabled={locked} onChange={e=>setThickUnit(e.target.value as "mm"|"cm")}><option value="mm">mm</option><option value="cm">cm</option></select></label><label>{hi ? "मोटाई (mm)" : "Thickness (mm)"}<select value={slabThickness} disabled={locked} onChange={e=>setSlabThickness(e.target.value)}>{THICKNESS_OPTIONS.map(th=><option key={th} value={th}>{formatThickness(parseFloat(th), thickUnit)}</option>)}</select></label><label>{hi ? "वास्तविक मोटाई (mm)" : "Actual thickness (mm)"}<input type="number" min="0" step="any" value={actualThickness} disabled={locked} placeholder={hi ? "वैकल्पिक" : "Optional"} onChange={e=>setActualThickness(e.target.value)}/></label><label>{hi ? "वास्तविक क्षेत्र (sq.ft)" : "Saleable area (sq.ft)"}<input type="number" min="0" step="any" value={saleableArea} disabled={locked} placeholder={hi ? "वैकल्पिक" : "Optional"} onChange={e=>setSaleableArea(e.target.value)}/></label><label>{hi ? "ग्रेड" : "Grade"}<select value={slabGrade} disabled={locked} onChange={e=>setSlabGrade(e.target.value)}><option value="Good">{hi ? "अच्छी" : "Good"}</option><option value="Standard">{hi ? "ठीक" : "Standard"}</option><option value="Reject">{hi ? "खराब" : "Reject"}</option></select></label><button type="submit" className="secondary-btn" disabled={locked}><Plus size={14}/>{editingCode ? (hi ? "अपडेट करें" : "Update slab") : (hi ? "स्लैब जोड़ें" : "Add slab")}</button>{editingCode && <button type="button" className="secondary-btn" disabled={locked} onClick={()=>resetSlabForm()}>{hi ? "रद्द करें" : "Cancel"}</button>}</form>
        {outOfTol && <div className="wf-warning" role="alert">⚠ {hi ? "वास्तविक मोटाई निर्धारित सहनशीलता (±" + thicknessTolerance(slabThickness) + " mm, नाममात्र " + slabThickness + " mm) से बाहर है — QC में चेतावनी आएगी।" : "Actual thickness is outside tolerance (±" + thicknessTolerance(slabThickness) + " mm for nominal " + slabThickness + " mm) — QC warning will be raised."}</div>}
        {slabs.length > 0 && <div className="wf-list">{slabs.map((s,i)=><div className="wf-row" key={s.code}><b>{s.code}</b><span>{s.length} × {s.width} ft · {formatThickness(parseFloat(s.thickness) || 0, thickUnit)} · {slabArea(s)} sq.ft · {slabMeasurements(parseFloat(s.length) || 0, parseFloat(s.width) || 0, parseFloat(s.thickness) || 0, graniteDensity || 0).volumeCft.toFixed(2)} cft · {Math.round(slabMeasurements(parseFloat(s.length) || 0, parseFloat(s.width) || 0, parseFloat(s.thickness) || 0, graniteDensity || 0).weightKg)} kg</span><span className={`status-pill ${s.grade === "Good" ? "running" : s.grade === "Reject" ? "qc" : "pending"}`}>{s.grade}</span>{s.actual && s.nominal && thicknessWarning(parseFloat(s.nominal), parseFloat(s.actual), thicknessTolerance(s.nominal)) && <span className="wf-warn-chip">⚠ {hi ? "मोटाई चेतावनी" : "Thickness warning"}</span>}<span>{s.polishing} · QC: {s.qc} · {s.stock} · {s.block} · {hi ? "लागत" : "Cost"} ₹{slabCostInr(parseFloat(slabArea(s)) || 0).toLocaleString("en-IN")}</span>{s.polishing !== "Done" && <button type="button" className="wf-mini" onClick={()=>{setSlabs(old=>old.map((x,k)=>k===i?{...x,polishing:"Done"}:x)); logActivity(s.code, "polishing completed");}} disabled={locked}>{hi ? "पॉलिश हुआ" : "Mark polished"}</button>}{s.qc === "Pending" && <button type="button" className="wf-mini" onClick={()=>{setSlabs(old=>old.map((x,k)=>k===i?{...x,qc:s.grade==="Reject"?"Rejected":"Approved",stock:s.grade==="Reject"?"Rejected":"Available"}:x)); logActivity(s.code, "QC approved");}} disabled={locked}>{hi ? "QC अप्रूव" : "Approve QC"}</button>}<button type="button" className="wf-mini" disabled={locked} onClick={()=>startEditSlab(s)} aria-label={(hi ? "संपादित करें" : "Edit") + ": " + s.code}><Pencil size={13}/></button>{delBtn(s.code, ()=>{setSlabs(old=>old.filter((_,k)=>k!==i)); if (editingCode === s.code) resetSlabForm(); })}</div>)}</div>}
        {started && slabs.length === 0 && <small className="wf-hint">{t.completeHint}</small>}
      </div>
      <div className="wf-section"><h3>{hi ? "बचा हिस्सा (Leftover)" : "Leftover"} ({leftovers.length})</h3>
        <form className="wf-form" onSubmit={addLeftover}><label>{hi ? "माप (फीट)" : "Size (ft)"}<input value={leftSize} disabled={locked} placeholder="4 × 2" onChange={e=>setLeftSize(e.target.value)} required/></label><label>{hi ? "मोटाई (mm)" : "Thickness (mm)"}<input type="number" min="0.1" step="any" value={leftThickness} disabled={locked} onChange={e=>setLeftThickness(e.target.value)} required/></label><label>{hi ? "नोट" : "Note"}<input value={leftNote} disabled={locked} placeholder={hi ? "उपयोगी टुकड़ा" : "Usable piece"} onChange={e=>setLeftNote(e.target.value)}/></label><button type="submit" className="secondary-btn" disabled={locked}><Plus size={14}/>{hi ? "जोड़ें" : "Add"}</button></form>
        {leftovers.length > 0 && <div className="wf-list">{leftovers.map((l,i)=><div className="wf-row" key={l.id}><b>{l.id}</b><span>{l.size}</span><span>{l.note || "—"}</span>{delBtn(l.size, ()=>setLeftovers(old=>old.filter((_,k)=>k!==i)))}</div>)}</div>}
      </div>
      <div className="wf-section"><h3>{hi ? "वेस्ट (Waste)" : "Waste"} ({waste.length})</h3>
        <form className="wf-form" onSubmit={addWaste}><label>{hi ? "मात्रा (kg)" : "Qty (kg)"}<input type="number" min="0.01" step="any" value={wasteQty} disabled={locked} placeholder="25" onChange={e=>setWasteQty(e.target.value)} required/></label><label>{hi ? "कारण" : "Reason"}<select value={wasteReason} disabled={locked} onChange={e=>setWasteReason(e.target.value)}><option value="Trimming">{hi ? "कटाई अपशिष्ट" : "Trimming"}</option><option value="Damage">{hi ? "क्षति" : "Damage"}</option><option value="Off-size">{hi ? "छोटा टुकड़ा" : "Off-size"}</option></select></label><button type="submit" className="secondary-btn" disabled={locked}><Plus size={14}/>{hi ? "जोड़ें" : "Add"}</button></form>
        {waste.length > 0 && <div className="wf-list">{waste.map((w,i)=><div className="wf-row" key={i}><b>{w.qty} kg</b><span>{w.reason}</span>{delBtn(w.qty, ()=>setWaste(old=>old.filter((_,k)=>k!==i)))}</div>)}</div>}
      </div>
      <div className="wf-section"><h3>{hi ? "मशीन रनिंग आवर्स" : "Machine Running Hours"}</h3><p className="wf-hint">{hi ? "कटिंग और पॉलिशिंग के घंटे अलग दर्ज करें। मशीन मास्टर की दरों से बिजली, मूल्यह्रास, मेंटेनेंस और consumables की गणना होगी।" : "Enter cutting and polishing hours separately. Machine Master rates calculate electricity, depreciation, maintenance and consumables."}</p><div className="wf-form"><label>{hi ? "कटिंग मशीन घंटे" : "Cutting machine hours"}<input type="number" min="0" step="0.01" value={cuttingHours} disabled={locked} onChange={e=>setCuttingHours(e.target.value)} placeholder="e.g. 5.5"/></label><label>{hi ? "पॉलिशिंग मशीन घंटे" : "Polishing machine hours"}<input type="number" min="0" step="0.01" value={polishingHours} disabled={locked} onChange={e=>setPolishingHours(e.target.value)} placeholder="e.g. 4"/></label></div>{machineCostResult && <div className="wf-hint">{hi ? "मशीन गणना" : "Machine calculation"}: {hi ? "कटिंग" : "Cutting"} ₹{machineCostResult.cutting.machineCost.toFixed(2)} · {hi ? "पॉलिशिंग" : "Polishing"} ₹{machineCostResult.polishing.machineCost.toFixed(2)} · {hi ? "बिजली" : "Electricity"} ₹{machineCostResult.totalElectricity.toFixed(2)} · {hi ? "यूनिट" : "Units"} {machineCostResult.totalPowerUnits.toFixed(2)}</div>}</div><div className="wf-section"><h3>{hi ? "वास्तविक उत्पादन लागत (₹)" : "Actual Production Costs (₹)"}</h3><p className="wf-hint">{hi ? "अनुमानित राशि केवल संकेत है। Supervisor approval से पहले वास्तविक खर्च दर्ज करें; लागू न होने पर 0 लिखें।" : "Placeholders are estimates only. Enter actual incurred amounts before supervisor approval; enter 0 when not applicable."}</p><div className="wf-form">{actualCostFields.map(field=><label key={field.key}>{hi ? field.hi : field.en}<input type="number" min="0" step="0.01" inputMode="decimal" value={machineCostResult && ["cutting","polishing","electricity","consumable"].includes(field.key) ? effectiveActualCosts[field.key] : actualCosts[field.key]} disabled={locked || (!!machineCostResult && ["cutting","polishing","electricity","consumable"].includes(field.key))} placeholder={(hi ? "अनुमान: " : "Estimate: ") + field.estimate.toFixed(2)} onChange={e=>setActualCosts(old=>({...old,[field.key]:e.target.value}))} required/></label>)}</div><div className="wf-hint">{hi ? "दर्ज वास्तविक processing cost" : "Entered actual processing cost"}: <b>₹{actualCostTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div></div>
      <div className="wf-summary"><div><small>{t.producedSlabs}</small><b>{slabs.length}</b></div><div><small>{hi ? "कुल क्षेत्र (sq.ft)" : "Total area (sq.ft)"}</small><b>{totalArea.toFixed(2)}</b></div><div><small>{hi ? "बचा हिस्सा" : "Leftover entries"}</small><b>{leftovers.length}</b></div><div><small>{hi ? "वेस्ट (kg)" : "Waste (kg)"}</small><b>{totalWasteKg}</b></div><div><small>{hi ? "ब्लॉक लागत" : "Block cost"}</small><b>₹{blockCost.toLocaleString("en-IN")}</b></div><div><small>{hi ? "अनुमानित प्रति स्लैब लागत" : "Estimated cost per slab"}</small><b>₹{(slabs.length ? Math.round(jobCost.total / slabs.length) : 0).toLocaleString("en-IN")}</b></div><div><small>{hi ? "अनुमानित लागत / वर्ग फुट" : "Estimated cost / sq.ft"}</small><b>₹{Math.round(jobCost.perSqFt).toLocaleString("en-IN")}</b></div></div>
      {message && <div className="success-message" role="status"><Check size={16}/>{message}</div>}
      <div className="task-actions"><button className="primary-btn large" onClick={startProduction} disabled={started || completed}><Play size={17}/>{completed ? t.completed : started ? t.running : t.start}</button>{started && !completed && (paused ? <button className="secondary-btn large" onClick={()=>{setPaused(false); logActivity(blockCode, "cutting resumed"); setMessage(hi ? "कटिंग फिर शुरू हुई।" : "Cutting resumed.");}}>{hi ? "फिर शुरू करें" : "Resume"}</button> : <button className="secondary-btn large" onClick={()=>{setPaused(true); logActivity(blockCode, "cutting paused"); setMessage(hi ? "कटिंग रोकी गई।" : "Cutting paused.");}}>{hi ? "रोकें" : "Pause"}</button>)}<button className="secondary-btn large" onClick={submitProduction} disabled={!started || paused || completed || slabs.length===0}>{hi ? "अनुमोदन के लिए भेजें" : "Submit for approval"}</button><button className="secondary-btn large" onClick={()=>setMessage(started ? t.progressSaved : t.startFirst)}>{t.save}</button></div>
      <p className="demo-disclaimer">{t.demoDisclaimer}</p>
    </section>
  </div>;
}
