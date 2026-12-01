-- Auto Post: Facebook Page Reels, Threads, LinkedIn and Pinterest channels in the phone app.
-- Additive only: existing rows and code paths keep working without these values.
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'FACEBOOK';
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'THREADS';
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'LINKEDIN';
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'PINTEREST';
