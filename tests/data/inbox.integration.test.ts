import { afterAll, describe, expect, it, vi } from "vitest";
import { createHash, randomUUID } from "node:crypto";

vi.mock("server-only", () => ({}));
vi.hoisted(() => {
  const url = process.env.TEST_DATABASE_URL;
  if (url) {
    const parsed = new URL(url);
    if (!parsed.pathname.endsWith("_test") || !["localhost", "127.0.0.1"].includes(parsed.hostname)) throw new Error("Inbox integration tests require a disposable local database ending in _test.");
    process.env.DATABASE_URL = url;
  }
});
import { prisma } from "../../src/lib/prisma";
import {
  commitInbox, commitOpenFinanceImport, countPendingInbox, createInboxToken, createMonth, dismissInboxItems, getCreditCardSummary,
  getMonthSummary, listInboxTokens, previewInbox, receiveInboxFile, revokeInboxToken,
} from "../../src/server/finance";
import type { AuthorizedHouseholdContext } from "../../src/server/finance/types";
import { asText, openFinanceFixture } from "../fixtures/open-finance";

async function household(role: "OWNER" | "EDITOR" = "OWNER") {
  const sub = randomUUID();
  const user = await prisma.user.create({ data: { googleSubject: sub, email: `${sub}@example.test`, emailNormalized: `${sub}@example.test` } });
  const home = await prisma.household.create({ data: { name: "Inbox " + sub, members: { create: { userId: user.id, role } } } });
  const context: AuthorizedHouseholdContext = { householdId: home.id, userId: user.id, role };
  const december = await createMonth(context, { year: 2045, month: 12, periodStart: "2045-11-25", periodEnd: "2045-12-24" });
  return { context, december };
}

const status = async (context: AuthorizedHouseholdContext) => Object.fromEntries((await prisma.inboxItem.findMany({ where: { householdId: context.householdId } })).map((item) => [item.externalId, item.status]));

describe.skipIf(!process.env.TEST_DATABASE_URL)("PostgreSQL: bank inbox", () => {
  afterAll(async () => { await prisma.$disconnect(); });

  it("receives only spending rows with a key, never twice, and launches them after review", async () => {
    const { context, december } = await household();
    const { token } = await createInboxToken(context, "Belvo");
    expect(token).toMatch(/^fdc_[\w-]{43}$/u);
    const stored = await prisma.inboxToken.findFirstOrThrow({ where: { householdId: context.householdId } });
    expect(stored.tokenHash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(JSON.stringify(stored)).not.toContain(token);

    const text = asText(openFinanceFixture());
    expect(await receiveInboxFile(token, text)).toEqual({ received: 9, added: 6, known: 0, ignored: 3 });
    expect(await receiveInboxFile(token, text)).toEqual({ received: 9, added: 0, known: 6, ignored: 3 });
    expect(await countPendingInbox(context)).toBe(6);
    // Receiving writes nothing financial.
    expect(await prisma.entry.count({ where: { householdId: context.householdId } })).toBe(0);
    expect((await listInboxTokens(context))[0].lastUsedAt).not.toBeNull();
    expect(await prisma.auditEvent.count({ where: { householdId: context.householdId, action: "INBOX_RECEIVED" } })).toBe(1);

    const preview = await previewInbox(context);
    expect(preview.pending).toBe(6);
    const [source] = preview.sources;
    expect(source.cards).toEqual([expect.objectContaining({ externalId: "card-1", status: "CHOOSE", closingDay: 20 })]);
    expect(Object.fromEntries(source.rows.map((row) => [row.externalId, row.reason ?? row.action]))).toEqual({
      "tx-salary": "INCOME", "tx-pix": "EXPENSE", "cc-food": "CARD_PURCHASE", "cc-shoes-2": "CARD_PURCHASE",
      "cc-shoes-3": "Já importado antes.", "tx-future": "Nenhum mês cadastrado cobre esta data.",
    });
    expect(Object.keys(source.itemIds)).toHaveLength(6);

    const result = await commitInbox(context, { source: "belvo" });
    expect(result).toMatchObject({ createdEntries: 2, createdPurchases: 2, createdCards: 1, accepted: 5, stillPending: 1 });
    expect(await status(context)).toMatchObject({ "tx-salary": "ACCEPTED", "cc-shoes-3": "ACCEPTED", "tx-future": "PENDING" });
    expect(await getMonthSummary(context, december.id)).toMatchObject({ income: "3000.00", expense: "120.50" });
    expect(await getCreditCardSummary(context)).toMatchObject({ used: "121.86" });
    expect(await prisma.auditEvent.findFirst({ where: { householdId: context.householdId, action: "OPEN_FINANCE_IMPORTED" } })).toMatchObject({ actorUserId: context.userId, details: expect.objectContaining({ origin: "inbox" }) });

    // A later export repeats launched rows: they do not come back; the waiting row launches once its month exists.
    expect(await receiveInboxFile(token, text)).toMatchObject({ added: 0 });
    await createMonth(context, { year: 2046, month: 3, periodStart: "2046-02-25", periodEnd: "2046-03-24" });
    expect(await commitInbox(context, { source: "belvo" })).toMatchObject({ createdEntries: 1, accepted: 1, stillPending: 0 });
    expect(await prisma.entry.count({ where: { householdId: context.householdId, creditInstallmentId: null } })).toBe(3);
    await expect(commitInbox(context, { source: "belvo" })).rejects.toMatchObject({ code: "EMPTY_INBOX" });
  });

  it("skips rows imported by file, keeps dismissed rows out and links cards chosen in the inbox", async () => {
    const { context } = await household();
    const card = await prisma.creditCard.create({ data: { householdId: context.householdId, bankName: "Banco Exemplo", limit: "500.00", closingDay: 20 } });
    const fileText = asText(openFinanceFixture({ cards: [], transactions: [openFinanceFixture().transactions[0]] }));
    await commitOpenFinanceImport(context, { text: fileText, cards: {}, fileHash: createHash("sha256").update(fileText).digest("hex") });
    const { token } = await createInboxToken(context, "Belvo");
    expect(await receiveInboxFile(token, asText(openFinanceFixture()))).toMatchObject({ added: 5, known: 1 });

    const pix = await prisma.inboxItem.findFirstOrThrow({ where: { householdId: context.householdId, externalId: "tx-pix" } });
    expect(await dismissInboxItems(context, [pix.id])).toBe(1);
    expect(await receiveInboxFile(token, asText(openFinanceFixture()))).toMatchObject({ added: 0 });
    expect((await status(context))["tx-pix"]).toBe("DISMISSED");

    const choices = { belvo: { "card-1": { creditCardId: card.id } } };
    expect((await previewInbox(context, choices)).sources[0].cards[0]).toMatchObject({ status: "CHOOSE", creditCardId: card.id });
    expect(await commitInbox(context, { source: "belvo", cards: choices.belvo })).toMatchObject({ createdEntries: 0, createdPurchases: 2, createdCards: 0, updatedCards: 1 });
    expect((await prisma.creditCard.findUniqueOrThrow({ where: { id: card.id } })).limit.toFixed(2)).toBe("2000.00");
    expect(await prisma.entry.count({ where: { householdId: context.householdId, description: "Pix - Mercado" } })).toBe(0);
  });

  it("rejects unknown, revoked and former owners' keys and keeps keys owner-only", async () => {
    const { context } = await household();
    const text = asText(openFinanceFixture());
    await expect(receiveInboxFile("fdc_unknown", text)).rejects.toMatchObject({ status: 401 });
    await expect(receiveInboxFile(undefined, text)).rejects.toMatchObject({ status: 401 });
    const first = await createInboxToken(context, "Belvo");
    await expect(receiveInboxFile(first.token, "{}")).rejects.toMatchObject({ status: 422 });
    await revokeInboxToken(context, first.id);
    await expect(receiveInboxFile(first.token, text)).rejects.toMatchObject({ status: 401 });

    const second = await createInboxToken(context, "Belvo 2");
    await prisma.householdMember.update({ where: { householdId_userId: { householdId: context.householdId, userId: context.userId } }, data: { role: "EDITOR" } });
    await expect(receiveInboxFile(second.token, text)).rejects.toMatchObject({ status: 401 });
    expect(await prisma.inboxItem.count({ where: { householdId: context.householdId } })).toBe(0);

    const editor = await household("EDITOR");
    await expect(createInboxToken(editor.context, "Belvo")).rejects.toMatchObject({ status: 403 });
    await expect(listInboxTokens(editor.context)).rejects.toMatchObject({ status: 403 });
    // Another household cannot act on these items.
    const other = await household();
    const { token } = await createInboxToken(other.context, "Belvo");
    await receiveInboxFile(token, text);
    const item = await prisma.inboxItem.findFirstOrThrow({ where: { householdId: other.context.householdId } });
    await expect(dismissInboxItems(context, [item.id])).rejects.toMatchObject({ status: 404 });
    await expect(dismissInboxItems(editor.context, [item.id])).rejects.toMatchObject({ status: 404 });
  });
});
