ALTER TABLE servers
    DROP COLUMN integration_id,
    DROP COLUMN provider,
    DROP COLUMN region,
    DROP COLUMN size,
    DROP COLUMN resource_id,
    DROP COLUMN status,
    DROP COLUMN status_detail;
