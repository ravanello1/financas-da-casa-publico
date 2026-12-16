"use client";

import { useRouter } from "next/navigation";

export function VisualPreference({ current }: { current: "classic" | "new" }) {
  const router = useRouter();
  return <section className="visual-preference panel" aria-label="Aparência do aplicativo">
    <div>
      <span className="eyebrow">Aparência</span>
      <h2>Visual do aplicativo</h2>
      <p>Alterne entre o visual atual e a nova proposta quando quiser.</p>
    </div>
    <label className="visual-preference__control">
      <span>{current === "new" ? "Novo visual" : "Visual atual"}</span>
      <input
        type="checkbox"
        role="switch"
        aria-label="Usar novo visual"
        checked={current === "new"}
        onChange={(event) => {
          const value = event.currentTarget.checked ? "new" : "classic";
          document.cookie = `financas_visual=${value}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
          document.documentElement.dataset.visual = value;
          router.refresh();
        }}
      />
      <span className="visual-preference__track" aria-hidden="true" />
    </label>
  </section>;
}
