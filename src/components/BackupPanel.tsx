import { useRef, useState } from "react";
import { Download, Upload, ShieldCheck } from "lucide-react";
import type { Language } from "../types";
import { createLocalBackup, restoreLocalBackup } from "../storageBackup";

export function BackupPanel({ language }: { language: Language }) {
  const hi = language === "hi";
  const fileRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(false);
  const exportBackup = () => {
    try {
      const backup = createLocalBackup(window.localStorage);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `stonexa-backup-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setError(false);
      setNotice(hi ? "Backup फ़ाइल तैयार है। इसे सुरक्षित स्थान पर रखें।" : "Backup file created. Store it in a safe location.");
    } catch {
      setError(true);
      setNotice(hi ? "Backup export नहीं हो सका। Browser storage access जाँचें।" : "Backup export failed. Check browser storage access.");
    }
  };
  const importBackup = async (file?: File) => {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) { setError(true); setNotice(hi ? "Backup फ़ाइल 20 MB से बड़ी है।" : "Backup file is larger than 20 MB."); if (fileRef.current) fileRef.current.value = ""; return; }
    if (!window.confirm(hi ? "Restore करने से वर्तमान STONEXA local data replace होगा। पहले current data का backup लें। जारी रखें?" : "Restoring will replace current STONEXA local data. Export a backup first. Continue?")) { if (fileRef.current) fileRef.current.value = ""; return; }
    try {
      const result = restoreLocalBackup(await file.text(), window.localStorage);
      setError(!result.ok);
      setNotice(result.ok ? (hi ? `${result.restored} storage records restore हुए। कृपया app reload करें।` : `${result.restored} storage records restored. Reload the app to apply them.`) : (result.error || "Restore failed."));
      if (result.ok) window.setTimeout(() => window.location.reload(), 900);
    } catch {
      setError(true);
      setNotice(hi ? "Backup फ़ाइल पढ़ी नहीं जा सकी।" : "Could not read the backup file.");
    } finally { if (fileRef.current) fileRef.current.value = ""; }
  };
  return <section className="panel module-records" aria-labelledby="backup-panel-title">
    <div className="module-records-head"><div><h2 id="backup-panel-title">{hi ? "Local Data Backup & Restore" : "Local Data Backup & Restore"}</h2><p>{hi ? "इस browser में मौजूद STONEXA records का backup लें या पहले से बने backup को restore करें।" : "Export STONEXA records stored in this browser or restore a previously exported backup."}</p></div><ShieldCheck size={20}/></div>
    <div className="backup-actions">
      <button type="button" className="secondary-btn" onClick={exportBackup}><Download size={15}/>{hi ? "Backup डाउनलोड करें" : "Download backup"}</button>
      <button type="button" className="secondary-btn" onClick={() => fileRef.current?.click()}><Upload size={15}/>{hi ? "Backup Restore करें" : "Restore backup"}</button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={event => void importBackup(event.target.files?.[0])}/>
    </div>
    {notice && <p className={`module-notice ${error ? "is-error" : ""}`} role={error ? "alert" : "status"}>{notice}</p>}
    <p className="module-records-foot">{hi ? "Restore वर्तमान STONEXA local data को backup data से replace करता है। Login session शामिल नहीं होता। यह browser backup है, server/cloud backup नहीं।" : "Restore replaces current STONEXA local data with the backup contents. Login session is excluded. This is a browser backup, not a server/cloud backup."}</p>
  </section>;
}
