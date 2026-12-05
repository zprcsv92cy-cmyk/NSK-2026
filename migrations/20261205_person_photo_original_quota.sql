-- An original must not fill the shared database. Fail the complete batch if over quota.
CREATE TRIGGER IF NOT EXISTS nsk_original_photo_limit
BEFORE INSERT ON nsk_original_photo_chunks
WHEN (SELECT coalesce(sum(encoded_bytes),0) FROM nsk_original_photo_chunks)+length(NEW.bytes)>134217728
BEGIN
 SELECT RAISE(ABORT,'nsk-original-photo-capacity');
END;
