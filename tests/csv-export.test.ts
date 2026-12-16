import { describe, expect, it } from "vitest";

import { csvCell, csvLine } from "../src/lib/finance/csv-export";

describe("exportação CSV", () => {
  it("protege texto que uma planilha poderia executar como fórmula", () => {
    expect(csvCell("=HYPERLINK(\"https://example.test\")"))
      .toBe('"\'=HYPERLINK(""https://example.test"")"');
    expect(csvCell("  +SUM(1,2)")).toBe('"\'  +SUM(1,2)"');
    expect(csvCell("\t@cmd")).toBe('"\' @cmd"');
  });

  it("preserva células normais e separa colunas", () => {
    expect(csvLine(["Mercado", "10.50"])).toBe('"Mercado","10.50"');
  });
});
