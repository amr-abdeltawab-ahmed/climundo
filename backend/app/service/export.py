"""CSV and GeoJSON built from the same values the screen shows."""

import csv
import io

from sqlalchemy import Connection

from app.repository import region
from app.service import climate

OBSERVED, PROJECTED, _ = (f"{s['name']} ({s['licence']})" for s in climate.SOURCES)
COLUMNS = ["region", "name_en", "name_ar", "parameter", "unit", "period", "scenario"]
COLUMNS += ["change", "year", "value", "min", "max", "models", "source"]


def safe(cell):
    """Keeps a spreadsheet from running text as a formula."""
    if isinstance(cell, str) and cell.startswith(("=", "+", "-", "@", "\t", "\r")):
        return "'" + cell
    return cell


def source_of(scenario: str) -> str:
    return OBSERVED if scenario == "observed" else f"{PROJECTED}; baseline {OBSERVED}"


def series_csv(conn: Connection, query) -> str:
    names = region.names(conn)
    result = climate.series(conn, query, query.region or list(names))
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(COLUMNS)
    for line in result["series"]:
        code, scenario = line["region"], line["scenario"]
        head = [code, names[code]["name_en"], names[code]["name_ar"], result["parameter"], result["unit"]]
        head += [result["period"], scenario, str(result["change"]).lower()]
        for p in line["points"]:
            row = head + [p["year"], p["value"], p["min"], p["max"], p["models"], source_of(scenario)]
            writer.writerow([safe(cell) for cell in row])
    return out.getvalue()


def map_geojson(conn: Connection, query) -> dict:
    result = climate.map_values(conn, query)
    values = {v["region"]: v for v in result.pop("values")}
    features = region.features(conn)
    for feature in features:
        feature["properties"] |= values.get(feature["properties"]["code"], {"value": None})
    return {
        "type": "FeatureCollection",
        **result,
        "source": source_of(query.scenario),
        "boundaries": climate.SOURCES[2],
        "features": features if values else [],
    }
