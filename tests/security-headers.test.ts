import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../src/proxy";

describe("production content security policy", () => {
  beforeEach(() => vi.stubEnv("NODE_ENV", "production"));
  afterEach(() => vi.unstubAllEnvs());

  it("allows HTTP previews on loopback while retaining nonce protection", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
      const policy = proxy(new NextRequest(`http://${host}:3100/entrar`)).headers.get("Content-Security-Policy");
      expect(policy).not.toContain("upgrade-insecure-requests");
      expect(policy).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
      expect(policy).toContain("frame-ancestors 'none'");
      expect(policy).not.toContain("'unsafe-eval'");
    }
  });

  it("retains HTTPS upgrades on public HTTP and HTTPS and local HTTPS", () => {
    for (const url of ["http://finance.example/", "https://finance.example/", "https://localhost:3100/"]) {
      const policy = proxy(new NextRequest(url)).headers.get("Content-Security-Policy");
      expect(policy).toContain("upgrade-insecure-requests");
    }
  });

  it("does not exempt public hosts or trust a forwarded localhost header", () => {
    for (const host of ["localhost.example", "127.0.0.1.example", "finance.example"]) {
      const request = new NextRequest(`http://${host}/`, { headers: { "x-forwarded-host": "localhost:3100" } });
      expect(proxy(request).headers.get("Content-Security-Policy")).toContain("upgrade-insecure-requests");
    }
  });
});
