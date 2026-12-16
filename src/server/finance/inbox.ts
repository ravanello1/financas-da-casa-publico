import { createHash, randomBytes } from "node:crypto";
import { InboxItemStatus, Prisma, type InboxCard, type InboxItem } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  deduplicationKey, OPEN_FINANCE_FORMAT, OPEN_FINANCE_VERSION, openFinanceFileSchema, parseOpenFinanceFile,
  type OpenFinanceFile, type OpenFinanceTransaction,
} from "@/lib/finance/open-finance";
import { audit, requireMember, writeTransaction } from "./common";
import { FinanceError, validateId } from "./money";
import { applyPlan, buildPlan, previewFromPlan, type OpenFinanceCardChoice, type OpenFinanceCommitResult, type OpenFinancePreview } from "./open-finance";
import type { AuthorizedHouseholdContext } from "./types";

/** Pending items reviewed at once; keeps the preview and the transaction small. */
export const INBOX_BATCH = 300;
const TOKEN_PREFIX = "fdc_";
const IMPORTABLE_KINDS = new Set<OpenFinanceTransaction["kind"]>(["CASH", "CARD_PURCHASE"]);

type Db = Prisma.TransactionClient;

export type InboxTokenDto = { id: string; label: string; createdAt: string; lastUsedAt: string | null };
export type InboxReceiveResult = { received: number; added: number; known: number; ignored: number };
export type InboxSourcePreview = OpenFinancePreview & { itemIds: Record<string, string> };
export type InboxPreview = { pending: number; sources: InboxSourcePreview[] };
export type InboxCommitResult = OpenFinanceCommitResult & { accepted: number; stillPending: number };

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Creates a key for an automatic sender. The plain key is returned once and never stored. */
export async function createInboxToken(context: AuthorizedHouseholdContext, label: string): Promise<{ token: string; id: string }> {
  const name = typeof label === "string" ? label.replace(/\s+/gu, " ").trim() : "";
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/u.test(name)) throw new FinanceError("INVALID_LABEL", "Dê um nome curto à chave, como “Belvo”.");
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  return writeTransaction(async (db) => {
    await requireMember(db, context, true);
    const active = await db.inboxToken.count({ where: { householdId: context.householdId, revokedAt: null } });
    if (active >= 5) throw new FinanceError("TOO_MANY_TOKENS", "Revogue uma chave antiga antes de criar outra.", 409);
    const row = await db.inboxToken.create({ data: { householdId: context.householdId, tokenHash: hashToken(token), label: name, createdByUserId: context.userId } });
    await audit(db, context, "INBOX_TOKEN_CREATED", "inbox_token", row.id, { label: name });
    return { token, id: row.id };
  });
}

export async function revokeInboxToken(context: AuthorizedHouseholdContext, tokenId: string): Promise<void> {
  validateId(tokenId);
  await writeTransaction(async (db) => {
    await requireMember(db, context, true);
    const updated = await db.inboxToken.updateMany({ where: { id: tokenId, householdId: context.householdId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!updated.count) throw new FinanceError("NOT_FOUND", "Chave não encontrada.", 404);
    await audit(db, context, "INBOX_TOKEN_REVOKED", "inbox_token", tokenId);
  });
}

export async function listInboxTokens(context: AuthorizedHouseholdContext): Promise<InboxTokenDto[]> {
  await requireMember(prisma, context, true);
  const rows = await prisma.inboxToken.findMany({ where: { householdId: context.householdId, revokedAt: null }, orderBy: { createdAt: "asc" } });
  return rows.map((row) => ({ id: row.id, label: row.label, createdAt: row.createdAt.toISOString(), lastUsedAt: row.lastUsedAt?.toISOString() ?? null }));
}

/**
 * Called by an automatic sender (no browser session). The key identifies the household and
 * the OWNER who created it; nothing financial is written, only items for review.
 */
export async function receiveInboxFile(token: unknown, text: string): Promise<InboxReceiveResult> {
  if (typeof token !== "string" || !token.startsWith(TOKEN_PREFIX) || token.length > 100) throw new FinanceError("UNAUTHORIZED", "Chave inválida.", 401);
  const tokenHash = hashToken(token);
  const row = await prisma.inboxToken.findUnique({ where: { tokenHash }, include: { createdBy: { select: { memberships: { select: { householdId: true, role: true } } } } } });
  // Only the hash is looked up; revoked keys and keys of people who are no longer OWNER stop working.
  const valid = row && !row.revokedAt
    && row.createdBy.memberships.some((member) => member.householdId === row.householdId && member.role === "OWNER");
  if (!row || !valid) throw new FinanceError("UNAUTHORIZED", "Chave inválida.", 401);

  const parsed = parseOpenFinanceFile(text);
  if (!parsed.ok) throw new FinanceError("INVALID_FILE", `Arquivo inválido. ${parsed.errors.join(" ")}`, 422);
  const file = parsed.file;
  const context: AuthorizedHouseholdContext = { householdId: row.householdId, userId: row.createdByUserId, role: "OWNER" };

  return writeTransaction(async (db) => {
    const importable = file.transactions.filter((item) => IMPORTABLE_KINDS.has(item.kind));
    const recorded = new Set((await db.externalRecord.findMany({
      where: { householdId: context.householdId, source: file.source, externalId: { in: importable.map(deduplicationKey) } },
      select: { externalId: true },
    })).map((record) => record.externalId));
    const fresh = importable.filter((item) => !recorded.has(deduplicationKey(item)));
    for (const card of file.cards) {
      const data = { bankName: card.bankName, name: card.name ?? null, limit: card.limit, ...(card.closingDay ? { closingDay: card.closingDay } : {}) };
      await db.inboxCard.upsert({
        where: { householdId_source_externalId: { householdId: context.householdId, source: file.source, externalId: card.externalId } },
        create: { householdId: context.householdId, source: file.source, externalId: card.externalId, ...data },
        update: data,
      });
    }
    const created = await db.inboxItem.createMany({
      skipDuplicates: true,
      data: fresh.map((item) => ({
        householdId: context.householdId, source: file.source, externalId: item.externalId, institution: file.institution,
        kind: item.kind, occurredOn: new Date(`${item.date}T00:00:00.000Z`), description: item.description, amount: item.amount,
        direction: item.direction, category: item.category ?? null, cardExternalId: item.cardExternalId ?? null,
        purchaseKey: item.purchaseKey ?? null, installmentNumber: item.installment?.number ?? null, installmentCount: item.installment?.count ?? null,
      })),
    });
    await db.inboxToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } });
    const result = { received: file.transactions.length, added: created.count, known: importable.length - created.count, ignored: file.transactions.length - importable.length };
    if (created.count) await audit(db, context, "INBOX_RECEIVED", "household", context.householdId, { source: file.source, institution: file.institution, tokenId: row.id, ...result });
    return result;
  });
}

export async function countPendingInbox(context: AuthorizedHouseholdContext): Promise<number> {
  return prisma.inboxItem.count({ where: { householdId: context.householdId, status: InboxItemStatus.PENDING } });
}

function toTransaction(item: InboxItem): OpenFinanceTransaction {
  return {
    externalId: item.externalId, kind: item.kind as OpenFinanceTransaction["kind"], date: item.occurredOn.toISOString().slice(0, 10),
    description: item.description, amount: item.amount.toFixed(2), direction: item.direction as OpenFinanceTransaction["direction"],
    ...(item.category ? { category: item.category } : {}),
    ...(item.cardExternalId ? { cardExternalId: item.cardExternalId } : {}),
    ...(item.purchaseKey ? { purchaseKey: item.purchaseKey } : {}),
    ...(item.installmentNumber && item.installmentCount ? { installment: { number: item.installmentNumber, count: item.installmentCount } } : {}),
  };
}

/** Rebuilds a normalized bank file from pending items so the file import rules apply unchanged. */
function inboxFile(source: string, items: InboxItem[], cards: InboxCard[]): { file: OpenFinanceFile; fileHash: string } {
  const used = new Set(items.flatMap((item) => item.cardExternalId ? [item.cardExternalId] : []));
  const draft = {
    format: OPEN_FINANCE_FORMAT, version: OPEN_FINANCE_VERSION, source,
    institution: items.at(-1)?.institution ?? source, exportedAt: new Date().toISOString(),
    cards: cards.filter((card) => used.has(card.externalId)).map((card) => ({
      externalId: card.externalId, bankName: card.bankName, ...(card.name ? { name: card.name } : {}), limit: card.limit.toFixed(2),
      ...(card.closingDay ? { closingDay: card.closingDay } : {}),
    })),
    transactions: items.filter((item) => !item.cardExternalId || cards.some((card) => card.externalId === item.cardExternalId)).map(toTransaction),
  };
  const file = openFinanceFileSchema.parse(draft);
  return { file, fileHash: createHash("sha256").update(JSON.stringify({ source, ids: items.map((item) => item.id) })).digest("hex") };
}

async function pendingBySource(db: Db, context: AuthorizedHouseholdContext, source?: string, ids?: string[]) {
  const items = await db.inboxItem.findMany({
    where: { householdId: context.householdId, status: InboxItemStatus.PENDING, ...(source ? { source } : {}), ...(ids ? { id: { in: ids } } : {}) },
    orderBy: [{ occurredOn: "asc" }, { receivedAt: "asc" }], take: INBOX_BATCH,
  });
  const sources = [...new Set(items.map((item) => item.source))].sort();
  const cards = await db.inboxCard.findMany({ where: { householdId: context.householdId, source: { in: sources } } });
  return sources.map((name) => ({ source: name, items: items.filter((item) => item.source === name), cards: cards.filter((card) => card.source === name) }));
}

/** Read-only: how each pending item would be launched right now. */
export async function previewInbox(context: AuthorizedHouseholdContext, choices: Record<string, Record<string, OpenFinanceCardChoice>> = {}): Promise<InboxPreview> {
  return prisma.$transaction(async (db) => {
    await requireMember(db, context);
    const pending = await db.inboxItem.count({ where: { householdId: context.householdId, status: InboxItemStatus.PENDING } });
    const groups = await pendingBySource(db, context);
    const sources: InboxSourcePreview[] = [];
    for (const group of groups) {
      const plan = await buildPlan(db, context, inboxFile(group.source, group.items, group.cards), choices[group.source]);
      sources.push({ ...previewFromPlan(plan), itemIds: Object.fromEntries(group.items.map((item) => [item.externalId, item.id])) });
    }
    return { pending, sources };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

/** Launches every pending item of a source that is ready; the rest stays pending with its reason. */
export async function commitInbox(context: AuthorizedHouseholdContext, input: { source: string; cards?: Record<string, OpenFinanceCardChoice>; itemIds?: string[] }): Promise<InboxCommitResult> {
  if (typeof input?.source !== "string" || !/^[a-z0-9-]{1,40}$/u.test(input.source)) throw new FinanceError("INVALID_SOURCE", "Origem inválida.");
  input.itemIds?.forEach(validateId);
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    const [group] = await pendingBySource(db, context, input.source, input.itemIds);
    if (!group) throw new FinanceError("EMPTY_INBOX", "Não há itens pendentes para lançar.", 409);
    const plan = await buildPlan(db, context, inboxFile(group.source, group.items, group.cards), input.cards);
    const result = await applyPlan(db, context, plan, "inbox");
    // Launched rows and rows the app already has (same purchase or earlier file import) leave the inbox.
    const done = new Set(plan.rows.filter((row) => row.action !== "SKIP" || row.reason === "ALREADY_IMPORTED").map((row) => row.row.externalId));
    const ids = group.items.filter((item) => done.has(item.externalId)).map((item) => item.id);
    const accepted = (await db.inboxItem.updateMany({ where: { id: { in: ids }, householdId: context.householdId, status: InboxItemStatus.PENDING }, data: { status: InboxItemStatus.ACCEPTED, resolvedAt: new Date() } })).count;
    const stillPending = await db.inboxItem.count({ where: { householdId: context.householdId, status: InboxItemStatus.PENDING } });
    return { ...result, accepted, stillPending };
  });
}

/** Removes items from the inbox without launching them; a later sync does not bring them back. */
export async function dismissInboxItems(context: AuthorizedHouseholdContext, itemIds: string[]): Promise<number> {
  if (!Array.isArray(itemIds) || !itemIds.length || itemIds.length > INBOX_BATCH) throw new FinanceError("INVALID_ITEMS", "Escolha os itens para descartar.");
  itemIds.forEach(validateId);
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    const items = await db.inboxItem.findMany({ where: { id: { in: itemIds }, householdId: context.householdId, status: InboxItemStatus.PENDING }, select: { id: true, source: true, externalId: true, amount: true } });
    if (!items.length) throw new FinanceError("NOT_FOUND", "Itens não encontrados.", 404);
    await db.inboxItem.updateMany({ where: { id: { in: items.map((item) => item.id) } }, data: { status: InboxItemStatus.DISMISSED, resolvedAt: new Date() } });
    for (const item of items) await audit(db, context, "INBOX_ITEM_DISMISSED", "inbox_item", item.id, { source: item.source, externalId: item.externalId, amount: item.amount.toFixed(2) });
    return items.length;
  });
}
