from fastapi import APIRouter, Depends
from sqlalchemy import Connection

from app.core import connection
from app.repository import region
from app.service import climate

router = APIRouter(prefix="/api")


@router.get("/health")
def health(conn: Connection = Depends(connection)):
    region.count(conn)
    return {"status": "ok"}


@router.get("/meta")
def meta(conn: Connection = Depends(connection)):
    return climate.meta(conn)


@router.get("/regions")
def regions(conn: Connection = Depends(connection)):
    return {"type": "FeatureCollection", "features": region.features(conn)}
