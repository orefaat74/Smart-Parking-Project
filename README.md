# Parkside · Mini Smart Parking Management System

A complete full-stack implementation of the assignment in [Mini_Smart_Parking_Project.pdf](Mini_Smart_Parking_Project.pdf). View live parking availability, create an account, reserve a space, and release it when you leave.

**Run it with Docker. No Node.js, PostgreSQL installation, `.env` file, API key, or manual database setup is needed.**

## Start from a GitHub checkout

Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) on Windows/macOS, or Docker Engine with the Compose plugin on Linux. Start Docker and use **Linux containers**. Git is only needed to clone the repository; downloading and extracting the GitHub ZIP also works.

Open a terminal in the downloaded project folder and run:

```sh
docker compose up --build
```

Open **[http://localhost:8080](http://localhost:8080)** after all three services have started. The first build needs internet access to download images and dependencies. Subsequent runs use cached images. Fonts and artwork are bundled, so the running application makes no requests to external services.

For background operation with a readiness check:

```sh
docker compose up --build --wait --wait-timeout 180
```

1. Click **Sign in → Create account** and enter your name, email, and a password of at least eight characters. Any valid email format works; this course project does not send verification email.
2. Choose an available space, enter your vehicle plate and planned stay, and click **Reserve this space**.
3. The space becomes occupied. Your reservation stays visible after a page reload or sign-in on another browser.
4. Click **Release my space** when leaving. It becomes available to everyone again.
5. Open **My activity** to search/filter all your visits or download a CSV.

There are no shared default accounts. Every user creates their own account. There are 24 spaces in three zones: A01–A08, B01–B08, and C01–C08. A01/A02 are accessible spaces, B07/B08 have EV charging, and the other spaces are standard. Space types are informational; users choose a suitable space. The app allows **one active space per account**.

**The first account on a fresh installation becomes the administrator.** Later accounts are drivers. On an existing installation, the upgrade assigns the earliest account as the initial administrator. Admins can manage spaces, review active sessions, and promote other accounts from **Lot management → Accounts**. The last administrator cannot be demoted. Create your own administrator account before opening a fresh installation to others.

If you cannot access the initial administrator after an upgrade, create your own account normally and run this local recovery command with its email:

```sh
docker compose exec backend node src/make-admin.js your-email@example.com
```

Reload the app to see **Lot management**. This command requires access to the Docker host and records an audit event.

## More complete parking workflows

| Area | Features |
| --- | --- |
| My vehicles | Save up to five vehicles, edit labels/plates/types, choose a default, remove vehicles |
| Park now | Choose a planned stay from 30 minutes to 12 hours; use a saved plate; extend by an hour when no booking conflicts |
| Book ahead | Search availability for an arrival/departure window, confirm a space, check in at arrival, or cancel before check-in |
| My activity | Search by plate/space, filter active/completed visits, paginate all history, export up to 10,000 matching records to CSV |
| My account | Update name/email, confirm password before changing email, change password and sign out other devices |
| Notifications | Booking and parking confirmations, password changes, administrator release messages, unread indicator |
| Lot management | Open/close spaces for maintenance, change types, inspect active sessions and future bookings, end a session with a reason, manage roles, audit log, seven-day arrivals chart |

Future bookings last between 30 minutes and 12 hours and can be made up to 30 days ahead. Each driver can have up to 10 upcoming, non-overlapping bookings. A booking begins at the scheduled arrival time; check-in turns it into an active parking session. A missed booking expires at its departure time. Booking times are entered/displayed in your local time and stored in UTC.

Live parking and extensions are checked against confirmed future bookings for both the space and the account. Planned departure times help schedule availability, but **an occupied space remains occupied until released**. If a previous driver overstays, check-in is blocked until they or an administrator release the space. The application does not assume a vehicle has physically left.

Upgrading is the same command as starting: `docker compose up --build`. Versioned migrations preserve existing accounts, sessions, and history; no database reset is required.

## What is included

- Responsive React dashboard, visual parking map, zone/type filters, and availability updates every five seconds while the page is visible.
- Registration, sign-in, sign-out, salted password hashes, and persistent cookie sessions.
- Reservation ownership checks, input validation, scheduled bookings/check-in, session extensions, and protection against simultaneous double booking.
- Saved vehicles, profile/password settings, notifications, searchable/exportable history, and role-protected lot administration.
- Three Docker services with health checks, automatic schema/space initialization, private database networking, and persistent storage.
- Docker Desktop Kubernetes manifests with two backend replicas, Services, health probes, ConfigMap, Secret, and PostgreSQL persistent storage.
- API and desktop/mobile browser tests, plus a GitHub Actions workflow that builds the full Docker stack and runs them.
- An editable report source and printable PDF template that follow the assignment's report sections. Team information and individual contributions must be filled in by the students.

## Useful Docker commands

```sh
docker compose ps
docker compose logs -f
docker compose stop
docker compose start
docker compose down
```

`stop` and `down` preserve the named PostgreSQL volume. Users, sessions, and reservation history survive container recreation. To intentionally erase **all project data** and start again:

```sh
docker compose down --volumes
docker compose up --build
```

## Configuration (optional)

Everything has a working local default. To change it, copy `.env.example` to `.env`, edit the values, and recreate the services with `docker compose up --build`. On Windows, `Copy-Item .env.example .env` creates the file; on macOS/Linux, use `cp .env.example .env`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_PORT` | `8080` | Host port where the website opens |
| `POSTGRES_DB` | `parking` | Database name |
| `POSTGRES_USER` | `parking` | Database user |
| `POSTGRES_PASSWORD` | `parking_local_dev` | Local demonstration database password |
| `SESSION_TTL_HOURS` | `168` | Session duration in hours (bounded to 1–720) |
| `COOKIE_SECURE` | `false` | Enable secure cookies for a deployment actually served over HTTPS |

PostgreSQL initialization credentials apply when its volume is first created. Changing database credentials in `.env` does not change an existing database user. For a disposable development database, reset its volume after changing credentials; for data you need to retain, change the existing PostgreSQL user's password first.

The default configuration targets a local course demonstration. For an internet deployment, configure HTTPS, replace the demonstration database password, set `COOKIE_SECURE=true`, and configure the proxy's forwarded scheme/host for your HTTPS endpoint.

## Architecture

```mermaid
flowchart LR
    Browser[Browser] -->|localhost:8080| Frontend[React + Nginx]
    Frontend -->|/api on web network| Backend[Node.js + Express]
    Backend -->|SQL on private data network| Database[(PostgreSQL 16)]
    Database --- Volume[Named persistent volume]
```

Only Nginx publishes a host port. The browser calls relative `/api` URLs, and Nginx proxies them to the backend service. The frontend image can therefore run on a different host or port without rebuilding API URLs. The backend and database are not exposed to the host by the main Compose file.

The database stores users, sessions, parking spaces, live reservations, future bookings, vehicles, notifications, and audit events. Availability is derived from active sessions, current booking windows, and maintenance state. A database transaction lock serializes parking mutations across replicas, while partial unique indexes enforce one active session per space/account. See [docs/architecture.md](docs/architecture.md) and [docs/api.md](docs/api.md).

## Kubernetes deployment required by the assignment

See **[docs/kubernetes.md](docs/kubernetes.md)** for Docker Desktop setup, image availability, deployment, health checks, scaling, and cleanup. With Docker Desktop Kubernetes enabled and the local images available to its nodes:

```sh
docker compose build
kubectl --context docker-desktop apply -k k8s
kubectl --context docker-desktop -n smart-parking rollout status statefulset/database --timeout=180s
kubectl --context docker-desktop -n smart-parking rollout status deployment/backend --timeout=180s
kubectl --context docker-desktop -n smart-parking rollout status deployment/frontend --timeout=180s
```

Open **http://localhost:30080**. If the NodePort is not reachable with your Docker Desktop network setup, run `kubectl --context docker-desktop -n smart-parking port-forward service/frontend 8081:80` and open **http://localhost:8081**. Keep that terminal open.

The Kubernetes and Compose databases use separate volumes and start with separate data.

## Tests (for contributors)

Running the app requires only Docker. Running tests on the host also requires Node.js 24+.

```sh
npm ci
npx playwright install chromium --only-shell
npm ci --prefix backend
npm test --prefix backend
npm run test:fresh
```

On Linux, use `npx playwright install --with-deps chromium --only-shell` to install browser system dependencies as well. `test:fresh` creates an isolated `parkside-tests` Compose project with **two backend replicas** on port 8082, runs all tests with a fresh administrator account, and removes only that project's test data afterward. Set `TEST_PORT` if 8082 is in use.

`npm test` can target an already running demo instance using `BASE_URL`. For admin checks on an existing database, also set `TEST_ADMIN_EMAIL` and `TEST_ADMIN_PASSWORD` to a real local admin; otherwise those tests are skipped. The controlled check-in fixture runs only with the isolated database container supplied by `test:fresh`. Tests create accounts and history, so use disposable demo data. See [docs/testing.md](docs/testing.md).

GitHub Actions performs these checks automatically after pushing this folder as a repository. See [docs/testing.md](docs/testing.md) for details.

Local verification results, including the clean-copy and persistence checks, are recorded in [docs/verification.md](docs/verification.md).

## Optional development without containerized Node

Use Node.js **24+**, and start only PostgreSQL with the development override:

```sh
docker compose -f compose.yaml -f compose.dev.yaml up -d database
npm ci --prefix backend
npm ci --prefix frontend
```

In one terminal: `npm run dev --prefix backend`.

In another terminal: `npm run dev --prefix frontend`.

Open **http://localhost:5173**. Vite forwards `/api` to `localhost:3000`. The backend initializes the schema and spaces automatically here too. Default database credentials match Compose; pass the corresponding `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, and `PGPASSWORD` environment variables if you changed them. Stop the Compose backend/frontend before using this mode to avoid confusion between two applications.

## Report and discussion

The assignment requires **3 or 4 students** and one PDF report per student. Edit [docs/project-report.html](docs/project-report.html) to fill in team names/IDs, verified contributions, and your own Docker Desktop Kubernetes evidence. Open it in a browser and **Print → Save as PDF**, or regenerate the provided [PDF template](docs/Project-Report-Template.pdf) using:

```sh
npm ci
npx playwright install chromium --only-shell
npm run report:pdf
```

The template explains the components, implementation, Dockerfiles, Compose, containers, volumes, networking, environment variables, Kubernetes procedure, and commands. It explicitly marks the team details and deployment evidence that still need your input. Do not submit unfilled placeholders or claim a deployment you have not performed.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Cannot connect to the Docker daemon | Start Docker Desktop; on Windows ensure Linux containers and WSL 2 are enabled. |
| Port 8080 is already used | Set `APP_PORT=8081` in the optional `.env` and run Compose again. Open the new port. |
| First build is slow | The first run downloads Node, Nginx, PostgreSQL, and npm dependencies. Leave Docker running with internet access. |
| A service stays unhealthy | Run `docker compose ps` and `docker compose logs backend database frontend`. Check for a port collision or changed database credentials. |
| Website says reconnecting | Wait for the backend/database health checks; inspect logs if it continues. The page retries every five seconds. |
| Space became occupied before confirming | Another user reserved it first. Choose a different available space. |
| Kubernetes reports `ErrImageNeverPull` | The local images are not visible to the Kubernetes image store. Follow the image-loading instructions in [docs/kubernetes.md](docs/kubernetes.md). |

## Repository layout

```text
backend/                  Express API, versioned migrations, security tests
frontend/                 React dashboard, Nginx proxy, production Dockerfile
k8s/                      Docker Desktop Kubernetes resources
tests/                    API and desktop/mobile browser tests
scripts/                  Isolated Docker test runner, PDF report generator
docs/                     Architecture, API, deployment, testing, report template
.github/workflows/ci.yml   Docker build and integration checks
compose.yaml              One-command application startup
compose.dev.yaml          Optional local development database port
Mini_Smart_Parking_Project.pdf  Original assignment
```
