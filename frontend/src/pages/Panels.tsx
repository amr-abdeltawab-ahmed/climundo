import { useEffect } from 'react'
import { useApi, type AreaData, type Facts, type Meta, type Series } from '../api'
import { ChartLegend, SeriesChart } from '../chart/Series'
import { useWords } from '../i18n'
import type { Mode, Shape } from '../map/Map'
import { apiParams, mapYears, query, SCENARIOS, type Filters } from '../state'
import { Button, Card, Empty, Icon, Loaded, rangeText } from '../ui'

type Props = { meta: Meta; filters: Filters; mode: Mode; shape: Shape; unit: string; nameOf: (code: string) => string; onRemove: (code: string) => void }

export function Panels({ meta, filters, mode, shape, unit, nameOf, onRemove }: Props) {
  const w = useWords()
  const params = apiParams(meta, filters)
  const [from, to] = mapYears(meta, filters)
  const span = w.span(from, to)
  const regions = filters.regions.length ? filters.regions : ['EG']
  const title = (code: string) => (code === 'EG' ? w.t('wholeEgypt') : nameOf(code))
  const { parameter, period, change, baseline_from, baseline_to } = params

  const series = useApi<Series>(`series?${query({ parameter, period, change, baseline_from, baseline_to, region: regions })}`, w.lang)
  const facts = useApi<Facts>(`facts?${query({ ...params, region: regions })}`, w.lang)

  const ring = shape.points
  const geometry = !shape.done
    ? null
    : ring.length === 1
      ? { type: 'Point' as const, coordinates: ring[0] }
      : { type: 'Polygon' as const, coordinates: [[...ring, ring[0]]] }
  const area = useApi<AreaData>('area', w.lang, geometry && { ...params, geometry }, !!geometry)

  // On a phone the result is far below the map, so it is brought into view.
  useEffect(() => {
    if (shape.done) document.getElementById('area')?.scrollIntoView({ block: 'nearest' })
  }, [shape, area.data])

  return (
    <div className="space-y-4">
      {(mode !== 'select' || geometry) && (
        <Card title={w.t('area')} id="area">
          {!geometry ? (
            <div role="status">
              <Empty icon={mode === 'point' ? 'pin' : 'area'} text={shape.points.length ? w.t('areaDrawing', { count: shape.points.length }) : w.t('areaHint')} />
            </div>
          ) : (
            <Loaded query={area}>
              {(data) =>
                data.result?.value == null ? (
                  <Empty text={w.t('noDataChoice')} />
                ) : (
                  <div data-testid="area-result">
                    <p className="text-3xl font-semibold">{w.amount(data.result.value, data.unit, data.change)}</p>
                    <p className="text-sm">{rangeText(w, data.result, data.unit, data.change)}</p>
                    <p className="text-sm">{w.t('caption', { period: w.period(filters.period), scenario: w.t(filters.scenario), years: span })}</p>
                    {data.change && <p className="text-sm">{w.t('againstBaseline', { years: w.span(baseline_from, baseline_to) })}</p>}
                    <p className="my-2 text-sm text-muted">{w.t(ring.length === 1 ? 'pointNote' : 'areaNote')}</p>
                    <table className="w-full text-sm">
                      <thead>
                        <tr>
                          <th>{w.t('governorates')}</th>
                          <th>{w.t('share')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...data.regions]
                          .sort((a, b) => b.share - a.share)
                          .map((r) => (
                            <tr key={r.region}>
                              <td>{nameOf(r.region)}</td>
                              <td>{w.ltr(`${w.number(r.share * 100)}%`)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )
              }
            </Loaded>
          )}
        </Card>
      )}

      <Card title={w.t('compare')}>
        {filters.regions.length === 0 ? (
          <p className="text-sm text-muted">{`${w.t('wholeEgypt')}. ${w.t('pickHint')}`}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {filters.regions.map((code) => (
              <li key={code}>
                <Button className="rounded-full!" onClick={() => onRemove(code)} aria-label={w.t('remove', { name: nameOf(code) })}>
                  {nameOf(code)}
                  <Icon name="close" className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <h3 className="mt-4 text-sm font-semibold">{w.t('mapPeriod')}</h3>
        <p className="mb-2 text-sm text-muted">{`${w.t(filters.scenario)} · ${w.period(filters.period)} · ${span}\u00a0·\u00a0${w.ltr(unit)}`}</p>
        <Loaded query={facts}>
          {(data) =>
            !data.summary.length ? (
              <Empty text={w.t('noDataChoice')} />
            ) : (
              <ul className="space-y-2" data-testid="summary">
                {data.summary.map((s) => (
                  <li key={s.region} className="rounded-xl bg-sea p-3">
                    <p className="text-sm font-semibold">{title(s.region)}</p>
                    <p className="text-3xl font-semibold tracking-tight">{w.amount(s.value, data.unit, data.change)}</p>
                    <p className="text-sm text-muted">{rangeText(w, s, data.unit, data.change)}</p>
                    <dl className="mt-2 grid grid-cols-2 gap-2 border-t border-line pt-2 text-sm">
                      {(['lowest', 'highest'] as const).map((end) => (
                        <div key={end}>
                          <dt className="text-xs text-muted">{`${w.t(end === 'lowest' ? 'lowestYear' : 'highestYear')}: ${s[end].year}`}</dt>
                          <dd className="font-semibold">{w.amount(s[end].value, data.unit, data.change)}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </Card>

      <Card title={w.t('overTime')}>
        <Loaded query={series}>
          {(data) => (
            <>
              <ChartLegend scenarios={SCENARIOS.filter((s) => data.series.some((l) => l.scenario === s))} baseline={!filters.change && data.baselines.length > 0} />
              <p className="mb-2 text-sm text-muted">{`${w.period(filters.period)} · ${w.t('shadedYears')} (${span}). ${w.t('bandNote')}`}</p>
              <div className="space-y-3">
                {regions.map((code) => (
                  <SeriesChart key={code} data={data} region={code} title={title(code)} highlight={[from, to]} change={filters.change} />
                ))}
              </div>
            </>
          )}
        </Loaded>
      </Card>

      <Card title={w.t('quick')}>
        <p className="mb-2 text-sm text-muted">{w.t('quickNote', { scenario: w.t(filters.scenario), years: span })}</p>
        <Loaded query={facts}>
          {(data) => (
            <dl className="space-y-2 text-sm" data-testid="answers">
              {data.questions.map((q) => (
                <div key={q.id}>
                  <dt className="text-muted">{q.question}</dt>
                  <dd className="font-semibold">
                    {q.value === null
                      ? w.t('noData')
                      : `${q.answer.map((a) => (q.kind === 'region' ? nameOf(String(a)) : q.kind === 'month' ? w.period(String(a)) : a)).join(', ')}: ${w.amount(q.value, q.unit)}`}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </Loaded>
      </Card>
    </div>
  )
}
