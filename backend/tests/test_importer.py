import gzip
import shutil
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pytest
from sqlalchemy import text

from app import importer
from app.core import engine


def stored():
    with engine.connect() as conn:
        rows = conn.execute(
            text("""SELECT region_code, parameter_code, scenario, model, year, month, value
                    FROM observation WHERE region_code <> 'EG' ORDER BY 1, 2, 3, 4, 5, 6""")
        )
        return [tuple(r) for r in rows]


def scalar(sql):
    with engine.connect() as conn:
        return conn.scalar(text(sql))


@pytest.fixture
def one_region(regions):
    regions(A=(30.0, 26.0, 31.0, 27.0))


def values():
    return [r[-1] for r in stored()]


def test_kelvin_and_celsius(one_region, netcdf):
    importer.import_file(netcdf("k.nc", data=300.0))
    assert values() == pytest.approx([26.85, 26.85], abs=1e-4)


@pytest.mark.parametrize(
    "calendar, days, month_days",
    [("noleap", 45, 28), ("360_day", 45, 30), ("standard", 45, 28), ("proleptic_gregorian", 45, 28)],
)
def test_rain_uses_the_length_of_the_month_in_the_files_calendar(
    one_region, netcdf, calendar, days, month_days
):
    path = netcdf(variable="pr", units="kg m-2 s-1", calendar=calendar, times=(days,), data=1 / 86400)
    importer.import_file(path)
    assert values() == pytest.approx([month_days], rel=1e-6)


def test_leap_february(one_region, netcdf):
    # 2052 is a leap year: day 775 after 2050-01-01 is 2052-02-15.
    path = netcdf(variable="pr", units="kg m-2 s-1", times=(775,), data=1 / 86400)
    importer.import_file(path)
    assert stored()[0][4:6] == (2052, 2) and values() == pytest.approx([29])


def test_noleap_dates_do_not_drift(one_region, netcdf):
    # Old bug 3: 16 January 2100 is day 50 * 365 + 15 without leap days; read as Gregorian it slips.
    importer.import_file(netcdf(calendar="noleap", times=(50 * 365 + 15,)))
    assert [r[4:6] for r in stored()] == [(2100, 1)]


def test_cru_file_gzipped(one_region, netcdf, tmp_path):
    path = netcdf(variable="pre", units="mm/month", data=12.5, attrs={"title": "CRU TS4.10 Precipitation"})
    packed = tmp_path / "cru.nc.gz"
    with open(path, "rb") as source, gzip.open(packed, "wb") as target:
        shutil.copyfileobj(source, target)
    importer.import_file(packed)
    assert stored()[0][:4] == ("A", "pr", "observed", "CRU TS 4.10")
    assert values() == [12.5, 12.5]


@pytest.mark.parametrize(
    "change",
    [
        {"units": "F"},
        {"variable": "pr", "units": "K"},
        {"calendar": "lunar"},
        {"times": (1, 2)},  # two time steps in one month
        {"attrs": {"source_id": "M", "experiment_id": "ssp999"}},
        {"attrs": {}},
        {"lat": (60.5, 61.5)},  # nowhere near Egypt
    ],
)
def test_unusable_files_stop_and_are_listed_as_failed(one_region, netcdf, change):
    with pytest.raises(ValueError):
        importer.import_file(netcdf(**change))
    assert stored() == []
    assert scalar("SELECT status FROM import_run") == "failed"


def test_missing_is_not_zero(one_region, netcdf):
    importer.import_file(netcdf(data=np.array([np.nan, 283.15])[:, None, None]))
    assert [r[5] for r in stored()] == [2]
    assert values() == pytest.approx([10.0], abs=1e-4)


def test_cells_are_weighted_by_area(regions, netcdf):
    """Two one-degree cells, 10 degrees south and 20 north. Cell area is proportional to the cosine of
    latitude: w = cos(26.5) = 0.894934, cos(27.5) = 0.887011, so 10 + 10 * 0.887011 / 1.781945 = 14.9778."""
    regions(A=(30.0, 26.0, 31.0, 28.0))
    importer.import_file(netcdf(units="degC", lat=(26.5, 27.5), data=[[10.0], [20.0]]))
    assert values() == pytest.approx([14.9778, 14.9778], abs=0.001)


def test_only_the_part_of_a_cell_inside_counts(regions, netcdf):
    # A quarter of the region lies in the western cell (10), three quarters in the eastern (30).
    regions(A=(30.75, 26.0, 31.75, 27.0))
    importer.import_file(netcdf(units="degC", lon=(30.5, 31.5), data=[[10.0, 30.0]]))
    assert values() == pytest.approx([25.0, 25.0], abs=0.001)


def test_missing_cells_are_left_out_until_less_than_half_remains(regions, netcdf):
    regions(A=(30.75, 26.0, 31.75, 27.0), B=(30.0, 26.0, 31.25, 27.0))
    nan = float("nan")
    importer.import_file(netcdf(units="degC", lon=(30.5, 31.5), data=[[nan, 30.0]], times=(15,)))
    # A keeps 75 % coverage and takes the eastern value; B keeps only 20 %.
    assert [(r[0], r[-1]) for r in stored()] == [("A", pytest.approx(30.0))]


def test_cell_limits_come_from_the_files_bounds(regions, netcdf):
    regions(A=(30.0, 26.0, 31.0, 28.0))
    # The southern cell covers three quarters of the region, not the half that the centres suggest.
    path = netcdf(
        units="degC",
        lat=(26.75, 27.75),
        lat_bnds=[[26.0, 27.5], [27.5, 28.0]],
        data=[[10.0], [20.0]],
        times=(15,),
    )
    importer.import_file(path)
    assert values() == pytest.approx([12.5], abs=0.05)


def test_two_models_are_both_kept(one_region, netcdf):
    # Old bug 4: the second model was silently dropped.
    for name, model, kelvin in (("a.nc", "A", 300), ("b.nc", "B", 302)):
        attrs = {"source_id": model, "experiment_id": "ssp370"}
        importer.import_file(netcdf(name, attrs=attrs, data=kelvin))
    assert sorted({r[3] for r in stored()}) == ["A", "B"]


def test_importing_twice_changes_nothing(one_region, netcdf):
    path = netcdf()
    assert importer.import_file(path) == 4  # two months, one governorate and the country
    assert importer.import_file(path) is None
    assert scalar("SELECT count(*) FROM observation") == 4


def test_different_values_for_stored_months_are_refused_unless_replaced(one_region, netcdf):
    importer.import_file(netcdf("a.nc", data=300.0))
    newer = netcdf("b.nc", data=301.0)
    with pytest.raises(Exception, match="duplicate key"):
        importer.import_file(newer)
    assert values() == pytest.approx([26.85, 26.85], abs=1e-4)
    importer.import_file(newer, replace=True)
    assert values() == pytest.approx([27.85, 27.85], abs=1e-4)


def test_interrupted_import_leaves_nothing_and_can_be_rerun(one_region, netcdf):
    path = netcdf()

    def killed(conn, file, replace):
        importer.netcdf_rows(conn, file, replace)
        raise KeyboardInterrupt

    with pytest.raises(KeyboardInterrupt):
        importer.import_file(path, load=killed)
    assert stored() == []
    assert importer.import_file(path) == 4


def test_two_importers_at_once(one_region, netcdf):
    path = netcdf()
    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(importer.import_file, [path, path]))
    assert sorted(results, key=str) == [4, None]
    assert scalar("SELECT count(*) FROM observation") == 4


def test_command_reports_failures(one_region, netcdf, tmp_path, capsys):
    netcdf("good.nc")
    netcdf("bad.nc", units="F")
    assert importer.main(["netcdf", str(tmp_path)]) == 1
    out = capsys.readouterr()
    assert "good.nc: 4 rows" in out.out and "bad.nc: FAILED: unknown units" in out.err
