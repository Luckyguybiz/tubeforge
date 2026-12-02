-- Auto Post: Blogger channels in the phone app (Google OAuth with the separate Auto Post Blogger client, one channel per blog).
-- Additive only: existing rows and code paths keep working without this value.
-- Tokens live in the existing Account columns (sealed), so no table changes.
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'BLOGGER';
