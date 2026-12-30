import { X } from "lucide-react";
import type { FormEvent, ReactNode } from "react";

type TrapEvent = { key: string; shiftKey: boolean; preventDefault: () => void; currentTarget: HTMLFormElement };

type ModalProps = {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  onClose: () => void;
  closeLabel?: string;
  children: ReactNode;
  footer?: ReactNode;
  footerNote?: ReactNode;
  headerExtra?: ReactNode;
  onHelp?: () => void;
  helpLabel?: string;
  className?: string;
  labelledBy?: string;
  describedBy?: string;
  ariaLabel?: string;
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
  onKeyDown?: (e: TrapEvent) => void;
};

export default function Modal({ title, description, icon, onClose, closeLabel, children, footer, footerNote, headerExtra, onHelp, helpLabel, className, labelledBy, describedBy, ariaLabel, onSubmit, onKeyDown }: ModalProps) {
  const shell = (
    <>
      <div className="app-modal-top">
        <div className="master-modal-head">
          {icon && <span className="app-modal-icon" aria-hidden="true">{icon}</span>}
          <div><h2 id={labelledBy}>{title}</h2>{description && <p id={describedBy}>{description}</p>}</div>
          {onHelp && <button type="button" className="icon-btn" aria-label={helpLabel ?? "Help"} onClick={onHelp}>?</button>}
          <button type="button" className="icon-btn" aria-label={closeLabel ?? "Close"} onClick={onClose}><X size={18} /></button>
        </div>
        {headerExtra}
      </div>
      <div className="app-modal-body">{children}</div>
      {(footer || footerNote) && (
        <div className="app-modal-footer">
          {footer && <div className="master-modal-actions">{footer}</div>}
          {footerNote && <small>{footerNote}</small>}
        </div>
      )}
    </>
  );
  const cls = `master-modal app-modal${className ? ` ${className}` : ""}`;
  const a11y = { role: "dialog", "aria-modal": true, "aria-label": labelledBy ? undefined : ariaLabel, "aria-labelledby": labelledBy, "aria-describedby": describedBy } as const;
  return (
    <div className="master-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      {onSubmit
        ? <form className={cls} {...a11y} tabIndex={-1} onSubmit={onSubmit} onKeyDown={onKeyDown} onInput={e => { const t = e.target as HTMLElement; t.classList?.remove("field-invalid"); t.removeAttribute?.("aria-invalid"); t.style?.removeProperty("border-color"); t.style?.removeProperty("box-shadow"); }}>{shell}</form>
        : <div className={cls} {...a11y} tabIndex={-1}>{shell}</div>}
    </div>
  );
}
