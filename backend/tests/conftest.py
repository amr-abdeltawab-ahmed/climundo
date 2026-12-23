"""Everything here is invented test data on a separate database. None of it is real climate data."""

import json
import os

import netCDF4
import numpy as np
import psycopg
import pytest
from sqlalchemy import make_url, text

url = make_url(os.environ["DATABASE_URL"])
if not url.database.endswith("_test"):
    server = url.set(drivername="postgresql").render_as_string(hide_password=False)
    with psycopg.connect(server, autocommit=True) as conn:
        conn.execute("DROP DATABASE IF EXISTS climundo_test WITH (FORCE)")
        conn.execute("CREATE DATABASE climundo_test")
    os.environ["DATABASE_URL"] = url.set(database="climundo_test").render_as_string(hide_password=False)

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import importer  # noqa: E402
from app.core import engine  # noqa: E402
from app.main import app  # noqa: E402
from app.repository import climate  # noqa: E402

command.upgrade(Config("alembic.ini"), "head")


def box(west, south, east, north):
    ring = [[west, south], [east, south], [east, north], [west, north], [west, south]]
    return {"type": "Polygon", "coordinates": [ring]}


@pytest.fixture(autouse=True)
def clean():
    with engine.begin() as conn:
        conn.execute(text("TRUNCATE observation, import_run, region"))


@pytest.fixture
def regions(tmp_path):
    """Load invented rectangular governorates: regions(A=(west, south, east, north), ...)."""

    def load(**boxes):
        folder = tmp_path / "boundaries"
        folder.mkdir(exist_ok=True)
        names = "code,name_en,name_ar\nEG,Egypt,مصر\n"
        names += "".join(f"{code},Name {code},اسم {code}\n" for code in boxes)
        (folder / "names_ar.csv").write_text(names, encoding="utf-8")
        features = [{"properties": {"code": c}, "geometry": box(*b)} for c, b in boxes.items()]
        (folder / "regions.geojson").write_text(json.dumps({"features": features}))
        with engine.begin() as conn:
            importer.load_boundaries(conn, folder)

    return load


@pytest.fixture
def two_regions(regions):
    """A has nine times the area of B."""
    regions(A=(30.0, 26.0, 30.9, 27.0), B=(30.9, 26.0, 31.0, 27.0))


@pytest.fixture
def store():
    """store(region, parameter, scenario, model, year, month, value) rows."""

    def insert(rows):
        with engine.begin() as conn:
            climate.insert(conn, rows)

    return insert


def months(region, parameter, scenario, model, year, value):
    """Twelve months of one year; value is a number or a function of the month."""
    get = value if callable(value) else lambda _: value
    return [(region, parameter, scenario, model, year, m, get(m)) for m in range(1, 13)]


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def netcdf(tmp_path):
    """Write a small invented NetCDF file and return its path."""

    def write(
        name="f.nc",
        variable="tas",
        units="K",
        calendar="standard",
        times=(15, 45),
        lat=(26.5, 27.5),
        lon=(30.5, 31.5),
        data=None,
        attrs=None,
        lat_bnds=None,
    ):
        path = tmp_path / name
        with netCDF4.Dataset(path, "w") as ds:
            for dim, values in (("time", times), ("lat", lat), ("lon", lon)):
                ds.createDimension(dim, len(values))
                ds.createVariable(dim, "f8", (dim,))[:] = values
            ds["time"].units = "days since 2050-01-01"
            ds["time"].calendar = calendar
            if lat_bnds:
                ds.createDimension("bnds", 2)
                ds.createVariable("lat_bnds", "f8", ("lat", "bnds"))[:] = lat_bnds
            var = ds.createVariable(variable, "f4", ("time", "lat", "lon"), fill_value=1e20)
            var.units = units
            shape = (len(times), len(lat), len(lon))
            var[:] = np.ma.masked_invalid(np.broadcast_to(300.0 if data is None else data, shape))
            default = {"source_id": "TEST-MODEL", "experiment_id": "ssp245"}
            ds.setncatts(default if attrs is None else attrs)
        return path

    return write
