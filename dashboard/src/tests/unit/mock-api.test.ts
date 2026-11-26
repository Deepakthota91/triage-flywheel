import { describe, expect, it, beforeEach } from "vitest";
import { handleMockApi, mockStore } from "@/mocks/router";
import { SEED_USERS } from "@/mocks/seed";
import { canAccessSection, isSafeNextPath } from "@/lib/auth/session";

const adminUser = SEED_USERS.find((u) => u.role === "ADMIN" && u.tenant_id === "ten_metrowater")!;
const resolverUser = SEED_USERS.find((u) => u.role === "RESOLVER")!;
const viewerUser = SEED_USERS.find((u) => u.role === "VIEWER")!;
const operatorUser = SEED_USERS.find((u) => u.role === "OPERATOR")!;

describe("Mock API role enforcement & security", () => {
  beforeEach(() => {
    mockStore.reset();
  });

  it("rejects unauthenticated requests to dashboard endpoints with 401", async () => {
    const res = await handleMockApi({
      method: "GET",
      pathname: "/api/v1/dashboard/stats",
      searchParams: new URLSearchParams(),
      user: null,
    });
    expect(res.status).toBe(401);
  });

  it("returns 404 on operator endpoints for anonymous and agency admins", async () => {
    const anon = await handleMockApi({
      method: "GET",
      pathname: "/api/v1/operator/tenants",
      searchParams: new URLSearchParams(),
      user: null,
    });
    expect(anon.status).toBe(404);

    const admin = await handleMockApi({
      method: "GET",
      pathname: "/api/v1/operator/tenants",
      searchParams: new URLSearchParams(),
      user: adminUser,
    });
    expect(admin.status).toBe(404);

    const op = await handleMockApi({
      method: "GET",
      pathname: "/api/v1/operator/tenants",
      searchParams: new URLSearchParams(),
      user: operatorUser,
    });
    expect(op.status).toBe(200);
  });

  it("enforces role permissions across Viewer, Resolver, and Admin", async () => {
    // Viewer cannot access queue, knowledge, runbooks, or settings
    const vQueue = await handleMockApi({
      method: "GET",
      pathname: "/api/v1/dashboard/queue",
      searchParams: new URLSearchParams(),
      user: viewerUser,
    });
    expect(vQueue.status).toBe(403);

    const vDocs = await handleMockApi({
      method: "GET",
      pathname: "/api/v1/documents",
      searchParams: new URLSearchParams(),
      user: viewerUser,
    });
    expect(vDocs.status).toBe(403);

    // Resolver can read runbooks but cannot approve them
    const rRead = await handleMockApi({
      method: "GET",
      pathname: "/api/v1/dashboard/runbooks",
      searchParams: new URLSearchParams(),
      user: resolverUser,
    });
    expect(rRead.status).toBe(200);

    const rApprove = await handleMockApi({
      method: "PATCH",
      pathname: "/api/v1/dashboard/runbooks/rb_mw_1",
      searchParams: new URLSearchParams(),
      body: { action: "APPROVE" },
      user: resolverUser,
    });
    expect(rApprove.status).toBe(403);
  });

  it("simulates 429 rate limit header", async () => {
    const res = await handleMockApi({
      method: "GET",
      pathname: "/api/v1/dashboard/stats",
      searchParams: new URLSearchParams(),
      user: adminUser,
      headers: { "x-simulate-rate-limit": "1" },
    });
    expect(res.status).toBe(429);
  });

  it("validates visibility matrix and safe next redirect paths", () => {
    expect(canAccessSection("VIEWER", "overview")).toBe(true);
    expect(canAccessSection("VIEWER", "queue")).toBe(false);
    expect(canAccessSection("RESOLVER", "queue")).toBe(true);
    expect(canAccessSection("RESOLVER", "knowledge")).toBe(false);
    expect(canAccessSection("ADMIN", "settings")).toBe(true);

    expect(isSafeNextPath("/app/queue")).toBe("/app/queue");
    expect(isSafeNextPath("https://evil.example")).toBe("/app");
    expect(isSafeNextPath("//evil.example")).toBe("/app");
  });
});
