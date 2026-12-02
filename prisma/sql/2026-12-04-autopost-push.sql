-- Auto Post Scheduler: phone notifications through the Expo Push Service.
-- Additive only: four new tables, nothing existing changes. Not applied automatically.
-- Apply: psql "$DATABASE_URL" -f prisma/sql/2026-12-04-autopost-push.sql
BEGIN;

-- Expo push token of a phone. A token that moves to another account follows it.
CREATE TABLE IF NOT EXISTS "AutopostPushToken" (
  "id"             TEXT PRIMARY KEY,
  "userId"         TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "apiKeyId"       TEXT,
  "platform"       TEXT NOT NULL CHECK ("platform" IN ('ios', 'android')),
  "token"          TEXT NOT NULL,
  "locale"         TEXT NOT NULL DEFAULT 'en',
  "timezone"       TEXT NOT NULL DEFAULT 'UTC',
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "disabledAt"     TIMESTAMP(3),
  "disabledReason" TEXT,
  CONSTRAINT "AutopostPushToken_token_key" UNIQUE ("token")
);
CREATE INDEX IF NOT EXISTS "AutopostPushToken_userId_idx" ON "AutopostPushToken" ("userId");
CREATE INDEX IF NOT EXISTS "AutopostPushToken_apiKeyId_idx" ON "AutopostPushToken" ("apiKeyId");

-- What a person wants on the phone. No row means defaults: failures and stock on, publications off.
CREATE TABLE IF NOT EXISTS "AutopostNotificationSettings" (
  "userId"     TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE,
  "published"  BOOLEAN NOT NULL DEFAULT FALSE,
  "failed"     BOOLEAN NOT NULL DEFAULT TRUE,
  "stockLow"   BOOLEAN NOT NULL DEFAULT TRUE,
  "quietStart" TEXT CHECK ("quietStart" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  "quietEnd"   TEXT CHECK ("quietEnd" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  "timezone"   TEXT NOT NULL DEFAULT 'UTC',
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AutopostNotificationSettings_quiet_pair" CHECK (("quietStart" IS NULL) = ("quietEnd" IS NULL))
);

-- Outbox of notifications: recorded by the delivery worker, sent by its next ticks.
CREATE TABLE IF NOT EXISTS "AutopostPushEvent" (
  "id"        TEXT PRIMARY KEY,
  "userId"    TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "kind"      TEXT NOT NULL CHECK ("kind" IN ('published', 'failed', 'stock_low', 'stock_empty')),
  "dedupeKey" TEXT NOT NULL,
  "postId"    TEXT,
  "channelId" TEXT,
  "title"     TEXT,
  "reason"    TEXT,
  "attempts"  INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "batchId"   TEXT,
  "sentAt"    TIMESTAMP(3),
  "outcome"   TEXT,
  CONSTRAINT "AutopostPushEvent_dedupeKey_key" UNIQUE ("dedupeKey")
);
CREATE INDEX IF NOT EXISTS "AutopostPushEvent_sentAt_createdAt_idx" ON "AutopostPushEvent" ("sentAt", "createdAt");
CREATE INDEX IF NOT EXISTS "AutopostPushEvent_userId_sentAt_idx" ON "AutopostPushEvent" ("userId", "sentAt");
CREATE INDEX IF NOT EXISTS "AutopostPushEvent_batchId_idx" ON "AutopostPushEvent" ("batchId");

-- Expo tickets waiting for receipts (DeviceNotRegistered switches the token off).
CREATE TABLE IF NOT EXISTS "AutopostPushTicket" (
  "id"        TEXT PRIMARY KEY,
  "tokenId"   TEXT NOT NULL REFERENCES "AutopostPushToken"("id") ON DELETE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "AutopostPushTicket_createdAt_idx" ON "AutopostPushTicket" ("createdAt");

COMMIT;
