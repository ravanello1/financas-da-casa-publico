import { NextResponse } from "next/server";

import { OPEN_FINANCE_MAX_BYTES } from "@/lib/finance/open-finance";
import { receiveInboxFile } from "@/server/finance";
import { FinanceError } from "@/server/finance/money";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status: number) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Receives a normalized bank file (format financas-da-casa/open-finance) from an automatic
 * sender authenticated by an inbox key. Items wait in the inbox until someone reviews them.
 */
export async function POST(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const token = /^Bearer (\S+)$/u.exec(authorization)?.[1];
  if (!token) return json({ error: "Envie a chave no cabeçalho Authorization: Bearer." }, 401);
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return json({ error: "Envie o arquivo como application/json." }, 415);
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > OPEN_FINANCE_MAX_BYTES) return json({ error: "Arquivo maior que 100 KB. Envie um período menor." }, 413);
  try {
    const result = await receiveInboxFile(token, await request.text());
    return json(result, 200);
  } catch (error) {
    if (error instanceof FinanceError) return json({ error: error.message }, error.status);
    console.error("Inbox receive failed", error instanceof Error ? error.name : "unknown");
    return json({ error: "Não foi possível receber o arquivo." }, 500);
  }
}
