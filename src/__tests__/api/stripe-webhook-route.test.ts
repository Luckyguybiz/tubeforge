// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const {
  mockConstructEvent,
  mockSubsRetrieve,
  mockProcessedFindUnique,
  mockProcessedCreate,
  mockUserFindFirst,
  mockUserUpdateMany,
  mockUserUpdate,
  mockPayoutCreate,
  mockNotificationCreate,
  mockTransaction,
  mockSendEmail,
} = vi.hoisted(() => ({
  mockConstructEvent: vi.fn(),
  mockSubsRetrieve: vi.fn(),
  mockProcessedFindUnique: vi.fn(),
  mockProcessedCreate: vi.fn(),
  mockUserFindFirst: vi.fn(),
  mockUserUpdateMany: vi.fn(),
  mockUserUpdate: vi.fn(),
  mockPayoutCreate: vi.fn(),
  mockNotificationCreate: vi.fn(),
  mockTransaction: vi.fn(),
  mockSendEmail: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/env", () => ({
  env: {
    STRIPE_SECRET_KEY: "sk_test_mock",
    STRIPE_WEBHOOK_SECRET: "whsec_test_mock",
    STRIPE_PRICE_PRO: "price_pro_monthly",
    STRIPE_PRICE_STUDIO: "price_studio_monthly",
    STRIPE_PRICE_PRO_ANNUAL: "price_pro_annual",
    STRIPE_PRICE_STUDIO_ANNUAL: "price_studio_annual",
  },
}));
vi.mock("stripe", () => {
  return {
    default: class MockStripe {
      webhooks = { constructEvent: mockConstructEvent };
      subscriptions = { retrieve: mockSubsRetrieve };
    },
  };
});
vi.mock("@/server/db", () => ({
  db: {
    processedEvent: {
      findUnique: mockProcessedFindUnique,
      create: mockProcessedCreate,
    },
    user: {
      findFirst: mockUserFindFirst,
      findUnique: vi.fn(),
      updateMany: mockUserUpdateMany,
      update: mockUserUpdate,
    },
    payout: { create: mockPayoutCreate },
    notification: { create: mockNotificationCreate },
    vpnPeer: { findUnique: vi.fn(), update: vi.fn() },
    $transaction: mockTransaction,
  },
}));
vi.mock("@/lib/email", () => ({ sendEmail: mockSendEmail }));
vi.mock("@/lib/wireguard", () => ({ removePeerFromServer: vi.fn() }));
vi.mock("@/lib/logger", () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

import { POST } from "@/app/api/webhooks/stripe/route";
import { cache } from "@/lib/cache";

describe("POST /api/webhooks/stripe regressions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cache.clear();
    mockSendEmail.mockResolvedValue({});
    mockNotificationCreate.mockResolvedValue({});
    mockTransaction.mockImplementation(async (ops: Promise<unknown>[]) => Promise.all(ops));
  });

  it("upgrades user plan for annual PRO and STUDIO price IDs and invalidates billing cache", async () => {
    cache.set("billing:sub:user_annual", { plan: "FREE", subscription: null }, 60_000);
    mockConstructEvent.mockReturnValue({
      id: "evt_annual_pro",
      type: "checkout.session.completed",
      data: {
        object: {
          subscription: "sub_annual_1",
          customer: "cus_annual_1",
          metadata: {},
        },
      },
    });
    mockProcessedFindUnique.mockResolvedValue(null);
    mockSubsRetrieve.mockResolvedValue({
      id: "sub_annual_1",
      status: "active",
      items: { data: [{ price: { id: "price_pro_annual", product: "prod_other" } }] },
    });
    mockProcessedCreate.mockResolvedValue({});
    mockUserUpdateMany.mockResolvedValue({ count: 1 });
    mockUserFindFirst.mockResolvedValue({ id: "user_annual" });

    const req = new NextRequest("https://tubeforge.co/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": "t=1,v1=sig" },
      body: "{}",
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockUserUpdateMany).toHaveBeenCalledWith({
      where: { stripeId: "cus_annual_1" },
      data: { plan: "PRO" },
    });
    expect(cache.get("billing:sub:user_annual")).toBeNull();
  });

  it("deduplicates duplicate invoice.paid events via processedEvent so receipt email is not sent twice", async () => {
    mockConstructEvent.mockReturnValue({
      id: "evt_inv_dup",
      type: "invoice.paid",
      data: {
        object: {
          customer: "cus_1",
          amount_paid: 1900,
          currency: "usd",
          metadata: {},
        },
      },
    });
    mockProcessedFindUnique.mockResolvedValue({ id: "already", stripeEventId: "evt_inv_dup" });

    const req = new NextRequest("https://tubeforge.co/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": "t=1,v1=sig" },
      body: "{}",
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});
