import { useState } from 'react'
import type { Scenario, Series } from '../api'
import { useWords } from '../i18n'
import { ticks } from '../map/scale'
import { SCENARIOS } from '../state'
import { Empty, Icon } from '../ui'

const W = 440
const H = 230
const PAD = { axis: 44, far: 18, top: 18, bottom: 24 }
const STYLE: Record<Scenario, { stroke: string; dash?: string }> = {
  observed: { stroke: 'var(--ink)' },
  ssp245: { stroke: 'var(--ssp245)' },
  ssp370: { stroke: 'var(--ssp370)', dash: '7 4' },
}
const BASE = { stroke: 'var(--muted)', dash: '2 4' }

function Swatch({ stroke, dash }: { stroke: string; dash?: string }) {
  return (
    <svg width="26" height="8" aria-hidden="true">
      <line x1="0" x2="26" y1="4" y2="4" style={{ stroke }} strokeWidth="2.5" strokeDasharray={dash} />
    </svg>
  )
}

export function ChartLegend({ scenarios, baseline }: { scenarios: Scenario[]; baseline: boolean }) {
  const w = useWords()
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {scenarios.map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <Swatch {...STYLE[s]} />
          {w.t(s)}
        </li>
      ))}
      {baseline && (
        <li className="flex items-center gap-1.5">
          <Swatch {...BASE} />
          {w.t('baselineLine')}
        </li>
      )}
    </ul>
  )
}

type Props = { data: Series; region: string; title: string; highlight: [number, number]; change: boolean }

/** One region's observed values and scenarios. Every chart of a comparison has the same axes. */
export function SeriesChart({ data, region, title, highlight, change }: Props) {
  const w = useWords()
  const [picked, setPicked] = useState<number | null>(null)
  const lines = data.series.filter((s) => s.region === region)
  const baseline = change ? undefined : data.baselines.find((b) => b.region === region)?.value
  const everything = data.series.flatMap((s) => s.points)
  const years = everything.map((p) => p.year)
  if (!lines.length || !years.length) return <Empty text={w.t('noDataChoice')} />

  const first = Math.min(...years)
  const last = Math.max(...years)
  const yTicks = ticks(
    Math.min(...everything.map((p) => p.min ?? p.value), ...data.baselines.map((b) => (change ? 0 : b.value))),
    Math.max(...everything.map((p) => p.max ?? p.value), ...data.baselines.map((b) => (change ? 0 : b.value))),
  )
  const [low, high] = [yTicks[0], yTicks.at(-1)!]
  const rtl = w.lang === 'ar'
  // In right-to-left, time runs from right to left and the value axis is on the right.
  const x = (year: number) => {
    const across = PAD.axis + ((year - first) / (last - first || 1)) * (W - PAD.axis - PAD.far)
    return rtl ? W - across : across
  }
  const y = (value: number) => PAD.top + ((high - value) / (high - low)) * (H - PAD.top - PAD.bottom)
  const line = (points: { year: number; value: number }[]) => 'M' + points.map((p) => `${x(p.year)} ${y(p.value)}`).join('L')
  const known = [...new Set(lines.flatMap((s) => s.points.map((p) => p.year)))].sort((a, b) => a - b)
  const reading = picked === null ? [] : lines.flatMap((s) => s.points.filter((p) => p.year === picked).map((p) => ({ ...p, scenario: s.scenario })))
  const nearest = (year: number) => known.reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a))
  const step = (by: number) => {
    const at = picked === null ? (by > 0 ? -1 : known.length) : known.indexOf(picked)
    setPicked(known[Math.min(Math.max(at + by, 0), known.length - 1)])
  }
  const figure = (p: { value: number; min: number | null; max: number | null; models: number }) =>
    `${w.amount(p.value, data.unit, change)}${p.models > 1 ? ` (${w.number(p.min!, change)} – ${w.number(p.max!, change)})` : ''}`

  return (
    <figure data-testid={`chart-${region}`}>
      <figcaption className="text-sm font-semibold">
        {title} <span className="font-normal text-muted">({w.ltr(data.unit)})</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ direction: 'ltr' }}
        className="w-full"
        role="img"
        aria-label={`${title}. ${w.t('chartHelp')}`}
        tabIndex={0}
        onBlur={() => setPicked(null)}
        onPointerLeave={() => setPicked(null)}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          const at = ((event.clientX - box.left) / box.width) * W
          const across = ((rtl ? W - at : at) - PAD.axis) / (W - PAD.axis - PAD.far)
          setPicked(nearest(first + across * (last - first)))
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
          event.preventDefault()
          step((event.key === 'ArrowRight') !== rtl ? 1 : -1)
        }}
      >
        <rect x={Math.min(x(highlight[0]), x(highlight[1]))} width={Math.abs(x(highlight[1]) - x(highlight[0]))} y={PAD.top} height={H - PAD.top - PAD.bottom} style={{ fill: 'var(--sea)' }} />
        <g style={{ fill: 'var(--muted)', fontSize: 12 }}>
          {yTicks.map((tick) => (
            <g key={tick}>
              <line x1={x(first)} x2={x(last)} y1={y(tick)} y2={y(tick)} style={{ stroke: 'var(--line)' }} />
              <text x={rtl ? W - PAD.axis + 6 : PAD.axis - 6} y={y(tick) + 4} textAnchor={rtl ? 'start' : 'end'}>
                {w.number(tick, change)}
              </text>
            </g>
          ))}
          {ticks(first, last, 4)
            .filter((year) => year >= first && year <= last)
            .map((year) => (
              <text key={year} x={x(year)} y={H - 6} textAnchor="middle">
                {year}
              </text>
            ))}
        </g>
        {baseline !== undefined && <line x1={x(first)} x2={x(last)} y1={y(baseline)} y2={y(baseline)} style={{ stroke: BASE.stroke }} strokeWidth="1.5" strokeDasharray={BASE.dash} />}
        {lines.map(({ scenario, points }) => (
          <g key={scenario}>
            {points.some((p) => p.models > 1) && (
              <path d={`${line(points.map((p) => ({ year: p.year, value: p.max! })))}L${line(points.map((p) => ({ year: p.year, value: p.min! })).reverse()).slice(1)}Z`} style={{ fill: STYLE[scenario].stroke }} fillOpacity="0.18" />
            )}
            <path d={line(points)} fill="none" style={{ stroke: STYLE[scenario].stroke }} strokeWidth="2" strokeDasharray={STYLE[scenario].dash} strokeLinejoin="round" />
          </g>
        ))}
        {picked !== null && (
          <g>
            <line x1={x(picked)} x2={x(picked)} y1={PAD.top} y2={H - PAD.bottom} style={{ stroke: 'var(--muted)' }} />
            {reading.map((p) => (
              <circle key={p.scenario} cx={x(picked)} cy={y(p.value)} r="4" style={{ fill: STYLE[p.scenario].stroke, stroke: 'var(--panel)' }} strokeWidth="2" />
            ))}
          </g>
        )}
      </svg>
      <p aria-live="polite" className="min-h-10 text-sm">
        {picked !== null && `${picked}: ${reading.map((p) => `${w.t(p.scenario).split(/[,،]/)[0]} ${figure(p)}`).join(' · ')}`}
      </p>
      <details className="text-sm">
        <summary className="flex cursor-pointer list-none items-center gap-1 rounded-lg py-1 text-accent">
          <Icon name="down" />
          {w.t('table')}
        </summary>
        <div className="mt-1 max-h-64 overflow-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th>{w.t('year')}</th>
                {SCENARIOS.filter((s) => lines.some((l) => l.scenario === s)).map((s) => (
                  <th key={s}>{w.t(s).split(/[,،]/)[0]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {known.map((year) => (
                <tr key={year}>
                  <td>{year}</td>
                  {SCENARIOS.filter((s) => lines.some((l) => l.scenario === s)).map((s) => {
                    const point = lines.find((l) => l.scenario === s)!.points.find((p) => p.year === year)
                    return <td key={s}>{point ? figure(point) : '—'}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}
