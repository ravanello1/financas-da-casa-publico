"use client";

import { useState, useTransition } from "react";
import type { InboxTokenDto } from "@/server/finance";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
const when = (value: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(value));

/** OWNER only: keys that let an automatic sender deliver bank transactions to the inbox. */
export function InboxTokens({ tokens, endpoint, create, revoke }: {
  tokens: InboxTokenDto[]; endpoint: string;
  create: (label: string) => Promise<Result<{ token: string }>>;
  revoke: (tokenId: string) => Promise<Result<null>>;
}) {
  const [label, setLabel] = useState("Belvo");
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = () => startTransition(async () => {
    setError(null);
    const result = await create(label);
    if (result.ok) setCreated(result.data.token);
    else setError(result.error);
  });

  const remove = (id: string) => startTransition(async () => {
    setError(null);
    const result = await revoke(id);
    if (!result.ok) setError(result.error);
  });

  return <details className="bank-inbox-keys">
    <summary>Envio automático (chaves)</summary>
    <p>Quem tiver uma chave consegue colocar movimentações nesta caixa de entrada, mas não lançá-las nem ler dados da família. Envie um <code>POST</code> com o arquivo JSON do Open Finance para:</p>
    <p className="bank-inbox-endpoint"><code>{endpoint}</code></p>
    <p>com o cabeçalho <code>Authorization: Bearer &lt;chave&gt;</code>.</p>
    {error ? <p role="alert">{error}</p> : null}
    {created ? <div className="bank-inbox-new-key" role="status">
      <p><strong>Copie a chave agora.</strong> Ela não será mostrada de novo.</p>
      <input readOnly value={created} aria-label="Nova chave" onFocus={(event) => event.currentTarget.select()} />
    </div> : null}
    {tokens.length ? <ul className="open-finance-rows">{tokens.map((token) => <li key={token.id}>
      <span><strong>{token.label}</strong><small>Criada em {when(token.createdAt)} · {token.lastUsedAt ? `último envio ${when(token.lastUsedAt)}` : "nunca usada"}</small></span>
      <button className="bank-inbox-dismiss" type="button" disabled={pending} onClick={() => remove(token.id)}>Revogar</button>
    </li>)}</ul> : <p>Nenhuma chave ativa.</p>}
    <div className="bank-inbox-key-form">
      <label>Nome da chave<input value={label} maxLength={80} onChange={(event) => setLabel(event.currentTarget.value)} disabled={pending} /></label>
      <button className="button" type="button" onClick={submit} disabled={pending || !label.trim()}>Criar chave</button>
    </div>
  </details>;
}
