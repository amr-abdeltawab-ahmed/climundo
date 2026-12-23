import csv
import io
import json

import pytest

from tests.conftest import box, months

YEARS = {"from": 2000, "to": 2000}


@pytest.fixture
def data(two_regions, store):
    for code, value in (("EG", 21), ("A", 20), ("B", 30)):
        store(months(code, "tas", "observed", "CRU", 2000, value))


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_the_description_is_served_without_a_page_that_loads_other_sites(client):
    assert client.get("/api/openapi.json").status_code == 200
    assert client.get("/api/docs").status_code == 404


def test_meta_and_regions(client, data, netcdf):
    meta = client.get("/api/meta").json()
    assert [p["code"] for p in meta["parameters"]] == ["pr", "tas", "tasmax", "tasmin"]
    assert meta["models"] == ["CRU"] and meta["scenarios"] == ["observed", "ssp245", "ssp370"]
    assert meta["sources"] and meta["imports"] == []
    features = client.get("/api/regions").json()["features"]
    assert [f["properties"]["code"] for f in features] == ["A", "B"]
    assert features[0]["properties"]["name_ar"] == "اسم A"


def test_failed_imports_are_listed(client, two_regions, netcdf):
    from app import importer

    with pytest.raises(ValueError):
        importer.import_file(netcdf("odd.nc", units="F"))
    run = client.get("/api/meta").json()["imports"][0]
    assert (run["file"], run["status"]) == ("odd.nc", "failed") and "unknown units" in run["error"]


def test_map(client, data):
    body = client.get("/api/map", params={"parameter": "tas", **YEARS}).json()
    assert [(v["region"], v["value"]) for v in body["values"]] == [("A", 20), ("B", 30)]
    assert body["coverage"] == {"from": 2000, "to": 2000} and body["unit"] == "°C"


def test_no_reference_line_over_only_part_of_the_baseline(client, data):
    params = {"parameter": "tas", "scenario": "observed", "baseline_from": 2000, "baseline_to": 2000}
    assert client.get("/api/series", params=params).json()["baselines"] == [{"region": "EG", "value": 21}]
    params["baseline_from"] = 1999
    assert client.get("/api/series", params=params).json()["baselines"] == []


def test_no_data_is_an_empty_list(client, data):
    body = client.get("/api/map", params={"parameter": "pr"}).json()
    assert (body["values"], body["coverage"]) == ([], None)
    body = client.get("/api/series", params={"parameter": "pr"}).json()
    assert body["series"] == [] and body["baselines"] == []


@pytest.mark.parametrize(
    "path, params, status, code",
    [
        ("/api/map", {"parameter": "wind"}, 404, "unknown_parameter"),
        ("/api/series", {"parameter": "tas", "region": "Z"}, 404, "unknown_region"),
        ("/api/series", {"parameter": "tas", "region": ["A", "B", "EG", "C", "D"]}, 422, "invalid_input"),
        ("/api/map", {"parameter": "tas", "senario": "ssp370"}, 422, "invalid_input"),
        ("/api/map", {"parameter": "tas", "scenario": "higher"}, 422, "invalid_input"),
        ("/api/map", {"parameter": "tas", "period": "13"}, 422, "invalid_input"),
        ("/api/map", {"parameter": "tas", "from": 1999, "to": 2000}, 422, "years_out_of_coverage"),
        ("/api/map", {"parameter": "tas", "from": 2001, "to": 2000}, 422, "invalid_input"),
        ("/api/map", {"parameter": "tas", "change": True, **YEARS}, 422, "baseline_out_of_coverage"),
        ("/api/nothing", {}, 404, "not_found"),
    ],
)
def test_errors(client, data, path, params, status, code):
    response = client.get(path, params=params)
    assert (response.status_code, response.json()["code"]) == (status, code)
    assert response.json()["message"]


def test_errors_and_questions_speak_arabic(client, data):
    arabic = {"Accept-Language": "ar-EG,ar;q=0.9"}
    response = client.get("/api/map", params={"parameter": "wind"}, headers=arabic)
    assert response.json() == {"code": "unknown_parameter", "message": "متغير مناخي غير معروف"}
    body = client.get("/api/facts", params={"parameter": "tas", **YEARS}, headers=arabic).json()
    assert body["questions"][0]["question"] == "ما أشد شهور السنة حرارة في مصر؟"


def test_every_message_exists_in_both_languages():
    from app.core import MESSAGES

    assert all(english and arabic and english != arabic for english, arabic in MESSAGES.values())


def test_area(client, data):
    body = {"parameter": "tas", "geometry": box(29, 25, 32, 28), **YEARS}
    assert client.post("/api/area", json=body).json()["result"]["value"] == pytest.approx(21, abs=0.001)


@pytest.mark.parametrize(
    "geometry",
    [
        {"type": "Polygon", "coordinates": [[[30, 26], [31, 26], [31, 27]]]},
        {
            "type": "Polygon",
            "coordinates": [[[30, 26]] + [[30 + i / 1000, 27] for i in range(200)] + [[30, 26]]],
        },
        {"type": "Point", "coordinates": [500, 26]},
        {"type": "Point", "coordinates": ["30", 26]},
        {"type": "LineString", "coordinates": [[30, 26], [31, 27]]},
    ],
)
def test_area_input_limits(client, data, geometry):
    response = client.post("/api/area", json={"parameter": "tas", "geometry": geometry})
    assert (response.status_code, response.json()["code"]) == (422, "invalid_input")


def test_body_limit(client, data):
    response = client.post("/api/area", content=b"x" * 70_000)
    assert (response.status_code, response.json()["code"]) == (413, "too_large")


def test_csv_matches_the_series(client, data):
    params = {"parameter": "tas", "region": "B", "scenario": "observed"}
    series = client.get("/api/series", params=params).json()["series"][0]["points"]
    response = client.get("/api/export.csv", params=params)
    assert "attachment" in response.headers["content-disposition"]
    rows = list(csv.DictReader(io.StringIO(response.text)))
    assert [(r["region"], int(r["year"]), float(r["value"])) for r in rows] == [
        ("B", p["year"], p["value"]) for p in series
    ]
    assert "ODbL" in rows[0]["source"]


def test_csv_without_a_region_has_every_region_and_an_empty_result_has_headers(client, data):
    rows = client.get("/api/export.csv", params={"parameter": "tas"}).text.splitlines()
    assert sorted(r.split(",")[0] for r in rows[1:]) == ["A", "B", "EG"]
    assert client.get("/api/export.csv", params={"parameter": "pr"}).text.startswith("region,name_en")


def test_csv_cells_cannot_be_formulas():
    from app.service.export import safe

    assert [safe(v) for v in ("=1+1", "@x", "Cairo", -3.5)] == ["'=1+1", "'@x", "Cairo", -3.5]


def test_geojson_matches_the_map(client, data):
    response = client.get("/api/export.geojson", params={"parameter": "tas", **YEARS})
    body = json.loads(response.content)
    assert [(f["properties"]["code"], f["properties"]["value"]) for f in body["features"]] == [
        ("A", 20),
        ("B", 30),
    ]
    assert body["boundaries"]["licence"] == "CC BY-IGO 3.0"
