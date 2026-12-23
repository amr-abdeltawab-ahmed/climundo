import json
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import Connection

from app.core import connection
from app.schema import CsvQuery, MapQuery
from app.service import export

router = APIRouter(prefix="/api")


def attachment(content: str, name: str, media_type: str) -> Response:
    headers = {"Content-Disposition": f'attachment; filename="{name}"'}
    return Response(content, media_type=media_type, headers=headers)


@router.get("/export.csv")
def csv_file(query: Annotated[CsvQuery, Query()], conn: Connection = Depends(connection)):
    return attachment(export.series_csv(conn, query), "climundo.csv", "text/csv; charset=utf-8")


@router.get("/export.geojson")
def geojson_file(query: Annotated[MapQuery, Query()], conn: Connection = Depends(connection)):
    body = json.dumps(export.map_geojson(conn, query), ensure_ascii=False)
    return attachment(body, "climundo.geojson", "application/geo+json")
