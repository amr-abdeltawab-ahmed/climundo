import { useQuery } from '@tanstack/react-query'
import type { Lang } from './i18n'

export type Scenario = 'observed' | 'ssp245' | 'ssp370'
export type Parameter = { code: string; name_en: string; name_ar: string; unit: string; annual_rule: 'mean' | 'sum' }
export type Coverage = { parameter: string; scenario: Scenario | 'historical'; model: string; from: number; to: number }
export type Meta = {
  parameters: Parameter[]
  coverage: Coverage[]
  models: string[]
  sources: { name: string; licence: string; url: string }[]
  imports: { file: string; status: string; rows: number; error: string | null; finished_at: string }[]
}
export type Region = {
  properties: { code: string; name_en: string; name_ar: string }
  geometry: { type: 'MultiPolygon' | 'Polygon'; coordinates: number[][][][] | number[][][] }
}
/** A mean across models with the range between them. */
export type Spread = { value: number | null; min: number | null; max: number | null; models: number }
export type Value = Spread & { region: string; years: number; percent?: number | null }
type Echo = { parameter: string; unit: string; change: boolean; from: number; to: number }
export type MapData = Echo & { values: Value[] }
export type Series = {
  unit: string
  series: { region: string; scenario: Scenario; points: (Spread & { year: number; value: number })[] }[]
  baselines: { region: string; value: number }[]
}
export type Facts = Echo & {
  summary: (Value & { lowest: { year: number; value: number }; highest: { year: number; value: number } })[]
  questions: { id: string; question: string; unit: string; kind: 'month' | 'year' | 'region'; answer: (string | number)[]; value: number | null }[]
}
export type Geometry = { type: 'Point'; coordinates: number[] } | { type: 'Polygon'; coordinates: number[][][] }
export type AreaData = Echo & { regions: { region: string; share: number }[]; result: (Spread & { years: number }) | null }

export class ApiError extends Error {}

export async function request<T>(path: string, lang: Lang, body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Accept-Language': lang, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await response.json().catch(() => null)
  // nginx answers a rate limit itself, without a JSON body; the caller shows its own words for that.
  if (!response.ok || data === null) throw new ApiError(data?.message ?? '')
  return data as T
}

export const useApi = <T>(path: string, lang: Lang, body?: unknown, enabled = true) =>
  useQuery({ queryKey: [path, lang, body], queryFn: () => request<T>(path, lang, body), enabled })
