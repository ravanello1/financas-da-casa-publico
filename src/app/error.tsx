"use client";
import { NavigationLink as Link } from "@/components/navigation-link";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="auth-page"><section className="auth-card"><h1>Não foi possível concluir</h1><p>Tente novamente em instantes. Se o problema continuar, avise o responsável pela família.</p><button className="button button--primary" onClick={reset}>Tentar novamente</button><Link className="text-link" href="/">Voltar ao início</Link></section></main>;
}
