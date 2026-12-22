import { describe, expect, it } from "vitest";
import { canAccessSection, isSafeNextPath } from "@/lib/auth/session";

describe("RBAC visibility matrix & redirect safety", () => {
  it("enforces role visibility across Admin, Resolver, Viewer, and Operator", () => {
    expect(canAccessSection("ADMIN", "settings")).toBe(true);
    expect(canAccessSection("ADMIN", "knowledge")).toBe(true);
    expect(canAccessSection("RESOLVER", "queue")).toBe(true);
    expect(canAccessSection("RESOLVER", "settings")).toBe(false);
    expect(canAccessSection("VIEWER", "overview")).toBe(true);
    expect(canAccessSection("VIEWER", "queue")).toBe(false);
    expect(canAccessSection("OPERATOR", "overview")).toBe(false);
  });

  it("blocks open-redirect next paths", () => {
    expect(isSafeNextPath("/app/queue")).toBe("/app/queue");
    expect(isSafeNextPath("https://evil.example")).toBe("/app");
    expect(isSafeNextPath("//evil.example")).toBe("/app");
    expect(isSafeNextPath(null)).toBe("/app");
  });
});
