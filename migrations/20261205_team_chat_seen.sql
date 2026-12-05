CREATE TABLE IF NOT EXISTS auth_team_chat_seen (
 team_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
 last_seen INTEGER NOT NULL CHECK(last_seen>=0), PRIMARY KEY(team_id,user_id)
);
