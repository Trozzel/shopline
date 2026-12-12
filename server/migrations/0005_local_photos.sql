ALTER TABLE update_photos ADD COLUMN deleted_at TIMESTAMPTZ, ADD COLUMN deleted_by UUID REFERENCES mechanics(id);
CREATE TABLE local_photo_content (photo_id UUID PRIMARY KEY REFERENCES update_photos(id) ON DELETE CASCADE,content BYTEA NOT NULL);
