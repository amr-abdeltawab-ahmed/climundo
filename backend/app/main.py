import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app.controller import area, climate, export, meta
from app.core import AppError, language, message

MAX_BODY = 64 * 1024

# No Swagger page: it loads its script from another site. The description itself stays.
app = FastAPI(title="Climundo", docs_url=None, redoc_url=None, openapi_url="/api/openapi.json")
for module in (meta, climate, area, export):
    app.include_router(module.router)


def error(request: Request, code: str, status: int, detail: str = "") -> JSONResponse:
    text = message(code, language(request.headers.get("accept-language")))
    body = {"code": code, "message": f"{text}: {detail}" if detail else text}
    return JSONResponse(body, status_code=status)


@app.middleware("http")
async def limit_body(request: Request, call_next):
    # A body without a declared length is refused too: nginx and browsers always declare it.
    length = request.headers.get("content-length")
    if request.method == "POST" and (length is None or not length.isdigit() or int(length) > MAX_BODY):
        return error(request, "too_large", 413)
    return await call_next(request)


@app.exception_handler(AppError)
def app_error(request: Request, exc: AppError):
    return error(request, exc.code, exc.status)


@app.exception_handler(RequestValidationError)
def invalid(request: Request, exc: RequestValidationError):
    fields = dict.fromkeys(str(e["loc"][-1]) for e in exc.errors() if len(e["loc"]) > 1)
    return error(request, "invalid_input", 422, ", ".join(fields)[:200])


@app.exception_handler(HTTPException)
def http_error(request: Request, exc: HTTPException):
    code = {404: "not_found", 405: "method_not_allowed"}.get(exc.status_code, "invalid_input")
    return error(request, code, exc.status_code)


@app.exception_handler(Exception)
def unexpected(request: Request, exc: Exception):
    logging.getLogger("uvicorn.error").error("unhandled", exc_info=exc)
    return error(request, "server_error", 500)
