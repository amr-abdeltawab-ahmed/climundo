from alembic import op

revision = "0001"
down_revision = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis")
    op.execute("""
        CREATE TABLE region (
            code        text PRIMARY KEY,
            parent_code text REFERENCES region,
            name_en     text NOT NULL,
            name_ar     text NOT NULL,
            geom        geometry(MultiPolygon, 4326) NOT NULL
        );
        CREATE TABLE parameter (
            code        text PRIMARY KEY,
            name_en     text NOT NULL,
            name_ar     text NOT NULL,
            unit        text NOT NULL,
            annual_rule text NOT NULL CHECK (annual_rule IN ('mean', 'sum'))
        );
        -- A missing value has no row.
        CREATE TABLE observation (
            region_code    text NOT NULL REFERENCES region,
            parameter_code text NOT NULL REFERENCES parameter,
            scenario       text NOT NULL CHECK (scenario IN ('observed', 'historical', 'ssp245', 'ssp370')),
            model          text NOT NULL,
            year           smallint NOT NULL,
            month          smallint NOT NULL CHECK (month BETWEEN 1 AND 12),
            value          double precision NOT NULL CHECK (value > '-Infinity' AND value < 'Infinity'),
            PRIMARY KEY (region_code, parameter_code, scenario, model, year, month)
        );
        CREATE INDEX observation_map ON observation (parameter_code, scenario, year);
        CREATE TABLE import_run (
            id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            file        text NOT NULL,
            sha256      text NOT NULL UNIQUE,
            status      text NOT NULL CHECK (status IN ('done', 'failed')),
            rows        integer NOT NULL DEFAULT 0,
            error       text,
            started_at  timestamptz NOT NULL,
            finished_at timestamptz NOT NULL DEFAULT clock_timestamp()
        );
        INSERT INTO parameter VALUES
            ('tas', 'Mean temperature', 'متوسط درجة الحرارة', '°C', 'mean'),
            ('tasmax', 'Maximum temperature', 'درجة الحرارة العظمى', '°C', 'mean'),
            ('tasmin', 'Minimum temperature', 'درجة الحرارة الصغرى', '°C', 'mean'),
            ('pr', 'Precipitation', 'الهطول', 'mm', 'sum');
    """)
