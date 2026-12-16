import { signOut } from "@/auth";

export function SignOutButton() {
  return <form action={async () => {
    "use server";
    await signOut({ redirectTo: "/entrar" });
  }}><button className="text-link" type="submit">Sair</button></form>;
}
