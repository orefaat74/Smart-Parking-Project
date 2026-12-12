CREATE TABLE IF NOT EXISTS users (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS parking_slots (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code VARCHAR(8) NOT NULL UNIQUE,
  zone CHAR(1) NOT NULL CHECK (zone IN ('A', 'B', 'C')),
  type VARCHAR(16) NOT NULL CHECK (type IN ('standard', 'electric', 'accessible'))
);

CREATE TABLE IF NOT EXISTS reservations (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  slot_id INTEGER NOT NULL REFERENCES parking_slots(id),
  vehicle_plate VARCHAR(16) NOT NULL,
  reserved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  released_at TIMESTAMPTZ,
  CHECK (released_at IS NULL OR released_at >= reserved_at)
);

-- These database constraints also protect simultaneous requests across replicas.
CREATE UNIQUE INDEX IF NOT EXISTS one_active_reservation_per_slot
  ON reservations(slot_id) WHERE released_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS one_active_reservation_per_user
  ON reservations(user_id) WHERE released_at IS NULL;
CREATE INDEX IF NOT EXISTS reservations_user_history_idx
  ON reservations(user_id, reserved_at DESC);

INSERT INTO parking_slots(code, zone, type)
SELECT zone || LPAD(number::TEXT, 2, '0'), zone,
  CASE
    WHEN zone = 'A' AND number IN (1, 2) THEN 'accessible'
    WHEN zone = 'B' AND number IN (7, 8) THEN 'electric'
    ELSE 'standard'
  END
FROM UNNEST(ARRAY['A', 'B', 'C']) AS zone
CROSS JOIN GENERATE_SERIES(1, 8) AS number
ON CONFLICT (code) DO NOTHING;
