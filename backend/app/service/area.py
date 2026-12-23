"""A drawn area or point: governorate values weighted by how much of each lies inside."""

import json

from sqlalchemy import Connection

from app.core import AppError
from app.repository import region
from app.service import climate


def weighted(data: dict, weights: dict[str, float]) -> dict[str, dict]:
    """{region: {model: {year: value}}} to {model: {year: value}} over the regions that have the year."""
    totals: dict = {}
    for code, weight in weights.items():
        for model, years in data.get(code, {}).items():
            for year, value in years.items():
                total = totals.setdefault(model, {}).setdefault(year, [0.0, 0.0])
                total[0] += value * weight
                total[1] += weight
    return {model: {year: v / w for year, (v, w) in years.items()} for model, years in totals.items()}


def values(conn: Connection, request) -> dict:
    parameter = climate.parameter_of(conn, request.parameter)
    geometry = json.dumps(request.geometry.model_dump())
    if not region.is_valid(conn, geometry):
        raise AppError("invalid_shape")
    weights = region.shape_overlaps(conn, geometry)
    if not weights:
        raise AppError("outside_egypt")
    climate.check_baseline(conn, request.parameter, request, [request.scenario])
    year_from, year_to, coverage = climate.year_range(conn, request.parameter, request, request.scenario)
    data, _ = climate.adjusted(conn, parameter, list(weights), request, request.scenario, year_from, year_to)
    combined = weighted(data, weights)
    total = sum(weights.values())
    return {
        **climate.echo(parameter, request),
        "scenario": request.scenario,
        "from": year_from,
        "to": year_to,
        "coverage": coverage,
        "regions": [{"region": code, "share": round(w / total, 4)} for code, w in weights.items()],
        "result": climate.over_range(combined, climate.floor_of(parameter, request.change))
        if combined
        else None,
    }
