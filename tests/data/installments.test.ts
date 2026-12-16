import { describe, expect, it } from "vitest";
import { installmentCompetence, installmentTotal } from "../../src/lib/finance/installments";

describe("installment calculations", () => {
  it("rolls competency through years without shifting to the purchase date", () => {
    expect(installmentCompetence(2026, 12, 2)).toEqual({ year: 2027, month: 1 });
    expect(installmentCompetence(2026, 10, 1)).toEqual({ year: 2026, month: 10 });
    expect(installmentCompetence(2026, 12, 120)).toEqual({ year: 2036, month: 11 });
  });
  it("multiplies integer cents and rejects invalid counts, zero and overflow", () => {
    expect(installmentTotal("120.15", 3)).toBe("360.45");
    expect(installmentTotal("0.01", 120)).toBe("1.20");
    expect(installmentTotal("999999999999.99", 1)).toBe("999999999999.99");
    for (const [amount, count] of [["0.00", 1], ["10.00", 0], ["10.00", 121], ["10.00", 1.5], ["-1.00", 1], ["1,00", 1], ["999999999999.99", 2]] as const) expect(installmentTotal(amount, count)).toBeNull();
  });
});
