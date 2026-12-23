import { useWords } from '../i18n'
import type { Scale } from './scale'

export function legendLabels(w: ReturnType<typeof useWords>, { edges }: Scale, signed: boolean) {
  // Two decimals, so that an edge such as 1.35 is not printed as 1.4.
  const n = (value: number) => w.number(value, signed, 2)
  return [
    w.t('below', { value: n(edges[0]) }),
    ...edges.slice(1).map((edge, i) => w.t('between', { from: n(edges[i]), to: n(edge) })),
    w.t('above', { value: n(edges[edges.length - 1]) }),
  ]
}

export function Legend({ scale, unit, signed, note }: { scale: Scale; unit: string; signed: boolean; note?: string }) {
  const w = useWords()
  const labels = legendLabels(w, scale, signed)
  return (
    <div data-testid="legend">
      <p className="mb-1 text-sm text-muted">{w.t('legend', { unit: w.ltr(unit) })}</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {scale.colors.map((color, i) => (
          <li key={color} className="flex items-center gap-1.5">
            <span className="h-3.5 w-6 rounded-sm border border-line" style={{ background: color }} />
            {labels[i]}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="h-3.5 w-6 rounded-sm border border-line" style={{ background: 'repeating-linear-gradient(45deg, var(--muted) 0 2px, var(--panel) 2px 5px)' }} />
          {w.t('noData')}
        </li>
      </ul>
      {note && <p className="mt-1 text-sm text-muted">{note}</p>}
    </div>
  )
}
