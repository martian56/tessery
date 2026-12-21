# Incident runbook

What to do when Tessery is down or behaving badly. It is written so that someone who did not set the server up can follow it from top to bottom.

All commands are run on the server, in the folder where Tessery is installed (`/opt/tessery` by default):

```sh
cd /opt/tessery
```

Start with `sudo -i` and run everything below as root. The installer writes `.env` as root with mode 600, so `docker compose` cannot read it as a normal user, and being in the `docker` group is not enough.

## 1. How alerts arrive and who looks first

UptimeRobot checks `https://tessery.fermohost.dev/api/health` every 5 minutes and sends an email when it stops answering. The same monitor feeds the public [status page](https://stats.uptimerobot.com/BTqYQfk076). On the free plan the alert goes to the email of the UptimeRobot account owner only.

- Whoever gets the alert email looks first and tells the rest of the team in the team chat, so nobody works on it twice.
- Before doing anything, open the status page and check the time the incident started. Write it down for the write-up in section 7.
- If you are not sure it is a real outage, run the health check in section 2 yourself. A single failed check can be a short hiccup.

## 2. Read `/api/health` to see what failed

On the server:

```sh
docker compose exec -T server curl -sS http://127.0.0.1:8080/api/health
```

From any computer, to see what users see (use `-i` to show the status code):

```sh
curl -i https://tessery.fermohost.dev/api/health
```

A healthy server answers `200` with `"status":"ok"`. A server that is up but has a broken dependency answers `503` with `"status":"degraded"` and says which part failed:

```json
{"status":"degraded","database":true,"redis":true,"queue":false,"engine":true,"worker":true}
```

| Field that is `false` | What it means | Where to look |
|---|---|---|
| `database` | The server cannot reach Postgres | `docker compose logs --tail 100 postgres`, then `docker compose ps` |
| `redis` | The server cannot reach Redis | `docker compose logs --tail 100 redis` |
| `queue` | The server cannot reach RabbitMQ | `docker compose logs --tail 100 rabbitmq` |
| `engine` | The server's code generation engine (its Node processes) does not answer | `docker compose logs --tail 100 server` |
| `worker` | The worker has not written its heartbeat, or has stopped | `docker compose logs --tail 100 worker` |

Right after a start or restart, only the `worker` field can be `false` for a minute or two, until the worker has written its first heartbeat. Give that one up to two minutes. If `database`, `redis`, `queue` or `engine` is `false`, do not wait: start on it straight away.

If the command does not answer at all, the server container is not running or the site is not reachable. Run:

```sh
docker compose ps
```

Every service should be `running`. A service that is `exited` or keeps restarting is the one to look at. If the browser shows a certificate error or the site does not load but the server answers locally, look at Caddy: `docker compose logs --tail 100 caddy`.

## 3. Read the logs

The full guide is [Reading Tessery's logs](logs.md). The short version:

```sh
docker compose logs --tail 100 server
docker compose logs --tail 100 worker
```

Errors and warnings from the server only:

```sh
docker compose logs --no-log-prefix server | jq -R -c 'fromjson? | select(.level == "ERROR" or .level == "WARN") | {time: .timestamp, message: .fields.message, path: .span.path}'
```

Log times are in UTC. Docker only keeps the last few hours or days, and the logs of a container that was recreated by an update are gone, so copy anything useful into the write-up before you restart things.

## 4. When and how to roll back

Roll back when the problem started right after an update and the logs or the health check point at the new version, for example the server container keeps restarting or `/api/health` never turns `ok`.

- If the web app still loads: Instance admin, Updates, Roll back.
- If the app will not start, use the script on the server:

```sh
/opt/tessery/rollback.sh          # lists the last ten published versions
/opt/tessery/rollback.sh 0.3.0    # rolls back to 0.3.0
```

Before you confirm, read the database warning the script prints. If the newer version changed the database, rolling back undoes those changes and drops the data they added, so you need a backup first.

`backup.sh` keeps only the last seven archives and deletes the older ones, so first set the newest existing archive aside (skip this if there is none yet):

```sh
mkdir -p /opt/tessery/keep
cp -p "$(ls -1t /opt/tessery/backups/tessery-*.tar.gz | head -n 1)" /opt/tessery/keep/
```

Then take a new backup:

```sh
/opt/tessery/backup.sh
```

`backup.sh` needs `postgres`, `server` and `seaweedfs` to be running. If the server will not start, it fails and writes no archive. In that case save the database and `.env` by hand (Postgres keeps running, so this works). This is only a database dump, not a full archive for `restore.sh`:

```sh
cd /opt/tessery
docker compose exec -T postgres pg_dump -U tessery -d tessery | gzip -c > /opt/tessery/keep/database-before-rollback.sql.gz
cp -p .env /opt/tessery/keep/env-before-rollback
ls -lh /opt/tessery/keep
```

Do not confirm a rollback that drops data if the backup failed or the file is empty. If you cannot make a backup, stop and ask for help.

Full details, including what happens to automatic updates and why the rollback does not show in the Updates history, are in [Rolling back](../self-hosting.md#rolling-back).

If the problem did not start with an update, do not roll back. Look for the cause in sections 2 and 3, and restart only the service that is failing (section 5).

## 5. Restart a single service

Restart only the service that failed, not everything:

```sh
docker compose restart worker
```

The service names are `server`, `worker`, `caddy`, `postgres`, `redis`, `seaweedfs` and `rabbitmq`. Then check that it came back. The worker's heartbeat lasts 10 seconds, so right after you restart `worker` the old heartbeat can still make the health check look fine. Wait about 15 seconds first:

```sh
docker compose ps
sleep 15
docker compose exec -T server curl -sS http://127.0.0.1:8080/api/health
```

Be careful with `postgres`: restarting it drops every connection, so restart the services that depend on it afterwards (`docker compose restart server worker`) if the health check does not recover on its own. Never run `docker compose down -v`, because `-v` deletes the data volumes.

If a restart does not help, look at the logs of that service before trying anything else.

## 6. After it is fixed

- Check `/api/health` answers `200` and the status page is green again.
- Tell the team in the team chat that it is over and what the cause was.
- If you rolled back, remember that automatic updates can install the newer version again in the next update window. Turn them off or fix the release first.

## 7. Write-up

Write a short note afterwards, the same day. Keep it plain and blame nobody. Copy this template:

```
## Incident: <short title>, <date>

**What happened:** what users saw, and the start and end time (UTC).
**How it was found:** the UptimeRobot email, a user report, or something else.
**Cause:** what was actually wrong, if known.
**How it was fixed:** the exact commands or steps that worked.
**How long it took:** from the first alert until /api/health was ok again.
**What to change:** one or two things that would make the next one easier.
```
