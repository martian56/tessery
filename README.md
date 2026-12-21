<p align="center">
  <img src="images/logo.svg" width="64" height="64" alt="Tessery logo">
</p>

<h1 align="center">Tessery</h1>

<p align="center">
  Design a software system, generate its code and infrastructure, and ship it from development to production on your own servers.
</p>

<p align="center">
  <a href="https://github.com/martian56/tessery/actions/workflows/ci.yml"><img src="https://github.com/martian56/tessery/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <img src="https://img.shields.io/badge/Rust-1.99+-b7410e?logo=rust&logoColor=white" alt="Rust 1.99+">
  <img src="https://img.shields.io/badge/Node-22+-5fa04e?logo=nodedotjs&logoColor=white" alt="Node 22+">
  <img src="https://img.shields.io/badge/PostgreSQL-18-4169e1?logo=postgresql&logoColor=white" alt="PostgreSQL 18">
  <img src="https://img.shields.io/badge/deploys%20to-Docker%20%7C%20Kubernetes-2496ed?logo=docker&logoColor=white" alt="Deploys to Docker or Kubernetes">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3ecf8e" alt="MIT license"></a>
  <a href="https://github.com/martian56/tessery/commits/main"><img src="https://img.shields.io/github/last-commit/martian56/tessery" alt="Last commit"></a>
</p>

<p align="center">
  <a href="#video">Video</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#traces-built-in">Traces</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#features">Features</a> ·
  <a href="#self-hosting">Self-hosting</a> ·
  <a href="#development">Development</a> ·
  <a href="#team">Team</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

<p align="center">
  <img src="images/design.png" alt="The design canvas of a course platform: a web app, gateway, service, Postgres, object storage, RabbitMQ and a worker, with the service's settings and its generated OpenAPI file">
</p>

## What Tessery is

Tessery is a self-hosted platform where a team draws its system as services, databases, queues and web apps, then
designs each service's API, each database's schema and each web app's pages. From that design Tessery generates
working code and the infrastructure to run it, keeps both in a git repository your developers can push to, and
releases them through development, staging and production.

Everything runs on machines you control. Generated code is ordinary code in your repository, so you can keep
building on it by hand, and Tessery merges your changes with what the design generates.

**Live instance:** [tessery.fermohost.dev](https://tessery.fermohost.dev), running the latest release, with its
uptime on the [status page](https://stats.uptimerobot.com/BTqYQfk076).

## Video

[Watch the walkthrough on YouTube](https://www.youtube.com/watch?v=GwntwWIp3pI): the repository, the app in Docker,
the tests, the design patterns, a change going from pull request to production in one take, and a broken release
being rolled back.

| Segment | Timestamp |
|---|---|
| Introduction | [00:00](https://www.youtube.com/watch?v=GwntwWIp3pI&t=0s) |
| PW#1–2 Repository tour | [00:58](https://www.youtube.com/watch?v=GwntwWIp3pI&t=58s) |
| PW#2, PW#5 App and container | [02:26](https://www.youtube.com/watch?v=GwntwWIp3pI&t=146s) |
| PW#3 Tests | [03:37](https://www.youtube.com/watch?v=GwntwWIp3pI&t=217s) |
| Design patterns | [04:00](https://www.youtube.com/watch?v=GwntwWIp3pI&t=240s) |
| PW#4, PW#6, PW#7 Commit to production | [05:14](https://www.youtube.com/watch?v=GwntwWIp3pI&t=314s) |
| PW#8 Failure and recovery | [09:41](https://www.youtube.com/watch?v=GwntwWIp3pI&t=581s) |
| Wrap-up | [13:34](https://www.youtube.com/watch?v=GwntwWIp3pI&t=814s) |

## How it works

1. **Design.** Place technologies on a canvas and connect them. Design REST, GraphQL, gRPC or WebSocket operations,
   database tables and web pages in their own editors.
2. **Generate.** Tessery writes the services, migrations, a Next.js web app, Docker Compose files and Kubernetes
   manifests, and shows every file as you edit.
3. **Commit.** A checkpoint commits the generated files to the project's git repository and merges them into
   `main` next to your hand-written code.
4. **Release.** Promote a checkpoint through your environments. Each one only accepts what the previous one runs,
   and any of them can require approval.
5. **Operate.** Follow every request through your services as a trace, and watch status, CPU and memory and logs
   for every environment.

## Traces built in

The web apps and the TypeScript, Go and Python services Tessery generates come instrumented with OpenTelemetry,
and every Docker or Kubernetes environment it deploys sends their traces back to Tessery. There is no tracing
backend to set up: open Observe, then Traces, and each request shows as a waterfall across the services it touched,
down to the database queries.

<p align="center">
  <img src="images/traces.png" alt="A trace of one request: the web app renders a page, calls the library service over HTTP, and the service queries Postgres, shown as a waterfall of 16 spans">
</p>

- Follow a request from the web app through every service it calls, with each span's service and duration.
- Filter to failed requests only, and choose how many days each environment keeps its traces.
- Prefer your own stack? Point the environment at your OpenTelemetry collector, Tempo or Jaeger; Tessery
  generates the collector configuration.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="images/projects.png" alt="Projects home"><br><b>Projects.</b> Each project's design and release pipeline, with releases waiting for approval first.</td>
    <td width="50%"><img src="images/api.png" alt="API designer"><br><b>API designer.</b> Operations, access rules and the OpenAPI contract they generate.</td>
  </tr>
  <tr>
    <td><img src="images/database.png" alt="Schema designer"><br><b>Schema designer.</b> Tables, references and the SQL migration that creates them.</td>
    <td><img src="images/pages.png" alt="Page builder"><br><b>Page builder.</b> Pages bound to the API, themed per app, rendered as a Next.js app.</td>
  </tr>
  <tr>
    <td><img src="images/deploy.png" alt="Release pipeline"><br><b>Releases.</b> Development, staging and production, with approval before production.</td>
    <td><img src="images/observe.png" alt="Observability"><br><b>Observe.</b> Live instances, resource use and logs for every running service.</td>
  </tr>
</table>

## Features

**Design**
- A canvas of 69 technologies, from Postgres, Redis and Kafka to object storage, identity providers and LLM APIs.
  Each node can run self-hosted, on a managed service or as SaaS, with cost estimates per provider.
- Editors for APIs (REST, GraphQL, gRPC, WebSocket), database schemas and web pages, all changing one design
  document with undo and version history.
- Templates for a task tracker, a B2B SaaS, a realtime chat, IoT telemetry, an AI assistant and an online store.

**Generate**
- Services in TypeScript, Go, Python, Rust, Java, Kotlin, Scala, C#, Ruby, PHP, Elixir, Swift, C++ and Zig, a
  Next.js web app, Docker Compose files and Kubernetes manifests.
- REST operations whose path names a table of a connected Postgres, such as `GET /orders` or
  `PATCH /orders/{id}`, are implemented in SQL for TypeScript, Go, Python, Java, Kotlin, C# and Rust. A designed
  CRUD app works without writing code.
- Add the built-in identity provider and Tessery generates sign-up, sign-in, sessions, a login page, access checks
  for operations marked for signed-in users or admins, and per-user rows for tables with a `user_id` column.

**Ship**
- Every project has a git repository at `/git/<project>.git`. Developers clone it with an API token, run it with
  `docker compose up --build` and push to `main`.
- Environments form a pipeline with optional approval and automatic rollback. Targets are Docker on the Tessery
  host, Docker on any machine over SSH, or Kubernetes.
- A throwaway runner container builds the images, starts everything, checks health and streams its log to the UI.

**Operate**
- Distributed tracing with nothing to install: generated web apps and TypeScript, Go and Python services send
  OpenTelemetry traces to Tessery, which stores them and shows each request as a waterfall across services.
- Live status, CPU and memory, logs, table browsing and SQL for every environment.
- Release notifications by email (SMTP or Resend), Slack, Discord, Telegram or webhook.

**Teams and access**
- Organizations, teams, built-in and custom roles granted at organization, team, project or environment level,
  time-limited grants, scoped API tokens, single sign-on with any OpenID Connect provider and an audit log.
- An MCP server at `/api/mcp` lets Claude Code, Cursor or any MCP client design, build and deploy with the
  permissions of the token it uses.

## Quick start

On a Linux server with a domain pointing at it:

```sh
curl -fsSL https://raw.githubusercontent.com/martian56/tessery/main/deploy/install.sh | sudo bash
```

The script installs Docker if needed, asks for the domain, writes `/opt/tessery/.env` with generated secrets and
starts the published images behind Caddy, which serves HTTPS. Open the domain in a browser and create the instance
administrator.

To try it on your own machine instead, follow [Development](#development).

## Self-hosting

The full guide, including updates, automatic updates and rolling back, is [docs/self-hosting.md](docs/self-hosting.md).

Only ports 80 and 443 are opened; Postgres, Redis and RabbitMQ stay on the internal network. Every setting is
described in [`deploy/.env.example`](deploy/.env.example). Set `TESSERY_IMAGE_TAG` in `.env` to pin a version.

**Updates.** Instance admins update from Instance admin, Updates, by hand or automatically inside a daily window,
and can roll back to the previous version from the same page.

**Status.** The uptime of our own instance is public on the [status page](https://stats.uptimerobot.com/BTqYQfk076).

Back up `.env`. `TESSERY_SECRET_KEY` encrypts environment secrets, git credentials and provider credentials and
cannot be recovered.

**Backups.** `sudo /opt/tessery/backup.sh` writes one archive with the database, the project repositories and
`.env` to `/opt/tessery/backups`. With `TESSERY_BACKUP_S3_BUCKET`, `TESSERY_BACKUP_S3_ENDPOINT`,
`TESSERY_BACKUP_S3_ACCESS_KEY` and `TESSERY_BACKUP_S3_SECRET_KEY` set, it also uploads the archive to any
S3-compatible bucket. Restore with `sudo /opt/tessery/restore.sh <archive>` on the same or a new machine after
running `install.sh`. Run `backup.sh` from cron for regular backups.

**Email.** Password resets, invitations and notifications are sent once an instance admin sets up email under
Instance settings, Email, with a Resend API key or an SMTP server.

<details>
<summary><b>Rotating the secret key</b></summary>

Change `TESSERY_SECRET_KEY` when it may have leaked, or on a schedule. In `/opt/tessery`:

1. Generate a new key with `openssl rand -hex 32`. In `.env`, move the current value to
   `TESSERY_SECRET_KEY_PREVIOUS` and put the new one in `TESSERY_SECRET_KEY`.
2. Run `docker compose up -d`. Tessery now writes with the new key and still reads with the old one.
3. Run `docker compose exec server tessery-server rotate-key`. It re-encrypts every stored value in one
   transaction and prints how many it moved. If any value cannot be read, it changes nothing.
4. Redeploy environments that send traces, so they get telemetry tokens made from the new key.
5. Remove `TESSERY_SECRET_KEY_PREVIOUS` from `.env` and run `docker compose up -d` again.

Take a backup first; archives made before the rotation need the old key to restore.

</details>

## Connecting an agent

Create a token under Account, API tokens, or from a project's Agent panel, then:

```sh
claude mcp add --transport http tessery https://tessery.example.com/api/mcp --header "Authorization: Bearer tessery_..."
```

## Development

Requirements: Docker, Node 22 or newer, Rust 1.99.1 and git.

```sh
docker compose up -d                                   # Postgres, Redis, RabbitMQ and object storage
cd packages/core && npm ci && npm run build:engine && cd ../..
cd apps/server && cp .env.example .env                 # then set TESSERY_SECRET_KEY (openssl rand -hex 32)
cargo run --bin tessery-server                         # API on http://127.0.0.1:8080
cargo run --bin tessery-worker                         # in a second terminal
cd apps/web && npm ci && npm run dev                   # web app on http://localhost:5173
```

The first visit asks you to create the instance administrator. The root `docker-compose.yml` is for development
only: it uses fixed passwords and publishes the database ports.

Tests:

```sh
cd apps/server && cargo test --workspace               # needs the services from docker compose up -d
cd packages/core && npm test
cd apps/web && npm test                                # or npm run test:watch while you work
```

The core and web tests need only Node. The Rust tests run against a real Postgres, Redis and RabbitMQ, which
`docker compose up -d` starts.

`npm run test:coverage` in `apps/web` writes a coverage report to `apps/web/coverage/`. Open `index.html` there to
see which lines the tests reach.

### Running in Docker

`apps/server/Dockerfile` is a multi-stage build: one stage builds the web app with Node, one compiles the Rust
binaries, and the final images hold only the binaries and the built web app. It has a `server` and a `worker`
target. To build and run them next to the development services:

```sh
docker compose up -d --wait
docker build -f apps/server/Dockerfile --target server -t tessery-server .
docker build -f apps/server/Dockerfile --target worker -t tessery-worker .

[ -f .env.docker ] || cat > .env.docker <<EOF
TESSERY_DATABASE_URL=postgres://tessery:tessery@postgres:5432/tessery
TESSERY_REDIS_URL=redis://redis:6379
TESSERY_AMQP_URL=amqp://tessery:tessery@rabbitmq:5672/%2f
TESSERY_BIND=0.0.0.0:8080
TESSERY_WEB_DIR=/srv/web
TESSERY_COOKIE_SECURE=false
TESSERY_DATA_DIR=/var/lib/tessery
TESSERY_SECRET_KEY=$(openssl rand -hex 32)
TESSERY_S3_ENDPOINT=http://seaweedfs:8333
TESSERY_S3_ACCESS_KEY=tessery
TESSERY_S3_SECRET_KEY=tessery-dev-secret
EOF

docker run -d --name tessery-server --network tessery_default --env-file .env.docker \
  -v tessery-docker-data:/var/lib/tessery -p 8080:8080 tessery-server
docker run -d --name tessery-worker --network tessery_default --env-file .env.docker \
  -v tessery-docker-data:/var/lib/tessery -v /var/run/docker.sock:/var/run/docker.sock \
  --group-add "${DOCKER_GID:-0}" tessery-worker
until curl -fs http://127.0.0.1:8080/api/health; do sleep 2; done
```

`.env.docker` holds the secret key, so it's ignored by git and created only once: delete it only together with the
database, because secrets saved with one key can't be read with another. The server and worker share the
`tessery-docker-data` volume, where project repositories live. The worker deploys through the Docker socket; on
Linux, set `DOCKER_GID=$(stat -c %g /var/run/docker.sock)` first, and on Docker Desktop the default works.

Then open http://127.0.0.1:8080. On Windows, run these in Git Bash with `MSYS_NO_PATHCONV=1` set, so paths such as
`/srv/web` reach Docker unchanged. Production installs use the published images instead; see
[Self-hosting](#self-hosting).

### From commit to production

Tessery itself ships through this pipeline:

```mermaid
flowchart LR
  PR[Pull request] --> CI[CI: ci.yml]
  CI -->|every check passes| Main[Merge to main]
  Main --> Tag[Version tag such as v0.5.1]
  Tag --> Release[release.yml]
  Release --> GHCR[Images on GHCR and a GitHub release]
  GHCR --> Update[Instances update from Instance admin, Updates]
  Update --> Health[Health check, monitoring and rollback]
```

1. Every change is a pull request. [`ci.yml`](.github/workflows/ci.yml) runs Rust formatting, Clippy, the Rust
   tests in three parallel parts, the core and web checks, and Terraform validation. `main` is protected, so a
   change only merges when every check passes.
2. A maintainer bumps the version and pushes a tag. [`release.yml`](.github/workflows/release.yml) builds the
   server and worker images, pushes them to GitHub Container Registry and publishes a GitHub release with notes.
   See [docs/releasing.md](docs/releasing.md).
3. Instances find the release on their update channel and update by hand or inside a daily window. A separate
   updater container pulls the new images and restarts the server and worker.
4. `/api/health` checks the database, Redis, RabbitMQ, the code generation engine and the worker heartbeat, and
   UptimeRobot watches it on the live instance. A bad version is rolled back from the Updates page, or with
   `rollback.sh` when the app won't start, which also undoes the database migrations the older version doesn't
   have.

### Design patterns

| Pattern | Where | Why it fits |
|---|---|---|
| Command | [`packages/core/src/domain/ops/index.ts`](packages/core/src/domain/ops/index.ts) (`OPS`, `runOp`) and [`apps/web/src/store/projectSlice.ts`](apps/web/src/store/projectSlice.ts) | Every change to a design is a named operation run through one function. Because every edit takes the same path, the store keeps past and future copies for undo and redo, and AI agents on the MCP server edit designs with the same operations. |
| Strategy | [`packages/core/src/codegen/services/index.ts`](packages/core/src/codegen/services/index.ts) (`GENERATORS`) | Services are generated in fourteen languages. The map picks a generator by language, and each one takes the same service model and returns files, so adding a language is one entry and no caller changes. |
| Adapter | [`apps/server/crates/tessery-notify/src/lib.rs`](apps/server/crates/tessery-notify/src/lib.rs) (`payload`, `deliver`) | Release notifications go to Slack, Discord, Telegram or a webhook, each with its own payload. `payload` turns one event into each service's format and `deliver` sends it, so the deploy code doesn't know which service it talks to. |

### Repository layout

| Path | Contents |
|---|---|
| `apps/web` | Web app: React, Vite, Redux Toolkit, React Flow |
| `apps/server` | Rust workspace: `tessery-api` (HTTP server), `tessery-worker` (jobs and deploys), `tessery-db`, `tessery-git`, `tessery-engine`, `tessery-mq`, `tessery-notify`, `tessery-core` |
| `packages/core` | TypeScript design model and code generators, used by the browser and by the server through a pool of Node processes |
| `deploy` | Install, backup and restore scripts and the production Compose file |

## Team

| Name | GitHub | Worked on |
|---|---|---|
| Fuad Alizada | [@martian56](https://github.com/martian56) | The core platform: the design canvas and editors, the code generators, deploys, the API and the web app, and releases |
| Murad Atlukhanov | [@atlukhanovmurad2-ui](https://github.com/atlukhanovmurad2-ui) | The web test suite with Vitest and Testing Library, the nightly and split code generation CI, and Terraform from the pipeline |
| Nadir Azizov | [@n1azizov](https://github.com/n1azizov) | CI: formatting, Clippy and tests in parallel jobs with caching, plus HTTPS and autoscaling on Kubernetes and Terraform for every provider |
| Nasrin Asadli | [@nesrines](https://github.com/nesrines) | The release workflow to GHCR and GitHub Releases, updating and rolling back from the app, and the self-hosting and releasing guides |
| Tofig Alizada | [@satoth647-oss](https://github.com/satoth647-oss) | The worker heartbeat and health check, JSON logs, the rollback script, and uptime monitoring with a status page |

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for branches, commit messages and
pull requests, and report security problems as described in [SECURITY.md](SECURITY.md). Maintainers cut releases as
described in [docs/releasing.md](docs/releasing.md).

## Star History

<a href="https://www.star-history.com/?repos=martian56%2Ftessery&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=martian56/tessery&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=martian56/tessery&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=martian56/tessery&type=date&legend=top-left" />
 </picture>
</a>

## License

Tessery is released under the [MIT License](LICENSE).
