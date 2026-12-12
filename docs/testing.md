# Verification and demonstration

Normal startup needs only Docker. For tests, install Node.js 24+ and the test browser:

```sh
npm ci
npx playwright install chromium --only-shell
npm ci --prefix backend
npm test --prefix backend
npm run test:fresh
```

On Linux, use `npx playwright install --with-deps chromium --only-shell` if browser libraries are missing. The isolated runner builds the application, creates a `parkside-tests` Compose project with **two backend replicas** on port **8082**, initializes a new database and administrator, runs all checks, and removes only its own temporary containers/networks/volume. This exercises shared sessions, startup migration locks, and parking mutations across replicas. Your main `parkside` application's data remains available. `TEST_PORT` can change the test port.

## Coverage

| Tests | Scenarios |
| --- | --- |
| Backend security/input tests | Unique password salts, password verification, opaque cookie tokens, normalization and validation |
| Core API | Seed data, account lifecycle, logout revocation, authentication, reservation ownership, release/history, malformed JSON and origins |
| Concurrency | Competing live reservations, one account requesting two spaces, simultaneous future bookings |
| Planning | Overlap protection across accounts/spaces, adjacent intervals, extension conflicts, cancelled bookings, check-in once, previous driver overstay |
| Vehicles | Owner-only edits/deletes, normalized plate uniqueness, default selection and reassignment |
| Account | Profile change, password confirmation for email, password change, other-device revocation, notifications |
| History | Search, status filtering, pagination, CSV content and ownership scope |
| Administration | Driver rejection, occupancy overview, maintenance exclusion, occupied-space protection, reasoned release and notification, role changes, last-admin protection, audit log |
| Desktop/mobile | Register, filter map, reserve/reload/extend/release, history search/filter/CSV download, cross-client refresh, keyboard dialog focus, saved vehicle/booking cancellation/account workflow, maintenance admin controls, all six admin pages at 320 pixels |

The check-in API test needs a booking whose start time has arrived. On the isolated test database only, the test moves its own fixture's time window through `docker exec ... psql`. That is why it requires `TEST_DATABASE_CONTAINER`; normal application operation never needs this variable or direct SQL.

## Test an existing demo instance

Start the app, then run `npm test`. For admin checks, supply a known local admin account. For example in PowerShell:

```powershell
$env:BASE_URL = 'http://localhost:8080'
$env:TEST_ADMIN_EMAIL = 'your-admin@example.com'
$env:TEST_ADMIN_PASSWORD = 'your-test-password'
npm test
```

If no admin credentials are provided, setup creates an account; it is admin only on an empty database. Admin checks otherwise skip with an explicit message. The controlled check-in fixture skips without `TEST_DATABASE_CONTAINER`. Use `npm run test:fresh` to exercise every check without handling those variables yourself.

`npm run test:api` runs API tests; `npm run test:ui` runs desktop and mobile browser checks. Tests create uniquely named accounts and history and release/cancel their live sessions and bookings during cleanup. Use disposable demo data. Browser failures save screenshots and traces in ignored `test-results/`. GitHub Actions builds the Compose stack, runs the same tests with a fresh admin, and uploads failures as artifacts.

## Demonstrate the complete project

1. Start the app from a checkout with `docker compose up --build`. Show all three healthy services.
2. Register the first account and show **Lot management**. Register a second account in a private window and show that it has driver access.
3. Save a vehicle and choose a default. Reserve a live space using that plate and a planned stay. Show automatic changes in the other window.
4. Extend the stay, release it, search the history, and export CSV.
5. Book a future visit. Try a conflicting reservation from another account, then cancel the booking.
6. For check-in, schedule an arrival a few minutes ahead, wait until arrival, check in, and show the live session. Release when finished.
7. Close an unused space for maintenance and show that it cannot be reserved. Reopen it. Show the admin chart, audit log, user roles, and notifications.
8. Change profile details and password. Show that other sessions require sign-in again.
9. Recreate containers without deleting volumes. Confirm saved vehicles, bookings, history, and login persist.
10. Follow [kubernetes.md](kubernetes.md) for Docker Desktop Kubernetes and record actual deployment evidence.

## Database persistence

With a saved vehicle and reservation created, run:

```sh
docker compose down
docker compose up --wait --wait-timeout 180
```

The named volume retains users, sessions, vehicles, bookings, notifications, and visits. Initialization/migrations must not duplicate the 24 spaces. `docker compose down --volumes` intentionally erases data and is only appropriate for a disposable reset.
