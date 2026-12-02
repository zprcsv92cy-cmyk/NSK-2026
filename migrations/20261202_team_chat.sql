CREATE TABLE IF NOT EXISTS auth_team_chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id TEXT NOT NULL,
  author_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  text TEXT NOT NULL CHECK(length(text) <= 1200),
  attachment_name TEXT,
  attachment_kind TEXT CHECK(attachment_kind IN ('image','file')),
  attachment_hash TEXT,
  attachment_blob BLOB CHECK(length(attachment_blob) <= 1000000),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(team_id, author_id, client_id),
  CHECK(length(text)>0 OR attachment_blob IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS auth_team_chat_messages_feed ON auth_team_chat_messages(team_id,id);
CREATE INDEX IF NOT EXISTS auth_team_chat_messages_rate ON auth_team_chat_messages(team_id,author_id,created_at);
CREATE TABLE IF NOT EXISTS auth_team_chat_push (
 endpoint TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
 p256dh TEXT NOT NULL,
 auth TEXT NOT NULL,
 show_text INTEGER NOT NULL DEFAULT 0 CHECK(show_text IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS auth_team_chat_push_owner ON auth_team_chat_push(user_id,updated_at);
