"""Period arithmetic, anomalies and model ranges."""

from calendar import monthrange
from collections import defaultdict
from math import inf

from sqlalchemy import Connection

from app.core import AppError, message
from app.repository import climate as repository
from app.repository import imports, region

SCENARIOS = ["observed", "ssp245", "ssp370"]
MONTHS = {"annual": range(1, 13), "djf": (12, 1, 2), "mam": (3, 4, 5), "jja": (6, 7, 8), "son": (9, 10, 11)}
# Below this many millimetres a percentage change says nothing.
MIN_PERCENT_BASE = 5.0
DEFAULT_YEARS = {"observed": (1995, 2014), "ssp245": (2041, 2060), "ssp370": (2041, 2060)}
SOURCES = [
    {
        "name": "CRU TS 4.10, Climatic Research Unit, University of East Anglia",
        "licence": "ODbL 1.0 (database), DbCL 1.0 (contents)",
        "url": "https://crudata.uea.ac.uk/cru/data/hrg/",
    },
    {
        "name": "CMIP6: MPI-ESM1-2-LR (MPI-M), MRI-ESM2-0 (MRI)",
        "licence": "CC BY 4.0",
        "url": "https://wcrp-cmip.org/cmip6/",
    },
    {
        "name": "Egypt administrative boundaries (CAPMAS; SALB), via HDX, simplified",
        "licence": "CC BY-IGO 3.0",
        "url": "https://data.humdata.org/dataset/cod-ab-egy",
    },
]


def months_of(period: str) -> list[tuple[int, int]]:
    """(year offset, month) pairs. Winter starts in December of the year before."""
    months = MONTHS.get(period) or (int(period),)
    return [(-1 if period == "djf" and m == 12 else 0, m) for m in months]


def period_values(rows, period: str, rule: str, year_from: int, year_to: int) -> dict:
    """Monthly rows to {(region, model): {year: value}}. A year with a month missing is left out."""
    monthly = {(r, m, y, month): value for r, m, y, month, value in rows}
    result: dict = defaultdict(dict)
    wanted = months_of(period)
    for key in {(r, m) for r, m, _, _ in monthly}:
        for year in range(year_from, year_to + 1):
            parts = [
                (monthly.get((*key, year + offset, month)), year + offset, month) for offset, month in wanted
            ]
            if any(value is None for value, _, _ in parts):
                continue
            if rule == "sum":
                result[key][year] = sum(value for value, _, _ in parts)
            else:
                days = [monthrange(y, month)[1] for _, y, month in parts]
                weighted = sum(value * d for (value, _, _), d in zip(parts, days, strict=True))
                result[key][year] = weighted / sum(days)
    return result


def mean(values) -> float:
    values = list(values)
    return sum(values) / len(values)


def load(conn, parameter: dict, regions, scenario, period, year_from, year_to) -> dict:
    months = sorted({month for _, month in months_of(period)})
    rows = repository.monthly(conn, parameter["code"], regions, scenario, months, year_from - 1, year_to)
    return period_values(rows, period, parameter["annual_rule"], year_from, year_to)


def adjusted(conn, parameter: dict, regions: list[str], query, scenario: str, year_from: int, year_to: int):
    """{region: {model: {year: value}}} as shown to users, and {(region, model): own baseline}.

    Projections are each model's change from its own historical run; absolute values add that change
    to the observed baseline. Rainfall can come out below zero here; it is raised to zero only in the
    figure finally shown (see floor_of), because doing it year by year would inflate averages.
    """

    def fetch(name, first, last):
        return load(conn, parameter, regions, name, query.period, first, last)

    raw = fetch(scenario, year_from, year_to)
    result: dict = defaultdict(dict)
    bases: dict = {}
    projected = scenario != "observed"
    reference, observed = {}, {}
    if projected or query.change:
        name = "historical" if projected else "observed"
        history = fetch(name, query.baseline_from, query.baseline_to)
        reference = {key: mean(years.values()) for key, years in history.items() if years}
    if projected and not query.change:
        # With two observation versions loaded, the later one wins.
        for (code, _), years in sorted(fetch("observed", query.baseline_from, query.baseline_to).items()):
            if years:
                observed[code] = mean(years.values())
    for (code, model), years in raw.items():
        if not years:
            continue
        if not projected and not query.change:
            result[code][model] = years
            continue
        base = reference.get((code, model))
        if base is None or (projected and not query.change and code not in observed):
            continue
        bases[code, model] = base
        shift = -base if query.change else observed[code] - base
        values = {year: value + shift for year, value in years.items()}
        result[code][model] = values
    return result, bases


def floor_of(parameter: dict, change: bool) -> float:
    """The lowest figure that can be shown: a total cannot be negative, a change of it can."""
    return 0.0 if parameter["annual_rule"] == "sum" and not change else -inf


def spread(by_model: dict[str, float], floor: float) -> dict:
    """The mean across models with the range between them."""
    if not by_model:
        return {"value": None, "min": None, "max": None, "models": 0}
    values = [max(value, floor) for value in by_model.values()]
    return {
        "value": round(mean(values), 3),
        "min": round(min(values), 3),
        "max": round(max(values), 3),
        "models": len(values),
    }


def over_range(models: dict[str, dict], floor: float) -> dict:
    result = spread({model: mean(years.values()) for model, years in models.items()}, floor)
    result["years"] = min((len(years) for years in models.values()), default=0)
    return result


def percent(models: dict[str, dict], bases: dict, code: str) -> float | None:
    if not models or any(bases[code, model] < MIN_PERCENT_BASE for model in models):
        return None
    # Mean change over mean base, not a mean of percentages: that could contradict the sign of the change.
    change = mean(mean(years.values()) for years in models.values())
    return round(change / mean(bases[code, model] for model in models) * 100, 1)


def yearly(models: dict[str, dict], floor: float) -> list[dict]:
    result = []
    for year in sorted({year for values in models.values() for year in values}):
        of_year = {model: values[year] for model, values in models.items() if year in values}
        result.append({"year": year, **spread(of_year, floor)})
    return result


def parameter_of(conn: Connection, code: str) -> dict:
    parameter = repository.parameters(conn).get(code)
    if parameter is None:
        raise AppError("unknown_parameter", 404)
    return parameter


def check_regions(names: dict, codes: list[str]) -> list[str]:
    if any(code not in names for code in codes):
        raise AppError("unknown_region", 404)
    return list(dict.fromkeys(codes))


def check_baseline(conn, code: str, query, scenarios: list[str]) -> None:
    scenarios = [s for s in scenarios if repository.years(conn, code, s)]  # no data: nothing to compare
    projected = any(s != "observed" for s in scenarios)
    if not scenarios or not (query.change or projected):
        return
    needed = (["historical"] if projected else []) + (
        ["observed"] if not projected or not query.change else []
    )
    for name in needed:
        covered = repository.years(conn, code, name)
        if covered and not (covered[0] <= query.baseline_from and query.baseline_to <= covered[1]):
            raise AppError("baseline_out_of_coverage")


def year_range(conn, code: str, query, scenario: str) -> tuple[int, int, dict | None]:
    """The years asked for (or the default ones), checked against what is stored."""
    covered = repository.years(conn, code, scenario)
    year_from = query.year_from or DEFAULT_YEARS[scenario][0]
    year_to = query.year_to or DEFAULT_YEARS[scenario][1]
    if covered is None:
        return year_from, year_to, None
    if year_from > year_to or year_from < covered[0] or year_to > covered[1]:
        raise AppError("years_out_of_coverage")
    return year_from, year_to, {"from": covered[0], "to": covered[1]}


def echo(parameter: dict, query) -> dict:
    baseline = {"from": query.baseline_from, "to": query.baseline_to}
    return {
        "parameter": parameter["code"],
        "unit": parameter["unit"],
        "period": query.period,
        "change": query.change,
        "baseline": baseline,
    }


def map_values(conn: Connection, query) -> dict:
    parameter = parameter_of(conn, query.parameter)
    check_baseline(conn, query.parameter, query, [query.scenario])
    year_from, year_to, coverage = year_range(conn, query.parameter, query, query.scenario)
    codes = [code for code in region.names(conn) if code != "EG"]
    data, bases = adjusted(conn, parameter, codes, query, query.scenario, year_from, year_to)
    values, floor = [], floor_of(parameter, query.change)
    for code in codes if data else []:
        entry = {"region": code, **over_range(data.get(code, {}), floor)}
        if query.change and parameter["annual_rule"] == "sum":
            entry["percent"] = percent(data.get(code, {}), bases, code)
        values.append(entry)
    return {
        **echo(parameter, query),
        "scenario": query.scenario,
        "from": year_from,
        "to": year_to,
        "coverage": coverage,
        "values": values,
    }


def series(conn: Connection, query, codes: list[str] | None = None) -> dict:
    parameter = parameter_of(conn, query.parameter)
    codes = check_regions(region.names(conn), codes or query.region)
    scenarios = list(dict.fromkeys(query.scenario))
    check_baseline(conn, query.parameter, query, scenarios)
    result, coverage = [], {}
    floor = floor_of(parameter, query.change)
    for scenario in scenarios:
        covered = repository.years(conn, query.parameter, scenario)
        if covered is None:
            continue
        coverage[scenario] = {"from": covered[0], "to": covered[1]}
        year_from = max(query.year_from or covered[0], covered[0])
        year_to = min(query.year_to or covered[1], covered[1])
        data, _ = adjusted(conn, parameter, codes, query, scenario, year_from, year_to)
        for code in codes:
            if code in data:
                result.append({"region": code, "scenario": scenario, "points": yearly(data[code], floor)})
    return {**echo(parameter, query), "coverage": coverage, "series": result}


def baselines(conn: Connection, query) -> list[dict]:
    """The observed baseline of each region, drawn as a reference line."""
    parameter = parameter_of(conn, query.parameter)
    codes = list(dict.fromkeys(query.region))
    first, last = query.baseline_from, query.baseline_to
    covered = repository.years(conn, parameter["code"], "observed")
    if not covered or first < covered[0] or last > covered[1]:
        return []  # a reference line over only part of the asked years would mislead
    observed = load(conn, parameter, codes, "observed", query.period, first, last)
    found = {code: mean(years.values()) for (code, _), years in sorted(observed.items()) if years}
    return [{"region": code, "value": round(found[code], 3)} for code in codes if code in found]


def extremes(by_key: dict, pick) -> tuple[list, float] | None:
    """The keys holding the highest (or lowest) value, all of them on a tie."""
    if not by_key:
        return None
    best = pick(by_key.values())
    return [key for key, value in by_key.items() if value == best], best


def facts(conn: Connection, query, language: str) -> dict:
    parameter = parameter_of(conn, query.parameter)
    names = region.names(conn)
    codes = check_regions(names, query.region)
    check_baseline(conn, query.parameter, query, [query.scenario])
    year_from, year_to, coverage = year_range(conn, query.parameter, query, query.scenario)
    data, _ = adjusted(conn, parameter, codes, query, query.scenario, year_from, year_to)
    summary, floor = [], floor_of(parameter, query.change)
    for code in codes:
        points = yearly(data.get(code, {}), floor)
        if not points:
            continue
        low = min(points, key=lambda p: p["value"])
        high = max(points, key=lambda p: p["value"])
        summary.append(
            {
                "region": code,
                **over_range(data[code], floor),
                "lowest": {"year": low["year"], "value": low["value"]},
                "highest": {"year": high["year"], "value": high["value"]},
            }
        )
    return {
        **echo(parameter, query),
        "scenario": query.scenario,
        "from": year_from,
        "to": year_to,
        "coverage": coverage,
        "summary": summary,
        "questions": questions(conn, query, names, year_from, year_to, language),
    }


def questions(conn, query, names: dict, year_from: int, year_to: int, language: str) -> list[dict]:
    """Five fixed questions over one scenario and year range, so observations and projections never mix."""
    governorates = [code for code in names if code != "EG"]
    parameters = repository.parameters(conn)
    baseline_query = query.model_copy(update={"change": False})
    cache: dict = {}
    floors = {code: floor_of(parameter, False) for code, parameter in parameters.items()}

    def values(code: str, regions: list[str], period: str) -> dict:
        key = (code, tuple(regions), period)
        if key not in cache:
            asked = baseline_query.model_copy(update={"parameter": code, "period": period})
            cache[key] = adjusted(conn, parameters[code], regions, asked, query.scenario, year_from, year_to)[
                0
            ]
        return cache[key]

    def by_month(code: str) -> dict:
        found = {
            m: over_range(values(code, ["EG"], str(m)).get("EG", {}), floors[code])["value"]
            for m in range(1, 13)
        }
        return {m: v for m, v in found.items() if v is not None}

    def by_region(code: str) -> dict:
        data = values(code, governorates, "annual")
        return {c: over_range(data[c], floors[code])["value"] for c in governorates if c in data}

    def by_year(code: str) -> dict:
        return {
            p["year"]: p["value"] for p in yearly(values(code, ["EG"], "annual").get("EG", {}), floors[code])
        }

    asked = [
        ("hottest_month", "tas", "month", lambda: by_month("tas"), max),
        ("coldest_region", "tas", "region", lambda: by_region("tas"), min),
        ("hottest_year", "tas", "year", lambda: by_year("tas"), max),
        ("wettest_region", "pr", "region", lambda: by_region("pr"), max),
        ("wettest_month", "pr", "month", lambda: by_month("pr"), max),
    ]
    result = []
    for identifier, code, kind, compute, pick in asked:
        found = extremes(compute(), pick)
        result.append(
            {
                "id": identifier,
                "question": message(f"q_{identifier}", language),
                "scenario": query.scenario,
                "from": year_from,
                "to": year_to,
                "unit": parameters[code]["unit"],
                "kind": kind,
                "answer": found[0] if found else [],
                "value": round(found[1], 3) if found else None,
            }
        )
    return result


def meta(conn: Connection) -> dict:
    coverage = repository.coverage(conn)
    return {
        "parameters": list(repository.parameters(conn).values()),
        "scenarios": SCENARIOS,
        "models": sorted({c["model"] for c in coverage}),
        "coverage": coverage,
        "sources": SOURCES,
        "imports": imports.all_runs(conn),
    }
