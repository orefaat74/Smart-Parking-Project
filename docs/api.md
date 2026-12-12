# JSON API

All routes are under `/api` on the frontend origin. Submit JSON with `Content-Type: application/json`. Browser clients use the session cookie automatically. `GET /slots` is public and intentionally excludes other drivers' names, plates, and reservation identifiers.

| Method | Route | Authentication | Successful result |
| --- | --- | --- | --- |
| GET | `/api/live` | Public | Process liveness |
| GET | `/api/health` | Public | Database readiness (503 when unavailable) |
| GET | `/api/auth/me` | Optional | `{ user }`, or `{ user: null }` |
| POST | `/api/auth/register` | Public | 201, `{ user }` and session cookie |
| POST | `/api/auth/login` | Public | 200, `{ user }` and session cookie |
| POST | `/api/auth/logout` | Optional | Revokes current session and clears cookie |
| GET | `/api/slots` | Optional | `{ slots, summary, updatedAt }` |
| GET | `/api/reservations` | Required | `{ reservations, total, limit, offset }`, active first |
| POST | `/api/reservations` | Required | 201, `{ reservation }` |
| POST | `/api/reservations/:id/release` | Required, owner only | 200, `{ reservation }` |
| POST | `/api/reservations/:id/extend` | Owner | Extend planned departure without booking overlap |
| GET | `/api/reservations/export` | Owner | Download filtered CSV, up to 10,000 rows |
| GET | `/api/availability?startsAt=...&endsAt=...` | Public | Spaces available for a future window |
| GET / POST | `/api/bookings` | Owner | Latest 100 plans / create a future booking |
| POST | `/api/bookings/:id/cancel` | Owner | Cancel a confirmed booking |
| POST | `/api/bookings/:id/check-in` | Owner | Create/retrieve its parking session at arrival |
| GET / POST | `/api/vehicles` | Owner | List/create saved vehicles |
| PUT / DELETE | `/api/vehicles/:id` | Owner | Update/remove a saved vehicle |
| PUT | `/api/account` | Owner | Update profile, password required for email change |
| POST | `/api/account/password` | Owner | Change password, revoke other devices |
| GET | `/api/notifications` | Owner | Latest 50 messages and unread count |
| POST | `/api/notifications/read` | Owner | Mark all messages read |
| GET | `/api/admin/overview` | Admin | Occupancy, sessions, bookings, arrivals, audit log |
| PUT | `/api/admin/slots/:id` | Admin | Change type, open/close for maintenance |
| POST | `/api/admin/reservations/:id/release` | Admin | End a session with a required reason |
| GET | `/api/admin/users` | Admin | First 500 accounts and visit counts |
| PUT | `/api/admin/users/:id/role` | Admin | Assign driver/admin, protect last admin |

Registration body:

```json
{ "name": "Alex Morgan", "email": "alex@example.com", "password": "my-password-123" }
```

Names must be 2–80 characters, emails at most 254 characters, and passwords 8–128 characters. Login uses `email` and `password`. User responses contain `id`, `name`, `email`, and `role`. The first account becomes admin; registration never accepts a requested role.

Reserve body:

```json
{ "slotId": 1, "vehiclePlate": "ABC 1234", "durationMinutes": 120 }
```

Use the numeric `id` returned by `/api/slots`; space codes are for display. Vehicle plates are trimmed, converted to uppercase, and must contain 2–16 characters using letters A–Z, digits, spaces, or hyphens.

`durationMinutes` defaults to 120, with allowed integer values 30–720. Extension body: `{ "durationMinutes": 60 }`. A planned end never automatically releases a live session.

Future booking body:

```json
{ "slotId": 1, "vehiclePlate": "ABC 1234", "startsAt": "2026-12-13T09:00:00.000Z", "endsAt": "2026-12-13T11:00:00.000Z" }
```

The interval must last 30 minutes–12 hours, start at least one minute ahead, and start within 30 days. Overlap for either the space or account returns 409. Check-in opens at arrival and requires the space to be physically released by its previous occupant. Repeated successful check-in returns the same reservation. Booking times in the example must be replaced with future timestamps when calling the API.

Vehicle body: `{ "label": "Daily drive", "plate": "ABC 1234", "type": "electric", "isDefault": true }`. Up to five saved vehicles per account. The first vehicle is default; deleting it chooses another default.

Profile body: `{ "name": "Alex Driver", "email": "alex@example.com", "currentPassword": "..." }`. Current password is needed only for an email change. Password body: `{ "currentPassword": "...", "password": "..." }`.

Slot admin body: `{ "type": "standard", "enabled": false, "maintenanceNote": "Repainting" }`. In-use spaces cannot be closed or retyped. Admin release body: `{ "reason": "Vehicle has left; driver requested assistance" }`. Role body: `{ "role": "admin" }` or `{ "role": "driver" }`.

History query parameters: `search` (space/plate, max 80 characters), `status=all|active|completed`, `limit=1..50` (default 50), `offset=0..1000000`. The CSV route accepts the same filters and exports up to 10,000 matches.

Reservation example:

```json
{
  "reservation": {
    "id": 42,
    "slotId": 1,
    "vehiclePlate": "ABC 1234",
    "reservedAt": "2026-12-12T09:30:00.000Z",
    "expectedEndAt": "2026-12-12T11:30:00.000Z",
    "releasedAt": null,
    "slotCode": "A01",
    "zone": "A",
    "type": "accessible"
  }
}
```

Slot example:

```json
{ "id": 1, "code": "A01", "zone": "A", "type": "accessible", "status": "available", "isMine": false }
```

Types are `standard`, `electric`, and `accessible`. Live status is `available`, `occupied`, `reserved`, or `maintenance`. Slot responses also include `enabled`, `maintenanceNote`, `expectedAvailableAt`, `nextBookingAt`, and `isMyBooking`. `isMine` identifies the current user's live session. Future-window availability returns `available`, `unavailable`, or `maintenance`.

Errors consistently use this shape:

```json
{ "error": { "code": "SLOT_OCCUPIED", "message": "Someone just took that space. Please choose another." } }
```

| Status | Examples |
| --- | --- |
| 400 | `VALIDATION_ERROR`, `INVALID_ID`, `INVALID_JSON` |
| 401 | `AUTH_REQUIRED`, `INVALID_CREDENTIALS` |
| 403 | `INVALID_ORIGIN` |
| 404 | `SLOT_NOT_FOUND`, `RESERVATION_NOT_FOUND`, `NOT_FOUND` |
| 409 | `EMAIL_EXISTS`, `SLOT_OCCUPIED`, `ALREADY_PARKED` |
| 413 | `BODY_TOO_LARGE` (Nginx may reject oversized requests before Express) |
| 429 | `RATE_LIMITED` |
| 500 | `SERVER_ERROR` |

Releasing an already released reservation returns its original record, making retries safe. Unknown reservations and reservations belonging to another driver both return 404.
