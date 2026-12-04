DROP TABLE environment_secrets;
DROP TABLE release_logs;

ALTER TABLE releases
    DROP COLUMN started_at,
    DROP COLUMN finished_at,
    DROP COLUMN endpoints;

-- Postgres can't drop enum values, so the type is rebuilt without 'queued' and 'deploying'. Releases in those states
-- were still running and count as cancelled.
DROP INDEX releases_one_pending_per_env;
ALTER TYPE release_status RENAME TO release_status_old;
CREATE TYPE release_status AS ENUM ('pending', 'released', 'rejected', 'cancelled', 'failed');
ALTER TABLE releases ALTER COLUMN status TYPE release_status USING (
    CASE WHEN status::text IN ('queued', 'deploying') THEN 'cancelled' ELSE status::text END
)::release_status;
DROP TYPE release_status_old;
CREATE UNIQUE INDEX releases_one_pending_per_env ON releases (project_id, env_key) WHERE status = 'pending';
