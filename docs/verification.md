# Verified implementation

The following checks were completed locally on **12 December 2026** using Windows, Docker Desktop (Docker Engine 29.7.2, Compose 5.5.0), and Node.js 24.20.0. The final expanded application passed **4 backend tests and all 23 API/browser tests**. The API/browser run used an isolated Compose stack with two backend replicas.

| Check | Result |
| --- | --- |
| `docker compose config --quiet` | Passed |
| Compose configuration with `compose.dev.yaml` | Passed |
| Production frontend build | Passed inside the frontend Docker build |
| Backend password/session/input checks | 4 passed |
| API integration checks | 13 passed |
| Desktop browser checks | 5 passed |
| Mobile browser checks | 5 passed |
| Docker startup | All three services healthy |
| Two-backend startup | Both replicas initialized/migrated a fresh shared database and passed health checks |
| Reservation concurrency | Competing drivers for one space, and one driver for two spaces, produce one successful live reservation; conflicts return 409 |
| Future booking concurrency | Simultaneous requests for the same space/window produce one successful booking |
| Owner-only changes | Another account's release, vehicle edit/delete, booking cancellation, and extension attempts rejected |
| Scheduled parking | Overlapping account/space windows rejected; adjacent windows accepted; cancelled bookings cannot check in |
| Check-in and overstay | Check-in blocked until arrival and while the previous driver remains parked; repeated check-in returns the same session |
| Session extension | Successful extension and confirmation verified; conflicting extension rejected |
| Vehicle garage | Normalized plate uniqueness, one default, and default reassignment verified |
| Profile and security | Email changes require current password; password changes revoke other devices while retaining the current session |
| History and CSV | Search, status filters, pagination, owner-scoped export content, and browser download filename verified |
| Administration | Role protection, maintenance exclusion, occupied-space protection, reasoned release, driver notifications, role changes, last-admin protection, and audit events verified |
| Administrator recovery | Local `make-admin.js` command promoted a verification account; admin API access and audit event confirmed; account demoted afterward |
| Cross-client availability | Browser automatically reflected API reservations and releases |
| Existing installation upgrade | Versioned migration applied to the original database without resetting its persistent volume |
| Database persistence | Account, session, default vehicle, future booking, live reservation, notifications, and recovered role survived `docker compose down` followed by `docker compose up --wait`; slot count remained 24 |
| Isolated test lifecycle | `npm run test:fresh` built the expanded app, ran all 23 checks, and removed its own containers/networks/volume; main data retained |
| Original clean-copy startup | Docker build contexts copied without `.env`, `node_modules`, `dist`, or Git metadata; separate Compose project/new volume started on port 8081 and supported registration/reservation/release |
| Responsive layouts | Expanded overview, bookings, activity, vehicles, account, and administration pages had no document overflow at 320, 390, 768, 1024, or 1440 pixels; screenshots reviewed and no browser errors recorded |
| npm dependency audit | No reported vulnerabilities in root, backend, or frontend dependencies at verification time |
| Report PDF | Regenerated for the expanded features and inspected as a seven-page template; corrected an almost-empty overflow page |
| `kubectl kustomize k8s` | Resource bundle rendered successfully |

The original clean-copy check and final expanded builds used Docker's build cache for validated layers. Application dependencies are installed inside containers using the npm lockfiles. The final isolated test project used a fresh volume, a new administrator, and two backends on port 8082. Its controlled arrival-time fixture adjusted only that test database.

Final responsive review found and fixed stylesheet ordering that prevented feature overrides from applying, plus an account-header overflow at 320 pixels. The automated administrator browser workflow now checks all six pages at that width. Temporary persistence fixtures were released/cancelled, their saved vehicle removed, and the recovery account returned to driver access after verification.

**Kubernetes runtime deployment was not verified:** no Docker Desktop Kubernetes context/cluster was configured in this environment. The manifests, image names, and deployment procedure are included, but actual Pod scheduling, cluster image availability, storage provisioning, and NodePort access must be checked on an enabled cluster. See [kubernetes.md](kubernetes.md).

**GitHub Actions was not run remotely:** the workflow is supplied for when the repository is pushed to GitHub. The application and browser checks it invokes were run locally against Docker Compose.

These are implementation verification results, not a claim about any student's individual contribution. Complete the team report with your own names, IDs, work, and deployment evidence.
