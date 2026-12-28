import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Boxes, Check, Eye, X, Plus, Pencil, Trash2, SearchIcon, Save } from "lucide-react";
import type { Language, Role } from "../types";
import { canDo, compareCell, downloadCsv, logActivity, masterConfig, readActivity, type MasterKind, type MasterRecord } from "../data";

export function MastersWorkspace({language,role}:{language:Language;role:Role}) {
  const hi = language === "hi";
  const kinds: MasterKind[] = ["granite","parties","machines","units","employees","products","processes","thicknesses","costHeads","rates"];
  const [kind,setKind] = useState<MasterKind>("granite");
  const [records,setRecords] = useState<Record<MasterKind,MasterRecord[]>>(()=>{
    const fallback = () => Object.fromEntries(kinds.map(k=>[k,masterConfig[k].seed])) as Record<MasterKind,MasterRecord[]>;
    try {
      const raw = localStorage.getItem("stonexa-master-records-v1");
      if (!raw) return fallback();
      const parsed = JSON.parse(raw) as Partial<Record<MasterKind,unknown>>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return fallback();
      const restored = fallback();
      kinds.forEach(k => {
        const v = parsed[k];
        if (Array.isArray(v)) restored[k] = v.filter(r => r && typeof r === "object" && "id" in r) as MasterRecord[];
      });
      return restored;
    } catch { return fallback(); }
  });
  const [query,setQuery] = useState("");
  const [editing,setEditing] = useState<MasterRecord|null>(null);
  const [form,setForm] = useState<Record<string,string>>({});
  const [notice,setNotice] = useState("");
  const [confirmDelete,setConfirmDelete] = useState<number|null>(null);
  const [statusFilter,setStatusFilter] = useState("");
  const [viewing,setViewing] = useState<MasterRecord|null>(null);
  const [sortKey,setSortKey] = useState<string|null>(null);
  const [sortDir,setSortDir] = useState(1);
  const [pageNum,setPageNum] = useState(1);
  const PAGE_SIZE = 10;
  const toggleSort = (key:string) => { if (sortKey === key) setSortDir(d => -d); else { setSortKey(key); setSortDir(1); } };
  useEffect(()=>{ try { localStorage.setItem("stonexa-master-records-v1",JSON.stringify(records)); } catch { /* storage unavailable (private mode/quota): demo data stays in memory */ } },[records]);
  useEffect(()=>{ try { const r = JSON.parse(localStorage.getItem(`stonexa-filters-masters-${kind}-v1`) ?? "null") as { q?: unknown; s?: unknown } | null; setQuery(typeof r?.q === "string" ? r.q : ""); setStatusFilter(typeof r?.s === "string" ? r.s : ""); } catch { setQuery(""); setStatusFilter(""); } },[kind]);
  useEffect(()=>{ try { localStorage.setItem(`stonexa-filters-masters-${kind}-v1`, JSON.stringify({ q: query, s: statusFilter })); } catch { /* storage unavailable */ } },[kind,query,statusFilter]);
  useEffect(()=>{
    if (!editing && !viewing) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setEditing(null); setViewing(null); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  },[editing,viewing]);
  const config = masterConfig[kind];
  const filterField = ["status","type","category","role","shift","color"].find(k => config.fields.some(f => f.key === k)) ?? null;
  const statusOptions = useMemo(()=> filterField ? [...new Set(records[kind].map(r => String(r[filterField] ?? "")).filter(Boolean))].sort() : [],[records,kind,filterField]);
  const visible = useMemo(()=>{
    const filtered = records[kind].filter(row=>Object.values(row).join(" ").toLowerCase().includes(query.toLowerCase()) && (!statusFilter || !filterField || String(row[filterField] ?? "") === statusFilter));
    return sortKey ? [...filtered].sort((a,b)=>compareCell(String(a[sortKey] ?? ""), String(b[sortKey] ?? "")) * sortDir) : filtered;
  },[records,kind,query,statusFilter,filterField,sortKey,sortDir]);
  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(pageNum, totalPages);
  const paged = visible.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const startAdd = () => { setEditing({id:0}); setForm(Object.fromEntries(config.fields.map(f=>[f.key,""]))); setNotice(""); };
  const startEdit = (row:MasterRecord) => { setEditing(row); setForm(Object.fromEntries(config.fields.map(f=>[f.key,String(row[f.key]??"")]))); setNotice(""); };
  const save = (e:FormEvent) => { e.preventDefault(); if(!form.name?.trim()){setNotice(hi?"नाम भरना जरूरी है।":"Name is required.");return;} if(form.mobile!==undefined&&form.mobile.trim()!==""&&!/^\d{10}$/.test(form.mobile.trim())){setNotice(hi?"मोबाइल नंबर 10 अंकों का होना चाहिए।":"Mobile number must be 10 digits.");return;} if(records[kind].some(r => r.id !== editing?.id && String(r.name ?? "").trim().toLowerCase() === form.name.trim().toLowerCase())){ setNotice(hi ? "यह रिकॉर्ड पहले से मौजूद है।" : "This record already exists."); return; } const cleaned=Object.fromEntries(Object.entries(form).map(([k,v])=>[k,v.trim()])); setRecords(old=>({...old,[kind]: editing?.id ? old[kind].map(r=>r.id===editing.id?{...r,...cleaned}:r) : [...old[kind],{id:Math.max(0,...old[kind].map(r=>r.id))+1,...cleaned}]})); logActivity(cleaned.name || kind, editing?.id ? "edited" : "created"); setEditing(null); setNotice(hi?"रिकॉर्ड सेव हो गया।":"Record saved."); };
  const remove = (row:MasterRecord) => { logActivity(String(row.name ?? row.id), "deleted"); setRecords(old=>({...old,[kind]:old[kind].filter(r=>r.id!==row.id)})); setConfirmDelete(null); setNotice(hi?"रिकॉर्ड हटा दिया गया।":"Record deleted."); };
  const trapTab = (e:{key:string;shiftKey:boolean;preventDefault:()=>void;currentTarget:HTMLFormElement}) => { if(e.key!=="Tab") return; const els=[...e.currentTarget.querySelectorAll<HTMLElement>("input,button")].filter(el=>!el.hasAttribute("disabled")); if(!els.length) return; const first=els[0], last=els[els.length-1]; if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); } else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); } };
  return <div className="masters-page">
    <div className="page-heading"><div><div className="eyebrow"><Boxes size={14}/> STONEXA / MASTER DATA</div><h1>{hi?"मास्टर डेटा":"Master Data"}</h1><p>{hi?"फैक्ट्री के जरूरी बेसिक रिकॉर्ड एक जगह प्रबंधित करें।":"Manage the core reference data used across factory operations."}</p></div><button className="primary-btn" onClick={startAdd}><Plus size={16}/>{hi?"नया रिकॉर्ड":"Add record"}</button></div>
    <div className="master-tabs">{kinds.map(k=><button key={k} aria-pressed={kind===k} className={kind===k?"selected":""} onClick={()=>{setKind(k);setPageNum(1);setEditing(null);setViewing(null);setNotice("");setConfirmDelete(null);}}>{hi?masterConfig[k].hi:masterConfig[k].en}<span>{records[k].length}</span></button>)}</div>
    <section className="panel master-list-panel"><div className="master-toolbar"><div><h2>{hi?config.hi:config.en}</h2><p>{hi?`${visible.length} रिकॉर्ड`:`${visible.length} records`}</p></div><label className="master-search"><SearchIcon size={16}/><input value={query} onChange={e=>{setQuery(e.target.value); setPageNum(1);}} placeholder={hi?"नाम या विवरण खोजें...":"Search name or details..."}/></label>{filterField && statusOptions.length > 1 && <select className="filter-select" aria-label={hi?"स्थिति से छाँटें":"Filter by status"} value={statusFilter} onChange={e=>{setStatusFilter(e.target.value); setPageNum(1);}}><option value="">{hi?"सभी स्थितियाँ":"All statuses"}</option>{statusOptions.map(o=><option key={o} value={o}>{o}</option>)}</select>}<button type="button" className="secondary-btn" onClick={()=>downloadCsv(`stonexa-masters-${kind}.csv`, config.fields.map(f=>hi?f.hi:f.en), visible.map(row=>config.fields.map(f=>String(row[f.key] ?? ""))))}>{hi?"CSV निर्यात":"Export CSV"}</button></div>
      {notice && <div className="master-notice" role="status"><Check size={15}/>{notice}</div>}
      <div className="master-table-wrap"><table className="master-table"><thead><tr>{config.fields.map(f=><th key={f.key} scope="col" onClick={()=>toggleSort(f.key)} title={hi?"सॉर्ट करें":"Sort"}>{hi?f.hi:f.en}{sortKey === f.key ? (sortDir === 1 ? " ▲" : " ▼") : ""}</th>)}<th scope="col">{hi?"एक्शन":"Actions"}</th></tr></thead><tbody>{paged.map(row=><tr key={row.id}>{config.fields.map(f=><td key={f.key}>{String(row[f.key]??"—")}</td>)}<td><div className="master-row-actions">{confirmDelete===row.id ? <><span className="master-confirm-text">{hi?"हटाएं?":"Delete?"}</span><button onClick={()=>remove(row)} aria-label={`${hi?"हटाएं":"Delete"}: ${String(row.name??row.id)}`}><Check size={15}/></button><button onClick={()=>setConfirmDelete(null)} aria-label={hi?"रद्द करें":"Cancel"}><X size={15}/></button></> : <><button onClick={()=>setViewing(row)} aria-label={`${hi?"देखें":"View"}: ${String(row.name??row.id)}`}><Eye size={15}/></button>{canDo(role, "masters", "edit") && <button onClick={()=>startEdit(row)} aria-label={`${hi?"संपादित करें":"Edit"}: ${String(row.name??row.id)}`}><Pencil size={15}/></button>}{canDo(role, "masters", "delete") && <button onClick={()=>setConfirmDelete(row.id)} aria-label={`${hi?"हटाएं":"Delete"}: ${String(row.name??row.id)}`}><Trash2 size={15}/></button>}</>}</div></td></tr>)}{paged.length===0&&<tr><td colSpan={config.fields.length+1} className="master-empty">{hi?"कोई रिकॉर्ड नहीं मिला।":"No records found."}</td></tr>}</tbody></table></div>
      <div className="module-records-foot"><span>{hi?`${visible.length} रिकॉर्ड`:`${visible.length} records`}</span><span className="page-controls"><button type="button" className="text-link" disabled={safePage <= 1} onClick={()=>setPageNum(safePage - 1)}>{hi?"पिछला":"Prev"}</button><span>{hi?`पृष्ठ ${safePage}/${totalPages}`:`Page ${safePage}/${totalPages}`}</span><button type="button" className="text-link" disabled={safePage >= totalPages} onClick={()=>setPageNum(safePage + 1)}>{hi?"अगला":"Next"}</button></span></div>
    </section>
    {editing && <div className="master-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setEditing(null);}}><form className="master-modal" role="dialog" aria-modal="true" aria-label={hi?"रिकॉर्ड फॉर्म":"Record form"} onSubmit={save} onKeyDown={trapTab}><div className="master-modal-head"><div><h2>{editing.id? (hi?"रिकॉर्ड संपादित करें":"Edit record"):(hi?"नया रिकॉर्ड जोड़ें":"Add new record")}</h2><p>{hi?config.hi:config.en}</p></div><button type="button" className="icon-btn" aria-label={hi?"बंद करें":"Close"} onClick={()=>setEditing(null)}><X size={18}/></button></div><div className="master-form-grid">{config.fields.map(f=><label key={f.key}>{hi?f.hi:f.en}<input autoFocus={f.key===config.fields[0].key} value={form[f.key]??""} placeholder={f.placeholder} onChange={e=>setForm(old=>({...old,[f.key]:e.target.value}))} required={f.key==="name"}/></label>)}</div>{notice&&<p className="master-form-error">{notice}</p>}<div className="master-modal-actions"><button type="button" className="secondary-btn" onClick={()=>setEditing(null)}>{hi?"रद्द करें":"Cancel"}</button><button type="submit" className="primary-btn"><Save size={15}/>{hi?"सेव करें":"Save record"}</button></div><small>{hi?"डेमो डेटा इस ब्राउज़र में सेव होता है; अभी सर्वर से कनेक्ट नहीं है।":"Demo records are stored in this browser only; no server connection yet."}</small></form></div>}
    {viewing && <div className="master-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setViewing(null);}}><div className="master-modal" role="dialog" aria-modal="true" aria-label={hi?"रिकॉर्ड विवरण":"Record details"}><div className="master-modal-head"><div><h2>{String(viewing.name??viewing.id)}</h2><p>{hi?config.hi:config.en}</p></div><button type="button" className="icon-btn" aria-label={hi?"बंद करें":"Close"} onClick={()=>setViewing(null)}><X size={18}/></button></div><div className="detail-list">{config.fields.map(f=><div key={f.key}><span>{hi?f.hi:f.en}</span><b>{String(viewing[f.key]??"—")}</b></div>)}</div>{readActivity(String(viewing.name ?? viewing.id)).length > 0 && <div className="activity-box"><h3>{hi?"गतिविधि":"Activity"}</h3>{readActivity(String(viewing.name ?? viewing.id)).map((a,i)=><p key={i}>{a.action} · {new Date(a.at).toLocaleString()}</p>)}</div>}<div className="master-modal-actions"><button type="button" className="primary-btn" onClick={()=>setViewing(null)}>{hi?"ठीक है":"Got it"}</button></div></div></div>}
  </div>;
}
