-- Auto Post: Bluesky channels in the phone app (atproto OAuth, video posts).
-- Additive only: existing rows and code paths keep working without this value.
-- Tokens, the DPoP key and the session details live in the existing Account columns (sealed), so no table changes.
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'BLUESKY';
