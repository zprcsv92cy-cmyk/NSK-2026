-- Marks active poolspels closed through the app once verified shift tracking is enabled.
-- No data is backfilled for historical pools. Row IDs identify records, not people.
CREATE TABLE IF NOT EXISTS pool_play_tracking (
  team_id INTEGER NOT NULL CHECK (team_id > 0),
  pool_id INTEGER NOT NULL CHECK (pool_id > 0),
  PRIMARY KEY (team_id, pool_id)
);
