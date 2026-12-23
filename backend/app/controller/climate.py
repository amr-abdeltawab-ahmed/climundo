from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query
from sqlalchemy import Connection

from app.core import connection, language
from app.schema import FactsQuery, MapQuery, SeriesQuery
from app.service import climate

router = APIRouter(prefix="/api")


@router.get("/map")
def map_values(query: Annotated[MapQuery, Query()], conn: Connection = Depends(connection)):
    return climate.map_values(conn, query)


@router.get("/series")
def series(query: Annotated[SeriesQuery, Query()], conn: Connection = Depends(connection)):
    return {**climate.series(conn, query), "baselines": climate.baselines(conn, query)}


@router.get("/facts")
def facts(
    query: Annotated[FactsQuery, Query()],
    accept_language: Annotated[str | None, Header()] = None,
    conn: Connection = Depends(connection),
):
    return climate.facts(conn, query, language(accept_language))
