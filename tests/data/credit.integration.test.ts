import { afterAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";

vi.mock("server-only", () => ({}));
vi.hoisted(() => {
  const url = process.env.TEST_DATABASE_URL;
  if (url) {
    const parsed = new URL(url);
    if (!parsed.pathname.endsWith("_test") || !["localhost", "127.0.0.1"].includes(parsed.hostname)) throw new Error("Credit integration tests require a disposable local database ending in _test.");
    process.env.DATABASE_URL = url;
  }
});
import { prisma } from "../../src/lib/prisma";
import { createEntry, createMonth, createMonthCategory, deleteEntry, getCreditCardSummary, getMonthSummary, listEntries, saveCreditCard, listCreditStatements, setCreditStatementPaid, getFinanceHistory, setMonthStatus, updateEntry } from "../../src/server/finance";
import type { AuthorizedHouseholdContext } from "../../src/server/finance/types";

async function fixture() {
  const sub = randomUUID();
  const user = await prisma.user.create({ data: { googleSubject: sub, email: `${sub}@example.test`, emailNormalized: `${sub}@example.test` } });
  const home = await prisma.household.create({ data: { name: "Credit " + sub, members: { create: { userId: user.id, role: "OWNER" } } } });
  const context: AuthorizedHouseholdContext = { householdId: home.id, userId: user.id, role: "OWNER" };
  const month = await createMonth(context, { year: 2045, month: 12, periodStart: "2045-11-25" });
  const card = await saveCreditCard(context, { bankName: "Nubank", name: "Principal", limit: "1000.00", color: "#8A05BE", closingDay: 30 });
  const category = await createMonthCategory(context, { monthId: month.id, name: "Casa", expectedAmount: "0.00" });
  const method = await prisma.paymentMethod.findFirstOrThrow({ where: { householdId: home.id, name: "Crédito" } });
  const input = { monthId: month.id, kind: "EXPENSE" as const, description: "Geladeira", occurredOn: "2045-11-25", amount: "120.15", installmentCount: 3, creditCardId: card.id, monthCategoryId: category.id, paymentMethodId: method.id };
  return { context, month, card, input };
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("PostgreSQL: credit cards and deferred installments", () => {
  afterAll(async () => { await prisma.$disconnect(); });

  it("keeps purchases out of cash flow, pays whole invoices once and restores limit without creating budgets", async () => {
    const { context, month, input, card } = await fixture();
    const first = await createEntry(context, input);
    expect(first.installment).toMatchObject({ number: 1, count: 3, total: "360.45", paidAmount: "0.00", remainingAmount: "360.45", paid: false, creditCardId: card.id, closingOn: "2045-11-30", dueOn: "2045-12-07" });
    expect(await prisma.month.count({ where: { householdId: context.householdId } })).toBe(1);
    const statements = await listCreditStatements(context);
    expect(statements.map(({ total, dueOn }) => ({ total, dueOn }))).toEqual([{ total: "120.15", dueOn: "2045-12-07" }, { total: "120.15", dueOn: "2046-01-06" }, { total: "120.15", dueOn: "2046-02-06" }]);
    expect(await getMonthSummary(context, month.id)).toMatchObject({ expense: "0.00", cashBalance: "0.00" });
    expect(await getCreditCardSummary(context, month.id)).toMatchObject({ used: "360.45", available: "639.55", cards: [{ monthlyExpense: "120.15" }] });
    const pay = (index: number, monthId: string, paid = true) => setCreditStatementPaid(context, { statementId: statements[index].id, monthId, paid, paymentOn: statements[index].dueOn });
    await pay(0, month.id);
    await pay(0, month.id);
    expect(await getMonthSummary(context, month.id)).toMatchObject({ expense: "120.15", cashBalance: "-120.15" });
    expect(await getCreditCardSummary(context)).toMatchObject({ used: "240.30", available: "759.70" });
    expect(await prisma.entry.count({ where: { creditStatementId: statements[0].id } })).toBe(1);
    expect((await listEntries(context, month.id)).find((entry) => entry.installment)?.installment).toMatchObject({ paidAmount: "120.15", paid: true });
    const february = await createMonth(context, { year: 2046, month: 2 });
    const january = await createMonth(context, { year: 2046, month: 1, periodStart: "2045-12-24" });
    expect((await listEntries(context, january.id))[0].installment).toMatchObject({ number: 2, paidAmount: "120.15", paid: false });
    expect(await getMonthSummary(context, january.id)).toMatchObject({ expense: "0.00" });
    await setMonthStatus(context, { monthId: january.id, status: "OPEN" });
    await setMonthStatus(context, { monthId: january.id, status: "CLOSED" });
    await setMonthStatus(context, { monthId: january.id, status: "OPEN" });
    expect(await listEntries(context, january.id)).toHaveLength(1);
    await pay(1, january.id);
    expect(await getCreditCardSummary(context)).toMatchObject({ used: "120.15" });
    await pay(1, january.id, false);
    expect(await getMonthSummary(context, january.id)).toMatchObject({ expense: "0.00" });
    expect(await getCreditCardSummary(context)).toMatchObject({ used: "240.30" });
    await pay(1, january.id);
    await pay(2, february.id);
    expect(await getCreditCardSummary(context)).toMatchObject({ used: "0.00", available: "1000.00" });
    expect((await listEntries(context, february.id)).find((entry) => entry.installment)?.installment).toMatchObject({ paidAmount: "360.45", paid: true });
    expect((await listEntries(context, month.id)).find((entry) => entry.installment)?.installment?.paidAmount).toBe("120.15");
    expect((await getFinanceHistory(context, february.id)).map((item) => item.expense)).toEqual(["120.15", "120.15", "120.15"]);
  });

  it("attaches existing open budgets while preserving closed ones until explicitly reopened", async () => {
    const { context, input } = await fixture();
    const january = await createMonth(context, { year: 2046, month: 1 });
    const february = await createMonth(context, { year: 2046, month: 2 });
    await setMonthStatus(context, { monthId: february.id, status: "CLOSED" });
    await createEntry(context, input);
    expect((await listEntries(context, january.id))[0].installment?.number).toBe(2);
    expect(await listEntries(context, february.id)).toHaveLength(0);
    await setMonthStatus(context, { monthId: february.id, status: "OPEN" });
    expect((await listEntries(context, february.id))[0].installment?.number).toBe(3);
  });

  it("protects other households, contract terms and closed months, including direct composite references", async () => {
    const own = await fixture();
    const foreign = await fixture();
    await expect(createEntry(own.context, { ...own.input, creditCardId: foreign.card.id })).rejects.toMatchObject({ code: "INVALID_CARD" });
    await expect(createEntry(own.context, { ...own.input, installmentCount: 0 })).rejects.toMatchObject({ code: "INVALID_INSTALLMENTS" });
    await expect(createEntry(own.context, { ...own.input, installmentCount: 121 })).rejects.toMatchObject({ code: "INVALID_INSTALLMENTS" });
    const entry = await createEntry(own.context, own.input);
    await expect(getCreditCardSummary(foreign.context, own.month.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(saveCreditCard(foreign.context, { id: own.card.id, bankName: "Invalid", limit: "1.00", color: "#ffffff" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(setCreditStatementPaid(foreign.context, { statementId: entry.installment!.statementId!, monthId: foreign.month.id, paid: true })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateEntry(own.context, entry.id, { amount: "1.00" })).rejects.toMatchObject({ code: "INSTALLMENT_TERMS_LOCKED" });
    await expect(updateEntry(own.context, entry.id, { creditCardId: foreign.card.id })).rejects.toMatchObject({ code: "INSTALLMENT_TERMS_LOCKED" });
    const installment = await prisma.creditInstallment.findFirstOrThrow({ where: { purchaseId: entry.installment!.purchaseId } });
    await expect(prisma.entry.create({ data: { householdId: foreign.context.householdId, monthId: foreign.month.id, monthCategoryId: foreign.input.monthCategoryId, paymentMethodId: foreign.input.paymentMethodId, occurredOn: new Date("2045-12-01"), kind: "EXPENSE", amount: "1.00", description: "Foreign installment", creditInstallmentId: installment.id } })).rejects.toMatchObject({ code: "P2003" });
    await setMonthStatus(own.context, { monthId: own.month.id, status: "CLOSED" });
    await expect(setCreditStatementPaid(own.context, { statementId: entry.installment!.statementId!, monthId: own.month.id, paid: false })).rejects.toMatchObject({ code: "MONTH_CLOSED" });
    await expect(deleteEntry(own.context, entry.id)).rejects.toMatchObject({ code: "MONTH_CLOSED" });
    await expect(createEntry(own.context, own.input)).rejects.toMatchObject({ code: "MONTH_CLOSED" });
  });

  it("sums separate cards, preserves custom colors, and reports real monthly category shares", async () => {
    const { context, month, input, card } = await fixture();
    const other = await saveCreditCard(context, { bankName: "Itaú", limit: "500.00", color: "#EC7000", closingDay: 30 });
    await createEntry(context, { ...input });
    const travel = await createMonthCategory(context, { monthId: month.id, name: "Viagem", expectedAmount: "0.00" });
    await createEntry(context, { ...input, monthCategoryId: travel.id, amount: "40.05", installmentCount: 1 });
    await createEntry(context, { ...input, creditCardId: other.id, amount: "60.00", installmentCount: 2 });
    const summary = await getCreditCardSummary(context, month.id);
    expect(summary).toMatchObject({ limit: "1500.00", used: "520.50", available: "979.50" });
    expect(summary.cards.find((item) => item.id === card.id)).toMatchObject({ used: "400.50", monthlyExpense: "160.20", categories: [{ name: "Casa", amount: "120.15", percent: 75 }, { name: "Viagem", amount: "40.05", percent: 25 }] });
    await saveCreditCard(context, { id: other.id, bankName: "Itaú", name: "Reserva", limit: "700.00", color: "#12AB34" });
    expect(await getCreditCardSummary(context)).toMatchObject({ limit: "1700.00", used: "520.50", available: "1179.50" });
    expect((await getCreditCardSummary(context)).cards.find((item) => item.id === other.id)?.color).toBe("#12AB34");
  });

  it("deletes only the selected installment, without recreating it or cancelling the other installments", async () => {
    const { context, month, input } = await fixture();
    await createEntry(context, input);
    const january = await createMonth(context, { year: 2046, month: 1 });
    const second = (await listEntries(context, january.id))[0];
    await deleteEntry(context, second.id);
    await setMonthStatus(context, { monthId: january.id, status: "OPEN" });
    expect(await listEntries(context, january.id)).toHaveLength(0);
    expect(await getMonthSummary(context, january.id)).toMatchObject({ expense: "0.00" });
    expect(await getCreditCardSummary(context)).toMatchObject({ used: "240.30" });
    const february = await createMonth(context, { year: 2046, month: 2 });
    expect((await listEntries(context, february.id))[0].installment).toMatchObject({ number: 3, remainingAmount: "240.30" });
    expect(await listEntries(context, month.id)).toHaveLength(1);
  });

  it("supports 120 exact-cent installments and can attach an old credit expense without duplicating it", async () => {
    const { context, input, month, card } = await fixture();
    const purchase = await createEntry(context, { ...input, amount: "0.01", installmentCount: 120 });
    expect(purchase.installment).toMatchObject({ total: "1.20", remainingAmount: "1.20" });
    expect(await prisma.creditInstallment.count({ where: { purchaseId: purchase.installment!.purchaseId } })).toBe(120);
    const old = await prisma.entry.create({ data: { householdId: context.householdId, monthId: month.id, kind: "EXPENSE", moneySource: "CASH", description: "Old credit", occurredOn: new Date("2045-12-01"), amount: "20.00", monthCategoryId: input.monthCategoryId, paymentMethodId: input.paymentMethodId } });
    const linked = await updateEntry(context, old.id, { creditCardId: card.id });
    expect(linked.id).toBe(old.id);
    expect(linked.installment).toMatchObject({ number: 1, count: 1, total: "20.00", paid: false });
    expect(await listEntries(context, month.id)).toHaveLength(2);
    expect(await getMonthSummary(context, month.id)).toMatchObject({ expense: "0.00" });
  });

  it("retries simultaneous month and purchase creation without losing or duplicating installments", async () => {
    const { context, input } = await fixture();
    const [first, january] = await Promise.all([
      createEntry(context, input), createMonth(context, { year: 2046, month: 1 }),
    ]);
    const entries = await listEntries(context, january.id);
    expect(entries).toHaveLength(1);
    expect(entries[0].installment).toMatchObject({ purchaseId: first.installment!.purchaseId, number: 2 });
    expect(await prisma.creditInstallment.count({ where: { purchaseId: first.installment!.purchaseId } })).toBe(3);
    expect(await getMonthSummary(context, january.id)).toMatchObject({ expense: "0.00" });
    expect(await getCreditCardSummary(context)).toMatchObject({ used: "360.45" });
  });

  it("groups purchases by each card's closing, locks paid invoices, and protects automatic cash entries", async () => {
    const { context, input, month, card } = await fixture();
    const first = await createEntry(context, input);
    const other = await createEntry(context, { ...input, amount: "40.05", installmentCount: 1 });
    const statementId = first.installment!.statementId!;
    expect(other.installment!.statementId).toBe(statementId);
    expect((await listCreditStatements(context))[0]).toMatchObject({ total: "160.20", items: [{ amount: "120.15" }, { amount: "40.05" }] });
    await setCreditStatementPaid(context, { statementId, monthId: month.id, paid: true, paymentOn: "2045-12-07" });
    expect(await getMonthSummary(context, month.id)).toMatchObject({ expense: "160.20" });
    expect(await getCreditCardSummary(context)).toMatchObject({ used: "240.30", available: "759.70" });
    const cash = (await listEntries(context, month.id)).find((item) => item.creditStatementId)!;
    expect(cash.description).toBe("Fatura Nubank · Principal · dezembro de 2045");
    await expect(updateEntry(context, cash.id, { amount: "1.00" })).rejects.toMatchObject({ code: "STATEMENT_PAYMENT_MANAGED" });
    await expect(deleteEntry(context, cash.id)).rejects.toMatchObject({ code: "STATEMENT_PAYMENT_MANAGED" });
    await expect(deleteEntry(context, first.id)).rejects.toMatchObject({ code: "STATEMENT_PAID" });
    await expect(createEntry(context, { ...input, installmentCount: 1 })).rejects.toMatchObject({ code: "STATEMENT_PAID" });
    expect(await prisma.creditPurchase.count({ where: { householdId: context.householdId } })).toBe(2);
    await setCreditStatementPaid(context, { statementId, monthId: month.id, paid: false });
    await deleteEntry(context, other.id);
    expect((await listCreditStatements(context))[0].total).toBe("120.15");
    await setCreditStatementPaid(context, { statementId, monthId: month.id, paid: true });
    expect(await getMonthSummary(context, month.id)).toMatchObject({ expense: "120.15" });
    expect(await prisma.entry.count({ where: { creditStatementId: statementId } })).toBe(1);
    const later = await createEntry(context, { ...input, occurredOn: "2045-12-01", amount: "30.00", installmentCount: 1 });
    expect(later.installment!.statementId).not.toBe(statementId);
    expect(later.installment).toMatchObject({ closingOn: "2045-12-30", dueOn: "2046-01-06" });
    const separate = await saveCreditCard(context, { bankName: "Inter", limit: "500.00", color: "#FF7A00", closingDay: 18 });
    const purchase = await createEntry(context, { ...input, creditCardId: separate.id, amount: "10.00", installmentCount: 1 });
    expect(purchase.installment).toMatchObject({ closingOn: "2045-12-18", dueOn: "2045-12-25" });
    expect(purchase.installment!.statementId).not.toBe(later.installment!.statementId);
    expect((await getCreditCardSummary(context)).cards.find((item) => item.id === card.id)?.used).toBe("270.30");
  });

  it("requires real closing dates, preserves generated dates on card edits, and rejects foreign invoice references", async () => {
    const { context, input, card, month } = await fixture();
    const oldCard = await prisma.creditCard.create({ data: { householdId: context.householdId, bankName: "Legacy", limit: "1000.00", color: "#123456" } });
    await expect(createEntry(context, { ...input, creditCardId: oldCard.id })).rejects.toMatchObject({ code: "CARD_CLOSING_REQUIRED" });
    await saveCreditCard(context, { id: oldCard.id, bankName: "Legacy", limit: "1000.00", color: "#123456", closingDay: 31 });
    const first = await createEntry(context, input);
    await saveCreditCard(context, { id: card.id, bankName: "Nubank", limit: "1000.00", color: "#123456", closingDay: 20 });
    const second = await createEntry(context, { ...input, installmentCount: 1 });
    expect(second.installment).toMatchObject({ statementId: first.installment!.statementId, closingOn: "2045-11-30", dueOn: "2045-12-07" });
    const foreign = await fixture();
    const foreignEntry = await createEntry(foreign.context, foreign.input);
    await expect(prisma.creditInstallment.update({ where: { id: (await prisma.creditInstallment.findFirstOrThrow({ where: { purchaseId: first.installment!.purchaseId } })).id }, data: { statementId: foreignEntry.installment!.statementId } })).rejects.toMatchObject({ code: "P2003" });
    await expect(setCreditStatementPaid(foreign.context, { statementId: first.installment!.statementId!, monthId: foreign.month.id, paid: true })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await setCreditStatementPaid(context, { statementId: first.installment!.statementId!, monthId: month.id, paid: true });
    await setMonthStatus(context, { monthId: month.id, status: "CLOSED" });
    const anotherMonth = await createMonth(context, { year: 2046, month: 1 });
    await expect(setCreditStatementPaid(context, { statementId: first.installment!.statementId!, monthId: anotherMonth.id, paid: false })).rejects.toMatchObject({ code: "MONTH_CLOSED" });
    expect(await getMonthSummary(context, month.id)).toMatchObject({ expense: "240.30" });
  });

  it("serializes simultaneous invoice payments and preserves future reservations", async () => {
    const { context, input, month } = await fixture();
    const entry = await createEntry(context, input);
    const payment = { statementId: entry.installment!.statementId!, monthId: month.id, paid: true, paymentOn: "2045-12-07" };
    await Promise.all([setCreditStatementPaid(context, payment), setCreditStatementPaid(context, payment)]);
    expect(await prisma.entry.count({ where: { creditStatementId: payment.statementId, deletedAt: null } })).toBe(1);
    expect(await getMonthSummary(context, month.id)).toMatchObject({ expense: "120.15" });
    expect(await getCreditCardSummary(context)).toMatchObject({ used: "240.30", available: "759.70" });
    expect(await prisma.month.count({ where: { householdId: context.householdId } })).toBe(1);
  });

  it("enforces invoice dates, paid amount and cash-entry shape in PostgreSQL", async () => {
    const { context, card, month, input } = await fixture();
    const data = { householdId: context.householdId, creditCardId: card.id, year: 2045, month: 11, closingOn: new Date("2045-11-30"), dueOn: new Date("2045-12-07") };
    await expect(prisma.creditStatement.create({ data: { ...data, dueOn: new Date("2045-12-06") } })).rejects.toThrow(/credit_statements_valid_cycle/);
    await expect(prisma.creditStatement.create({ data: { ...data, paidAt: new Date(), paidAmount: null } })).rejects.toThrow(/credit_statements_valid_cycle/);
    const entry = await createEntry(context, input);
    await expect(prisma.entry.create({ data: { householdId: context.householdId, monthId: month.id, description: "Invalid payment", amount: "1.00", kind: "INCOME", creditStatementId: entry.installment!.statementId } })).rejects.toThrow(/entries_statement_payment_only/);
  });

  it("requires a card when converting debit to credit and counts only the later invoice payment", async () => {
    const { context, card, month, input } = await fixture();
    const debit = await prisma.paymentMethod.findFirstOrThrow({ where: { householdId: context.householdId, normalizedName: "débito" } });
    const entry = await createEntry(context, { monthId: month.id, kind: "EXPENSE", amount: "20.00", description: "Mercado", occurredOn: input.occurredOn, monthCategoryId: input.monthCategoryId, paymentMethodId: debit.id });
    expect(await getMonthSummary(context, month.id)).toMatchObject({ expense: "20.00" });
    await expect(updateEntry(context, entry.id, { paymentMethodId: input.paymentMethodId })).rejects.toMatchObject({ code: "INVALID_CARD" });
    const credit = await updateEntry(context, entry.id, { paymentMethodId: input.paymentMethodId, creditCardId: card.id });
    expect(credit.id).toBe(entry.id);
    expect(await getMonthSummary(context, month.id)).toMatchObject({ expense: "0.00" });
    await setCreditStatementPaid(context, { statementId: credit.installment!.statementId!, monthId: month.id, paid: true });
    expect(await getMonthSummary(context, month.id)).toMatchObject({ expense: "20.00" });
    expect(await getCreditCardSummary(context)).toMatchObject({ used: "0.00", available: "1000.00" });
  });
});
