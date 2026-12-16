import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
vi.mock("server-only", () => ({}));
import { assertSameOrigin, hashesMatch, readCsvUpload } from "../src/lib/finance/csv-upload";
import { parseBrlInput } from "../src/lib/finance/form-input";

describe("untrusted HTTP and monetary inputs", () => {
  it("rejects missing and foreign origins", () => {
    expect(() => assertSameOrigin(new NextRequest("https://finance.example/api", { method: "POST" }))).toThrow();
    expect(() => assertSameOrigin(new NextRequest("https://finance.example/api", { method: "POST", headers: { origin: "https://evil.example" } }))).toThrow();
    expect(() => assertSameOrigin(new NextRequest("https://finance.example/api", { method: "POST", headers: { origin: "https://finance.example" } }))).not.toThrow();
  });
  it("bounds bodies that omit Content-Length", async () => {
    const request = new NextRequest("https://finance.example/api", { method: "POST", body: "x".repeat(150_001) });
    await expect(readCsvUpload(request, "month")).rejects.toMatchObject({ status: 413 });
  });
  it("rejects malformed hashes and unreviewed file changes", () => {
    expect(hashesMatch("a".repeat(64), "a".repeat(64))).toBe(true);
    expect(hashesMatch("a".repeat(64), "b".repeat(64))).toBe(false);
    expect(hashesMatch("a", "a")).toBe(false);
  });
  it("parses Brazilian currency exactly and rejects ambiguous decimals and formulas", () => {
    expect(parseBrlInput("1.234,56")).toBe("1234.56");
    expect(parseBrlInput("0,1")).toBe("0.10");
    expect(parseBrlInput("12.34")).toBeNull();
    expect(parseBrlInput("-2,00")).toBeNull();
    expect(parseBrlInput("=SUM(1,2)")).toBeNull();
    expect(parseBrlInput("1e20")).toBeNull();
  });
});
