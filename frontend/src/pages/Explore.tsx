import { useQueries } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { request, type MapData, type Meta, type Region, type Value } from '../api'
import { useWords } from '../i18n'
import { EgyptMap, emptyShape, type Mode, type Shape } from '../map/Map'
import { exportPng } from '../map/exportPng'
import { Legend, legendLabels } from '../map/Legend'
import { binOf, diverging, sequential, type Scale } from '../map/scale'
import { apiParams, available, baselineYears, mapYears, parse, PERIODS, query, SCENARIOS, toSearch, years, type Filters } from '../state'
import { Button, Card, CONTROL, Empty, Icon, Loaded, rangeText, Select } from '../ui'
import { Panels } from './Panels'

const LINK = `${CONTROL} border-line bg-panel hover:border-muted hover:bg-sea`

export function Explore({ meta, regions }: { meta: Meta; regions: Region[] }) {
  const w = useWords()
  const [search, setSearch] = useSearchParams()
  const { filters, bad } = parse(
    search,
    meta,
    regions.map((r) => r.properties.code),
  )
  // A bad link is rewritten by the first change, so the notice is remembered here.
  const [notice, setNotice] = useState(bad)
  if (bad.length && bad.join() !== notice.join()) setNotice(bad)
  const set = (change: Partial<Filters>) => setSearch(toSearch({ ...filters, ...change }, meta), { replace: true })

  const [mode, setMode] = useState<Mode>('select')
  const [shape, setShape] = useState<Shape>(emptyShape)
  const [byValue, setByValue] = useState(false)

  // All three scenarios are fetched, so that one colour scale can serve them.
  const maps = useQueries({
    queries: SCENARIOS.map((scenario) => {
      const path = `map?${query(apiParams(meta, filters, scenario))}`
      return { queryKey: [path, w.lang], queryFn: () => request<MapData>(path, w.lang) }
    }),
  })
  const current = maps[SCENARIOS.indexOf(filters.scenario)]
  const parameter = available(meta).find((p) => p.code === filters.parameter)!
  const unit = parameter.unit
  const [from, to] = mapYears(meta, filters)
  const family = parameter.annual_rule === 'sum' ? 'rain' : 'heat'
  // Both projections always share their steps. Observed change is far smaller, so it has steps of its own.
  const shared = !filters.change ? maps : filters.scenario === 'observed' ? [maps[0]] : maps.slice(1)
  const everyValue = shared.flatMap((m) => m.data?.values ?? []).flatMap((v) => (v.value === null ? [] : [v.value]))
  const scale: Scale = filters.change
    ? diverging(everyValue, family === 'rain' ? 'dpr' : 'dtas')
    : sequential(everyValue, family, family === 'rain')
  // Seven colours mean mixed signs; six mean one side of the ramp over a narrow range.
  const note = filters.change && scale.colors.length === 6 ? w.t(filters.scenario === 'observed' ? 'fineObserved' : 'fineProjected') : ''

  const values = new Map((current.data?.values ?? []).map((v) => [v.region, v]))
  const nameOf = (code: string) => w.name(regions.find((r) => r.properties.code === code)!.properties)
  const figure = (v: Value | undefined) => {
    if (!v || v.value === null) return w.t('noData')
    const percent = v.percent == null ? '' : ` (${w.number(v.percent, true)}%)`
    return w.amount(v.value, unit, filters.change) + percent
  }
  const describe = (code: string) => {
    const v = values.get(code)
    const range = v ? rangeText(w, v, unit, filters.change) : ''
    const short = v?.value != null && v.years < to - from + 1 ? w.t('completeYears', { count: v.years }) : ''
    return [`${nameOf(code)}: ${figure(v)}`, range, short].filter(Boolean).join(w.lang === 'ar' ? '، ' : ', ')
  }
  const colorOf = (code: string) => {
    const value = values.get(code)?.value
    return value == null ? null : scale.colors[binOf(value, scale)]
  }
  const fill = (code: string) => colorOf(code) ?? 'url(#hatch)'

  const title = filters.change ? w.t('changeTitle', { variable: w.name(parameter).toLocaleLowerCase('en') }) : w.t('mapTitle', { variable: w.name(parameter) })
  const span = w.span(from, to)
  const baseline = w.span(filters.baselineFrom, filters.baselineTo)
  const caption = [
    w.t('caption', { period: w.period(filters.period), scenario: w.t(filters.scenario), years: span }),
    filters.change ? w.t('againstBaseline', { years: baseline }) : '',
  ]
    .filter(Boolean)
    .join(w.lang === 'ar' ? '، ' : ', ')
  const models = Math.max(0, ...[...values.values()].map((v) => v.models))
  const method =
    filters.scenario === 'observed'
      ? w.t('observedNote')
      : w.t(filters.change ? 'changeProjected' : 'projectedNote', { models, years: baseline })

  const sorted = regions
    .map((r) => r.properties.code)
    .sort((a, b) =>
      byValue
        ? (values.get(b)?.value ?? -Infinity) - (values.get(a)?.value ?? -Infinity)
        : nameOf(a).localeCompare(nameOf(b), w.lang),
    )
  const toggle = (code: string) => {
    if (filters.regions.includes(code)) set({ regions: filters.regions.filter((r) => r !== code) })
    else if (filters.regions.length < 4) set({ regions: [...filters.regions, code] })
  }
  const changeMode = (next: Mode) => {
    setMode(next)
    setShape(emptyShape)
  }

  // A short confirmation that a download was asked for.
  const [toast, setToast] = useState(false)
  const downloaded = () => {
    setToast(true)
    setTimeout(() => setToast(false), 3000)
  }

  const picture = () =>
    (downloaded(), exportPng)({
      rtl: w.lang === 'ar',
      title: `Climundo · ${title}`,
      subtitle: [`${caption} · ${w.ltr(unit)}`, method, note].filter(Boolean),
      legend: legendLabels(w, scale, filters.change).map((label, i) => [scale.colors[i], label]),
      noData: w.t('noData'),
      notes: [...meta.sources.flatMap((s) => [w.ltr(`${s.name}. ${s.licence}.`), w.ltr(s.url)]), w.t('sample')],
      regions,
      fill: colorOf,
    })

  const yearOptions = (range: [number, number]): [number, string][] =>
    Array.from({ length: range[1] - range[0] + 1 }, (_, i) => [range[0] + i, String(range[0] + i)])
  const covered = yearOptions(years(meta, filters.parameter, filters.scenario))
  const allowed = yearOptions(baselineYears(meta, filters.parameter))
  const apiQuery = apiParams(meta, filters)

  return (
    <>
      {notice.length > 0 && (
        <div role="status" data-testid="notice" className="card mb-4 flex items-center gap-3 border-accent! p-3 text-sm">
          <Icon name="alert" className="size-5 text-accent" />
          <p className="grow">{w.t('badLink', { list: w.ltr(notice.join(', ')) })}</p>
          <Button
            icon="close"
            onClick={() => {
              setNotice([])
              set({})
            }}
          >
            {w.t('dismiss')}
          </Button>
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_25rem]">
        {/* The one control panel: a column beside the map, folded away above it on a phone. */}
        <details className="no-print card group p-4 lg:sticky lg:top-4 lg:row-span-2 xl:row-span-1" open={window.innerWidth >= 1024}>
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold lg:pointer-events-none" tabIndex={window.innerWidth >= 1024 ? -1 : 0}>
            <Icon name="sliders" className="size-5 text-accent" />
            <span className="grow">
              {w.t('filters')}
              <span className="block font-normal text-muted lg:hidden">{`${w.name(parameter)}, ${caption}`}</span>
            </span>
            <Icon name="down" className="size-4 group-open:rotate-180 lg:hidden" />
          </summary>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Select className="col-span-2" label={w.t('variable')} value={filters.parameter} onChange={(p) => set({ parameter: p, from: null, to: null })} options={available(meta).map((p) => [p.code, w.name(p)])} />
            <Select className="col-span-2" label={w.t('scenario')} value={filters.scenario} onChange={(s) => set({ scenario: s as Filters['scenario'], from: null, to: null })} options={SCENARIOS.map((s) => [s, w.t(s)])} />
            <Select className="col-span-2" label={w.t('period')} value={filters.period} onChange={(period) => set({ period })} options={PERIODS.map((p) => [p, w.period(p)])} />
            {/* A year that would end up after the other one moves it along. */}
            <Select label={w.t('fromYear')} value={from} onChange={(y) => set({ from: +y, to: Math.max(+y, to) })} options={covered} />
            <Select label={w.t('toYear')} value={to} onChange={(y) => set({ to: +y, from: Math.min(+y, from) })} options={covered} />
            <Select className="col-span-2" label={w.t('show')} value={filters.change ? '1' : '0'} onChange={(c) => set({ change: c === '1', from: null, to: null })} options={[['0', w.t('values')], ['1', w.t('change')]]} />
            <Select label={w.t('baselineFrom')} value={filters.baselineFrom} onChange={(y) => set({ baselineFrom: +y, baselineTo: Math.max(+y, filters.baselineTo) })} options={allowed} />
            <Select label={w.t('baselineTo')} value={filters.baselineTo} onChange={(y) => set({ baselineTo: +y, baselineFrom: Math.min(+y, filters.baselineFrom) })} options={allowed} />
          </div>
        </details>

        <div className="min-w-0 space-y-4">
          <section className="card p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
                <p className="text-sm" data-testid="caption">{`${caption} · ${w.ltr(unit)}`}</p>
                <p className="text-sm text-muted">{method}</p>
              </div>
              <div role="group" aria-label={w.t('mapMode')} className="no-print flex flex-wrap gap-1 rounded-xl bg-sea p-1">
                {(
                  [
                    ['select', 'modeSelect', 'compare'],
                    ['point', 'modePoint', 'pin'],
                    ['draw', 'modeDraw', 'area'],
                  ] as const
                ).map(([m, label, icon]) => (
                  <Button key={m} icon={icon} aria-pressed={mode === m} onClick={() => changeMode(m)}>
                    {w.t(label)}
                  </Button>
                ))}
              </div>
            </div>
            {(mode === 'draw' || shape.points.length > 0) && (
              <div className="no-print mb-2 flex flex-wrap gap-2">
                {mode === 'draw' && (
                  <>
                    <Button icon="check" disabled={shape.done || shape.points.length < 3} onClick={() => setShape({ ...shape, done: true })}>
                      {w.t('finish')}
                    </Button>
                    <Button icon="undo" disabled={!shape.points.length} onClick={() => setShape({ points: shape.points.slice(0, -1), done: false })}>
                      {w.t('undo')}
                    </Button>
                  </>
                )}
                {shape.points.length > 0 && (
                  <Button icon="close" onClick={() => setShape(emptyShape)}>
                    {w.t('clear')}
                  </Button>
                )}
              </div>
            )}
            {current.isError || !current.data ? (
              <Loaded query={current}>{() => null}</Loaded>
            ) : (
              <>
                {!current.data.values.length && <Empty text={w.t('noDataChoice')} />}
                <EgyptMap regions={regions} fill={fill} describe={describe} selected={filters.regions} mode={mode} shape={shape} onToggle={toggle} onShape={setShape} />
                <div className="mt-3">
                  <Legend scale={scale} unit={unit} signed={filters.change} note={note} />
                </div>
              </>
            )}
          </section>

          <Card title={w.t('governorates')}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted">{w.t(filters.regions.length < 4 ? 'pickHint' : 'pickFull')}</p>
              <Button icon="sort" onClick={() => setByValue(!byValue)}>{w.t(byValue ? 'sortName' : 'sortValue')}</Button>
            </div>
            <ul className="grid gap-x-6 sm:grid-cols-2" data-testid="governorates">
              {sorted.map((code) => (
                <li key={code} className="border-b border-line">
                  <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-sm hover:bg-sea">
                    <input type="checkbox" className="size-4 accent-(--accent)" checked={filters.regions.includes(code)} disabled={filters.regions.length >= 4 && !filters.regions.includes(code)} onChange={() => toggle(code)} />
                    <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm border border-line" style={{ background: colorOf(code) ?? 'var(--line)' }} />
                    <span className="grow">{nameOf(code)}</span>
                    <span data-testid={`value-${code}`}>{current.data ? figure(values.get(code)) : '…'}</span>
                  </label>
                </li>
              ))}
            </ul>
          </Card>

          <div className="no-print">
            <Card title={w.t('download')}>
              <div className="flex flex-wrap gap-2">
                <a className={LINK} download onClick={downloaded} href={`/api/export.csv?${query({ ...apiQuery, region: filters.regions })}`}>
                  <Icon name="download" />
                  {w.t('csv')}
                </a>
                <a className={LINK} download onClick={downloaded} href={`/api/export.geojson?${query(apiQuery)}`}>
                  <Icon name="download" />
                  {w.t('geojson')}
                </a>
                <Button icon="download" onClick={picture} disabled={!current.data}>
                  {w.t('png')}
                </Button>
              </div>
              <p className="mt-2 text-sm text-muted">{w.t('downloadNote')}</p>
            </Card>
          </div>
        </div>

        <div className="min-w-0 lg:col-start-2 xl:col-start-3 xl:row-start-1">
          <Panels meta={meta} filters={filters} mode={mode} shape={shape} nameOf={nameOf} unit={unit} onRemove={toggle} />
        </div>
      </div>
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-10 flex justify-center px-4">
        {toast && (
          <p className="card flex items-center gap-2 px-4 py-3 text-sm shadow-lg">
            <Icon name="check" className="size-4 text-accent" />
            {w.t('downloadStarted')}
          </p>
        )}
      </div>
    </>
  )
}
