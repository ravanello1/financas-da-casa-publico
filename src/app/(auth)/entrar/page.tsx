import { signIn } from "@/auth";
import Image from "next/image";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const configured = Boolean(process.env.AUTH_SECRET && process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET && process.env.DATABASE_URL);

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="sign-in-title">
        <span className="auth-cat-mark"><Image src="/images/cat-header.jpg" width={256} height={256} alt="" /></span>
        <p className="auth-eyebrow">Finanças da família</p>
        <h1 id="sign-in-title"><span className="classic-only">Entrar</span><span className="new-only">As contas da sua casa.</span></h1>
        <p><span className="classic-only">Use sua conta Google para acessar o financeiro da sua família.</span><span className="new-only">Um lugar para organizar o mês, dividir os planos e acompanhar o que importa.</span></p>
        {error ? (
          <p role="alert">Não foi possível entrar. Use uma conta Google com e-mail verificado.</p>
        ) : null}
        <form
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/" });
          }}
        >
          <button type="submit" disabled={!configured}>Entrar com Google</button>
        </form>
        {!configured ? <p role="status">O acesso ainda está sendo preparado. Tente novamente mais tarde.</p> : null}
        <p className="auth-note">
          Para começar, peça ao responsável pela família um convite individual.
        </p>
      </section>
    </main>
  );
}
