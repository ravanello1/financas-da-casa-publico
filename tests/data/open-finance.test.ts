import { describe, expect, it } from "vitest";
import { deduplicationKey, importedDescription, parseOpenFinanceFile, remainingInstallments, routeToMonth, type BudgetPeriod } from "../../src/lib/finance/open-finance";
import { asText, openFinanceFixture } from "../fixtures/open-finance";

describe("Open Finance file", () => {
  it("accepts the normalized export", () => {
    const result = parseOpenFinanceFile(asText(openFinanceFixture()));
    expect(result.ok).toBe(true);
  });

  it("rejects invalid JSON, unknown fields, floats and oversized files", () => {
    expect(parseOpenFinanceFile("{")).toEqual({ ok: false, errors: ["O arquivo não é um JSON válido."] });
    expect(parseOpenFinanceFile(asText({ ...openFinanceFixture(), token: "x" })).ok).toBe(false);
    const float = openFinanceFixture();
    float.transactions[0] = { ...float.transactions[0], amount: 10.5 as unknown as string };
    expect(parseOpenFinanceFile(asText(float)).ok).toBe(false);
    expect(parseOpenFinanceFile(" ".repeat(10) + "x".repeat(100_001))).toEqual({ ok: false, errors: ["Arquivo maior que 100 KB. Exporte um período menor."] });
  });

  it("validates card references, duplicates and installment shape", () => {
    const file = openFinanceFixture();
    const errors = (changed: unknown) => { const result = parseOpenFinanceFile(asText(changed)); return result.ok ? [] : result.errors.join(" "); };
    expect(errors({ ...file, cards: [] })).toContain("cartão não declarado");
    expect(errors({ ...file, transactions: [file.transactions[0], file.transactions[0]] })).toContain("transação repetida");
    expect(errors({ ...file, transactions: [{ ...file.transactions[5], installment: { number: 4, count: 3 } }] })).toContain("parcela maior");
    expect(errors({ ...file, transactions: [{ ...file.transactions[4], direction: "INFLOW" }] })).toContain("precisa ser saída");
    expect(errors({ ...file, transactions: [{ ...file.transactions[0], installment: { number: 1, count: 2 } }] })).toContain("parcelas só valem");
    expect(errors({ ...file, transactions: [{ ...file.transactions[0], amount: "0.00" }] })).toContain("valor zerado");
    expect(errors({ ...file, transactions: [{ ...file.transactions[0], description: "linha\nquebrada" }] })).toContain("texto inválido");
  });

  it("describes installments and groups them under one purchase key", () => {
    const [, , , , single, second, third] = openFinanceFixture().transactions;
    expect(remainingInstallments(single)).toBe(1);
    expect(remainingInstallments(second)).toBe(2);
    expect(importedDescription(second)).toBe("Loja de sapatos (parc. 2/3)");
    expect(importedDescription({ description: "x".repeat(300), installment: { number: 1, count: 2 } })).toHaveLength(300);
    expect(deduplicationKey(second)).toBe(deduplicationKey(third));
    expect(deduplicationKey(single)).toBe("transaction:cc-food");
  });
});

describe("routeToMonth", () => {
  const months: BudgetPeriod[] = [
    { id: "dec", year: 2045, month: 12, status: "OPEN", periodStart: "2045-11-25", periodEnd: "2045-12-24" },
    { id: "jan", year: 2046, month: 1, status: "CLOSED", periodStart: null, periodEnd: null },
  ];
  it("uses the financial period, then the calendar month", () => {
    expect(routeToMonth("2045-11-25", months)).toEqual({ ok: true, monthId: "dec" });
    expect(routeToMonth("2045-12-24", months)).toEqual({ ok: true, monthId: "dec" });
    expect(routeToMonth("2045-11-24", months)).toEqual({ ok: false, reason: "NO_MONTH" });
    expect(routeToMonth("2046-01-15", months)).toEqual({ ok: false, reason: "MONTH_CLOSED" });
  });
  it("refuses to guess between overlapping periods", () => {
    expect(routeToMonth("2045-12-20", [...months, { id: "other", year: 2045, month: 11, status: "OPEN", periodStart: "2045-11-20", periodEnd: "2045-12-20" }])).toEqual({ ok: false, reason: "AMBIGUOUS" });
  });
});
