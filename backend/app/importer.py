"""Load boundaries, NetCDF files and the demo data: python -m app.importer {boundaries|netcdf|demo}."""

import argparse
import csv
import gzip
import hashlib
import json
import shutil
import sys
import tempfile
from datetime import UTC, datetime
from pathlib import Path

import cftime
import netCDF4
import numpy as np
from sqlalchemy import Connection

from app.core import engine
from app.repository import climate, imports, region

DATA = Path("/data")
# Source variable name -> parameter. CRU TS uses its own names.
VARIABLES = {"tas": "tas", "tasmax": "tasmax", "tasmin": "tasmin", "pr": "pr"}
VARIABLES |= {"tmp": "tas", "tmx": "tasmax", "tmn": "tasmin", "pre": "pr"}
EXPERIMENTS = {"historical", "ssp245", "ssp370"}
CELSIUS_OFFSET = {"K": -273.15, "degC": 0.0, "degrees Celsius": 0.0}
# A region gets no value for a month if valid cells cover less of it than this.
MIN_COVERAGE = 0.5
BLOCK = 120  # months read at a time


def load_boundaries(conn: Connection, directory: Path = DATA) -> None:
    """Does nothing when regions are already loaded."""
    imports.lock(conn, "boundaries")
    if region.count(conn):
        return
    with open(directory / "names_ar.csv", encoding="utf-8") as f:
        names = {row["code"]: row for row in csv.DictReader(f)}
    features = json.loads((directory / "regions.geojson").read_text(encoding="utf-8"))["features"]
    region.add_country(conn, names["EG"]["name_en"], names["EG"]["name_ar"])
    for feature in features:
        code = feature["properties"]["code"]
        geometry = json.dumps(feature["geometry"])
        region.add(conn, code, names[code]["name_en"], names[code]["name_ar"], geometry)
    region.set_country_shape(conn)


def edges(ds: netCDF4.Dataset, name: str) -> np.ndarray:
    """(n, 2) cell limits, from the file's bounds or else halfway between centres."""
    centres = np.asarray(ds[name][:], dtype=float)
    bounds = getattr(ds[name], "bounds", f"{name}_bnds")
    if bounds in ds.variables:
        return np.sort(np.asarray(ds[bounds][:], dtype=float), axis=1)
    middle = (centres[:-1] + centres[1:]) / 2
    limits = np.concatenate([[2 * centres[0] - middle[0]], middle, [2 * centres[-1] - middle[-1]]])
    return np.sort(np.stack([limits[:-1], limits[1:]], axis=1), axis=1)


def source_of(ds: netCDF4.Dataset) -> tuple[str, str]:
    """(scenario, model) from the file's own attributes."""
    attrs = {name: getattr(ds, name) for name in ds.ncattrs()}
    if "source_id" in attrs:
        experiment = attrs.get("experiment_id")
        if experiment not in EXPERIMENTS:
            raise ValueError(f"unsupported experiment {experiment!r}")
        return experiment, attrs["source_id"]
    title = attrs.get("title", "")
    if title.startswith("CRU TS"):
        return "observed", "CRU TS " + title.removeprefix("CRU TS").split()[0]
    raise ValueError("not a CMIP6 or CRU TS file")


def conversion(parameter: str, units: str, dates: list) -> tuple[np.ndarray, np.ndarray]:
    """Factor and offset per time step that give degrees Celsius, or millimetres in the month."""
    ones = np.ones(len(dates))
    if parameter == "pr" and units == "kg m-2 s-1":
        return ones * 86400 * [d.daysinmonth for d in dates], ones * 0
    if parameter == "pr" and units == "mm/month":
        return ones, ones * 0
    if parameter != "pr" and units in CELSIUS_OFFSET:
        return ones, ones * CELSIUS_OFFSET[units]
    raise ValueError(f"unknown units {units!r} for {parameter}")


def grid_weights(conn: Connection, ds: netCDF4.Dataset):
    """The grid window over Egypt and a (regions x cells) matrix of overlap areas."""
    west, south, east, north = region.bounds(conn)
    lat, lon = edges(ds, "lat"), edges(ds, "lon")
    rows = np.flatnonzero((lat[:, 1] > south) & (lat[:, 0] < north))
    cols = np.flatnonzero((lon[:, 1] > west) & (lon[:, 0] < east))
    if not len(rows) or not len(cols):
        raise ValueError("the grid does not cover Egypt")
    if np.any(np.diff(cols) != 1) or np.any(np.diff(rows) != 1):
        raise ValueError("unsupported grid order")
    cells = [(lon[c, 0], lat[r, 0], lon[c, 1], lat[r, 1]) for r in rows for c in cols]
    areas = region.areas(conn)
    codes = list(areas)
    weights = np.zeros((len(codes), len(cells)))
    for code, cell, area in region.cell_overlaps(conn, [tuple(map(float, c)) for c in cells]):
        weights[codes.index(code), cell] = area
    window = slice(rows[0], rows[-1] + 1), slice(cols[0], cols[-1] + 1)
    return window, codes, weights, np.array([areas[c] for c in codes])


def read_netcdf(conn: Connection, path: Path):
    """Monthly values per region: (parameter, scenario, model, dates, region codes, months x regions)."""
    with netCDF4.Dataset(path) as ds:
        found = [name for name in VARIABLES if name in ds.variables]
        if len(found) != 1:
            raise ValueError("expected exactly one of the variables " + ", ".join(VARIABLES))
        variable = ds[found[0]]
        if variable.dimensions != ("time", "lat", "lon"):
            raise ValueError(f"unexpected dimensions {variable.dimensions}")
        parameter = VARIABLES[found[0]]
        scenario, model = source_of(ds)
        time = ds["time"]
        dates = cftime.num2date(time[:], time.units, getattr(time, "calendar", "standard"))
        dates = list(np.ravel(dates))
        if len({(d.year, d.month) for d in dates}) != len(dates):
            raise ValueError("not a monthly series: a month appears twice")
        factor, offset = conversion(parameter, getattr(variable, "units", ""), dates)
        (rows, cols), codes, weights, areas = grid_weights(conn, ds)
        blocks = []
        for start in range(0, len(dates), BLOCK):
            data = np.ma.masked_invalid(variable[start : start + BLOCK, rows, cols])
            data = data.reshape(data.shape[0], -1)
            valid = (~np.ma.getmaskarray(data)).astype(float)
            total = data.filled(0).astype(float) @ weights.T
            covered = valid @ weights.T
            with np.errstate(invalid="ignore"):
                mean = np.where(covered >= MIN_COVERAGE * areas, total / covered, np.nan)
            blocks.append(mean)
    values = np.concatenate(blocks) * factor[:, None] + offset[:, None]
    return parameter, scenario, model, dates, codes, values


def sha256(path: Path) -> str:
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def netcdf_rows(conn: Connection, path: Path, replace: bool) -> int:
    with tempfile.TemporaryDirectory() as scratch:
        if path.suffix == ".gz":
            unpacked = Path(scratch) / path.stem
            with gzip.open(path) as source, open(unpacked, "wb") as target:
                shutil.copyfileobj(source, target)
        else:
            unpacked = path
        parameter, scenario, model, dates, codes, values = read_netcdf(conn, unpacked)
    if replace:
        years = [d.year for d in dates]
        climate.delete(conn, parameter, scenario, model, min(years), max(years))
    return climate.insert(
        conn,
        (
            (code, parameter, scenario, model, date.year, date.month, float(values[t, r]))
            for t, date in enumerate(dates)
            for r, code in enumerate(codes)
            if np.isfinite(values[t, r])
        ),
    )


def demo_rows(conn: Connection, path: Path, replace: bool) -> int:
    with gzip.open(path, "rt", encoding="utf-8", newline="") as f:
        reader = csv.reader(f)
        next(reader)
        return climate.insert(conn, reader)


def import_file(path: Path, load=netcdf_rows, replace: bool = False) -> int | None:
    """One file in one transaction. Returns the rows written, or None if it was already imported."""
    digest, started = sha256(path), datetime.now(UTC)
    try:
        with engine.begin() as conn:
            imports.lock(conn, digest)
            if imports.is_done(conn, digest):
                return None
            count = load(conn, path, replace)
            imports.record(conn, path.name, digest, started, rows=count)
            return count
    except Exception as error:
        with engine.begin() as conn:
            reason = str(getattr(error, "orig", error)).splitlines()[0][:300]
            imports.record(conn, path.name, digest, started, error=reason)
        raise


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.importer")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("boundaries", help="load the governorates")
    commands.add_parser("demo", help="load boundaries and the demo data")
    netcdf = commands.add_parser("netcdf", help="import CMIP6 or CRU TS monthly files")
    netcdf.add_argument("path", type=Path, help="a .nc or .nc.gz file, or a directory of them")
    netcdf.add_argument("--replace", action="store_true", help="overwrite months that are already stored")
    args = parser.parse_args(argv)

    with engine.begin() as conn:
        load_boundaries(conn)
    if args.command == "boundaries":
        return 0
    if args.command == "demo":
        files, load, replace = [DATA / "demo.csv.gz"], demo_rows, False
    else:
        load, replace = netcdf_rows, args.replace
        found = args.path.rglob("*") if args.path.is_dir() else [args.path]
        files = sorted(p for p in found if p.name.endswith((".nc", ".nc.gz")))
        if not files:
            print("no .nc or .nc.gz files found", file=sys.stderr)
            return 1
    failed = 0
    for path in files:
        try:
            count = import_file(path, load, replace)
            print(f"{path.name}: {'already imported' if count is None else f'{count} rows'}", flush=True)
        except Exception as error:
            failed += 1
            reason = str(getattr(error, "orig", error)).splitlines()[0]
            print(f"{path.name}: FAILED: {reason}", file=sys.stderr, flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
