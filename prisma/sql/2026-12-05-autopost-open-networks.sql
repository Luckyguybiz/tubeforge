-- Auto Post: Nostr, PeerTube and Lemmy in the phone app. Open networks without an API application or review:
-- Nostr through a remote signer (NIP-46, the person's key never reaches us), PeerTube and Lemmy with a one-time sign-in
-- whose password is never stored. Additive only: existing rows and code paths keep working without these values.
-- The sealed credentials live in the existing Account columns, so no table changes. Not applied automatically.
-- Apply: psql "$DATABASE_URL" -f prisma/sql/2026-12-05-autopost-open-networks.sql
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'NOSTR';
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'PEERTUBE';
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'LEMMY';
