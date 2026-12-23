from fastapi import APIRouter, Depends
from sqlalchemy import Connection

from app.core import connection
from app.schema import AreaRequest
from app.service import area

router = APIRouter(prefix="/api")


@router.post("/area")
def area_values(request: AreaRequest, conn: Connection = Depends(connection)):
    return area.values(conn, request)
