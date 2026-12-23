# Data licences

The files in this folder are not covered by the MIT licence of the code. Each source keeps its own licence.

The climate values are a **small real sample**, not the full data sets: mean temperature and precipitation,
two CMIP6 models, two scenarios, and short periods.

All sources were obtained on 2026-12-23 through anonymous public downloads.

## regions.geojson: governorate boundaries

- Source: [Egypt subnational administrative boundaries (COD-AB), HDX `cod-ab-egy`](https://data.humdata.org/dataset/cod-ab-egy),
  version 01, valid from 2025-04-17. Boundaries from CAPMAS and SALB, published by the World Food Programme.
- Licence: [CC BY-IGO 3.0](https://creativecommons.org/licenses/by/3.0/igo/).
- Changes: only the first administrative level (27 governorates and the Hala'ib Triangle), simplified with
  `ST_CoverageSimplify` (tolerance 0.005 degrees), coordinates rounded to 4 decimals. Areas changed by at most
  0.13 %.
- The boundaries imply no endorsement or opinion on the legal status of any territory.

`names_ar.csv` (English and Arabic names) was written for this project. The source spells "Sinia"; the names
here say "Sinai".

## demo.csv.gz: monthly values per governorate

Area-weighted means of the source grid cells, for each governorate and for Egypt (`EG`). Temperature in
degrees Celsius, precipitation in millimetres per month, rounded to 4 decimals.

### Rows with scenario `observed`: CRU TS 4.10

- Source: [CRU TS 4.10](https://crudata.uea.ac.uk/cru/data/hrg/), Climatic Research Unit, University of East
  Anglia; run 2604091129, files `tmp` and `pre`, 1981-2025.
- Licence: these rows are a derivative database under the
  [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1.0/); rights in the contents are under
  the [Database Contents License](https://opendatacommons.org/licenses/dbcl/1.0/). Share them under the same terms.
- Citation: Harris, I., Osborn, T.J., Jones, P. and Lister, D. (2020). Version 4 of the CRU TS monthly
  high-resolution gridded multivariate climate dataset. *Scientific Data* 7, 109.
  https://doi.org/10.1038/s41597-020-0453-3

### Rows with scenario `historical`, `ssp245`, `ssp370`: CMIP6

Variables `tas` and `pr`, member `r1i1p1f1`, grid `gn`; historical 1994-2014, scenarios 2040-2060. Only the
window over Egypt was downloaded, through the data nodes' OPeNDAP service.

| Model | Institution | Version | DOIs (historical, SSP2-4.5, SSP3-7.0) |
|---|---|---|---|
| MPI-ESM1-2-LR | Max Planck Institute for Meteorology | 20190710 | [6595](https://doi.org/10.22033/ESGF/CMIP6.6595), [6693](https://doi.org/10.22033/ESGF/CMIP6.6693), [6695](https://doi.org/10.22033/ESGF/CMIP6.6695) |
| MRI-ESM2-0 | Meteorological Research Institute | 20190222 | [6842](https://doi.org/10.22033/ESGF/CMIP6.6842), [6910](https://doi.org/10.22033/ESGF/CMIP6.6910), [6915](https://doi.org/10.22033/ESGF/CMIP6.6915) |

- Licence: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), as listed in the
  [CMIP6 licence registry](https://wcrp-cmip.github.io/CMIP6_CVs/docs/CMIP6_source_id_licenses.html). The files
  themselves still carry the earlier CC BY-SA 4.0 text; the registry records that it was relaxed to CC BY 4.0
  (MPI-ESM1-2-LR on 2022-06-16, MRI-ESM2-0 on 2022-08-07).
- We acknowledge the World Climate Research Programme, which coordinated and promoted CMIP6, the climate
  modelling groups for producing and making available their output, the Earth System Grid Federation for
  archiving it, and the funders of CMIP6 and ESGF.

These are projections under assumed emission paths, not statements of what will happen. The range between two models is not a confidence interval.
