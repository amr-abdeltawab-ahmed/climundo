/* Legend steps. */

/** The smallest of `steps` (1, 2, 2.5 or 5) times a power of ten that is at least `value`. */
export function nice(value: number, steps = [1, 2, 2.5, 5, 10]) {
  if (!(value > 0)) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  return steps.map((m) => m * power).find((step) => step >= value * (1 - 1e-9))!
}

const tidy = (n: number) => Math.round(n * 1e6) / 1e6

/** `colors` are CSS colours, from low to high. */
export type Scale = { edges: number[]; colors: string[] }

const ramp = (prefix: string, steps: number[]) => steps.map((i) => `var(--${prefix}-${i})`)

/**
 * Change. Mixed signs: seven steps around zero, the middle one neutral. One sign everywhere: only that side
 * of the ramp, in six equal steps over the data's range, so that differences between places still show.
 */
export function diverging(values: number[], prefix: string): Scale {
  const low = Math.min(...values)
  const high = Math.max(...values)
  if (!values.length || (low < 0 && high > 0)) {
    const step = nice(Math.max(0, ...values.map(Math.abs)) / 3.5)
    return { edges: [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((n) => tidy(n * step)), colors: ramp(prefix, [0, 1, 2, 3, 4, 5, 6]) }
  }
  const step = nice((high - low) / 6, [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10])
  const start = Math.floor(low / step) * step
  // Three colours on each side and the neutral one, with a half-way mix between each two; six of those seven are used.
  const side = ramp(prefix, high > 0 ? [3, 4, 5, 6] : [0, 1, 2, 3])
  const mixed = side.flatMap((color, i) => (i ? [`color-mix(in srgb, ${side[i - 1]}, ${color})`, color] : [color]))
  const colors = high > 0 ? mixed.slice(1) : mixed.slice(0, 6)
  return { edges: [1, 2, 3, 4, 5].map((i) => tidy(start + i * step)), colors }
}

/**
 * Values: six steps from low to high. Most of Egypt is close in temperature, so each step holds about as many
 * values as the next, with rounded edges. Totals such as rainfall are far more uneven, so their steps widen
 * towards the top (square spacing).
 */
export function sequential(values: number[], prefix: string, uneven = false): Scale {
  const sorted = values.length ? [...values].sort((a, b) => a - b) : [0, 1]
  const [low, high] = [sorted[0], sorted[sorted.length - 1]]
  let edges: number[] = []
  if (uneven) {
    edges = [1, 2, 3, 4, 5].map((i) => {
      const edge = Math.max(high, 1) * (i / 6) ** 2
      const unit = nice(edge) / 10
      return tidy(Math.round(edge / unit) * unit)
    })
  } else {
    const unit = nice((high - low) / 20)
    for (const i of [1, 2, 3, 4, 5]) {
      const edge = Math.round(sorted[Math.floor((i / 6) * sorted.length)] / unit) * unit
      edges.push(tidy(Math.max(edge, i > 1 ? edges[i - 2] + unit : edge)))
    }
  }
  return { edges, colors: ramp(prefix, [0, 1, 2, 3, 4, 5]) }
}

export const binOf = (value: number, { edges }: Scale) => edges.filter((edge) => value >= edge).length

/** Round tick positions covering low..high, for a chart axis. */
export function ticks(low: number, high: number, count = 4) {
  if (high === low) [low, high] = [low - 1, high + 1]
  const step = nice((high - low) / count)
  const first = Math.floor(low / step)
  const last = Math.ceil(high / step)
  return Array.from({ length: last - first + 1 }, (_, i) => tidy((first + i) * step))
}
