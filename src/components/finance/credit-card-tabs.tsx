"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export function CreditCardTabs({ children, invoices, settings = false }: { children: ReactNode; invoices: ReactNode; settings?: boolean }) {
  const [tab, setTab] = useState(0);
  const id = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const labels = [settings ? "Cartões" : "Limites", "Faturas"];
  useEffect(() => {
    const syncHash = () => { if (location.hash === "#faturas") setTab(1); };
    const frame = requestAnimationFrame(syncHash);
    window.addEventListener("hashchange", syncHash);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("hashchange", syncHash); };
  }, []);
  return <div className="credit-tabs">
    <div className="credit-tabs__list" role="tablist" aria-label="Cartão de Crédito">
      {labels.map((label, index) => <button key={label} ref={(node) => { refs.current[index] = node; }} id={`${id}-tab-${index}`} type="button" role="tab" aria-selected={tab === index} aria-controls={`${id}-panel-${index}`} tabIndex={tab === index ? 0 : -1} onClick={() => setTab(index)} onKeyDown={(event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : (index + 1) % 2;
        setTab(next); refs.current[next]?.focus();
      }}>{label}</button>)}
    </div>
    {[children, invoices].map((panel, index) => <div key={index} role="tabpanel" id={`${id}-panel-${index}`} aria-labelledby={`${id}-tab-${index}`} hidden={tab !== index}>{panel}</div>)}
  </div>;
}
