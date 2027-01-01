import { useMemo, useState } from "react";
import { Printer, RefreshCw, ScrollText } from "lucide-react";
import type { Language } from "../types";
import { PageHeading, StatCard } from "./ui";
import { readAllActivity } from "../data";
import { verifyAuditChain } from "../auditTrail";

export function AuditTrail({ language }: { language: Language }) {
  const hi = language === "hi";
  const [refreshTick, setRefreshTick] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshTick is the localStorage reload trigger (Refresh button)
  const entries = useMemo(() => readAllActivity(), [refreshTick]);
  const chain = useMemo(() => verifyAuditChain(entries), [entries]);
  const entityCount = useMemo(() => new Set(entries.map(e => e.entity)).size, [entries]);
  const rows = [...entries].reverse();
  const printAuditLog = () => {
    document.body.classList.add("stonexa-printing-audit-log");
    const cleanup = () => document.body.classList.remove("stonexa-printing-audit-log");
    window.addEventListener("afterprint", cleanup, { once: true });
    try { window.print(); } catch (error) { cleanup(); throw error; }
  };
  return <div className="module-workspace audit-log-print-root">
    <PageHeading icon={<ScrollText size={14}/>} eyebrow={hi ? "स्टोनक्सा / ऑडिट" : "STONEXA / AUDIT"} title={hi ? "ऑडिट लॉग" : "Audit Log"} subtitle={hi ? "हर दर्ज कार्रवाई — रिकॉर्ड और समय के साथ।" : "Every recorded action with its record and time."}><button className="primary-btn" type="button" onClick={() => setRefreshTick(t => t + 1)}><RefreshCw size={15}/>{hi ? "रिफ्रेश" : "Refresh"}</button><button className="secondary-btn" type="button" onClick={printAuditLog}><Printer size={15}/>{hi ? "प्रिंट / PDF" : "Print / PDF"}</button></PageHeading>
    <div className="module-stat-grid">
      <StatCard label={hi ? "कुल प्रविष्टियाँ" : "Total Entries"} icon={<ScrollText size={17}/>} tone="blue" value={String(entries.length)} />
      <StatCard label={hi ? "रिकॉर्ड" : "Records"} icon={<ScrollText size={17}/>} tone="green" value={String(entityCount)} />
      <StatCard label={hi ? "Hash Chain" : "Hash Chain"} icon={<ScrollText size={17}/>} tone={chain.ok ? "green" : "amber"} value={chain.ok ? (hi ? "सही" : "Valid") : `${hi ? "टूटी" : "Broken"} #${(chain.brokenAt ?? 0) + 1}`} />
    </div>
    <section className="panel module-records">
      <div className="module-records-head"><div><h2>{hi ? "प्रविष्टियाँ" : "Entries"}</h2><p>{hi ? "सबसे नई पहले · append-only" : "Newest first · append-only"}</p></div></div>
      <div className="module-table-wrap"><table className="module-table"><thead><tr><th>{hi ? "समय" : "Time"}</th><th>{hi ? "रिकॉर्ड" : "Record"}</th><th>{hi ? "कार्रवाई" : "Action"}</th><th>Hash</th></tr></thead><tbody>
        {rows.map((e, i) => <tr key={`${e.at}-${i}`}><td>{new Date(e.at).toLocaleString()}</td><td>{e.entity}</td><td>{e.action}</td><td title={e.hash || ""}>{e.hash ? `#${e.hash.slice(0, 8)}` : "—"}</td></tr>)}
        {rows.length === 0 && <tr><td colSpan={4} className="module-no-results">{hi ? "अभी कोई ऑडिट प्रविष्टि नहीं है।" : "No audit entries yet."}</td></tr>}
      </tbody></table></div>
      <div className="module-records-foot"><span>{hi ? "प्रविष्टियाँ केवल जुड़ती हैं, हटाई नहीं जातीं। Hash chain इसी ब्राउज़र के भीतर छेड़छाड़ पकड़ती है।" : "Entries are append-only and never removed here. The hash chain detects tampering within this browser."}</span><span>{hi ? "कुल" : "Total"}: {entries.length}</span></div>
    </section>
  </div>;
}
