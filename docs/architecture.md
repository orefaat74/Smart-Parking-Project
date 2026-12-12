# Application design

Parkside implements the three components described in the assignment. The frontend is a React single-page application built with Vite and served by Nginx. The backend is a Node.js 24/Express 5 JSON API. PostgreSQL 16 stores application state.

## Request path

1. A browser opens the frontend on port 8080.
2. React requests `/api/slots` through the same origin. Nginx forwards `/api/` to `backend:3000` using container DNS.
3. Express validates input, resolves a session cookie if present, and reads or writes PostgreSQL.
4. React refreshes availability, active parking, vehicles, bookings, notifications, and the current account every five seconds while visible, after returning to the tab, and after mutations. Lot management refreshes every ten seconds.

When the API is unreachable, the dashboard shows a reconnecting notice and disables new reservations until availability is refreshed. A conflicting reservation returns HTTP 409 and prompts the user to choose another space.

## Data model

```mermaid
erDiagram
    users ||--o{ sessions : authenticates
    users ||--o{ reservations : makes
    parking_slots ||--o{ reservations : records
    users ||--o{ vehicles : saves
    users ||--o{ bookings : plans
    parking_slots ||--o{ bookings : schedules
    users ||--o{ notifications : receives
    users ||--o{ audit_events : performs
    users {
        integer id PK
        string name
        string email UK
        string password_hash
        string role
        timestamp created_at
    }
    sessions {
        string token_hash PK
        integer user_id FK
        timestamp expires_at
    }
    parking_slots {
        integer id PK
        string code UK
        string zone
        string type
        boolean enabled
    }
    reservations {
        integer id PK
        integer user_id FK
        integer slot_id FK
        string vehicle_plate
        timestamp reserved_at
        timestamp expected_end_at
        timestamp released_at
    }
```

A reservation is active when `released_at IS NULL`. Space statuses are derived: maintenance if disabled, occupied if an active session exists, reserved if a confirmed booking's time window is current, otherwise available. Released records remain searchable in the owner's history. Booking status is confirmed, cancelled, checked_in, or computed as expired after its end. Responses use ISO 8601 UTC timestamps, and the browser formats them in local time.

## Concurrency and consistency

Parking mutations acquire a PostgreSQL transaction advisory lock shared by all backend replicas. The transaction checks live sessions, booking overlap for both the space and the account, and maintenance state before committing. For this 24-space lot, serializing these brief operations provides clear consistency across tables and replicas. Partial unique indexes on active `slot_id` and `user_id` provide an additional database guarantee. Conflicts return HTTP 409. Non-overlapping booking windows can be adjacent because windows use an exclusive end.

Live sessions use a planned departure, with stay lengths of 30 minutes to 12 hours. Extensions begin from the later of the previous expected departure or now, cannot extend beyond 24 hours from now, and cannot overlap a confirmed booking. Future bookings can start at least one minute and at most 30 days ahead. A driver can have ten upcoming bookings. Check-in opens at arrival, preserves the scheduled departure, and creates one live session; repeated check-in returns the same reservation. Cancelled/expired bookings cannot check in.

Expected departure is not automatic release. An overstay remains occupied, and another booking's check-in must wait for release. Administrators can end a physically departed vehicle's session with a required reason; the driver is notified and the event is audited.

Release uses one owner-scoped update and sets `released_at = COALESCE(released_at, NOW())`. This makes repeated release calls safe without changing the original departure timestamp. Requests from other users cannot release or retrieve the reservation.

On startup, the backend applies the base schema and then ordered files in `src/migrations/`. Applied names are tracked in `schema_migrations`, all inside a transaction with a separate initialization advisory lock. This serializes upgrades across replicas and preserves existing data. The first upgrade adds roles, expected departures, vehicles, bookings, notifications, and audit events. Existing active visits receive a two-hour expected departure; they are not released.

## Authentication

- Email addresses are trimmed, normalized to lowercase, and unique.
- Passwords use Node's `scrypt` with a random 16-byte salt. Comparisons use `timingSafeEqual`.
- A session is a random 32-byte token. Only its SHA-256 digest is stored in PostgreSQL.
- The token is sent in an `HttpOnly`, `SameSite=Lax` cookie, so application JavaScript cannot read it. `COOKIE_SECURE=true` enables the Secure attribute for HTTPS deployments.
- Sessions persist across backend restarts and work across replicas because the database stores them. Logging out deletes the session. New login replaces the current browser's prior session.
- State-changing browser requests validate their Origin against the host and scheme forwarded by the frontend and reject cross-site Fetch Metadata.
- Queries use parameters, inputs have bounded lengths, API bodies are limited to 16 KB, and errors avoid returning database details.
- Authentication endpoints have a tighter request limit than general API endpoints. The rate limit is per backend process, suitable for the local assignment deployment; a distributed public deployment should share a rate-limit store.
- The first registration on an empty database becomes admin, under a transaction lock. Upgrades promote the earliest existing account. Public registration cannot specify a role; admin-only role changes keep at least one administrator and are audited.
- Changing email requires the current password. Password changes verify the current password and revoke sessions on all other devices.
- A user can save five vehicles with exactly one default when the garage is nonempty. Vehicle ownership is enforced on edits/deletes; historical plates are snapshots.
- CSV exports are owner-scoped, bounded to 10,000 rows, and escape spreadsheet formula prefixes.

The app does not include external email delivery, password recovery, payments, or vehicle sensors. Notifications are stored in the application's inbox.

## Containers and networking

| Service | Image | Role | Host access |
| --- | --- | --- | --- |
| frontend | Multi-stage Node build → Nginx Alpine | Static assets and API proxy | Port 8080 (configurable) |
| backend | Node 24 Alpine, non-root `node` user | Authentication and parking API | None |
| database | PostgreSQL 16 Alpine | Persistent relational data | None |

The `web` network connects frontend/backend. The internal `data` network connects backend/database. The database cannot be reached directly from the frontend or the host. PostgreSQL files live in the Compose-managed `parking-data` named volume, normally named `parkside_parking-data` by Docker. Named volume mounts also avoid Windows bind-mount and shell permission issues.

Compose waits for database health before starting the backend, and backend health before starting Nginx. The backend also retries database connections during startup. `/api/health` checks database access; `/api/live` checks the server process without requiring the database. The frontend's `/healthz` checks Nginx.

Production containers install from checked-in lockfiles using `npm ci`. The frontend build copies only production assets into Nginx. Browser API URLs are relative; Nginx receives its backend host/port through environment substitution. There are no CDN fonts, remote image services, or mandatory external credentials.
