# Deploy on Docker Desktop Kubernetes

This is the Kubernetes deployment path requested by the course PDF. The default one-command application launch remains Docker Compose.

## Prepare Docker Desktop

1. Start Docker Desktop with Linux containers.
2. Enable Kubernetes in **Settings → Kubernetes**, then wait until it reports Running. Allow enough resources for PostgreSQL, two backend replicas, Nginx, and the cluster; about 4 GB of memory available to Docker is a practical starting point.
3. Use Docker Desktop's **kubeadm** provisioner with its shared local image store for the simplest local-image workflow. Docker Desktop versions with the **kind** provisioner may use a separate node image store; see the next section.
4. Confirm the context and node:

```sh
kubectl --context docker-desktop cluster-info
kubectl --context docker-desktop get nodes
```

Commands explicitly select `docker-desktop` to target the local demonstration cluster.

## Build the local images

From the repository root:

```sh
docker compose build
docker image inspect smart-parking/backend:local smart-parking/frontend:local
```

The Compose image names exactly match the Kubernetes manifests. Both application containers use `imagePullPolicy: Never`: the local images must be visible to the Kubernetes node before deployment. This avoids any mandatory Docker Hub account or registry upload.

With Docker Desktop's kubeadm/shared-store setup, those images are normally available directly. If pods report `ErrImageNeverPull`, check that Docker is using the same Linux image store as the cluster. If using the kind provisioner, install the [kind CLI](https://kind.sigs.k8s.io/docs/user/quick-start/) and load the images into the cluster name returned by `kind get clusters`:

```sh
kind get clusters
kind load docker-image smart-parking/backend:local smart-parking/frontend:local --name YOUR_CLUSTER_NAME
```

Replace `YOUR_CLUSTER_NAME` with the actual local cluster name. If Docker Desktop's managed kind cluster is not exposed to the kind CLI on your version, switch to the kubeadm provisioner/shared image store. For a different Kubernetes provider, publish the two images to a registry reachable by that cluster and change their image references/pull policies.

## Deploy and wait for readiness

```sh
kubectl --context docker-desktop apply -k k8s
kubectl --context docker-desktop -n smart-parking rollout status statefulset/database --timeout=180s
kubectl --context docker-desktop -n smart-parking rollout status deployment/backend --timeout=180s
kubectl --context docker-desktop -n smart-parking rollout status deployment/frontend --timeout=180s
kubectl --context docker-desktop -n smart-parking get pods,services,pvc
```

Open **http://localhost:30080**. The frontend Service exposes NodePort 30080 and forwards to Nginx port 8080. When NodePort routing differs on your host, use:

```sh
kubectl --context docker-desktop -n smart-parking port-forward service/frontend 8081:80
```

Then open **http://localhost:8081** while keeping the command running.

The backend has two replicas to demonstrate container orchestration. They share PostgreSQL sessions, roles, vehicles, bookings, notifications, and reservations. Advisory locks protect automatic schema migrations and parking-window changes; uniqueness constraints additionally protect active sessions across replicas. Register the first account to become administrator. If needed, recover an existing account through `kubectl --context docker-desktop -n smart-parking exec deployment/backend -- node src/make-admin.js your-email@example.com`.

## Resources and their purposes

| Resource | Purpose |
| --- | --- |
| Namespace `smart-parking` | Groups the project's resources |
| ConfigMap `parking-config` | Database host/name/user, session duration, cookie mode, backend address |
| Secret `parking-secret` | Local demonstration database password |
| StatefulSet `database` | One PostgreSQL instance with stable storage identity |
| PVC `postgres-data-database-0` | 1 GiB of database storage using Docker Desktop's default storage class |
| Deployment `backend` | Two API replicas with startup/readiness/liveness probes and resource limits |
| Deployment `frontend` | Nginx and the compiled React application |
| Services `database`, `backend`, `frontend` | Internal DNS, backend load balancing, and browser access |

The Secret contains an explicit **local demo** password. Kubernetes base64/Secret resources do not encrypt passwords by themselves. Replace the value before using a shared or externally accessible environment. This deployment does not expose PostgreSQL or the backend with NodePorts.

The Kubernetes volume is separate from Compose's volume. A fresh Kubernetes deployment starts with 24 available spaces and no accounts.

## Demonstrate orchestration

```sh
kubectl --context docker-desktop -n smart-parking scale deployment/backend --replicas=3
kubectl --context docker-desktop -n smart-parking rollout status deployment/backend
kubectl --context docker-desktop -n smart-parking get pods -o wide
kubectl --context docker-desktop -n smart-parking scale deployment/backend --replicas=2
```

Try reserving from two different browsers, refresh the application, and check that sessions and availability remain consistent. Capture screenshots/output for your own report.

## Update after changing the application

```sh
docker compose build
```

Load updated images into the node store again if needed. Then restart in order so Nginx can resolve the backend Service:

```sh
kubectl --context docker-desktop -n smart-parking rollout restart deployment/backend
kubectl --context docker-desktop -n smart-parking rollout status deployment/backend --timeout=180s
kubectl --context docker-desktop -n smart-parking rollout restart deployment/frontend
kubectl --context docker-desktop -n smart-parking rollout status deployment/frontend --timeout=180s
```

## Troubleshoot

```sh
kubectl --context docker-desktop -n smart-parking get events --sort-by=.metadata.creationTimestamp
kubectl --context docker-desktop -n smart-parking logs deployment/backend --all-pods=true
kubectl --context docker-desktop -n smart-parking logs statefulset/database
kubectl --context docker-desktop -n smart-parking describe pods
kubectl --context docker-desktop -n smart-parking get pvc
```

- `ErrImageNeverPull`: use the image-loading guidance above.
- PVC Pending: check that Docker Desktop has a default storage class with `kubectl --context docker-desktop get storageclass`.
- Backend startup failure: inspect database readiness, Secret values, and backend logs. Database passwords must match the existing volume's initialized account.
- Frontend starting before backend: its startup probe permits retrying Nginx startup; inspect the backend Service if it continues to fail.

## Cleanup

To remove the entire project, including its database storage:

```sh
kubectl --context docker-desktop delete -k k8s --ignore-not-found --cascade=background
```

**The command above deletes the Namespace, including its storage claims and their data.** To stop the application while retaining its data, delete only the workload controllers and Services instead:

```sh
kubectl --context docker-desktop -n smart-parking delete deployment frontend backend
kubectl --context docker-desktop -n smart-parking delete statefulset database
kubectl --context docker-desktop -n smart-parking delete service frontend backend database
```

The namespace, ConfigMap, Secret, and PVC remain. `kubectl --context docker-desktop apply -k k8s` recreates the workloads using the existing PVC.

## Verification status

The resource bundle can be rendered without a cluster using `kubectl kustomize k8s`. Successful rendering checks the Kustomize bundle; a running Docker Desktop Kubernetes cluster is still needed to verify scheduling, image availability, storage, and browser access. Add your own deployment evidence to the report after completing these steps.
