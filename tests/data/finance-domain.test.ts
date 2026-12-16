import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { previewLegacyCsv } from "../../src/server/finance/legacy-csv";
import { canonicalMoney, centsToMoney, moneyToCents, percentOf } from "../../src/server/finance/money";

import { legacyFixture } from "../fixtures/legacy-csv";

describe("exact money calculations", () => {
  it("stores values as integer cents and rounds ratios at two decimal places", () => {
    expect(canonicalMoney("110.00")).toBe("110.00");
    expect(centsToMoney(moneyToCents("110.00") - moneyToCents("5.00"))).toBe("105.00");
    expect(percentOf(moneyToCents("5.00"), moneyToCents("110.00"))).toBe("4.55");
    expect(percentOf(500n, 0n)).toBeNull();
    expect(() => moneyToCents("1.001")).toThrow();
  });
});

describe("legacy positional CSV", () => {
  it("keeps two entries in one physical row and preserves repeated expenses", () => {
    const preview = previewLegacyCsv(legacyFixture());
    expect(preview.issues).toEqual([]);
    expect(preview.valid).toBe(true);
    expect(preview.entries).toHaveLength(4);
    expect(preview.entries.filter((entry) => entry.sourceRow === 10)).toHaveLength(2);
    expect(preview.categories).toHaveLength(2);
    expect(preview.categories.find((category) => category.name === "Internet")?.expectedAmount).toBe("15.00");
    expect(preview.entries.filter((entry) => entry.categoryName === "Cred.MP")).toHaveLength(2);
    expect(preview.totals).toEqual({ income: "110.00", expense: "5.00", balance: "105.00", usagePercent: "4.55" });
  });

  it("blocks a file whose displayed controls diverge", () => {
    const preview = previewLegacyCsv(legacyFixture().replace("Saldo: R$ 105,00", "Saldo: R$ 104,00"));
    expect(preview.valid).toBe(false);
    expect(preview.issues.map((issue) => issue.code)).toContain("BALANCE_MISMATCH");
  });
});

it.skipIf(!process.env.LEGACY_CSV_SAMPLE)("reconciles the supplied household CSV without keeping it in the repository", () => {
  const csvText = readFileSync(process.env.LEGACY_CSV_SAMPLE!, "utf8");
  const preview = previewLegacyCsv(csvText);
  expect(preview.issues).toEqual([]);
  expect(preview.valid).toBe(true);
  expect(preview.entries.length).toBeGreaterThan(0);
});
