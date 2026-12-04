DROP TABLE system_updates;

ALTER TABLE instance_settings
    DROP COLUMN auto_update,
    DROP COLUMN auto_update_from,
    DROP COLUMN auto_update_to;
