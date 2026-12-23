import type { Coverage, Meta, Scenario } from './api'

export const SCENARIOS: Scenario[] = ['observed', 'ssp245', 'ssp370']
export const PERIODS = ['annual', 'djf', 'mam', 'jja', 'son', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']
export const BASELINE = { from: 1995, to: 2014 }
const KEYS = ['p', 's', 't', 'from', 'to', 'change', 'bf', 'bt', 'r']

export type Filters = {
  parameter: string
  scenario: Scenario
  period: string
  /** null: the default years of the scenario. */
  from: number | null
  to: number | null
  change: boolean
  baselineFrom: number
  baselineTo: number
  regions: string[]
}

/** Variables that have both observations and projections; nothing else is offered. */
export const available = (meta: Meta) =>
  meta.parameters
    .filter((p) => ['observed', 'ssp245'].every((s) => meta.coverage.some((c) => c.parameter === p.code && c.scenario === s)))
    // Temperature first: it is the variable most people come for.
    .sort((a, b) => Number(b.code === 'tas') - Number(a.code === 'tas'))

export function years(meta: Meta, parameter: string, scenario: Coverage['scenario']): [number, number] {
  const rows = meta.coverage.filter((c) => c.parameter === parameter && c.scenario === scenario)
  return [Math.min(...rows.map((c) => c.from)), Math.max(...rows.map((c) => c.to))]
}

/** Baseline years need observations and, for projections, each model's own historical run. */
export function baselineYears(meta: Meta, parameter: string): [number, number] {
  const [a, b] = years(meta, parameter, 'observed')
  const [c, d] = years(meta, parameter, 'historical')
  return [Math.max(a, c), Math.min(b, d)]
}

export function defaultYears(meta: Meta, parameter: string, scenario: Scenario, change: boolean): [number, number] {
  const [first, last] = years(meta, parameter, scenario)
  // Observed change over the baseline years themselves would be zero everywhere: show the latest 20 instead.
  const [from, to] = scenario !== 'observed' ? [2041, 2060] : change ? [last - 19, last] : [BASELINE.from, BASELINE.to]
  return from >= first && to <= last ? [from, to] : [first, last]
}

export function mapYears(meta: Meta, f: Filters, scenario = f.scenario): [number, number] {
  const [from, to] = defaultYears(meta, f.parameter, scenario, f.change)
  return scenario === f.scenario ? [f.from ?? from, f.to ?? to] : [from, to]
}

/** Reads the address bar. Anything unusable is replaced by the default and listed in `bad`. */
export function parse(search: URLSearchParams, meta: Meta, codes: string[]) {
  const bad: string[] = []
  const pick = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
    const value = search.get(key)
    if (value === null) return fallback
    if ((allowed as readonly string[]).includes(value)) return value as T
    bad.push(key)
    return fallback
  }
  const year = (key: string, [first, last]: [number, number]) => {
    const value = search.get(key)
    if (value === null) return null
    if (/^\d{4}$/.test(value) && +value >= first && +value <= last) return +value
    bad.push(key)
    return null
  }

  for (const key of new Set(search.keys())) if (!KEYS.includes(key)) bad.push(key)
  const parameters = available(meta).map((p) => p.code)
  const parameter = pick('p', parameters, parameters[0])
  const scenario = pick('s', SCENARIOS, 'observed')
  const period = pick('t', PERIODS, 'annual')
  const change = pick('change', ['0', '1'], '0') === '1'

  const covered = years(meta, parameter, scenario)
  let from = year('from', covered)
  let to = year('to', covered)
  const [defaultFrom, defaultTo] = defaultYears(meta, parameter, scenario, change)
  if ((from ?? defaultFrom) > (to ?? defaultTo)) {
    bad.push('from', 'to')
    from = to = null
  }

  const allowed = baselineYears(meta, parameter)
  let baselineFrom = year('bf', allowed) ?? Math.max(BASELINE.from, allowed[0])
  let baselineTo = year('bt', allowed) ?? Math.min(BASELINE.to, allowed[1])
  if (baselineFrom > baselineTo) {
    bad.push('bf', 'bt')
    baselineFrom = Math.max(BASELINE.from, allowed[0])
    baselineTo = Math.min(BASELINE.to, allowed[1])
  }

  const asked = (search.get('r') ?? '').split(',').filter(Boolean)
  const regions = [...new Set(asked.filter((code) => code !== 'EG' && codes.includes(code)))].slice(0, 4)
  if (regions.length !== asked.length) bad.push('r')

  const filters: Filters = { parameter, scenario, period, from, to, change, baselineFrom, baselineTo, regions }
  return { filters, bad: [...new Set(bad)] }
}

/** The shortest address for these filters. */
export function toSearch(f: Filters, meta: Meta): URLSearchParams {
  const search = new URLSearchParams()
  if (f.parameter !== available(meta)[0].code) search.set('p', f.parameter)
  if (f.scenario !== 'observed') search.set('s', f.scenario)
  if (f.period !== 'annual') search.set('t', f.period)
  if (f.from !== null) search.set('from', String(f.from))
  if (f.to !== null) search.set('to', String(f.to))
  if (f.change) search.set('change', '1')
  if (f.baselineFrom !== BASELINE.from) search.set('bf', String(f.baselineFrom))
  if (f.baselineTo !== BASELINE.to) search.set('bt', String(f.baselineTo))
  if (f.regions.length) search.set('r', f.regions.join(','))
  return search
}

/** The filters as the API names them. */
export function apiParams(meta: Meta, f: Filters, scenario = f.scenario) {
  const [from, to] = mapYears(meta, f, scenario)
  return {
    parameter: f.parameter,
    period: f.period,
    change: f.change,
    baseline_from: f.baselineFrom,
    baseline_to: f.baselineTo,
    scenario,
    from,
    to,
  }
}

export function query(params: Record<string, string | number | boolean | (string | number)[]>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) for (const one of [value].flat()) search.append(key, String(one))
  return search.toString()
}
