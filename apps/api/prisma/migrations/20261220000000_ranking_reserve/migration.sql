CREATE TABLE ranking_reserve (
  board_key text PRIMARY KEY,
  fingerprint text NOT NULL,
  visibility text NOT NULL,
  pioneer_revision text NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  payload bytea NOT NULL
);
ALTER TABLE ranking_warmup_state ADD COLUMN retry_indices integer[] NOT NULL DEFAULT '{}';
ALTER TABLE ranking_warmup_state ADD COLUMN pass_day text;

-- Ordinary score imports may leave a usable previous board. Hiding or removing
-- a player must invalidate every previous board in the same transaction.
-- An absent visibility revision is zero. Only authoritative player changes create
-- it; subscribers receive the row through logical replication.
CREATE OR REPLACE FUNCTION publish_player_ranking_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM deleted_players) THEN RETURN NULL; END IF;
  END IF;
  INSERT INTO scoring_revisions (id, fingerprint, updated_at)
  VALUES ('ranking:players','1',NOW()), ('ranking:visibility','1',NOW())
  ON CONFLICT (id) DO UPDATE SET fingerprint = (scoring_revisions.fingerprint::bigint + 1)::text,
    updated_at = NOW();
  RETURN NULL;
END;
$$;
