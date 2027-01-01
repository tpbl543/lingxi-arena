-- A creation or a message is not a status change. There is no historical timestamp to backfill.
ALTER TABLE suggestions ADD COLUMN status_updated INTEGER;
CREATE INDEX suggestions_by_update ON suggestions(status_updated, id);
