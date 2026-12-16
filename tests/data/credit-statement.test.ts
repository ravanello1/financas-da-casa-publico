import { describe, expect, it } from "vitest";
import { firstStatement, statementDates } from "../../src/lib/finance/credit-statement";

const dates = (value: ReturnType<typeof statementDates>) => ({ closingOn: value.closingOn.toISOString().slice(0, 10), dueOn: value.dueOn.toISOString().slice(0, 10) });

describe("Credit invoice closing and seven-day due date", () => {
  it.each([
    ["2026-09-25", 26, "2026-09-26", "2026-10-03"],
    ["2026-09-26", 26, "2026-09-26", "2026-10-03"],
    ["2026-09-27", 26, "2026-10-26", "2026-11-02"],
    ["2026-12-31", 30, "2027-01-30", "2027-02-06"],
    ["2026-12-25", 28, "2026-12-28", "2027-01-04"],
    ["2027-02-28", 31, "2027-02-28", "2027-03-07"],
    ["2028-02-29", 31, "2028-02-29", "2028-03-07"],
    ["2027-03-01", 1, "2027-03-01", "2027-03-08"],
  ])("routes %s with closing day %s to the right invoice", (purchase, day, closing, due) => {
    expect(dates(firstStatement(purchase, day))).toEqual({ closingOn: closing, dueOn: due });
  });
  it("clamps each installment independently and rejects impossible days and dates", () => {
    expect(dates(statementDates(2027, 2, 31))).toEqual({ closingOn: "2027-02-28", dueOn: "2027-03-07" });
    expect(dates(statementDates(2027, 3, 31))).toEqual({ closingOn: "2027-03-31", dueOn: "2027-04-07" });
    expect(() => statementDates(2026, 9, 0)).toThrow(RangeError);
    expect(() => statementDates(2026, 9, 32)).toThrow(RangeError);
    expect(() => firstStatement("2026-02-30", 26)).toThrow(RangeError);
  });
});
