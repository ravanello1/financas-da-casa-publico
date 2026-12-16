"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

type NavigationLinkProps = Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & {
  href: string;
};

function pageKey(url: URL) {
  const query = new URLSearchParams(url.search);
  query.delete("sucesso");
  query.delete("erro");
  if (query.get("visao") === "mensal") query.delete("visao");
  query.sort();
  return `${url.origin}${url.pathname}?${query.toString()}${url.hash}`;
}

export function NavigationLink({ href, ...props }: NavigationLinkProps) {
  return (
    <Link
      {...props}
      href={href}
      onNavigate={(event) => {
        const current = new URL(window.location.href);
        const destination = new URL(href, current);
        if (pageKey(current) === pageKey(destination)) event.preventDefault();
      }}
    />
  );
}
