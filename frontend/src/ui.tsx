import type { UseQueryResult } from '@tanstack/react-query'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import type { Spread } from './api'
import { useWords, type Words } from './i18n'

const ICONS = {
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c-6 5-6 13 0 18M12 3c6 5 6 13 0 18',
  delta: 'M12 4l9 15H3z',
  compare: 'M5 20V10M12 20V4M19 20v-7',
  pin: 'M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11M12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  area: 'M5 7l9-3 5 9-7 7-8-4z',
  check: 'M5 12l5 5 9-10',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  close: 'M6 6l12 12M18 6L6 18',
  download: 'M12 3v12M7 11l5 5 5-5M4 20h16',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10',
  sliders: 'M4 7h10M18 7h2M14 5v4M4 17h4M12 17h8M8 15v4',
  alert: 'M12 4l9 16H3zM12 10v4M12 17v.5',
  empty: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  sort: 'M7 4v16M3 16l4 4 4-4M14 6h7M14 12h5M14 18h3',
  down: 'M6 9l6 6 6-6',
}

export function Icon({ name, className = 'size-4' }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 fill-none stroke-current stroke-[1.75] ${className}`} strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  )
}

export const CONTROL = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3 text-sm active:translate-y-px disabled:pointer-events-none disabled:opacity-40'

export function Button({ active, icon, className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; icon?: keyof typeof ICONS }) {
  const look = active || props['aria-pressed'] ? 'border-accent bg-accent text-on-accent' : 'border-line bg-panel hover:border-muted hover:bg-sea'
  return (
    <button type="button" {...props} className={`${CONTROL} ${look} ${className}`}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  )
}

export function Select(props: { label: string; value: string | number; options: [string | number, string][]; onChange: (value: string) => void; className?: string }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 text-xs font-semibold text-muted ${props.className ?? ''}`}>
      {props.label}
      <span className="relative font-normal text-ink">
        <select value={props.value} onChange={(event) => props.onChange(event.target.value)}>
          {props.options.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
        <Icon name="down" className="pointer-events-none absolute end-2.5 top-3 size-4 text-muted" />
      </span>
    </label>
  )
}

export function Card({ title, children, ...rest }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section {...rest} className="card p-4 sm:p-5">
      <h2 className="mb-3">{title}</h2>
      {children}
    </section>
  )
}

/** Nothing to show yet, and what would put something here. */
export function Empty({ text, icon = 'empty' }: { text: string; icon?: keyof typeof ICONS }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
      <Icon name={icon} className="size-8" />
      <p>{text}</p>
    </div>
  )
}

/** Loading and error states of one request; the children are drawn once there is data. */
export function Loaded<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  const { t } = useWords()
  if (query.data !== undefined) return <>{children(query.data)}</>
  if (query.isError)
    return (
      <div role="alert" className="flex flex-col items-center gap-3 px-4 py-6 text-center text-bad">
        <Icon name="alert" className="size-8" />
        <p>{query.error.message || t('failed')}</p>
        <Button className="text-ink" onClick={() => query.refetch()}>{t('retry')}</Button>
      </div>
    )
  return (
    <div role="status" className="animate-pulse space-y-3 py-2 motion-reduce:animate-none">
      <span className="sr-only">{t('loading')}</span>
      <div className="h-6 w-2/5 rounded-md bg-line/60" />
      <div className="h-32 rounded-xl bg-line/60" />
      <div className="h-4 w-4/5 rounded-md bg-line/60" />
    </div>
  )
}

/** "model range 1.2 °C to 2 °C", only where there is more than one model. */
export const rangeText = (w: Words, value: Spread, unit: string, signed = false) =>
  value.models > 1 && value.min !== null && value.max !== null
    ? w.t('modelRange', { range: `\u2066${w.number(value.min, signed)} – ${w.number(value.max, signed)} ${unit}\u2069` })
    : ''
