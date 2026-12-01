-- Auto Post Scheduler subscriptions: one row per store or Stripe subscription.
-- The paid plan of a person is the best row that is still active.
CREATE TABLE IF NOT EXISTS "AutopostSubscription" (
  "id"         TEXT PRIMARY KEY,
  "userId"     TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "plan"       TEXT NOT NULL CHECK ("plan" IN ('SOLO', 'STUDIO')),
  "source"     TEXT NOT NULL CHECK ("source" IN ('STRIPE', 'APP_STORE', 'PLAY_STORE', 'PROMO')),
  "externalId" TEXT NOT NULL,
  "productId"  TEXT NOT NULL,
  "interval"   TEXT CHECK ("interval" IN ('month', 'year')),
  "status"     TEXT NOT NULL CHECK ("status" IN ('active', 'trialing', 'grace', 'expired')),
  "willRenew"  BOOLEAN NOT NULL DEFAULT TRUE,
  "periodEnd"  TIMESTAMP(3),
  "trialEnd"   TIMESTAMP(3),
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AutopostSubscription_source_externalId_key" UNIQUE ("source", "externalId")
);
CREATE INDEX IF NOT EXISTS "AutopostSubscription_userId_idx" ON "AutopostSubscription" ("userId");

-- Provider webhook events already applied, for idempotency and audit.
CREATE TABLE IF NOT EXISTS "AutopostBillingEvent" (
  "id"         TEXT PRIMARY KEY,
  "source"     TEXT NOT NULL,
  "type"       TEXT NOT NULL,
  "userId"     TEXT,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "AutopostBillingEvent_userId_idx" ON "AutopostBillingEvent" ("userId");
