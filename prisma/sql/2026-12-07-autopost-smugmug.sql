-- Auto Post: SmugMug channels in the phone app (OAuth 1.0a). Additive only: every existing code path keeps working
-- without this value. The channel tokens (access token and its secret, sealed) and the album go into the existing
-- Account columns, the pending sign-in into VerificationToken, so no table changes.
-- Not applied automatically.
-- Apply: psql "$DATABASE_URL" -f prisma/sql/2026-12-07-autopost-smugmug.sql
ALTER TYPE "ChannelPlatform" ADD VALUE IF NOT EXISTS 'SMUGMUG';
