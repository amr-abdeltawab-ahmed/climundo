import { describe, expect, it } from 'vitest'
import { HEIGHT, pathOf, project, unproject, WIDTH } from './project'

describe('projection', () => {
  it('puts north up, east right and shortens longitude for the latitude', () => {
    expect(project([23.6, 32])).toEqual([0, 0])
    const [x, y] = project([24.6, 31])
    expect(x).toBeCloseTo(89.1, 1)
    expect(y).toBeCloseTo(100)
    expect(WIDTH / HEIGHT).toBeGreaterThan(1)
  })
  it('comes back to the same longitude and latitude', () => {
    expect(unproject(project([31.2357, 30.0444]))).toEqual([31.2357, 30.0444])
  })
  it('closes every ring of a multipolygon', () => {
    const ring = [[30, 30], [31, 30], [31, 31], [30, 30]]
    const path = pathOf({ type: 'MultiPolygon', coordinates: [[ring], [ring]] })
    expect(path.match(/M/g)).toHaveLength(2)
    expect(path.match(/Z/g)).toHaveLength(2)
  })
})
