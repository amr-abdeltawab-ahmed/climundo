import type { Region } from '../api'

/* Equirectangular, with longitude shortened for Egypt's latitude. Geography is never mirrored. */
export const BOUNDS = { west: 23.6, east: 37.2, south: 21.6, north: 32 }
export const SCALE = 100
const STRETCH = Math.cos((27 * Math.PI) / 180)

export const project = ([lon, lat]: number[]): [number, number] => [
  (lon - BOUNDS.west) * STRETCH * SCALE,
  (BOUNDS.north - lat) * SCALE,
]

export const unproject = ([x, y]: number[]): [number, number] => [
  round(x / SCALE / STRETCH + BOUNDS.west),
  round(BOUNDS.north - y / SCALE),
]
const round = (n: number) => Math.round(n * 1e4) / 1e4

export const [WIDTH, HEIGHT] = project([BOUNDS.east, BOUNDS.south])

const polygons = ({ type, coordinates }: Region['geometry']) =>
  (type === 'Polygon' ? [coordinates] : coordinates) as number[][][][]

export const pathOf = (geometry: Region['geometry']) =>
  polygons(geometry)
    .flat()
    .map((ring) => 'M' + ring.map((p) => project(p).map((n) => n.toFixed(1)).join(' ')).join('L') + 'Z')
    .join('')
