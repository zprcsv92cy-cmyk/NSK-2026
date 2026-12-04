CREATE TABLE IF NOT EXISTS auth_remembered_devices (
 id TEXT PRIMARY KEY,
 token_hash TEXT UNIQUE NOT NULL,
 user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
 anchor_hash TEXT NOT NULL REFERENCES auth_sessions(token_hash) ON DELETE CASCADE,
 label TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 last_used_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 expires_at TEXT NOT NULL,
 revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS auth_remembered_devices_user ON auth_remembered_devices(user_id);
CREATE TABLE IF NOT EXISTS auth_remembered_access (
 token_hash TEXT PRIMARY KEY REFERENCES auth_sessions(token_hash) ON DELETE CASCADE,
 device_id TEXT NOT NULL REFERENCES auth_remembered_devices(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS auth_remembered_access_device ON auth_remembered_access(device_id);
