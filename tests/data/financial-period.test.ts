import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { calendarPeriod, isOutsidePeriod, suggestedPeriodEnd } from "../../src/lib/finance/financial-period";
import { validatePeriod } from "../../src/server/finance/period";

describe("financial periods", () => {
  it("starts October on September's payday and includes both boundary days", () => {
    const period = { periodStart: "2026-09-25", periodEnd: suggestedPeriodEnd("2026-09-25") };
    expect(period.periodEnd).toBe("2026-10-24");
    expect(isOutsidePeriod("2026-09-24", period)).toBe(true);
    expect(isOutsidePeriod("2026-09-25", period)).toBe(false);
    expect(isOutsidePeriod("2026-10-24", period)).toBe(false);
    expect(isOutsidePeriod("2026-10-25", period)).toBe(true);
    expect(isOutsidePeriod("", period)).toBe(false);
  });

  it.each([
    ["2026-10-24", "2026-11-23"],
    ["2026-12-25", "2027-01-24"],
    ["2027-01-31", "2027-02-27"],
    ["2028-01-31", "2028-02-28"],
  ])("suggests the end for %s, including shorter months and new years", (start, end) => {
    expect(suggestedPeriodEnd(start)).toBe(end);
  });

  it("retains calendar defaults and leap years", () => {
    expect(calendarPeriod(2026, 10)).toEqual({ periodStart: "2026-10-01", periodEnd: "2026-10-31" });
    expect(calendarPeriod(2028, 2).periodEnd).toBe("2028-02-29");
  });

  it("rejects impossible dates and reversed periods", () => {
    expect(() => validatePeriod({ periodStart: "2026-02-30", periodEnd: "2026-03-24" })).toThrow();
    expect(() => validatePeriod({ periodStart: "2026-09-25", periodEnd: "2026-09-24" })).toThrow();
    expect(validatePeriod({ periodStart: "2026-09-25", periodEnd: "2026-09-25" })).toEqual({
      periodStart: new Date("2026-09-25T00:00:00.000Z"), periodEnd: new Date("2026-09-25T00:00:00.000Z"),
    });
  });
});
