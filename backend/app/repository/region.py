from sqlalchemy import Connection, text

# Cell and drawn edges are straight in longitude and latitude; extra vertices keep them so on the spheroid.
AREA = "ST_Area(ST_Segmentize({}, 0.1)::geography)"


def count(conn: Connection) -> int:
    return conn.scalar(text("SELECT count(*) FROM region"))


def add(conn: Connection, code: str, name_en: str, name_ar: str, geometry: str) -> None:
    conn.execute(
        text("""INSERT INTO region VALUES (:code, 'EG', :en, :ar,
                ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(:geometry), 4326)))"""),
        {"code": code, "en": name_en, "ar": name_ar, "geometry": geometry},
    )


def add_country(conn: Connection, name_en: str, name_ar: str) -> None:
    """The country is added first as an empty shape so that governorates can refer to it."""
    conn.execute(
        text("INSERT INTO region VALUES ('EG', NULL, :en, :ar, ST_GeomFromText('MULTIPOLYGON EMPTY', 4326))"),
        {"en": name_en, "ar": name_ar},
    )


def set_country_shape(conn: Connection) -> None:
    conn.execute(
        text("""UPDATE region SET geom =
                (SELECT ST_Multi(ST_Union(geom)) FROM region WHERE parent_code = 'EG') WHERE code = 'EG'""")
    )


def names(conn: Connection) -> dict[str, dict]:
    rows = conn.execute(text("SELECT code, name_en, name_ar FROM region ORDER BY code"))
    return {r.code: {"name_en": r.name_en, "name_ar": r.name_ar} for r in rows}


def features(conn: Connection) -> list[dict]:
    rows = conn.execute(
        text("""SELECT code, name_en, name_ar, ST_AsGeoJSON(geom, 4)::json AS geometry
                FROM region WHERE parent_code = 'EG' ORDER BY code""")
    )
    return [
        {
            "type": "Feature",
            "properties": {"code": r.code, "name_en": r.name_en, "name_ar": r.name_ar},
            "geometry": r.geometry,
        }
        for r in rows
    ]


def bounds(conn: Connection) -> tuple[float, float, float, float]:
    return tuple(
        conn.execute(
            text("""SELECT ST_XMin(geom), ST_YMin(geom), ST_XMax(geom), ST_YMax(geom)
                    FROM region WHERE code = 'EG'""")
        ).one()
    )


def areas(conn: Connection) -> dict[str, float]:
    rows = conn.execute(text("SELECT code, ST_Area(geom::geography) FROM region ORDER BY code"))
    return dict(rows.all())


def cell_overlaps(conn: Connection, cells: list[tuple[float, float, float, float]]) -> list[tuple]:
    """(region code, cell index, square metres) for every region and (west, south, east, north) cell."""
    west, south, east, north = (list(c) for c in zip(*cells, strict=True))
    return conn.execute(
        text(f"""
            WITH cell AS (
                SELECT n - 1 AS i, ST_MakeEnvelope(w, s, e, t, 4326) AS geom
                FROM unnest(CAST(:w AS float8[]), CAST(:s AS float8[]),
                            CAST(:e AS float8[]), CAST(:t AS float8[])) WITH ORDINALITY AS u(w, s, e, t, n)
            )
            SELECT r.code, cell.i, {AREA.format("ST_Intersection(r.geom, cell.geom)")}
            FROM region r JOIN cell ON ST_Intersects(r.geom, cell.geom)"""),
        {"w": west, "s": south, "e": east, "t": north},
    ).all()


def is_valid(conn: Connection, geometry: str) -> bool:
    return conn.scalar(text("SELECT ST_IsValid(ST_GeomFromGeoJSON(:g))"), {"g": geometry})


def shape_overlaps(conn: Connection, geometry: str) -> dict[str, float]:
    """Weight of each governorate inside a drawn polygon (square metres), or 1 for the one under a point."""
    rows = conn.execute(
        text(f"""
            WITH shape AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON(:g), 4326) AS geom)
            SELECT r.code, CASE WHEN ST_Dimension(shape.geom) = 0 THEN 1
                           ELSE {AREA.format("ST_Intersection(r.geom, shape.geom)")} END
            FROM region r, shape
            WHERE r.parent_code = 'EG' AND ST_Intersects(r.geom, shape.geom)
            ORDER BY r.code"""),
        {"g": geometry},
    )
    weights = {code: weight for code, weight in rows if weight > 0}
    if weights and '"Point"' in geometry:  # a point on a shared border belongs to one side only
        return dict([next(iter(weights.items()))])
    return weights
