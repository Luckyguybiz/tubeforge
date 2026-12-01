-- Auto Post: Tumblr channels in the phone app (OAuth 2.0, NPF video posts to the primary blog).
-- Additive only: existing rows and code paths keep working without this value.
-- Tokens live in the existing Account columns (sealed), so no table changes.
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'TUMBLR';
