-- Autopost: Telegram channels (additive). Apply with psql before the release that uses it.
-- Old code never writes this value. Rollback is not needed while no row uses it;
-- PostgreSQL cannot drop an enum value, so a rollback would recreate the type.
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'TELEGRAM';
