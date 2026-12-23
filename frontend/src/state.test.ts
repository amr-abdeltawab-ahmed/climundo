import { describe, expect, it } from 'vitest'
import type { Coverage, Meta } from './api'
import { apiParams, available, parse, toSearch } from './state'

const rows = (parameter: string, scenario: Coverage['scenario'], from: number, to: number) => ({ parameter, scenario, model: 'm', from, to })
const meta = {
  parameters: ['pr', 'tas', 'tasmax'].map((code) => ({ code })),
  coverage: ['pr', 'tas'].flatMap((p) => [
    rows(p, 'observed', 1981, 2025),
    rows(p, 'historical', 1994, 2014),
    rows(p, 'ssp245', 2040, 2060),
    rows(p, 'ssp370', 2040, 2060),
  ]),
} as Meta
const codes = ['EGY.001', 'EGY.002', 'EGY.003', 'EGY.004', 'EGY.005']
const read = (search: string) => parse(new URLSearchParams(search), meta, codes)

describe('filters in the address', () => {
  it('has defaults and offers only variables with data, temperature first', () => {
    expect(available(meta).map((p) => p.code)).toEqual(['tas', 'pr'])
    const { filters, bad } = read('')
    expect(bad).toEqual([])
    expect(filters).toMatchObject({ parameter: 'tas', scenario: 'observed', period: 'annual', change: false, regions: [] })
    expect(apiParams(meta, filters)).toMatchObject({ from: 1995, to: 2014, baseline_from: 1995, baseline_to: 2014 })
    expect(apiParams(meta, filters, 'ssp370')).toMatchObject({ from: 2041, to: 2060 })
  })
  it('writes back only what differs from the defaults', () => {
    const address = 'p=pr&s=ssp370&t=djf&from=2050&change=1&bf=2000&r=EGY.001%2CEGY.002'
    expect(toSearch(read(address).filters, meta).toString()).toBe(address)
    expect(toSearch(read('p=tas&s=observed').filters, meta).toString()).toBe('')
  })
  it('falls back and names every bad parameter', () => {
    const { filters, bad } = read('p=tasmax&s=rcp85&t=13&from=1700&bt=2030&r=EG,EGY.001,nowhere&x=1')
    expect(bad.sort()).toEqual(['bt', 'from', 'p', 'r', 's', 't', 'x'])
    expect(filters).toMatchObject({ parameter: 'tas', scenario: 'observed', period: 'annual', from: null, regions: ['EGY.001'] })
  })
})
