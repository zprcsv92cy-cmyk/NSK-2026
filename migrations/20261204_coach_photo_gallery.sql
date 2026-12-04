-- Keep the current profile image and its revision. Only coaches use the new column.
ALTER TABLE person_photos ADD COLUMN coach_gallery TEXT
 CHECK (coach_gallery IS NULL OR (kind='coach' AND length(coach_gallery)<=660000));
