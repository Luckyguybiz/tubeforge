-- Auto Post: Viber channels, Ghost sites and LINE Official Accounts in the phone app, connected with a credential the
-- owner pastes (channel token, Admin API key, channel access token). Additive only: existing rows and code paths keep
-- working without these values. The credentials live sealed in the existing Account columns, so no table changes.
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'VIBER';
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'GHOST';
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'LINE';
