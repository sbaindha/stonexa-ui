import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { FormEvent, KeyboardEvent, ReactNode } from "react";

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

const FOCUSABLE = "a[href],button:not([disabled]),input:not([disabled]):not([type='hidden']),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex='-1'])";

function getVisibleFocusable(dialog: HTMLElement): HTMLElement[] {
  return [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(element =>
    !element.hasAttribute("hidden") &&
    element.getAttribute("aria-hidden") !== "true" &&
    element.getAttribute("aria-disabled") !== "true" &&
    element.getClientRects().length > 0
  );
}

export default function Modal({ title, description, icon, onClose, closeLabel, children, footer, footerNote, headerExtra, onHelp, helpLabel, className, labelledBy, describedBy, ariaLabel, onSubmit, onKeyDown }: ModalProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const divRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = formRef.current ?? divRef.current;
    if (!dialog) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const visibleFocusable = getVisibleFocusable(dialog);
    const preferredFocus = dialog.querySelector<HTMLElement>("[autofocus]");
    const initialFocus = preferredFocus && visibleFocusable.includes(preferredFocus) ? preferredFocus : visibleFocusable[0];
    (initialFocus ?? dialog).focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
      return;
    }
    if (event.key !== "Tab") return;
    if (onKeyDown && event.currentTarget instanceof HTMLFormElement) {
      onKeyDown(event as unknown as TrapEvent);
      return;
    }
    const dialog = formRef.current ?? divRef.current;
    if (!dialog) return;
    const focusable = getVisibleFocusable(dialog);
    if (!focusable.length) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  };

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
        ? <form ref={formRef} className={cls} {...a11y} tabIndex={-1} onSubmit={onSubmit} onKeyDown={handleKeyDown} onInput={e => { const t = e.target as HTMLElement; t.classList?.remove("field-invalid"); t.removeAttribute?.("aria-invalid"); t.style?.removeProperty("border-color"); t.style?.removeProperty("box-shadow"); }}>{shell}</form>
        : <div ref={divRef} className={cls} {...a11y} tabIndex={-1} onKeyDown={handleKeyDown}>{shell}</div>}
    </div>
  );
}
