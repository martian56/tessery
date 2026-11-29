# Reading Tessery's logs

How to find out what the Tessery server and worker are doing, and how to find one failing request.

The `server` and `worker` services write their logs as JSON, one object per line. The other services (`caddy`, `postgres`, `redis`, `seaweedfs`, `rabbitmq`) write plain text.

## Where the logs are and how long they last

Docker keeps the logs of every container. Run the commands below on the server, in the folder where Tessery is installed (`/opt/tessery` by default):

```sh
cd /opt/tessery
```

Each service keeps at most 3 files of 10 MB, then the oldest lines are deleted, so a busy server only remembers the last few hours or days. When a container is recreated, for example by an update, its old logs are gone. To keep more, raise `max-size` or `max-file` in the `x-logging` block of `compose.yml` and run `docker compose up -d`.

## Follow one service's logs

```sh
docker compose logs -f --tail 100 server
```

`-f` keeps following new lines and `--tail 100` starts with the last 100. Press Ctrl+C to stop. Replace `server` with `worker`, `caddy` or any other service name.

## What a log line looks like

A request to the server:

```json
{"timestamp":"2026-11-29T13:04:20.209573Z","level":"DEBUG","fields":{"message":"finished processing request","latency":"82 ms","status":503},"target":"tower_http::trace::on_response","span":{"method":"GET","uri":"/api/health","version":"HTTP/1.1","name":"request"}}
```

| Field | Meaning |
|---|---|
| `timestamp` | When it happened, in UTC (the `Z` at the end) |
| `level` | `ERROR`, `WARN`, `INFO` or `DEBUG` |
| `fields.message` | What happened |
| `fields.status` | The HTTP status code, on `finished processing request` lines |
| `fields.latency` | How long the request took |
| `span.method`, `span.uri` | The request method and path (the path includes the query string) |

Every request writes a `started processing request` line, a `finished processing request` line with the status, and an `end of stream` line. A request that fails with a 5xx status also writes an `ERROR` line named `response failed`. The `finished processing request` line is the one to look at.

The request id that the server sends back in the `x-request-id` header is not written to the logs, so find a request by time, path and status.

Worker lines look like this: `fields.message` is `running job` or `job failed`, `fields.job` says which job and `fields.job_id` identifies it.

## Find the requests around a given time

```sh
docker compose logs --no-log-prefix --since 2026-11-29T13:00:00Z --until 2026-11-29T13:10:00Z server
```

Log times are UTC, so end the time with `Z`. You can also use `--since 30m` for the last 30 minutes. `--no-log-prefix` removes the `server-1  |` that Docker puts in front of each line, which jq cannot read.

## Filter with jq

[jq](https://jqlang.org) reads and filters JSON. Install it with `sudo apt install jq`. In the commands below, `-R` reads each line as text and `fromjson?` turns it into JSON, skipping any line that is not JSON.

Failed requests (status 500 or higher):

```sh
docker compose logs --no-log-prefix server | jq -R -c 'fromjson? | select(.fields.status >= 500) | {time: .timestamp, method: .span.method, uri: .span.uri, status: .fields.status, latency: .fields.latency}'
```

Every request that failed, including 404 and other client errors (status 400 or higher): change `500` to `400`.

All errors and warnings, from any message:

```sh
docker compose logs --no-log-prefix server | jq -R -c 'fromjson? | select(.level == "ERROR" or .level == "WARN") | {time: .timestamp, message: .fields.message, uri: .span.uri}'
```

Requests to one path:

```sh
docker compose logs --no-log-prefix server | jq -R -c 'fromjson? | select(.fields.message == "finished processing request" and ((.span.uri // "") | contains("/api/projects"))) | {time: .timestamp, uri: .span.uri, status: .fields.status}'
```

A short list of all requests, one per line:

```sh
docker compose logs --no-log-prefix server | jq -R -r 'fromjson? | select(.fields.message == "finished processing request") | "\(.timestamp) \(.span.method) \(.span.uri) \(.fields.status) \(.fields.latency)"'
```

Failing jobs in the worker:

```sh
docker compose logs --no-log-prefix worker | jq -R -c 'fromjson? | select(.level == "ERROR") | {time: .timestamp, message: .fields.message, job_id: .fields.job_id, error: .fields.error}'
```

Add `--since` and `--until` to any of these to look at a time window.

## Example: someone reports an error at about 14:30

1. Convert the time to UTC. The logs only use UTC.
2. List the failed requests in a window around that time: run the failed-requests command with `--since` and `--until` set to 14:20 and 14:40 UTC.
3. Look at the `uri` and `status` of each result. A `404` means the page or path does not exist, a `5xx` means the server failed.
4. For a 5xx, run the errors and warnings command for the same window, on `server` and on `worker`. The `ERROR` lines close to that time tell you what went wrong.
5. If the problem is inside an app that Tessery deployed, not in Tessery itself, use the traces instead (next section).

## Logs or traces?

Use the logs on this page when something is wrong with Tessery itself: the web app does not load, logging in fails, or a deploy job or a backup fails in the worker.

Use the traces in the Tessery web app (Observe, then Traces) when a request to an app that Tessery deployed is slow or failing. A trace shows that one request as a waterfall across the web app, the services it called and their database queries, so you can see which service or query caused the problem. The logs on this page do not show that.
