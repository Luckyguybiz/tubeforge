-- Auto Post: Mastodon channels in the phone app, on any Mastodon server the person names. Additive only: the web
-- studio's mastodon.social grants (Account rows autopost_mastodon / mastodon.social:<id>) and every existing code path
-- keep working without this value. Our OAuth client on each server goes into the existing AutopostInstanceApp table
-- (network 'mastodon'), the channel tokens and server limits into the existing Account columns, so no table changes.
-- Not applied automatically.
-- Apply: psql "$DATABASE_URL" -f prisma/sql/2026-12-06-autopost-mastodon.sql
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'MASTODON';
