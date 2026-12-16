import { NavigationLink as Link } from "@/components/navigation-link";
export default function NotFoundPage() {
  return <main className="auth-page"><section className="auth-card"><h1>Página indisponível</h1><p>Este conteúdo não está disponível para sua conta.</p><Link className="button button--primary" href="/">Voltar ao início</Link></section></main>;
}
