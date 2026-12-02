-- Auto Post: X (formerly Twitter) video posts in the phone app.
-- Additive only: existing rows and code paths keep working without this value. No TWITTER or X value exists yet.
-- Tokens live in the existing Account columns (sealed), so no table changes.
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'X';
