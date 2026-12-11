-- Primary database of personal data of people from Russia (152-FZ art. 18 part 5), PostgreSQL 16 on lucky-relay, Yandex Cloud.
-- Applied by hand, see docs/RU-DATA.md in autopost-app:
--   PGPASSFILE=~/.ru-data/pgpass psql "host=158.160.219.87 dbname=ru_data user=ru_writer sslmode=verify-full sslrootcert=$HOME/.ru-data/server.crt" -f src/lib/ru-data/schema.sql
-- Safe to run again.

CREATE TABLE IF NOT EXISTS ru_user (
  user_id      text PRIMARY KEY,
  mark_reason  text NOT NULL CHECK (mark_reason IN ('ip_signup', 'ip_signin', 'ip_request', 'vk', 'ok', 'manual')),
  marked_at    timestamptz NOT NULL DEFAULT now(),
  email        text,
  name         text,
  image        text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
-- A database created before OK channels were marked has the older check: it is replaced, so running this file again updates it.
ALTER TABLE ru_user DROP CONSTRAINT IF EXISTS ru_user_mark_reason_check;
ALTER TABLE ru_user ADD CONSTRAINT ru_user_mark_reason_check
  CHECK (mark_reason IN ('ip_signup', 'ip_signin', 'ip_request', 'vk', 'ok', 'manual'));

-- Sign-in identities (Google, Apple) and connected accounts of networks: identifiers only, tokens stay on the main server.
CREATE TABLE IF NOT EXISTS ru_account (
  provider             text NOT NULL,
  provider_account_id  text NOT NULL,
  user_id              text NOT NULL REFERENCES ru_user (user_id) ON DELETE CASCADE,
  created_at           timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, provider_account_id)
);
CREATE INDEX IF NOT EXISTS ru_account_user ON ru_account (user_id);

-- Connected channels: identifier, network, name and picture.
CREATE TABLE IF NOT EXISTS ru_channel (
  channel_id  text PRIMARY KEY,
  user_id     text NOT NULL REFERENCES ru_user (user_id) ON DELETE CASCADE,
  platform    text,
  title       text,
  thumbnail   text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ru_channel_user ON ru_channel (user_id);

-- IP address and browser of actions written to the audit log; source_id is the id of the AuditLog row on the main server. Kept 365 days, like the audit log of the main database.
CREATE TABLE IF NOT EXISTS ru_access_log (
  id          bigserial PRIMARY KEY,
  source_id   text UNIQUE,
  user_id     text NOT NULL REFERENCES ru_user (user_id) ON DELETE CASCADE,
  action      text NOT NULL,
  ip          inet,
  user_agent  text,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ru_access_log_user_at ON ru_access_log (user_id, at);
CREATE INDEX IF NOT EXISTS ru_access_log_at ON ru_access_log (at);

-- Proof of erasure without personal data: the account identifier and the time.
CREATE TABLE IF NOT EXISTS ru_erasure (
  user_id    text PRIMARY KEY,
  reason     text NOT NULL,
  erased_at  timestamptz NOT NULL DEFAULT now()
);
