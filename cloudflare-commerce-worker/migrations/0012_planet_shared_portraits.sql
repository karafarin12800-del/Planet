CREATE TABLE IF NOT EXISTS planet_portrait_images (
  image_key TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK(status IN ('generating','ready','failed')),
  image_base64 TEXT,
  mime_type TEXT,
  model TEXT,
  width INTEGER,
  height INTEGER,
  steps INTEGER,
  generated_at TEXT,
  lease_token TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS planet_portrait_images_status_lease_idx
  ON planet_portrait_images(status, lease_until);

CREATE TABLE IF NOT EXISTS planet_portrait_slots (
  planet_key TEXT PRIMARY KEY,
  image_key TEXT NOT NULL,
  selected_species_id TEXT,
  selected_species_name TEXT NOT NULL,
  selected_form TEXT NOT NULL,
  selected_body_length_cm REAL NOT NULL DEFAULT 0,
  selected_generation INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('generating','ready')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS planet_portrait_slots_image_idx
  ON planet_portrait_slots(image_key);
