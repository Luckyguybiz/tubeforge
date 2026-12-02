-- Auto Post: Misskey, Pixelfed (any server the person names) and WordPress.com blogs in the phone app.
-- Additive only: existing rows and code paths keep working without these values and this table.
-- Tokens and each channel's server limits live in the existing Account columns (sealed), so Account is unchanged.
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'MISSKEY';
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'PIXELFED';
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'WORDPRESS';

-- Our OAuth client on each Pixelfed server (registered with POST /api/v1/apps on first use), secret sealed.
CREATE TABLE IF NOT EXISTS "AutopostInstanceApp" (
  "id"           TEXT PRIMARY KEY,
  "network"      TEXT NOT NULL,
  "host"         TEXT NOT NULL,
  "clientId"     TEXT NOT NULL,
  "clientSecret" TEXT NOT NULL,
  "redirectUri"  TEXT NOT NULL,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AutopostInstanceApp_network_host_key" UNIQUE ("network", "host")
);
