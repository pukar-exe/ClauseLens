-- Run once in the Supabase SQL Editor before deployment.
-- This is a private schema: only the server database role may access it.
CREATE SCHEMA IF NOT EXISTS clauselens;
REVOKE ALL ON SCHEMA clauselens FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS clauselens.users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS clauselens.sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES clauselens.users(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS session_expiry ON clauselens.sessions(expires_at);
CREATE TABLE IF NOT EXISTS clauselens.reports (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES clauselens.users(id) ON DELETE CASCADE,
  local_id TEXT, data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE(user_id, local_id)
);
CREATE TABLE IF NOT EXISTS clauselens.footprints (LIKE clauselens.reports INCLUDING ALL);
CREATE TABLE IF NOT EXISTS clauselens.agreements (LIKE clauselens.reports INCLUDING ALL);
CREATE TABLE IF NOT EXISTS clauselens.policy_snapshots (LIKE clauselens.reports INCLUDING ALL);
-- LIKE does not copy foreign keys.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['footprints','agreements','policy_snapshots'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = t || '_user_fk' AND conrelid = ('clauselens.' || t)::regclass) THEN
      EXECUTE format('ALTER TABLE clauselens.%I ADD CONSTRAINT %I FOREIGN KEY (user_id) REFERENCES clauselens.users(id) ON DELETE CASCADE', t, t || '_user_fk');
    END IF;
  END LOOP;
END $$;
CREATE TABLE IF NOT EXISTS clauselens.rate_limits (key TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires_at BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS rate_limit_expiry ON clauselens.rate_limits(expires_at);
REVOKE ALL ON ALL TABLES IN SCHEMA clauselens FROM PUBLIC, anon, authenticated;
