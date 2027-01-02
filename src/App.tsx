import { Component, Suspense, lazy, useEffect, useRef, useState, type ReactNode } from "react";
import { Bell, ChevronsLeft, ChevronsRight, Globe2, LogOut, Menu, Search, ShieldCheck, X, CircleHelp, Moon, Sun } from "lucide-react";
import { copy } from "./copy";
import { readThemePreference, writeThemePreference } from "./themePreference";
import { moduleDemo, navGroups, readApprovals, readStoredRowsOrSeed } from "./data";
import { Toast } from "./components/ui";
import { SupervisorDashboard, Dashboard } from "./components/Dashboard";
import { Login } from "./components/Login";
import Modal from "./components/Modal";
const WorkerHome = lazy(() => import("./components/Worker").then(m => ({ default: m.WorkerHome })));
const ProductionTask = lazy(() => import("./components/Worker").then(m => ({ default: m.ProductionTask })));
const MastersWorkspace = lazy(() => import("./components/Masters").then(m => ({ default: m.MastersWorkspace })));
const ModuleWorkspace = lazy(() => import("./components/Modules").then(m => ({ default: m.ModuleWorkspace })));
const FinanceWorkspace = lazy(() => import("./components/FinanceWorkspace").then(m => ({ default: m.FinanceWorkspace })));
const PurchaseWorkspace = lazy(() => import("./components/PurchaseWorkspace").then(m => ({ default: m.PurchaseWorkspace })));
import type { Language, Page, Role } from "./types";

const ALL_PAGES: Page[] = ["dashboard", "worker", "production", "masters", "purchase", "blockYard", "polishing", "slabInventory", "quality", "sales", "accounting", "reports", "users", "maintenance", "settings", "edgeCutting", "tileInventory", "quotations", "invoices", "dispatch", "enquiries", "attendance", "payroll", "ledger", "gst", "roles", "auditLog", "company", "rawMaterial", "planning", "costing", "productionOrders", "stockMovements", "productionDashboard", "unpolishedStock", "finishedSlabs", "warehouses", "stockAdjustment", "remnants", "costReconciliation", "cuttingPlan", "cuttingEntry", "stockTransfer", "blockCosting", "cutToSize", "supplierBills", "branches", "productionBatches", "workerPerformance", "chartOfAccounts", "financialStatements", "bankReconciliation", "productionCostReconciliation", "inventoryLedger", "journal", "paymentVoucher", "receiptVoucher", "contraVoucher", "approvals"];
function restrictPage(role: Role, p: Page): Page { return role === "worker" ? (p === "worker" || p === "production" ? p : "worker") : (p === "worker" ? "dashboard" : p); }
function pageFromHash(): Page | null { const id = window.location.hash.replace(/^#\/?/, ""); return ALL_PAGES.find(p => p === id) ?? null; }

function App() {
  const [theme, setTheme] = useState(readThemePreference);
  useEffect(() => { document.documentElement.dataset.theme = theme; writeThemePreference(theme); }, [theme]);
  const [session] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("stonexa-session-v1") ?? "null") as { loggedIn?: unknown; role?: unknown; language?: unknown; page?: unknown } | null;
      const role: Role = raw?.role === "supervisor" || raw?.role === "worker" ? raw.role : "owner";
      const rawPage = raw?.page;
      const page: Page = restrictPage(role, ALL_PAGES.includes(rawPage as Page) ? (rawPage as Page) : "dashboard");
      return { loggedIn: raw?.loggedIn === true, role, language: raw?.language === "hi" || (raw?.language !== "en" && role === "worker") ? "hi" as Language : "en" as Language, page };
    } catch { return { loggedIn: false, role: "owner" as Role, language: "en" as Language, page: "dashboard" as Page }; }
  });
  const [language, setLanguage] = useState<Language>(session.language);
  const [role, setRole] = useState<Role>(session.role);
  const [page, setPage] = useState<Page>(() => restrictPage(session.role, pageFromHash() ?? session.page));
  const [loggedIn, setLoggedIn] = useState(session.loggedIn);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notice, setNotice] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [closed, setClosed] = useState<string[]>([]);
  const [helpOpen, setHelpOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const firstPageRun = useRef(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const t = copy[language];

  useEffect(() => { document.documentElement.lang = language === "hi" ? "hi" : "en"; }, [language]);
  useEffect(() => { try { localStorage.setItem("stonexa-session-v1", JSON.stringify({ loggedIn, role, language, page })); } catch { /* storage unavailable */ } }, [loggedIn, role, language, page]);
  useEffect(() => { setNotice(""); }, [page]);
  // Hash routing: title + URL per page, browser Back/Forward support, focus moves to main.
  useEffect(() => {
    if (!loggedIn) return;
    document.title = `${page === "settings" ? t.settingsPage : (t[page] ?? page)} · Stonexa ERP`;
    const target = `#/${page}`;
    if (window.location.hash !== target) { try { window.history.pushState(null, "", target); } catch { /* hash routing unavailable */ } }
    if (firstPageRun.current) { firstPageRun.current = false; return; }
    mainRef.current?.focus({ preventScroll: true });
    document.querySelector(".content")?.scrollTo({ top: 0 });
    window.scrollTo(0, 0);
  }, [page, loggedIn, language]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onHash = () => { const p = pageFromHash(); if (!p) return; const next = restrictPage(role, p); setPage(cur => (cur === next ? cur : next)); setMobileMenu(false); };
    window.addEventListener("hashchange", onHash);
    window.addEventListener("popstate", onHash);
    return () => { window.removeEventListener("hashchange", onHash); window.removeEventListener("popstate", onHash); };
  }, [role]);
  useEffect(() => { const nav = navRef.current; const item = nav?.querySelector<HTMLElement>(".nav-item.active"); if (nav && item) { nav.scrollTop += item.getBoundingClientRect().top - nav.getBoundingClientRect().top - nav.clientHeight / 2 + item.clientHeight / 2; } }, [page]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setMobileMenu(false); setShowNotifications(false); setHelpOpen(false); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (!showNotifications) return;
    const onDown = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest(".notification-wrap")) setShowNotifications(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setShowNotifications(false); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [showNotifications]);
  useEffect(() => {
    if (!helpOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setHelpOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [helpOpen]);

  const roleName = role === "owner" ? t.owner : role === "supervisor" ? t.supervisor : t.operator;
  const pendingCount = readApprovals().filter(a => a.status === "Pending").length;
  const visibleNavGroups = navGroups.map(group => ({ ...group, items: group.items.filter(item => item.roles.includes(role)) })).filter(group => group.items.length > 0);
  const searchSuggestions = searchQuery.trim() ? visibleNavGroups.flatMap(g => g.items).filter(it => t[it.label].toLowerCase().includes(searchQuery.trim().toLowerCase()) || it.id.toLowerCase().includes(searchQuery.trim().toLowerCase())).slice(0, 6) : [];

  const handleRoleChange = (nextRole: Role) => {
    setRole(nextRole);
    setPage(nextRole === "worker" ? "worker" : "dashboard");
    setMobileMenu(false);
  };

  if (!loggedIn) {
    return <Login language={language} setLanguage={setLanguage} onLogin={() => setLoggedIn(true)} />;
  }

  return (
    <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
      <a className="skip-link" href="#main-content">{language === "hi" ? "मुख्य सामग्री पर जाएँ" : "Skip to main content"}</a>
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">S</div>
          <div><strong>STONEXA</strong><span>FACTORY ERP</span></div>
          <button type="button" className="icon-btn collapse-toggle" onClick={() => setCollapsed(c => !c)} aria-expanded={!collapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{collapsed ? <ChevronsRight size={18}/> : <ChevronsLeft size={18}/>}</button>
          <button type="button" className="icon-btn close-menu" onClick={() => setMobileMenu(false)} aria-label="Close menu"><X size={18}/></button>
        </div>
        <div className="nav-caption">{t.menu}</div>
        <nav className="side-nav" ref={navRef} aria-label={language === "hi" ? "मुख्य नेविगेशन" : "Main navigation"}>
          {visibleNavGroups.map(group => <section className={`nav-group ${closed.includes(group.title) && !group.items.some(i => i.id === page) ? "nav-closed" : ""}`} key={group.title}>
            {role === "worker" ? null : <button type="button" className="nav-group-title" aria-expanded={!closed.includes(group.title) || group.items.some(i => i.id === page)} onClick={() => setClosed(c => c.includes(group.title) ? c.filter(x => x !== group.title) : [...c, group.title])}>{group.title}<span aria-hidden="true">▾</span></button>}
            {group.items.map(item => {
              const Icon = item.icon;
              return <button type="button" key={item.id} aria-current={page === item.id ? "page" : undefined} aria-label={t[item.label]} title={t[item.label]} className={`nav-item ${page === item.id ? "active" : ""}`} onClick={() => {setPage(item.id); setMobileMenu(false);}}>
                <Icon size={18}/><span>{t[item.label]}</span>{page === item.id && <span className="nav-indicator"/>}
              </button>;
            })}
          </section>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="user-mini"><div className="avatar">SA</div><div className="user-mini-text"><b>{language === "hi" ? "स्टोनएक्सा एडमिन" : "Stonexa Admin"}</b><small>{roleName}</small></div><button type="button" className="bottom-action" aria-label={t.help} title={t.help} onClick={() => setHelpOpen(true)}><CircleHelp size={17}/></button><button type="button" className="bottom-action" aria-label={t.signOut} title={t.signOut} onClick={() => { setLoggedIn(false); setPage("dashboard"); setRole("owner"); setMobileMenu(false); setShowNotifications(false); }}><LogOut size={17}/></button></div>
        </div>
      </aside>

      {mobileMenu && <button type="button" className="scrim" aria-label="Close navigation" onClick={() => setMobileMenu(false)}/>}

      <main className="main-area" id="main-content" tabIndex={-1} ref={mainRef}>
        <header className="topbar">
          <div className="top-left">
            <button type="button" className="icon-btn mobile-menu-btn" onClick={() => setMobileMenu(true)} aria-expanded={mobileMenu} aria-label="Open menu"><Menu size={20}/></button>
            <div className="breadcrumb"><span>{t.workspace}</span><b>/</b><strong>{page === "settings" ? t.settingsPage : t[page]}</strong></div>
          </div>
          <div className="top-actions">
            <div className="search-box"><Search size={16}/><input ref={searchRef} aria-label={t.search} placeholder={t.search} value={searchQuery} onChange={e => { setSearchQuery(e.target.value); setSearchOpen(true); }} onFocus={() => setSearchOpen(true)} onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)} onKeyDown={e => { if (e.key !== "Enter") return; const q = e.currentTarget.value.trim().toLowerCase(); if (!q) return; const hit = visibleNavGroups.flatMap(g => g.items).find(it => t[it.label].toLowerCase().includes(q) || it.id.toLowerCase().includes(q)); if (hit) { setPage(hit.id); setMobileMenu(false); setSearchQuery(""); setSearchOpen(false); } else { let bpHit = false; try { const rawBp: unknown = JSON.parse(localStorage.getItem("stonexa-block-purchase-drafts-v1") ?? "[]"); if (Array.isArray(rawBp)) bpHit = rawBp.some((d: unknown) => { const row = d as { id?: unknown; supplier?: unknown; vehicleNo?: unknown; blocks?: { permanentBlockId?: unknown }[]; supplierBills?: { invoiceNo?: unknown }[]; supplierBill?: { invoiceNo?: unknown } }; return [row.id, row.supplier, row.vehicleNo, (row.blocks || []).map(b => b.permanentBlockId).join(" "), (row.supplierBills || []).map(b => b.invoiceNo).join(" "), row.supplierBill?.invoiceNo || ""].join(" ").toLowerCase().includes(q); }); } catch { bpHit = false; } if (bpHit) { setPage("purchase" as Page); setMobileMenu(false); setSearchQuery(""); setSearchOpen(false); } else for (const [key, demo] of Object.entries(moduleDemo)) { const rows = readStoredRowsOrSeed(`stonexa-module-${key}-v1`, ((demo as { rows?: string[][] } | undefined)?.rows ?? []).map(r => [...r])); if (rows.some(r => String(r[0] ?? "").toLowerCase().includes(q))) { setPage(key as Page); setMobileMenu(false); setSearchQuery(""); setSearchOpen(false); break; } } } }} /><kbd>Ctrl K</kbd>{searchOpen && searchSuggestions.length > 0 && <div className="search-suggestions" role="listbox">{searchSuggestions.map(it => { const Icon = it.icon; return <button type="button" role="option" aria-selected={false} key={it.id} onMouseDown={e => { e.preventDefault(); setPage(it.id); setMobileMenu(false); setSearchQuery(""); setSearchOpen(false); }}><Icon size={15}/><span>{t[it.label]}</span></button>; })}</div>}</div>
            <button type="button" className="language-btn" aria-label="Toggle dark mode" onClick={() => setTheme(t => (t === "dark" ? "light" : "dark"))}>{theme === "dark" ? <Sun size={16}/> : <Moon size={16}/>}</button><button type="button" className="language-btn" aria-label={language === "hi" ? "HI — भाषा English करें" : "EN — Switch language to Hindi"} onClick={() => setLanguage(language === "en" ? "hi" : "en")}><Globe2 size={16}/>{language.toUpperCase()}</button>
            <div className="notification-wrap"><button type="button" className="icon-btn notification-btn" aria-expanded={showNotifications} onClick={() => setShowNotifications(v => !v)} aria-label={t.notifications}><Bell size={18}/><i/></button>{showNotifications && <div className="notification-pop"><strong>{t.notifications}</strong><p>{t.notifBatch}</p><p>{t.notifPo}</p>{pendingCount > 0 && <p>{language === "hi" ? `${pendingCount} लंबित अनुमोदन` : `${pendingCount} pending approvals`}</p>}</div>}</div>
            <div className="top-avatar">SA</div>
          </div>
        </header>

        <div className="content">
          <div className="role-toolbar">
            <span><ShieldCheck size={15}/> {t.role}</span>
            <select value={role} onChange={e => handleRoleChange(e.target.value as Role)} aria-label={t.role}>
              <option value="owner">{t.owner}</option><option value="supervisor">{t.supervisor}</option><option value="worker">{t.operator}</option>
            </select>
            <span className="demo-note">{language === "hi" ? (role === "owner" ? "पूरा फैक्ट्री एक्सेस" : role === "supervisor" ? "प्रोडक्शन निगरानी एक्सेस" : "सिर्फ आवंटित काम") : (role === "owner" ? "Full factory access" : role === "supervisor" ? "Production monitoring access" : "Assigned tasks only")}</span>
          </div>
          {notice && <div className="demo-notice" role="status">{notice}</div>}
          <Suspense fallback={<div className="skeleton-wrap" role="status" aria-label={language === "hi" ? "लोड हो रहा है" : "Loading"}><div className="skeleton-block skeleton-head"/><div className="skeleton-row"><div className="skeleton-block"/><div className="skeleton-block"/><div className="skeleton-block"/></div><div className="skeleton-lines"><div className="skeleton-block"/><div className="skeleton-block"/><div className="skeleton-block"/><div className="skeleton-block"/></div></div>}>
          {page === "dashboard" && (role === "owner" ? <Dashboard t={t} language={language} role={role} onOpenProduction={() => setPage("production")} onOpenModule={(p) => setPage(p as Page)}/> : <SupervisorDashboard language={language} role={role} onOpenWorker={() => setPage("worker")} onOpenProduction={() => setPage("production")} onOpenModule={(p) => setPage(p as Page)}/>)}
          {page === "worker" && <WorkerHome t={t} language={language} role={role} onOpenTask={() => setPage("production")} onOpenModule={(p) => setPage(p)}/>}
          {page === "production" && <ProductionTask t={t} language={language} onBack={() => setPage(role === "worker" ? "worker" : "dashboard")}/>}{page === "masters" && <MastersWorkspace language={language} role={role}/>}{page === "purchase" && <PurchaseWorkspace key={page} language={language} role={role}/>}{["accounting", "ledger", "gst", "chartOfAccounts", "financialStatements", "bankReconciliation", "productionCostReconciliation", "inventoryLedger", "journal", "paymentVoucher", "receiptVoucher", "contraVoucher", "approvals"].includes(page) && <FinanceWorkspace key={page} page={page} language={language}/>} {!( ["dashboard", "worker", "production", "masters", "purchase", "accounting", "ledger", "gst", "chartOfAccounts", "financialStatements", "bankReconciliation", "productionCostReconciliation", "inventoryLedger", "journal", "paymentVoucher", "receiptVoucher", "contraVoucher", "approvals"] as string[]).includes(page) && <ModuleWorkspace key={page} t={t} page={page} role={role} language={language}/>}
          </Suspense>
          <footer className="footer"><span>© {new Date().getFullYear()} Stonexa ERP</span><span><span className="live-dot"/> {t.online}</span><span>v0.71.0</span></footer>
        </div>
      </main>
      <Toast/>{helpOpen && <Modal title={t.help} description={language === "hi" ? "Stonexa ERP डेमो के लिए मदद" : "Help for the Stonexa ERP demo"} ariaLabel={t.help} closeLabel={language === "hi" ? "बंद करें" : "Close"} onClose={()=>setHelpOpen(false)} footer={<button type="button" className="primary-btn" onClick={()=>setHelpOpen(false)}>{language === "hi" ? "ठीक है" : "Got it"}</button>}><div className="help-shortcuts"><p><kbd>Ctrl/⌘ K</kbd> {language === "hi" ? "मॉड्यूल खोजने के लिए — लिखकर Enter दबाएँ" : "Search modules — type and press Enter"}</p><p>{language === "hi" ? "ऊपर रोल बदलकर Owner / Supervisor / Worker व्यू देख सकते हैं (UI प्रीव्यू)।" : "Use the role selector above to preview Owner / Supervisor / Worker views (UI preview)."}</p><p>{language === "hi" ? "रिकॉर्ड इस ब्राउज़र में सेव होते हैं; सर्वर कनेक्शन अभी नहीं है।" : "Records are saved in this browser only; no server connection yet."}</p></div></Modal>}
    </div>
  );
}

class ErrorBoundary extends Component<{children: ReactNode}, {hasError: boolean}> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  render() {
    if (this.state.hasError) {
      let hi = false;
      try { hi = (JSON.parse(localStorage.getItem("stonexa-session-v1") ?? "null") as { language?: unknown } | null)?.language === "hi"; } catch { /* storage unavailable */ }
      return <div className="error-fallback"><h1>{hi ? "कुछ गलत हो गया" : "Something went wrong"}</h1><p>{hi ? "कृपया पेज रीलोड करें।" : "Please reload the page."}</p><button type="button" onClick={() => window.location.reload()}>{hi ? "रीलोड करें" : "Reload"}</button></div>;
    }
    return this.props.children;
  }
}

export default function Root() {
  return <ErrorBoundary><App /></ErrorBoundary>;
}
