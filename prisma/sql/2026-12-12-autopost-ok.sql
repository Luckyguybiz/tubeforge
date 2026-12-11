-- Auto Post: OK (Odnoklassniki, server OAuth, videos in the person's profile) in the phone app.
-- Additive only: existing rows and code paths keep working without this value.
-- Tokens live in the existing Account columns (sealed), so no table changes.
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'OK';
