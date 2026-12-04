-- Auth D1 only: for the legacy CHECK constraint without photos:manage.
-- Verify the target schema has no inbound FK, dependent triggers or custom indexes.
-- Run all four statements as one atomic D1 batch, never one at a time.
-- Preserves existing grants and does not grant access to any user.
CREATE TABLE auth_user_permissions_photo_grant_next (user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE, permission TEXT NOT NULL CHECK (permission IN ('read','pool:create','lineup:edit','shifts:check','match:manage','pool:finish','pool:reopen','roster:manage','users:manage','photos:manage')), PRIMARY KEY(user_id,permission));
INSERT INTO auth_user_permissions_photo_grant_next (user_id,permission) SELECT user_id,permission FROM auth_user_permissions;
DROP TABLE auth_user_permissions;
ALTER TABLE auth_user_permissions_photo_grant_next RENAME TO auth_user_permissions;
