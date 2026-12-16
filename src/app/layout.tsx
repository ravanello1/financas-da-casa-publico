import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import "./globals.css";
import "./visual-refresh.css";

const montserrat = localFont({
  src: "./fonts/montserrat-latin-variable.woff2",
  variable: "--font-montserrat",
  weight: "100 900",
  display: "swap",
  adjustFontFallback: false,
});

const roboto = localFont({
  src: "./fonts/roboto-latin-variable.woff2",
  variable: "--font-roboto",
  weight: "100 900",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Finanças da Casa",
  description: "Controle privado das finanças da família",
  appleWebApp: {
    capable: true,
    title: "Finanças da Casa",
    statusBarStyle: "default",
  },
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const visual = (await cookies()).get("financas_visual")?.value === "new" ? "new" : "classic";
  return (
    <html lang="pt-BR" data-visual={visual} className={`${montserrat.variable} ${roboto.variable}`}>
      <body>{children}</body>
    </html>
  );
}
