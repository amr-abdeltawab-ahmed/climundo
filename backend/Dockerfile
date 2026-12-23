FROM python:3.15.3-slim-trixie AS base
WORKDIR /srv
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_PROJECT_ENVIRONMENT=/opt/venv UV_PYTHON_DOWNLOADS=never UV_NO_CACHE=1 PATH=/opt/venv/bin:$PATH

FROM base AS deps
COPY --from=ghcr.io/astral-sh/uv:0.14.0 /uv /usr/local/bin/uv
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev

FROM deps AS test
RUN uv sync --frozen
COPY . .
COPY --from=data . /data
RUN useradd --system app && chown app /srv
USER app
CMD ["pytest", "-p", "no:cacheprovider"]

FROM base AS app
COPY --from=deps /opt/venv /opt/venv
COPY alembic.ini ./
COPY migrations migrations
COPY app app
COPY --from=data . /data
RUN useradd --system app
USER app
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000"]
