import { useEffect, useState } from "react";
import { Activity, Blocks, Check, ClipboardCheck, Factory, Play, ScanLine, ShieldCheck, Sparkles, X } from "lucide-react";
import type { Language, Page, Role } from "../types";
import type { T } from "../copy";

export function WorkerHome({t,onOpenTask,onOpenModule,language,role}:{t:T;onOpenTask:()=>void;onOpenModule:(p:Page)=>void;language:Language;role:Role}) {
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState<null | "scan" | "report">(null);
  const [scanCode, setScanCode] = useState("");
  const [scanResult, setScanResult] = useState("");
  const [reportText, setReportText] = useState("");
  const isHindi = language === "hi";
  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setModal(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal]);
  const knownCodes: [string, string][] = [["BLK-2026-0012", t.cutting], ["BAT-2026-0138", t.polishing], ["QC-2026-0092", t.quality]];
  const checkScan = () => {
    const code = scanCode.trim().toUpperCase();
    const hit = knownCodes.find(([c]) => c === code);
    setScanResult(!code ? "" : hit ? `${isHindi ? "मिला" : "Found"}: ${hit[0]} — ${hit[1]}` : isHindi ? "इस कोड का कोई रिकॉर्ड नहीं मिला।" : "No record found for this code.");
  };
  const saveReport = () => {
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
  const closeModal = () => { setModal(null); setScanResult(""); };
  return <div className="worker-page">
    <div className="page-heading"><div><div className="eyebrow"><Activity size={14}/> {isHindi ? "वर्कर वर्कस्पेस" : "WORKER WORKSPACE"}</div><h1>{t.workerTitle}</h1><p>{t.assigned} · Shift A · 08:00–17:00</p></div><span className="online-pill"><i/> {t.online}</span></div>
    <div className="worker-stats"><div><span>{t.tasks}</span><b>03</b></div><div><span>{t.done}</span><b className="green-text">01</b></div><div><span>{t.todayProduction}</span><b>286 <small>{t.area}</small></b></div></div>
    <div className="quick-actions"><button onClick={onOpenTask}><span className="quick-icon blue"><Play size={20}/></span><b>{t.start}</b></button><button onClick={() => setModal("scan")}><span className="quick-icon green"><ScanLine size={20}/></span><b>{t.scan}</b></button><button onClick={() => setModal("report")}><span className="quick-icon amber"><ClipboardCheck size={20}/></span><b>{t.report}</b></button></div>
    {notice && <div className="master-notice" role="status" style={{marginTop:14}}><Check size={15}/>{notice}</div>}
    <section className="panel task-panel"><div className="panel-heading"><div><h2>{t.myTasks}</h2><p>{t.assignedActivities}</p></div><span className="count-badge">3</span></div>
      <div className="task-card"><div className="task-card-icon blue"><Blocks size={20}/></div><div className="task-card-content"><div className="task-card-title"><b>{t.cutting}</b><span className="status-pill pending">{t.due}</span></div><p>BLK-2026-0012 · Multi Blade Cutter 01</p><small>{isHindi ? "ब्लैक गैलेक्सी · 8–10 स्लैब की योजना" : "Black Galaxy · 8–10 slabs planned"}</small></div><button className="round-arrow" onClick={onOpenTask} aria-label={t.open}>›</button></div>
      <div className="task-card"><div className="task-card-icon violet"><Sparkles size={20}/></div><div className="task-card-content"><div className="task-card-title"><b>{t.polishing}</b><span className="status-pill running">{t.running}</span></div><p>BAT-2026-0138 · Auto Polishing</p><small>{isHindi ? "12 स्लैब पूरा होने की प्रतीक्षा में" : "12 slabs waiting for completion"}</small></div><button className="round-arrow" onClick={() => onOpenModule("polishing")} aria-label={t.open}>›</button></div>
      <div className="task-card"><div className="task-card-icon green"><ShieldCheck size={20}/></div><div className="task-card-content"><div className="task-card-title"><b>{t.quality}</b><span className="status-pill pending">{t.due}</span></div><p>QC-2026-0092 · {isHindi ? "अंतिम निरीक्षण" : "Final inspection"}</p><small>{isHindi ? "6 स्लैब निरीक्षण की प्रतीक्षा में" : "6 slabs awaiting inspection"}</small></div><button className="round-arrow" onClick={() => role === "worker" ? setNotice(t.qualityRestricted) : onOpenModule("quality")} aria-label={t.open}>›</button></div>
    </section>
    {modal && <div className="master-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)closeModal();}}>{modal === "scan"
      ? <form className="master-modal" role="dialog" aria-modal="true" aria-label={t.scan} onSubmit={e=>{e.preventDefault();checkScan();}}><div className="master-modal-head"><div><h2>{t.scan}</h2><p>{isHindi ? "ब्लॉक/बैच कोड डालकर चेक करें।" : "Enter a block/batch code to check."}</p></div><button type="button" className="icon-btn" aria-label={isHindi ? "बंद करें" : "Close"} onClick={closeModal}><X size={18}/></button></div><div className="master-form-grid"><label>{isHindi ? "कोड" : "Code"}<input autoFocus value={scanCode} placeholder="BLK-2026-0012" onChange={e=>setScanCode(e.target.value)} required/></label></div>{scanResult && <p className="master-form-error" role="status">{scanResult}</p>}<div className="master-modal-actions"><button type="button" className="secondary-btn" onClick={closeModal}>{isHindi ? "रद्द करें" : "Cancel"}</button><button type="submit" className="primary-btn"><ScanLine size={15}/>{isHindi ? "चेक करें" : "Check"}</button></div><small>{isHindi ? "डेमो: असाइन किए गए टास्क के कोड यहाँ चेक होते हैं।" : "Demo: checks codes of your assigned tasks."}</small></form>
      : <form className="master-modal" role="dialog" aria-modal="true" aria-label={t.report} onSubmit={e=>{e.preventDefault();saveReport();}}><div className="master-modal-head"><div><h2>{t.report}</h2><p>{isHindi ? "समस्या लिखें, यह ब्राउज़र में सेव होगी।" : "Describe the issue; it is saved in this browser."}</p></div><button type="button" className="icon-btn" aria-label={isHindi ? "बंद करें" : "Close"} onClick={closeModal}><X size={18}/></button></div><div className="master-form-grid"><label>{isHindi ? "समस्या" : "Issue"}<textarea autoFocus rows={4} value={reportText} onChange={e=>setReportText(e.target.value)} required/></label></div><div className="master-modal-actions"><button type="button" className="secondary-btn" onClick={closeModal}>{isHindi ? "रद्द करें" : "Cancel"}</button><button type="submit" className="primary-btn"><ClipboardCheck size={15}/>{isHindi ? "सेव करें" : "Save report"}</button></div></form>}
    </div>}
  </div>;
}

export function ProductionTask({t,onBack}:{t:T;onBack:()=>void}) {
  const [started,setStarted] = useState(false);
  const [completed,setCompleted] = useState(false);
  const [slabsDone,setSlabsDone] = useState(0);
  const [machine,setMachine] = useState("multi");
  const [message,setMessage] = useState("");
  return <div className="task-detail-page">
    <button className="back-link" onClick={onBack}>← {t.back}</button>
    <div className="page-heading"><div><div className="eyebrow"><Factory size={14}/> PRODUCTION / CUTTING</div><h1>{t.taskTitle}</h1><p>{t.taskSub}</p></div><span className={`status-pill ${completed || started ? "running" : "pending"}`}>{completed ? t.completed : started ? t.running : t.pendingStatus}</span></div>
    <section className="panel detail-panel"><div className="panel-heading"><div><h2>{t.jobDetails}</h2><p>Job ID: JOB-2026-0048</p></div><span className="status-pill pending">{t.due}</span></div>
      <div className="detail-grid"><div><small>{t.assignedBlock}</small><b>BLK-2026-0012</b></div><div><small>{t.graniteType}</small><b>{t.granite}</b></div><div><small>{t.machineType}</small><select aria-label={t.machineType} value={machine} onChange={e=>setMachine(e.target.value)}><option value="single">{t.single}</option><option value="multi">{t.multi}</option></select></div><div><small>{t.planned}</small><b>{t.slabsCount}</b></div></div>
      <div className="instruction-box"><div className="instruction-icon"><ClipboardCheck size={19}/></div><div><b>{t.instructions}</b><p>{t.instructionText}</p></div></div>
      <div className="slab-entry"><label>{t.producedSlabs}<input type="number" min={0} max={10} value={slabsDone} disabled={!started} aria-label={t.producedSlabs} onChange={e=>{const n=Number(e.target.value); setSlabsDone(Number.isNaN(n)?0:Math.min(10,Math.max(0,n)));}}/></label><div className="slab-progress"><i style={{width:`${slabsDone*10}%`}}/></div><small>{slabsDone} / 10{started && slabsDone===0 ? ` · ${t.completeHint}` : ""}</small></div>
      {message && <div className="success-message" role="status"><Check size={16}/>{message}</div>}
      <div className="task-actions"><button className="primary-btn large" onClick={()=>{setStarted(true);setMessage(t.started);}} disabled={started || completed}><Play size={17}/>{completed ? t.completed : started ? t.running : t.start}</button><button className="secondary-btn large" onClick={()=>{setCompleted(true);setMessage(t.taskCompleted);}} disabled={!started || completed || slabsDone===0}>{t.markComplete}</button><button className="secondary-btn large" onClick={()=>setMessage(started ? t.progressSaved : t.startFirst)}>{t.save}</button></div>
      <p className="demo-disclaimer">{t.demoDisclaimer}</p>
    </section>
  </div>;
}
