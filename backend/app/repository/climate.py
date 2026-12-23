from collections.abc import Iterable

from sqlalchemy import Connection, text


def parameters(conn: Connection) -> dict[str, dict]:
    rows = conn.execute(text("SELECT * FROM parameter ORDER BY code"))
    return {r.code: dict(r._mapping) for r in rows}


def monthly(
    conn: Connection,
    parameter: str,
    regions: list[str],
    scenario: str,
    months: list[int],
    year_from: int,
    year_to: int,
):
    return conn.execute(
        text("""SELECT region_code, model, year, month, value FROM observation
                WHERE parameter_code = :parameter AND scenario = :scenario
                  AND year BETWEEN :year_from AND :year_to
                  AND region_code = ANY(:regions) AND month = ANY(:months)"""),
        {
            "parameter": parameter,
            "scenario": scenario,
            "year_from": year_from,
            "year_to": year_to,
            "regions": regions,
            "months": months,
        },
    ).all()


def years(conn: Connection, parameter: str, scenario: str) -> tuple[int, int] | None:
    row = conn.execute(
        text("""SELECT min(year), max(year) FROM observation
                WHERE parameter_code = :p AND scenario = :s"""),
        {"p": parameter, "s": scenario},
    ).one()
    return None if row[0] is None else (row[0], row[1])


def coverage(conn: Connection) -> list[dict]:
    rows = conn.execute(
        text("""SELECT parameter_code AS parameter, scenario, model,
                       min(year) AS "from", max(year) AS "to"
                FROM observation GROUP BY 1, 2, 3 ORDER BY 1, 2, 3""")
    )
    return [dict(r._mapping) for r in rows]


def insert(conn: Connection, rows: Iterable[tuple]) -> int:
    count = 0
    with conn.connection.cursor() as cursor, cursor.copy("COPY observation FROM STDIN") as copy:
        for row in rows:
            copy.write_row(row)
            count += 1
    return count


def delete(conn: Connection, parameter: str, scenario: str, model: str, year_from: int, year_to: int):
    conn.execute(
        text("""DELETE FROM observation WHERE parameter_code = :p AND scenario = :s AND model = :m
                AND year BETWEEN :year_from AND :year_to"""),
        {"p": parameter, "s": scenario, "m": model, "year_from": year_from, "year_to": year_to},
    )
