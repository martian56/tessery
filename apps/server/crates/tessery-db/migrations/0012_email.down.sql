DROP TABLE password_tokens;

ALTER TABLE instance_settings
    DROP COLUMN smtp,
    DROP COLUMN smtp_password;
