import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Region } from '../api'
import { useWords } from '../i18n'
import { Button } from '../ui'
import { BOUNDS, HEIGHT, pathOf, project, unproject, WIDTH } from './project'

export type Mode = 'select' | 'point' | 'draw'
export type Shape = { points: number[][]; done: boolean }
export const emptyShape: Shape = { points: [], done: false }
const DELTA = { x: project([29.4, 31.7])[0], y: project([29.4, 31.7])[1], zoom: 3.6 }

type Props = {
  regions: Region[]
  fill: (code: string) => string
  describe: (code: string) => string
  selected: string[]
  mode: Mode
  shape: Shape
  onToggle: (code: string) => void
  onShape: (shape: Shape) => void
}

export function EgyptMap({ regions, fill, describe, selected, mode, shape, onToggle, onShape }: Props) {
  const w = useWords()
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 })
  const [hover, setHover] = useState<string | null>(null)
  const [cursor, setCursor] = useState(project([31, 27]))
  const [focused, setFocused] = useState(false)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const size = { width: WIDTH / view.zoom, height: HEIGHT / view.zoom }
  const unit = 1 / view.zoom

  const clamp = (x: number, y: number, zoom: number) => ({
    zoom,
    x: Math.min(Math.max(x, 0), WIDTH - WIDTH / zoom),
    y: Math.min(Math.max(y, 0), HEIGHT - HEIGHT / zoom),
  })
  const zoomBy = (factor: number) => {
    const zoom = Math.min(Math.max(view.zoom * factor, 1), 8)
    setView(clamp(view.x + size.width / 2 - WIDTH / zoom / 2, view.y + size.height / 2 - HEIGHT / zoom / 2, zoom))
  }

  function place(at: number[]) {
    const position = unproject(at)
    if (mode === 'point') onShape({ points: [position], done: true })
    else onShape({ points: [...(shape.done ? [] : shape.points), position].slice(0, 200), done: false })
  }

  /** The pointer's position in map units, whatever size the map is drawn at. */
  function locate(event: PointerEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM()!.inverse()
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix)
    return [x, y]
  }

  function release(event: PointerEvent<SVGSVGElement>) {
    const moved = drag.current?.moved
    drag.current = null
    if (moved) return
    if (mode === 'select') {
      const code = (event.target as SVGElement).dataset.code
      if (code) onToggle(code)
    } else place(locate(event))
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    setHover((event.target as SVGElement).dataset.code ?? null)
    const start = drag.current
    if (!start || view.zoom === 1) return
    const scale = event.currentTarget.getScreenCTM()!.a
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (!start.moved && Math.hypot(dx, dy) < 6) return
    drag.current = { x: event.clientX, y: event.clientY, moved: true }
    setView(clamp(view.x - dx / scale, view.y - dy / scale, view.zoom))
  }

  function keys(event: KeyboardEvent) {
    const step = (event.shiftKey ? 60 : 12) * unit
    const by: Record<string, number[]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    if (mode !== 'select' && by[event.key]) {
      const next = [cursor[0] + by[event.key][0], cursor[1] + by[event.key][1]] as [number, number]
      setCursor(next)
      // Keep the crosshair in view.
      if (next[0] < view.x || next[0] > view.x + size.width || next[1] < view.y || next[1] > view.y + size.height)
        setView(clamp(next[0] - size.width / 2, next[1] - size.height / 2, view.zoom))
    } else if (mode !== 'select' && (event.key === 'Enter' || event.key === ' ')) place(cursor)
    else if (mode === 'draw' && event.key === 'Backspace') onShape({ points: shape.points.slice(0, -1), done: false })
    else return
    event.preventDefault()
  }

  const corners = shape.points.map(project)
  const degrees = (from: number, to: number) => Array.from({ length: Math.floor((to - from) / 2) + 1 }, (_, i) => from + i * 2)

  return (
    <div>
      <div className="relative overflow-hidden rounded-xl bg-sea" dir="ltr">
        <svg
          data-testid="map"
          className={`block h-[50vh] max-h-[760px] min-h-80 w-full select-none lg:h-[calc(100vh-24rem)] lg:min-h-96 ${view.zoom > 1 ? 'touch-none' : ''} ${mode === 'select' ? '' : 'cursor-crosshair'}`}
          viewBox={`${view.x} ${view.y} ${size.width} ${size.height}`}
          role="application"
          aria-label={`${w.t('mapLabel')} ${mode === 'select' ? '' : w.t('mapKeys')}`}
          tabIndex={mode === 'select' ? -1 : 0}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={keys}
          onPointerDown={(event) => (drag.current = { x: event.clientX, y: event.clientY, moved: false })}
          onPointerMove={move}
          onPointerUp={release}
          onPointerLeave={() => {
            drag.current = null
            setHover(null)
          }}
        >
          <defs>
            <pattern id="hatch" width={8 * unit} height={8 * unit} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width={8 * unit} height={8 * unit} style={{ fill: 'var(--panel)' }} />
              <line y2={8 * unit} style={{ stroke: 'var(--muted)', strokeWidth: 3 * unit }} />
            </pattern>
          </defs>
          {/* A graticule: every two degrees, labelled on the edges. */}
          <g className="max-sm:[&_text]:hidden" style={{ stroke: 'var(--line)', fill: 'var(--muted)', fontSize: 14 * unit }}>
            {degrees(26, BOUNDS.east).map((lon) => {
              const [x] = project([lon, 0])
              return (
                <g key={lon}>
                  <line x1={x} x2={x} y1={0} y2={HEIGHT} strokeWidth={unit} />
                  <text x={x + 4 * unit} y={view.y + size.height - 6 * unit} stroke="none">{`${lon}°E`}</text>
                </g>
              )
            })}
            {degrees(24, BOUNDS.north - 1).map((lat) => {
              const [, y] = project([0, lat])
              return (
                <g key={lat}>
                  <line y1={y} y2={y} x1={0} x2={WIDTH} strokeWidth={unit} />
                  {/* On the right edge: the zoom buttons cover the left one. */}
                  <text x={view.x + size.width - 6 * unit} y={y - 4 * unit} textAnchor="end" stroke="none">{`${lat}°N`}</text>
                </g>
              )
            })}
          </g>
          <g style={{ stroke: 'var(--panel)' }} strokeWidth={0.8 * unit} strokeLinejoin="round">
            {regions.map(({ properties: { code }, geometry }) => (
              <path key={code} data-code={code} d={pathOf(geometry)} style={{ fill: fill(code) }} />
            ))}
          </g>
          <g fill="none" pointerEvents="none" strokeLinejoin="round">
            {regions
              .filter((r) => selected.includes(r.properties.code) || r.properties.code === hover)
              .map((r) => (
                <path key={r.properties.code} d={pathOf(r.geometry)} style={{ stroke: 'var(--ink)' }} strokeWidth={(r.properties.code === hover ? 2 : 3) * unit} />
              ))}
          </g>
          <g pointerEvents="none" style={{ stroke: 'var(--ink)', fill: 'var(--ink)' }} strokeWidth={2.5 * unit}>
            {corners.length > 1 && (
              <polyline points={[...corners, ...(shape.done ? [corners[0]] : [])].join(' ')} fillOpacity={shape.done ? 0.08 : 0} />
            )}
            {corners.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r={5 * unit} style={{ fill: 'var(--panel)' }} />
            ))}
            {mode !== 'select' && focused && (
              <path d={`M${cursor[0] - 14 * unit} ${cursor[1]}h${28 * unit}M${cursor[0]} ${cursor[1] - 14 * unit}v${28 * unit}`} />
            )}
          </g>
        </svg>
        {hover && (
          <p dir="auto" className="pointer-events-none absolute right-3 top-3 max-w-[70%] rounded-lg border border-line bg-panel px-3 py-2 text-sm shadow-lg">
            {describe(hover)}
          </p>
        )}
        <div className="no-print absolute bottom-3 left-3 flex gap-1.5 sm:bottom-auto sm:top-3 sm:flex-col [&_button]:size-10 [&_button]:px-0 [&_button]:shadow-sm">
          <Button icon="plus" onClick={() => zoomBy(1.6)} disabled={view.zoom >= 8} aria-label={w.t('zoomIn')} title={w.t('zoomIn')} />
          <Button icon="minus" onClick={() => zoomBy(1 / 1.6)} disabled={view.zoom <= 1} aria-label={w.t('zoomOut')} title={w.t('zoomOut')} />
          <Button icon="globe" onClick={() => setView({ x: 0, y: 0, zoom: 1 })} aria-label={w.t('wholeCountry')} title={w.t('wholeCountry')} />
          <Button icon="delta" onClick={() => setView(clamp(DELTA.x, DELTA.y, DELTA.zoom))} aria-label={w.t('delta')} title={w.t('delta')} />
        </div>
      </div>
    </div>
  )
}
