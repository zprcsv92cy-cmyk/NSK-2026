CREATE TABLE IF NOT EXISTS nsk_full_photos (
 team_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('coach','player')),
 person_id TEXT NOT NULL, digest TEXT NOT NULL CHECK(length(digest)=64),
 photo TEXT NOT NULL CHECK(length(photo)<=245760),
 PRIMARY KEY(team_id,kind,person_id,digest)
);
