CREATE TABLE IF NOT EXISTS nsk_original_photo_chunks (
 team_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('coach','player')),
 person_id TEXT NOT NULL, digest TEXT NOT NULL CHECK(length(digest)=64),
 seq INTEGER NOT NULL CHECK(seq BETWEEN 0 AND 13),
 mime TEXT NOT NULL CHECK(mime IN ('image/jpeg','image/png')),
 bytes TEXT NOT NULL CHECK(length(bytes)<=524288),
 encoded_bytes INTEGER GENERATED ALWAYS AS (length(bytes)) STORED,
 PRIMARY KEY(team_id,kind,person_id,digest,seq)
);
