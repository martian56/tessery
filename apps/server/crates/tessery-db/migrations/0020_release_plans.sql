CREATE TABLE release_plans (
    release_id uuid PRIMARY KEY REFERENCES releases (id) ON DELETE CASCADE,
    plans bytea NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
