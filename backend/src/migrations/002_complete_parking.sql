ALTER TABLE users ADD COLUMN role VARCHAR(12) NOT NULL DEFAULT 'driver'
  CHECK (role IN ('driver', 'admin'));

-- Existing installations gain an administrator without losing any data.
UPDATE users SET role = 'admin'
WHERE id = (SELECT MIN(id) FROM users);

ALTER TABLE parking_slots ADD COLUMN enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE parking_slots ADD COLUMN maintenance_note VARCHAR(200) NOT NULL DEFAULT '';

ALTER TABLE reservations ADD COLUMN expected_end_at TIMESTAMPTZ;
UPDATE reservations SET expected_end_at = CASE
  WHEN released_at IS NULL THEN GREATEST(reserved_at + INTERVAL '2 hours', NOW() + INTERVAL '2 hours')
  ELSE GREATEST(released_at, reserved_at + INTERVAL '30 minutes') END;
ALTER TABLE reservations ALTER COLUMN expected_end_at SET NOT NULL;
ALTER TABLE reservations ADD COLUMN end_reason VARCHAR(12)
  CHECK (end_reason IN ('driver', 'admin'));

CREATE TABLE vehicles (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plate VARCHAR(16) NOT NULL,
  label VARCHAR(60) NOT NULL,
  type VARCHAR(16) NOT NULL DEFAULT 'standard' CHECK (type IN ('standard', 'electric', 'accessible')),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, plate)
);
CREATE UNIQUE INDEX vehicles_one_default_per_user ON vehicles(user_id) WHERE is_default;

CREATE TABLE bookings (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  slot_id INTEGER NOT NULL REFERENCES parking_slots(id),
  vehicle_plate VARCHAR(16) NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'confirmed'
    CHECK (status IN ('confirmed', 'cancelled', 'checked_in')),
  reservation_id INTEGER REFERENCES reservations(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX bookings_slot_window_idx ON bookings(slot_id, starts_at, ends_at) WHERE status = 'confirmed';
CREATE INDEX bookings_user_window_idx ON bookings(user_id, starts_at, ends_at);

CREATE TABLE notifications (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(100) NOT NULL,
  message VARCHAR(300) NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX notifications_user_idx ON notifications(user_id, created_at DESC);

CREATE TABLE audit_events (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id INTEGER REFERENCES users(id),
  action VARCHAR(60) NOT NULL,
  details VARCHAR(400) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
