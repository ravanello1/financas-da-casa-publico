"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireHouseholdAccess } from "@/lib/auth/authorization";
import {
  commitInbox, createInboxToken, dismissInboxItems, previewInbox, revokeInboxToken,
  type InboxCommitResult, type InboxPreview,
} from "@/server/finance";
import { FinanceError } from "@/server/finance/money";

export type InboxActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

const choiceSchema = z.object({ creditCardId: z.uuid().optional(), closingDay: z.number().int().min(1).max(31).optional() }).strict();
const cardsSchema = z.record(z.string().max(160), choiceSchema).refine((value) => Object.keys(value).length <= 10);
const sourceSchema = z.string().regex(/^[a-z0-9-]{1,40}$/u);
const previewSchema = z.record(sourceSchema, cardsSchema).refine((value) => Object.keys(value).length <= 10).default({});
const commitSchema = z.object({ source: sourceSchema, cards: cardsSchema.default({}) }).strict();
const dismissSchema = z.array(z.uuid()).min(1).max(300);

async function run<T>(operation: () => Promise<T>): Promise<InboxActionResult<T>> {
  try {
    return { ok: true, data: await operation() };
  } catch (error) {
    if (error instanceof FinanceError) return { ok: false, error: error.message };
    throw error;
  }
}

const refresh = () => {
  revalidatePath("/familias/[householdId]/caixa-de-entrada", "page");
  revalidatePath("/familias/[householdId]/meses/[monthId]", "page");
};

export async function previewInboxAction(householdId: string, input: unknown): Promise<InboxActionResult<InboxPreview>> {
  const context = await requireHouseholdAccess(householdId);
  const parsed = previewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Escolha de cartão inválida." };
  return run(() => previewInbox(context, parsed.data));
}

export async function commitInboxAction(householdId: string, input: unknown): Promise<InboxActionResult<InboxCommitResult>> {
  const context = await requireHouseholdAccess(householdId);
  const parsed = commitSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Atualize a página e tente novamente." };
  const result = await run(() => commitInbox(context, parsed.data));
  if (result.ok) refresh();
  return result;
}

export async function dismissInboxAction(householdId: string, input: unknown): Promise<InboxActionResult<number>> {
  const context = await requireHouseholdAccess(householdId);
  const parsed = dismissSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Escolha os itens para descartar." };
  const result = await run(() => dismissInboxItems(context, parsed.data));
  if (result.ok) refresh();
  return result;
}

export async function createInboxTokenAction(householdId: string, label: unknown): Promise<InboxActionResult<{ token: string }>> {
  const context = await requireHouseholdAccess(householdId, ["OWNER"]);
  if (typeof label !== "string") return { ok: false, error: "Dê um nome à chave." };
  const result = await run(async () => ({ token: (await createInboxToken(context, label)).token }));
  if (result.ok) revalidatePath("/familias/[householdId]/caixa-de-entrada", "page");
  return result;
}

export async function revokeInboxTokenAction(householdId: string, tokenId: unknown): Promise<InboxActionResult<null>> {
  const context = await requireHouseholdAccess(householdId, ["OWNER"]);
  if (typeof tokenId !== "string") return { ok: false, error: "Chave não encontrada." };
  const result = await run(async () => { await revokeInboxToken(context, tokenId); return null; });
  if (result.ok) revalidatePath("/familias/[householdId]/caixa-de-entrada", "page");
  return result;
}
