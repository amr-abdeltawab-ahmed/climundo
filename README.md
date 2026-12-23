# Climundo

**Open-source, self-hosted climate data explorer for Egypt.** See past observations and CMIP6 scenario projections governorate by governorate, in English or Arabic, from one Docker Compose command.

![The map of mean temperature by governorate, with filters, a comparison panel and a chart](.github/images/explore.png)

[Features](#features) · [Quick start](#quick-start) · [Data](#data) · [Configuration](#configuration) · [Production](#production) · [How it works](#how-it-works) · [Development](#development)

## Features

- **Map by governorate.** Whole year, season or month, for observed years or for a middle (SSP2-4.5) or high (SSP3-7.0) emission scenario.
- **Change from a baseline.** Choose the baseline years. Precipitation also shows the change in percent where the baseline is large enough to give one.
- **Comparison.** Up to four governorates side by side, with yearly charts and the range between the models.
- **Point or drawn area.** Click a point or draw a polygon to get its value.
- **Downloads.** CSV, GeoJSON and a PNG picture of the map with its legend and sources.
- **English and Arabic.** Right-to-left layout, light and dark themes, and phones. The address keeps the filters, so a view can be shared as a link.
- **Self-contained.** The page loads nothing from other sites, and there are no accounts or API keys.

![Change in mean temperature compared with 1995–2014](.github/images/change.png)

![Three governorates compared](.github/images/comparison.png)

![The precipitation map in Arabic](.github/images/arabic.png)

<img src=".github/images/phone-dark.png" alt="The change map on a phone in dark mode" width="300">

## Quick start

You need [Docker](https://docs.docker.com/get-docker/) with Compose.

```sh
git clone https://github.com/amr-abdeltawab-ahmed/climundo.git
cd climundo
cp .env.example .env
echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" >> .env
docker compose up -d --build --wait
docker compose exec api python -m app.importer demo
```

Open <http://localhost:8080>. The last command loads the sample data that comes with the repository.

## Data

### The sample

The repository holds a small sample of real data, enough to try everything:

| Data | What is included |
|---|---|
| Variables | Mean temperature and precipitation |
| Observed (CRU TS 4.10) | 1981–2025 |
| Models | MPI-ESM1-2-LR and MRI-ESM2-0, one run of each |
| Model historical runs | 1994–2014 |
| Scenarios | SSP2-4.5 and SSP3-7.0, 2040–2060 |

**Limits.** These are projections under assumed emission paths, not statements of what will happen. The range between two models is narrow evidence, not a confidence interval. Climate grids are coarse, so small governorates share grid cells with their neighbours. Boundaries are simplified and imply no position on any border.

### Loading full data

Download monthly files yourself, under their licences:

- [CRU TS](https://crudata.uea.ac.uk/cru/data/hrg/) `tmp`, `tmx`, `tmn` and `pre`, as `.nc.gz` or `.nc`.
- CMIP6 `Amon` `tas`, `tasmax`, `tasmin` and `pr` for `historical`, `ssp245` and `ssp370`, one member per model, from the [Earth System Grid Federation](https://esgf.llnl.gov/).

Put them in one folder. Then start from an empty database (**this deletes what is loaded**) and import the folder, replacing `/path/to/files`:

```sh
docker compose down -v
docker compose up -d --wait
docker compose run --rm -v /path/to/files:/nc:ro api python -m app.importer netcdf /nc
```

Each file is imported in one transaction and skipped if it was already imported, so an interrupted run can be repeated. Months that are already stored are refused unless `--replace` is given. Files that cannot be read, such as ones with unknown units, are rejected and listed on the Data page.

### Sources and licences

| Data | Source | Licence |
|---|---|---|
| Observed climate | [CRU TS 4.10](https://crudata.uea.ac.uk/cru/data/hrg/), Climatic Research Unit, University of East Anglia | ODbL 1.0 (database), DbCL 1.0 (contents) |
| Projections | [CMIP6](https://wcrp-cmip.org/cmip6/): MPI-M and MRI models | CC BY 4.0 |
| Governorate boundaries | [CAPMAS and SALB via HDX](https://data.humdata.org/dataset/cod-ab-egy), simplified | CC BY-IGO 3.0 |
| Typeface | IBM Plex | SIL Open Font License |

Citations, DOIs and the changes made to the data are in [data/LICENSE.md](data/LICENSE.md). If you share the values or pictures, keep these credits.

## Configuration

Settings are read from `.env`. After a change, run `docker compose up -d` again.

| Variable | Default | Purpose |
|---|---|---|
| `POSTGRES_PASSWORD` | required | Password of the bundled database. It is set when the database is first created |
| `WEB_PORT` | `8080` | Port of the site |
| `BIND_ADDRESS` | `127.0.0.1` | Address to listen on; `0.0.0.0` opens the site to the network |

## Production

- Put Climundo behind a reverse proxy with HTTPS. It has no sign-in: everyone who reaches it can read the data.
- API calls are limited to 20 a second for each client address, with short bursts above that. Behind a proxy all visitors share the proxy's address, so raise `rate` in [`frontend/nginx.conf`](frontend/nginx.conf) if that is too low.
- Back up the database: `docker compose exec -T db pg_dump -U climundo climundo > backup.sql`
- To update, run `git pull` and `docker compose up -d --build --wait`. Database migrations run by themselves.
- `GET /api/health` reports whether the database can be reached.

## How it works

```mermaid
flowchart LR
  Browser --> Web[nginx and web app]
  Web -->|/api| API[FastAPI]
  API --> DB[(PostgreSQL and PostGIS)]
  Files[CRU TS and CMIP6 files] --> Importer
  Importer --> DB
```

**How does a grid of climate cells become one number for a governorate?** The importer measures how much of each grid cell lies inside the governorate, as true area on the globe, and takes the mean of the cells weighted by that area. A month gets no value if cells with data cover less than half of the governorate. Only these monthly values are stored.

The API then builds the figures:

- A season or year is a mean weighted by days for temperature, and a total for precipitation. Winter is December of the year before with January and February. A period with a month missing is left out.
- A projection is each model's change from its own historical run, added to the observed baseline. Models are kept apart until the last step, which shows their mean and range.
- A drawn area is a mix of whole-governorate values weighted by the area of each inside the shape, not a new reading of the climate grid.

**Built with** Python, FastAPI, SQLAlchemy, PostgreSQL and PostGIS; React, TypeScript, Vite, Tailwind CSS and TanStack Query. The API is described at `/api/openapi.json`.

## Development

You need Docker, and [Node 26](https://nodejs.org/) for the web app.

```plaintext
backend/
  app/         controller → service → repository, and the importer
  migrations/  database schema
  tests/       tests against a real PostGIS database
frontend/
  src/         pages, map, charts and translations
  e2e/         browser test
data/          sample data and boundaries, with their own licences
```

```sh
docker compose --profile test run --rm --build test
docker compose --profile test run --rm test sh -c "ruff check --no-cache . && ruff format --check --no-cache ."
(cd frontend && npm ci && npm test && npm run build)
(cd frontend && npx playwright install chromium && E2E_URL=http://localhost:8080 npm run e2e)   # against a running instance with the sample data
```

Climundo grew out of a graduation project; this version is a new implementation.

## License

[MIT](LICENSE) for the code. The data has its own licences: [data/LICENSE.md](data/LICENSE.md).
