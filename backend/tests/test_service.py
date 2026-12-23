"""Calculation rules, each with values worked out by hand."""

import pytest

from app.core import AppError, engine
from app.schema import AreaRequest, FactsQuery, MapQuery, SeriesQuery
from app.service import area, climate
from tests.conftest import box, months


def mapped(**query):
    with engine.connect() as conn:
        result = climate.map_values(conn, MapQuery(**query))
    return {v["region"]: v for v in result["values"]}


@pytest.fixture
def one(regions):
    regions(A=(30.0, 26.0, 31.0, 27.0))


def test_annual_rain_is_a_total(one, store):
    # Old bug 2: twelve months of 10 mm are 120 mm, not 10.
    store(months("A", "pr", "observed", "CRU", 2000, 10))
    assert mapped(parameter="pr", **{"from": 2000, "to": 2000})["A"]["value"] == 120


def test_temperature_means_are_weighted_by_days(one, store):
    store([("A", "tas", "observed", "CRU", 2000, m, v) for m, v in ((3, 30), (4, 0), (5, 91))])
    store([("A", "tas", "observed", "CRU", 2000, m, v) for m, v in ((12, 10), (6, 0), (7, 0), (8, 0))])
    # MAM: (31*30 + 30*0 + 31*91) / 92 = 3751 / 92 = 40.772
    result = mapped(parameter="tas", period="mam", **{"from": 2000, "to": 2000})
    assert result["A"]["value"] == 40.772


def test_winter_takes_december_from_the_year_before(one, store):
    store([("A", "tas", "observed", "CRU", 1999, 12, 10), ("A", "tas", "observed", "CRU", 2000, 1, 20)])
    store([("A", "tas", "observed", "CRU", 2000, 2, 30), ("A", "tas", "observed", "CRU", 2000, 12, 99)])
    store([("A", "tas", "observed", "CRU", 2001, 1, 1), ("A", "tas", "observed", "CRU", 2001, 2, 1)])
    # 2000: (31*10 + 31*20 + 29*30) / 91 = 1800 / 91 = 19.780
    assert mapped(parameter="tas", period="djf", **{"from": 2000, "to": 2000})["A"]["value"] == 19.78


def test_a_year_with_a_missing_month_is_left_out(one, store):
    store(months("A", "pr", "observed", "CRU", 2000, 10))
    store(months("A", "pr", "observed", "CRU", 2001, 20)[:11])
    result = mapped(parameter="pr", **{"from": 2000, "to": 2001})["A"]
    assert (result["value"], result["years"]) == (120, 1)


def test_no_value_is_not_zero(regions, store):
    regions(A=(30.0, 26.0, 31.0, 27.0), B=(31.0, 26.0, 32.0, 27.0))
    store(months("A", "tas", "observed", "CRU", 2000, 0))
    result = mapped(parameter="tas", **{"from": 2000, "to": 2000})
    assert result["A"]["value"] == 0
    assert result["B"]["value"] is None and result["B"]["models"] == 0


@pytest.fixture
def two_models(one, store):
    """Observed baseline 20. Model X runs warm (25 then 28, change +3), Y cold (15 then 20, change +5)."""
    for year in (1995, 1996):
        store(months("A", "tas", "observed", "CRU", year, 20))
        store(months("A", "tas", "historical", "X", year, 25))
        store(months("A", "tas", "historical", "Y", year, 15))
    store(months("A", "tas", "ssp245", "X", 2050, 28))
    store(months("A", "tas", "ssp245", "Y", 2050, 20))
    store(months("A", "tas", "ssp370", "X", 2050, 31))


BASELINE = {"baseline_from": 1995, "baseline_to": 1996, "from": 2050, "to": 2050}


def test_change_is_each_model_against_its_own_history(two_models):
    result = mapped(parameter="tas", scenario="ssp245", change=True, **BASELINE)["A"]
    assert (result["value"], result["min"], result["max"], result["models"]) == (4, 3, 5, 2)


def test_absolute_projection_is_observed_baseline_plus_change(two_models):
    result = mapped(parameter="tas", scenario="ssp245", **BASELINE)["A"]
    assert (result["value"], result["min"], result["max"]) == (24, 23, 25)


def test_the_requested_scenario_is_the_one_shown(two_models):
    # Old bug 1: "higher emissions" showed the lower scenario.
    assert mapped(parameter="tas", scenario="ssp370", **BASELINE)["A"]["value"] == 26


def test_observed_change(one, store):
    store(months("A", "tas", "observed", "CRU", 2000, 20) + months("A", "tas", "observed", "CRU", 2001, 22))
    result = mapped(
        parameter="tas", change=True, baseline_from=2000, baseline_to=2000, **{"from": 2001, "to": 2001}
    )
    assert result["A"]["value"] == 2


def test_rain_change_in_mm_and_percent(one, store):
    # Model history 100 mm a year, future 75: -25 mm, -25 %. Observed 48 mm: absolute 48 - 25 = 23.
    store(months("A", "pr", "observed", "CRU", 1995, 4))
    store(months("A", "pr", "historical", "X", 1995, 100 / 12))
    store(months("A", "pr", "ssp245", "X", 2050, 75 / 12))
    query = {"parameter": "pr", "scenario": "ssp245", "baseline_from": 1995, "baseline_to": 1995}
    query |= {"from": 2050, "to": 2050}
    change = mapped(change=True, **query)["A"]
    assert (change["value"], change["percent"]) == (-25, -25)
    assert mapped(**query)["A"]["value"] == 23


def test_rain_percent_agrees_with_the_change_across_models(one, store):
    # X: 120 -> 132 mm (+12, +10 %). Y: 12 -> 6 mm (-6, -50 %). Mean +3 mm of 66 = +4.5 %, not -20 %.
    store(months("A", "pr", "historical", "X", 1995, 10) + months("A", "pr", "historical", "Y", 1995, 1))
    store(months("A", "pr", "ssp245", "X", 2050, 11) + months("A", "pr", "ssp245", "Y", 2050, 0.5))
    query = {"parameter": "pr", "scenario": "ssp245", "baseline_from": 1995, "baseline_to": 1995}
    change = mapped(change=True, **query, **{"from": 2050, "to": 2050})["A"]
    assert (change["value"], change["percent"]) == (3, 4.5)


def test_rain_near_zero_has_no_percent_and_never_goes_negative(one, store):
    # History 3.6 mm (below 5), future 1.2: change -2.4 mm. Observed 1.2 mm - 2.4 is clipped to 0.
    store(months("A", "pr", "observed", "CRU", 1995, 0.1))
    store(months("A", "pr", "historical", "X", 1995, 0.3))
    store(months("A", "pr", "ssp245", "X", 2050, 0.1))
    query = {"parameter": "pr", "scenario": "ssp245", "baseline_from": 1995, "baseline_to": 1995}
    query |= {"from": 2050, "to": 2050}
    change = mapped(change=True, **query)["A"]
    assert change["value"] == -2.4 and change["percent"] is None
    assert mapped(**query)["A"]["value"] == 0


def test_negative_rain_is_raised_to_zero_after_averaging_not_before(one, store):
    # Model history 100 mm, observed 24 mm. 2050 has 60 mm (24 - 40 = -16), 2051 has 140 mm (24 + 40 = 64).
    # The two years average to the baseline, 24; clipping each year first would give 32.
    store(months("A", "pr", "observed", "CRU", 1995, 2))
    store(months("A", "pr", "historical", "X", 1995, 100 / 12))
    store(months("A", "pr", "ssp245", "X", 2050, 5) + months("A", "pr", "ssp245", "X", 2051, 140 / 12))
    query = {"parameter": "pr", "baseline_from": 1995, "baseline_to": 1995, "from": 2050, "to": 2051}
    assert mapped(scenario="ssp245", **query)["A"]["value"] == 24
    with engine.connect() as conn:
        result = climate.series(conn, SeriesQuery(region=["A"], scenario=["ssp245"], **query))
    assert [p["value"] for p in result["series"][0]["points"]] == [0, 64]


def test_a_model_without_history_is_left_out(two_models, store):
    store(months("A", "tas", "ssp245", "Z", 2050, 99))
    assert mapped(parameter="tas", scenario="ssp245", **BASELINE)["A"]["models"] == 2


def test_series_keeps_scenarios_apart_and_honours_the_choice(two_models):
    # Old bugs 6 and 7.
    query = SeriesQuery(
        parameter="tas", region=["A"], scenario=["ssp370"], baseline_from=1995, baseline_to=1996
    )
    with engine.connect() as conn:
        result = climate.series(conn, query)
    assert [(s["region"], s["scenario"]) for s in result["series"]] == [("A", "ssp370")]
    assert result["series"][0]["points"] == [{"year": 2050, "value": 26, "min": 26, "max": 26, "models": 1}]


def test_country_and_areas_are_weighted_by_area(two_regions, store):
    # Old bug 5: A is 90 % of the area at 20 degrees, B 10 % at 30: 21, not 25.
    store(months("A", "tas", "observed", "CRU", 2000, 20) + months("B", "tas", "observed", "CRU", 2000, 30))
    request = AreaRequest(parameter="tas", geometry=box(29, 25, 32, 28), **{"from": 2000, "to": 2000})
    with engine.connect() as conn:
        result = area.values(conn, request)
    assert result["result"]["value"] == pytest.approx(21, abs=0.001)
    assert [r["share"] for r in result["regions"]] == pytest.approx([0.9, 0.1], abs=0.001)


def test_drawn_area_uses_only_the_part_inside(two_regions, store):
    # Drawn from 30.8 to 31.0: 0.1 degree of A (20) and all 0.1 degree of B (30).
    store(months("A", "tas", "observed", "CRU", 2000, 20) + months("B", "tas", "observed", "CRU", 2000, 30))
    request = AreaRequest(parameter="tas", geometry=box(30.8, 26, 31.0, 27), **{"from": 2000, "to": 2000})
    with engine.connect() as conn:
        assert area.values(conn, request)["result"]["value"] == pytest.approx(25, abs=0.001)


@pytest.mark.parametrize(
    "geometry, code",
    [
        (box(10, 10, 11, 11), "outside_egypt"),
        ({"type": "Point", "coordinates": [10, 10]}, "outside_egypt"),
        (
            {"type": "Polygon", "coordinates": [[[30, 26], [31, 27], [31, 26], [30, 27], [30, 26]]]},
            "invalid_shape",
        ),
    ],
)
def test_bad_areas_never_fall_back_to_everything(two_regions, geometry, code):
    with engine.connect() as conn, pytest.raises(AppError, match=code):
        area.values(conn, AreaRequest(parameter="tas", geometry=geometry))


def test_point(two_regions, store):
    store(months("B", "tas", "observed", "CRU", 2000, 30))
    request = AreaRequest(
        parameter="tas",
        geometry={"type": "Point", "coordinates": [30.95, 26.5]},
        **{"from": 2000, "to": 2000},
    )
    with engine.connect() as conn:
        result = area.values(conn, request)
    assert result["regions"] == [{"region": "B", "share": 1.0}] and result["result"]["value"] == 30


@pytest.fixture
def answers(two_regions, store):
    """EG and A, B. Monthly temperature is the month number plus the region's offset; 2001 is 1 warmer.
    Rain falls only in January and February, equally; B gets more."""
    for code, offset, rain in (("EG", 20, 5), ("A", 20, 2), ("B", 10, 8)):
        for year in (2000, 2001):
            store(months(code, "tas", "observed", "CRU", year, lambda m, o=offset + year - 2000: m + o))
            store(months(code, "pr", "observed", "CRU", year, lambda m, r=rain: r if m < 3 else 0))
    # A projection that would change every answer if it leaked into the observed ones.
    store(months("B", "tas", "ssp245", "X", 2050, 99))


def test_the_five_questions(answers):
    query = FactsQuery(parameter="tas", **{"from": 2000, "to": 2001})
    with engine.connect() as conn:
        result = climate.facts(conn, query, "en")
    found = {q["id"]: (q["answer"], q["value"]) for q in result["questions"]}
    assert found["hottest_month"] == ([12], 32.5)  # December: 12 + 20, and half a degree for 2001
    assert found["coldest_region"][0] == ["B"]
    assert found["hottest_year"][0] == [2001]
    assert found["wettest_region"] == (["B"], 16)
    assert found["wettest_month"] == ([1, 2], 5)  # a tie names both
    assert {(q["scenario"], q["from"], q["to"]) for q in result["questions"]} == {("observed", 2000, 2001)}


def test_summary(answers):
    # A is the month number plus 20 (21 in 2001). Month numbers weighted by days sum to 2384 over 366 days
    # in 2000 (6.514) and to 2382 over 365 days in 2001 (6.526).
    query = FactsQuery(parameter="tas", region=["A"], **{"from": 2000, "to": 2001})
    with engine.connect() as conn:
        summary = climate.facts(conn, query, "en")["summary"][0]
    assert summary["lowest"] == {"year": 2000, "value": 26.514}
    assert summary["highest"] == {"year": 2001, "value": 27.526}
    assert summary["value"] == 27.02
