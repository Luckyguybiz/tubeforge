-- Auto Post: VK (VK ID sign-in, videos in the person's profile) and Discord (channel webhooks) in the phone app.
-- Additive only: existing rows and code paths keep working without these values.
-- Tokens, the VK device id and the Discord webhook URL live in the existing Account columns (sealed), so no table changes.
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'VK';
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'DISCORD';
