import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockTransaction } = vi.hoisted(() => ({ mockTransaction: vi.fn() }));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    membership: { create: vi.fn() },
    invitation: { updateMany: vi.fn() },
    $transaction: mockTransaction,
  },
}));

// Registration now creates a login and a membership together, so it has to
// know which church the request is for.
vi.mock("@/lib/org-resolve", () => ({
  currentOrgId: vi.fn().mockResolvedValue("org-test"),
}));

vi.mock("@/lib/audit-log", () => ({ auditLog: vi.fn() }));
vi.mock("@/lib/invitations", () => ({
  validateInvitation: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true, remaining: 9, resetAt: Date.now() + 60_000 }),
  getClientIdentifier: vi.fn().mockReturnValue("127.0.0.1"),
}));

import { POST } from "@/app/api/auth/register/route";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { currentOrgId } from "@/lib/org-resolve";
import { validateInvitation } from "@/lib/invitations";

function makeRequest(body: unknown) {
  return new Request("http://localhost/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/register", () => {
  beforeEach(() => {
    // Call history, not implementations — every test below re-establishes those.
    vi.clearAllMocks();
    vi.mocked(currentOrgId).mockResolvedValue("org-test");
    vi.mocked(validateInvitation).mockImplementation(async (token) =>
      token === "good" ? ({ email: "alice@example.com", role: "STAFF", token } as any) : null
    );
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.invitation.updateMany).mockResolvedValue({ count: 1 });
    vi.mocked(prisma.user.create).mockResolvedValue({
      id: "user-1",
      email: "alice@example.com",
      role: "VIEWER",
    } as any);
    // Run the callback against the same mocked client the route would use.
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(prisma));
    vi.mocked(checkRateLimit).mockResolvedValue({
      success: true,
      remaining: 9,
      resetAt: Date.now() + 60_000,
      retryAfter: undefined,
    });
  });

  it("returns 200 for a valid registration", async () => {
    const res = await POST(makeRequest({
      email: "alice@example.com",
      password: "StrongPass1",
      inviteToken: "good",
    }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
  });

  it("refuses to register when the install has no church yet", async () => {
    // A fresh install has no church until the first-run wizard runs. Joining one
    // that does not exist is a 503, not a 500 from a thrown guard.
    vi.mocked(currentOrgId).mockResolvedValueOnce(null);
    const res = await POST(makeRequest({
      email: "alice@example.com",
      password: "StrongPass1",
    }));
    expect(res.status).toBe(503);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid email", async () => {
    const res = await POST(makeRequest({ email: "not-an-email", password: "StrongPass1" }));
    expect(res.status).toBe(400);
  });

  it("returns 400 for weak password (too short)", async () => {
    const res = await POST(makeRequest({ email: "a@b.com", password: "short" }));
    expect(res.status).toBe(400);
  });

  it("returns 400 for password missing uppercase", async () => {
    const res = await POST(makeRequest({ email: "a@b.com", password: "weakpassword1" }));
    expect(res.status).toBe(400);
  });

  it("returns 400 for password missing number", async () => {
    const res = await POST(makeRequest({ email: "a@b.com", password: "WeakPassword" }));
    expect(res.status).toBe(400);
  });

  it("returns 400 (generic) when email already exists", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ id: "existing" } as any);
    const res = await POST(makeRequest({ email: "alice@example.com", password: "StrongPass1", inviteToken: "good" }));
    expect(res.status).toBe(400);
    // Should NOT reveal whether user exists
    const body = await res.json();
    expect(body.error).not.toMatch(/already exist|found/i);
  });

  it.each([
    ["no token", undefined],
    ["a token that is no longer good", "old"],
  ])("refuses %s, with one answer whatever the address", async (_name, inviteToken) => {
    const answer = async () => {
      const res = await POST(makeRequest({ email: "alice@example.com", password: "StrongPass1", inviteToken }));
      return [res.status, (await res.json()).error];
    };
    const unknown = await answer();
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "existing" } as any);

    expect(unknown).toEqual([403, expect.stringMatching(/invitation/i)]);
    expect(await answer()).toEqual(unknown);
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.membership.create).not.toHaveBeenCalled();
  });

  it("accepts the form's empty name, which it calls optional", async () => {
    const res = await POST(makeRequest({ email: "alice@example.com", password: "StrongPass1", name: "", inviteToken: "good" }));
    expect(res.status).toBe(200);
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ name: null }) })
    );
  });

  it("refuses an invitation used for another address", async () => {
    const res = await POST(makeRequest({ email: "bob@example.com", password: "StrongPass1", inviteToken: "good" }));
    expect(res.status).toBe(400);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it("gives the role the invitation names, in the church asked at", async () => {
    await POST(makeRequest({ email: "alice@example.com", password: "StrongPass1", inviteToken: "good" }));
    expect(prisma.membership.create).toHaveBeenCalledWith({
      data: { userId: "user-1", orgId: "org-test", role: "STAFF" },
    });
  });

  it("claims the invitation before making the account", async () => {
    await POST(makeRequest({ email: "alice@example.com", password: "StrongPass1", inviteToken: "good" }));
    expect(prisma.invitation.updateMany).toHaveBeenCalledWith({
      where: { token: "good", usedAt: null, expiresAt: { gt: expect.any(Date) } },
      data: { usedAt: expect.any(Date) },
    });
  });

  it("makes no account when the invitation is cancelled during registration", async () => {
    vi.mocked(prisma.invitation.updateMany).mockResolvedValueOnce({ count: 0 });
    const res = await POST(makeRequest({ email: "alice@example.com", password: "StrongPass1", inviteToken: "good" }));
    expect(res.status).toBe(403);
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.membership.create).not.toHaveBeenCalled();
  });

  it("returns 429 when rate limit exceeded", async () => {
    vi.mocked(checkRateLimit).mockResolvedValueOnce({
      success: false,
      remaining: 0,
      resetAt: Date.now() + 60_000,
      retryAfter: 60,
    });
    const res = await POST(makeRequest({ email: "a@b.com", password: "StrongPass1" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("60");
  });

  it("normalizes email to lowercase", async () => {
    const res = await POST(makeRequest({ email: "ALICE@EXAMPLE.COM", password: "StrongPass1", inviteToken: "good" }));
    expect(res.status).toBe(200);
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ email: "alice@example.com" }),
      })
    );
  });
});
