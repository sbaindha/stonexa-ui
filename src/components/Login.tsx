import { useState } from "react";
import { ArrowUpRight, Check, Eye, EyeOff, Globe2, ShieldCheck } from "lucide-react";
import type { Language } from "../types";
import { copy } from "../copy";

export function Login({language,setLanguage,onLogin}:{language:Language;setLanguage:(v:Language)=>void;onLogin:()=>void}) {
  const t=copy[language];
  const [showPassword,setShowPassword]=useState(false);
  return <div className="login-page">
    <div className="login-art">
      <div className="login-brand"><div className="brand-mark">S</div><strong>STONEXA</strong></div>
      <div className="login-art-copy">{language === "hi" ? <><span>स्टोन उद्योग प्रबंधन</span><h1>फैक्ट्री चलाएँ।<br/>स्पष्टता के साथ।</h1><p>प्रोडक्शन, इन्वेंटरी और बिजनेस ऑपरेशंस के लिए एक जुड़ा वर्कस्पेस।</p></> : <><span>STONE INDUSTRY MANAGEMENT</span><h1>Run your factory.<br/>With clarity.</h1><p>One connected workspace for production, inventory and business operations.</p></>}<ul className="login-art-points">{(language === "hi" ? ["ब्लॉक से स्लैब तक पूरी ट्रैकिंग", "खरीद, उत्पादन और भुगतान एक जगह", "Owner, Supervisor और Worker व्यू"] : ["Complete tracking from block to slab", "Purchase, production and payments in one place", "Owner, Supervisor and Worker views"]).map(p => <li key={p}><Check size={17}/>{p}</li>)}</ul></div>
      <div className="login-art-foot">© {new Date().getFullYear()} Stonexa ERP</div>
    </div>
    <div className="login-form-wrap">
      <button type="button" className="language-btn login-language" onClick={()=>setLanguage(language==="en"?"hi":"en")} aria-label={language === "hi" ? "Switch language to English" : "भाषा हिंदी करें"}><Globe2 size={16}/>{language.toUpperCase()}</button>
      <form className="login-form" onSubmit={e=>{e.preventDefault();onLogin();}}>
        <div className="eyebrow"><ShieldCheck size={14}/> {language === "hi" ? "डेमो वर्कस्पेस" : "DEMO WORKSPACE"}</div>
        <h2>{t.login}</h2><p>{t.loginSub}</p>
        <label htmlFor="login-email">{t.email}</label>
        <input id="login-email" type="email" required autoComplete="username" placeholder="admin@stonexa.in" />
        <label htmlFor="login-password">{t.password}</label>
        <div className="password-field"><input id="login-password" type={showPassword?"text":"password"} required autoComplete="current-password" placeholder="••••••••"/><button type="button" className="password-toggle" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword ? (language === "hi" ? "पासवर्ड छिपाएँ" : "Hide password") : (language === "hi" ? "पासवर्ड दिखाएँ" : "Show password")} aria-pressed={showPassword}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div>
        <button className="primary-btn login-submit" type="submit">{t.continue}<ArrowUpRight size={16}/></button>
        <small>{t.demo}</small>
      </form>
    </div>
  </div>;
}
