import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { legacyFixture } from "../fixtures/legacy-csv";

vi.mock("server-only", () => ({}));
vi.hoisted(() => {
  const url = process.env.TEST_DATABASE_URL;
  if (url) {
    const parsed = new URL(url);
    if (!parsed.pathname.endsWith("_test") || !["localhost", "127.0.0.1"].includes(parsed.hostname)) {
      throw new Error("Integration tests require a local database ending in _test.");
    }
    process.env.DATABASE_URL = url;
  }
});
import { prisma } from "../../src/lib/prisma";
import {
  applyGlobalCategory, commitLegacyCsv, createEntry, createGlobalCategory,
  createMonth, createMonthCategory, createPaymentMethod, deleteEntry, getMonthSummary,
  listEntries, listMonthCategories, previewGlobalCategoryApplication, setMonthStatus,
  updateEntry, updateGlobalCategory, updateMonthCategory, updateMonthPeriod, getMonth, getFinanceHistory,
} from "../../src/server/finance";
import type { AuthorizedHouseholdContext } from "../../src/server/finance/types";

const enabled = Boolean(process.env.TEST_DATABASE_URL);
let owner: AuthorizedHouseholdContext;
let editor: AuthorizedHouseholdContext;
let outsider: AuthorizedHouseholdContext;

describe.skipIf(!enabled)("PostgreSQL: security and finance invariants", () => {
  beforeAll(async () => {
    const suffix = randomUUID();
    const home = await prisma.household.create({ data: { name: `Test ${suffix}` } });
    const other = await prisma.household.create({ data: { name: `Other ${suffix}` } });
    async function member(householdId: string, role: "OWNER" | "EDITOR") {
      const sub = randomUUID();
      const user = await prisma.user.create({ data: { googleSubject: sub, email: `${sub}@example.test`, emailNormalized: `${sub}@example.test` } });
      await prisma.householdMember.create({ data: { householdId, userId: user.id, role } });
      return { householdId, userId: user.id, role };
    }
    owner = await member(home.id, "OWNER");
    editor = await member(home.id, "EDITOR");
    outsider = await member(other.id, "OWNER");
  });
  afterAll(async () => { await prisma.$disconnect(); });

  it("aggregates authorized history exactly, keeping closed months and excluding deleted and future records", async () => {
    const home = await prisma.household.create({ data: { name: "History " + randomUUID(), members: { create: { userId: owner.userId, role: "OWNER" } } } });
    const context = { ...owner, householdId: home.id };
    const previous = await createMonth(context, { year: 2040, month: 12 });
    const current = await createMonth(context, { year: 2041, month: 1, periodStart: "2040-12-25" });
    const future = await createMonth(context, { year: 2041, month: 2 });
    await createEntry(context, { monthId: previous.id, kind: "INVESTMENT", description: "Old deposit", amount: "100.01", occurredOn: "2040-12-01" });
    await setMonthStatus(context, { monthId: previous.id, status: "CLOSED" });
    for (const amount of ["0.10", "0.20"]) await createEntry(context, { monthId: current.id, kind: "INCOME", description: "Salary", moneySource: "VA", amount, occurredOn: "2040-12-25" });
    const deleted = await createEntry(context, { monthId: current.id, kind: "INVESTMENT", description: "Deleted", amount: "99.00", occurredOn: "2040-12-25" });
    await deleteEntry(context, deleted.id);
    await createEntry(context, { monthId: future.id, kind: "INVESTMENT", description: "Future", amount: "999.00", occurredOn: "2041-02-01" });
    expect(await getFinanceHistory(context, current.id)).toEqual([
      { id: previous.id, year: 2040, month: 12, income: "0.00", expense: "0.00", investment: "100.01" },
      { id: current.id, year: 2041, month: 1, income: "0.30", expense: "0.00", investment: "0.00" },
    ]);
    await expect(getFinanceHistory(outsider, current.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getFinanceHistory({ ...context, userId: outsider.userId }, current.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("preserves monthly snapshots and never duplicates a renamed global category", async () => {
    const global = await createGlobalCategory(owner, { name: "Alimentação", defaultExpectedAmount: "400.00" });
    const first = await createMonth(owner, { year: 2026, month: 1 });
    const copy = (await listMonthCategories(owner, first.id)).find((category) => category.globalCategoryId === global.id)!;
    await updateMonthCategory(owner, copy.id, { name: "Compras", expectedAmount: "350.00" });
    await updateGlobalCategory(owner, global.id, { name: "Mercado", defaultExpectedAmount: "500.00" });
    const second = await createMonth(owner, { year: 2026, month: 2 });
    expect((await listMonthCategories(owner, first.id)).find((category) => category.id === copy.id)).toMatchObject({ name: "Compras", expectedAmount: "350.00" });
    expect((await listMonthCategories(owner, second.id)).find((category) => category.globalCategoryId === global.id)).toMatchObject({ name: "Mercado", expectedAmount: "500.00" });
    expect((await previewGlobalCategoryApplication(owner, "Mercado", global.id)).alreadyApplied).toHaveLength(2);
    expect(await applyGlobalCategory(owner, global.id)).toEqual({ appliedMonths: 0 });
    expect(await listMonthCategories(owner, first.id)).toHaveLength(5);
  });

  it("rejects foreign family IDs in reads, writes, and direct database references", async () => {
    const month = await createMonth(owner, { year: 2026, month: 3 });
    const category = (await listMonthCategories(owner, month.id))[0];
    const method = await createPaymentMethod(owner, { name: "Transferência" });
    const otherMethod = await createPaymentMethod(outsider, { name: "Crédito" });
    const input = { monthId: month.id, kind: "EXPENSE" as const, description: "Teste", occurredOn: "2026-03-01", amount: "10.10", monthCategoryId: category.id, paymentMethodId: method.id };
    const entry = await createEntry(owner, input);
    await expect(listEntries(outsider, month.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateEntry(outsider, entry.id, { amount: "1.00" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteEntry(outsider, entry.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(createEntry(owner, { ...input, paymentMethodId: otherMethod.id })).rejects.toMatchObject({ code: "INVALID_REFERENCE" });
    await expect(prisma.entry.create({ data: { householdId: owner.householdId, monthId: month.id, kind: "EXPENSE", description: "Invalid FK", amount: "1.00", monthCategoryId: category.id, paymentMethodId: otherMethod.id } })).rejects.toMatchObject({ code: "P2003" });
    await expect(listEntries({ ...owner, userId: outsider.userId }, month.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await getMonthSummary(owner, month.id)).toMatchObject({ expense: "10.10", balance: "-10.10" });
  });

  it("enforces owner-only closing and locks every monthly mutation", async () => {
    const month = await createMonth(owner, { year: 2026, month: 4 });
    const income = { monthId: month.id, kind: "INCOME" as const, description: "Salário", occurredOn: "2026-04-01", amount: "100.00" };
    const entry = await createEntry(editor, income);
    await expect(setMonthStatus(editor, { monthId: month.id, status: "CLOSED" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await setMonthStatus(owner, { monthId: month.id, status: "CLOSED" });
    await expect(createEntry(owner, income)).rejects.toMatchObject({ code: "MONTH_CLOSED" });
    await expect(updateEntry(owner, entry.id, { amount: "2.00" })).rejects.toMatchObject({ code: "MONTH_CLOSED" });
    await expect(deleteEntry(owner, entry.id)).rejects.toMatchObject({ code: "MONTH_CLOSED" });
    await expect(createMonthCategory(owner, { monthId: month.id, name: "Novo", expectedAmount: "1.00" })).rejects.toMatchObject({ code: "MONTH_CLOSED" });
    await setMonthStatus(owner, { monthId: month.id, status: "OPEN" });
    await deleteEntry(owner, entry.id);
    expect(await listEntries(owner, month.id)).toHaveLength(0);
    expect(await prisma.entry.findUnique({ where: { id: entry.id } })).toMatchObject({ deletedAt: expect.any(Date) });
  });

  it("rolls back global application when a local name conflicts", async () => {
    const month = await createMonth(owner, { year: 2026, month: 5 });
    await createMonthCategory(owner, { monthId: month.id, name: "Viagem", expectedAmount: "0.00" });
    const global = await createGlobalCategory(owner, { name: "Viagem", defaultExpectedAmount: "100.00" });
    const before = await prisma.monthCategory.count({ where: { globalCategoryId: global.id } });
    await expect(applyGlobalCategory(owner, global.id)).rejects.toMatchObject({ code: "CATEGORY_CONFLICT" });
    expect(await prisma.monthCategory.count({ where: { globalCategoryId: global.id } })).toBe(before);
  });

  it("imports CSV atomically, reconciles totals, and prevents duplicates", async () => {
    const month = await createMonth(outsider, { year: 2026, month: 10 });
    const csvText = legacyFixture();
    const input = { monthId: month.id, csvText, filename: "sample.csv" };
    const result = await commitLegacyCsv(outsider, input);
    expect(result).toMatchObject({ createdEntries: 4, createdCategories: 2, alreadyImported: false });
    expect(await getMonthSummary(outsider, month.id)).toMatchObject({ income: "110.00", expense: "5.00", balance: "105.00", usagePercent: "4.55" });
    expect(await commitLegacyCsv(outsider, input)).toMatchObject({ alreadyImported: true, createdEntries: 0 });
    expect(await listEntries(outsider, month.id)).toHaveLength(4);
    const rows = await prisma.importRow.findMany({ where: { importBatchId: result.batchId } });
    expect(rows.filter((row) => row.sourceRow === 10)).toHaveLength(2);
  });

  it("counts September's salary and early-paid bills in October, with a movable period", async () => {
    const month = await createMonth(owner, { year: 2026, month: 10 });
    expect(month).toMatchObject({ periodStart: "2026-10-01", periodEnd: "2026-10-31" });
    const salary = await createEntry(editor, {
      monthId: month.id, kind: "INCOME", description: "Salário de outubro",
      occurredOn: "2026-09-25", amount: "3000.00", startsFinancialMonth: true,
    });
    expect(await getMonth(owner, month.id)).toMatchObject({ periodStart: "2026-09-25", periodEnd: "2026-10-24" });
    const category = await createMonthCategory(owner, { monthId: month.id, name: "Conta de outubro", expectedAmount: "100.00" });
    const method = await createPaymentMethod(owner, { name: "Pix" });
    await createEntry(editor, {
      monthId: month.id, kind: "EXPENSE", description: "Conta paga adiantada", occurredOn: "2026-09-25",
      amount: "100.00", monthCategoryId: category.id, paymentMethodId: method.id,
    });
    expect(await getMonthSummary(owner, month.id)).toMatchObject({ income: "3000.00", expense: "100.00", balance: "2900.00" });
    await updateMonthPeriod(editor, { monthId: month.id, periodStart: "2026-09-25", periodEnd: "2026-10-23" });
    await updateEntry(editor, salary.id, { occurredOn: "2026-09-24", startsFinancialMonth: true });
    expect(await getMonth(owner, month.id)).toMatchObject({ periodStart: "2026-09-24", periodEnd: "2026-10-23" });
    const november = await createMonth(owner, { year: 2026, month: 11, periodStart: "2026-10-24", periodEnd: "2026-11-24" });
    expect(await getMonthSummary(owner, november.id)).toMatchObject({ income: "0.00", expense: "0.00" });
    expect((await listEntries(owner, month.id)).map((entry) => entry.occurredOn).sort()).toEqual(["2026-09-24", "2026-09-25"]);
    // Adjusting dates or removing the salary never changes the competency of existing bills.
    await deleteEntry(owner, salary.id);
    expect(await getMonthSummary(owner, month.id)).toMatchObject({ expense: "100.00" });
    expect(await getMonth(owner, month.id)).toMatchObject({ periodStart: "2026-09-24", periodEnd: "2026-10-23" });
    expect(await prisma.auditEvent.count({ where: { entityId: month.id, action: "MONTH_PERIOD_UPDATED" } })).toBe(3);
  });

  it("protects financial periods from foreign families, invalid dates and closed-month changes", async () => {
    const month = await createMonth(owner, { year: 2027, month: 1, periodStart: "2026-12-25" });
    const input = { monthId: month.id, periodStart: "2026-12-24", periodEnd: "2027-01-23" };
    await expect(updateMonthPeriod(outsider, input)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateMonthPeriod(owner, { ...input, periodEnd: "2026-12-23" })).rejects.toMatchObject({ code: "INVALID_PERIOD" });
    const before = await getMonth(owner, month.id);
    await setMonthStatus(owner, { monthId: month.id, status: "CLOSED" });
    await expect(updateMonthPeriod(editor, input)).rejects.toMatchObject({ code: "MONTH_CLOSED" });
    await expect(createEntry(owner, { monthId: month.id, kind: "INCOME", description: "Salário", occurredOn: input.periodStart, amount: "100.00", startsFinancialMonth: true })).rejects.toMatchObject({ code: "MONTH_CLOSED" });
    expect(await getMonth(owner, month.id)).toMatchObject({ periodStart: before.periodStart, periodEnd: before.periodEnd });
    await setMonthStatus(owner, { monthId: month.id, status: "OPEN" });
    expect(await updateMonthPeriod(editor, input)).toMatchObject({ id: month.id, periodStart: input.periodStart, periodEnd: input.periodEnd });
  });

  it("separates cash and VA/VR, counts investments once, and keeps edits and deletions consistent", async () => {
    const month = await createMonth(owner, { year: 2027, month: 2 });
    const categories = await prisma.monthCategory.findMany({ where: { monthId: month.id } });
    const methods = await prisma.paymentMethod.findMany({ where: { householdId: owner.householdId } });
    for (const [moneySource, amount] of [["CASH", "3000.00"], ["VA", "500.00"], ["VR", "300.00"]] as const) {
      await createEntry(owner, { monthId: month.id, kind: "INCOME", moneySource, description: moneySource, occurredOn: "2027-02-01", amount });
    }
    for (const [name, amount] of [["Débito", "100.00"], ["VA", "50.00"], ["VR", "25.00"]]) {
      const category = categories.find((item) => item.name === name)!;
      const method = methods.find((item) => item.name === name)!;
      const entry = await createEntry(owner, { monthId: month.id, kind: "EXPENSE", description: name, occurredOn: "2027-02-02", amount, monthCategoryId: category.id, paymentMethodId: method.id });
      expect(entry.moneySource).toBe(name === "Débito" ? "CASH" : name);
    }
    const investment = await createEntry(owner, { monthId: month.id, kind: "INVESTMENT", description: "Reserva", occurredOn: "2027-02-02", amount: "200.00" });
    expect(await getMonthSummary(owner, month.id)).toMatchObject({ income: "3800.00", cashIncome: "3000.00", benefitsIncome: "800.00", expense: "175.00", investment: "200.00", cashBalance: "2700.00", benefitsBalance: "725.00", balance: "3425.00" });
    await expect(createEntry(owner, { monthId: month.id, kind: "INVESTMENT", moneySource: "VA", description: "Inválido", occurredOn: "2027-02-03", amount: "10.00" })).rejects.toMatchObject({ code: "INVALID_ENTRY" });
    await updateEntry(owner, investment.id, { amount: "250.00" });
    expect(await getMonthSummary(owner, month.id)).toMatchObject({ investment: "250.00", cashBalance: "2650.00", benefitsBalance: "725.00" });
    await deleteEntry(owner, investment.id);
    expect(await getMonthSummary(owner, month.id)).toMatchObject({ investment: "0.00", cashBalance: "2900.00", benefitsBalance: "725.00" });
    await setMonthStatus(owner, { monthId: month.id, status: "CLOSED" });
    await expect(createEntry(owner, { monthId: month.id, kind: "INVESTMENT", description: "Bloqueado", occurredOn: "2027-02-03", amount: "10.00" })).rejects.toMatchObject({ code: "MONTH_CLOSED" });
  });
});
