import { afterAll, describe, expect, it, vi } from "vitest";
import { createHash, randomUUID } from "node:crypto";

vi.mock("server-only", () => ({}));
vi.hoisted(() => {
  const url = process.env.TEST_DATABASE_URL;
  if (url) {
    const parsed = new URL(url);
    if (!parsed.pathname.endsWith("_test") || !["localhost", "127.0.0.1"].includes(parsed.hostname)) throw new Error("Open Finance integration tests require a disposable local database ending in _test.");
    process.env.DATABASE_URL = url;
  }
});
import { prisma } from "../../src/lib/prisma";
import { commitOpenFinanceImport, createMonth, getCreditCardSummary, getMonthSummary, listCreditStatements, previewOpenFinanceImport, saveCreditCard, setCreditStatementPaid, setMonthStatus } from "../../src/server/finance";
import type { AuthorizedHouseholdContext } from "../../src/server/finance/types";
import { asText, openFinanceFixture } from "../fixtures/open-finance";

async function household() {
  const sub = randomUUID();
  const user = await prisma.user.create({ data: { googleSubject: sub, email: `${sub}@example.test`, emailNormalized: `${sub}@example.test` } });
  const home = await prisma.household.create({ data: { name: "Open Finance " + sub, members: { create: { userId: user.id, role: "EDITOR" } } } });
  const context: AuthorizedHouseholdContext = { householdId: home.id, userId: user.id, role: "EDITOR" };
  const december = await createMonth(context, { year: 2045, month: 12, periodStart: "2045-11-25", periodEnd: "2045-12-24" });
  const january = await createMonth(context, { year: 2046, month: 1, periodStart: "2045-12-25" });
  return { context, december, january };
}

const hash = (text: string) => createHash("sha256").update(text).digest("hex");

async function importText(context: AuthorizedHouseholdContext, text: string, cards = {}) {
  return commitOpenFinanceImport(context, { text, cards, fileHash: hash(text) });
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("PostgreSQL: Open Finance import", () => {
  afterAll(async () => { await prisma.$disconnect(); });

  it("previews without writing, imports cash and card rows once and keeps card purchases out of cash flow", async () => {
    const { context, december, january } = await household();
    await prisma.month.update({ where: { id: january.id }, data: { status: "CLOSED", closedAt: new Date() } });
    const file = openFinanceFixture();
    file.transactions.push({ externalId: "tx-january", kind: "CASH", date: "2046-01-10", description: "Mês fechado", amount: "9.99", direction: "OUTFLOW" });
    const text = asText(file);

    const preview = await previewOpenFinanceImport(context, { text });
    expect(preview.totals).toEqual({ income: "3000.00", expense: "120.50", cardPurchases: "121.86", imported: 4, skipped: 6 });
    expect(preview.cards).toEqual([expect.objectContaining({ externalId: "card-1", status: "CHOOSE", creditCardId: null, closingDay: 20 })]);
    expect(Object.fromEntries(preview.rows.map((row) => [row.externalId, row.reason ?? row.action]))).toEqual({
      "tx-salary": "INCOME", "tx-pix": "EXPENSE", "cc-food": "CARD_PURCHASE", "cc-shoes-2": "CARD_PURCHASE",
      "tx-sweep": "Movimentação automática entre conta e aplicação.", "tx-bill": "Pagamento de fatura: marque a fatura como paga em Cartões.",
      "cc-shoes-3": "Já importado antes.", "cc-refund": "Crédito ou estorno no cartão não é importado.",
      "tx-future": "Nenhum mês cadastrado cobre esta data.", "tx-january": "O mês desta data está fechado.",
    });
    expect(preview.rows.find((row) => row.externalId === "cc-shoes-2")).toMatchObject({ installments: 2, total: "79.86", description: "Loja de sapatos (parc. 2/3)", monthId: december.id });
    expect(await prisma.entry.count({ where: { householdId: context.householdId } })).toBe(0);
    expect(await prisma.creditCard.count({ where: { householdId: context.householdId } })).toBe(0);

    expect(await importText(context, text)).toEqual({ createdEntries: 2, createdPurchases: 2, createdCards: 1, updatedCards: 0, skipped: 6 });
    expect(await getMonthSummary(context, december.id)).toMatchObject({ income: "3000.00", expense: "120.50", cashBalance: "2879.50" });
    expect(await getCreditCardSummary(context)).toMatchObject({ limit: "2000.00", used: "121.86", available: "1878.14" });
    const statements = await listCreditStatements(context);
    expect(statements.map(({ year, month, total }) => ({ year, month, total }))).toEqual([{ year: 2045, month: 12, total: "81.93" }, { year: 2046, month: 1, total: "39.93" }]);
    const debit = await prisma.entry.findFirstOrThrow({ where: { householdId: context.householdId, description: "Pix - Mercado" }, include: { monthCategory: true, paymentMethod: true } });
    expect([debit.monthCategory?.name, debit.paymentMethod?.name, debit.occurredOn?.toISOString().slice(0, 10)]).toEqual(["Débito", "Débito", "2045-11-28"]);
    expect(await prisma.auditEvent.count({ where: { householdId: context.householdId, action: "OPEN_FINANCE_IMPORTED" } })).toBe(1);

    // The same file (or an overlapping later export) adds nothing.
    expect((await previewOpenFinanceImport(context, { text })).cards[0]).toMatchObject({ status: "LINKED" });
    expect(await importText(context, text)).toEqual({ createdEntries: 0, createdPurchases: 0, createdCards: 0, updatedCards: 0, skipped: 10 });
    expect(await prisma.entry.count({ where: { householdId: context.householdId, deletedAt: null } })).toBe(4);
    expect(await getCreditCardSummary(context)).toMatchObject({ used: "121.86" });

    // A purchase whose invoice is already paid is not added to it.
    await setCreditStatementPaid(context, { statementId: statements[0].id, monthId: december.id, paid: true, paymentOn: "2045-12-22" });
    const later = asText(openFinanceFixture({ transactions: [{ externalId: "cc-late", kind: "CARD_PURCHASE", cardExternalId: "card-1", date: "2045-12-05", description: "Compra tardia", amount: "5.00", direction: "OUTFLOW" }] }));
    expect((await previewOpenFinanceImport(context, { text: later })).rows[0]).toMatchObject({ action: "SKIP", reason: "A fatura desta compra já está marcada como paga." });
  });

  it("links the bank card to an existing card, updates its limit and requires a closing day for new cards", async () => {
    const { context, december } = await household();
    const file = openFinanceFixture({ cards: [{ externalId: "card-1", bankName: "Banco Exemplo", name: "Visa", limit: "2000.00" }] });
    file.transactions = file.transactions.filter((row) => row.kind === "CARD_PURCHASE");
    const text = asText(file);
    expect((await previewOpenFinanceImport(context, { text })).rows.map((row) => row.reason ?? row.action)).toEqual([
      "Cartão sem dia de fechamento; informe-o para importar as compras.", "Cartão sem dia de fechamento; informe-o para importar as compras.", "Cartão sem dia de fechamento; informe-o para importar as compras.",
    ]);
    const existing = await saveCreditCard(context, { bankName: "Banco Exemplo", name: "Meu cartão", limit: "500.00", color: "#123456", closingDay: 10 });
    const cards = { "card-1": { creditCardId: existing.id } };
    const preview = await previewOpenFinanceImport(context, { text, cards });
    expect(preview.rows.filter((row) => row.action === "CARD_PURCHASE")).toHaveLength(2);
    expect(await importText(context, text, cards)).toMatchObject({ createdPurchases: 2, createdCards: 0, updatedCards: 1 });
    expect(await getCreditCardSummary(context, december.id)).toMatchObject({ cards: [{ id: existing.id, limit: "2000.00", used: "121.86", color: "#123456" }] });
    expect((await previewOpenFinanceImport(context, { text })).cards[0]).toMatchObject({ status: "LINKED", creditCardId: existing.id, closingDay: 10 });
  });

  it("protects other households, rejects edited files and leaves closed months untouched", async () => {
    const first = await household();
    const second = await household();
    const foreign = await saveCreditCard(second.context, { bankName: "Outro", limit: "100.00", color: "#123456", closingDay: 5 });
    const text = asText(openFinanceFixture());
    await expect(previewOpenFinanceImport(first.context, { text, cards: { "card-1": { creditCardId: foreign.id } } })).rejects.toMatchObject({ code: "INVALID_CARD" });
    await expect(previewOpenFinanceImport({ householdId: first.context.householdId, userId: second.context.userId }, { text })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(commitOpenFinanceImport(first.context, { text, fileHash: hash(text + " ") })).rejects.toMatchObject({ code: "INVALID_FILE" });
    await expect(previewOpenFinanceImport(first.context, { text: "{}" })).rejects.toMatchObject({ code: "INVALID_FILE" });

    // EDITORs cannot close months; the OWNER did it earlier.
    await expect(setMonthStatus(first.context, { monthId: first.december.id, status: "CLOSED" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await prisma.month.update({ where: { id: first.december.id }, data: { status: "CLOSED", closedAt: new Date() } });
    const preview = await previewOpenFinanceImport(first.context, { text });
    expect(preview.totals.imported).toBe(0);
    expect(await importText(first.context, text)).toMatchObject({ createdEntries: 0, createdPurchases: 0, createdCards: 1 });
    expect(await prisma.entry.count({ where: { householdId: first.context.householdId } })).toBe(0);
    expect(await prisma.externalRecord.count({ where: { householdId: second.context.householdId } })).toBe(0);
  });
});
