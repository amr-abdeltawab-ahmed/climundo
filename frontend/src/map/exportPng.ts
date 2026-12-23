import type { Region } from '../api'
import { HEIGHT, pathOf, WIDTH } from './project'

type Picture = {
  rtl: boolean
  title: string
  subtitle: string[]
  legend: [string, string][]
  noData: string
  notes: string[]
  regions: Region[]
  fill: (code: string) => string | null
}

/** Draws the whole country with its title, legend and source notes, in the current theme's colours. */
export function exportPng(picture: Picture) {
  const styles = getComputedStyle(document.body)
  // light-dark() is only resolved on a real element, so each variable is read through one.
  const probe = document.body.appendChild(document.createElement('i'))
  const color = (name: string) => {
    probe.style.color = name
    return getComputedStyle(probe).color
  }
  const margin = 40
  const width = 1200
  const content = width - 2 * margin
  const mapScale = content / WIDTH
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')!

  const font = (size: number, weight = 400) => `${weight} ${size}px ${styles.fontFamily}`
  function wrap(text: string, size: number) {
    context.font = font(size)
    const lines = ['']
    for (const word of text.split(' ')) {
      const longer = `${lines.at(-1)} ${word}`.trim()
      if (context.measureText(longer).width > content && lines.at(-1)) lines.push(word)
      else lines[lines.length - 1] = longer
    }
    return lines
  }
  const subtitle = picture.subtitle.flatMap((line) => wrap(line, 24))
  const notes = picture.notes.flatMap((line) => wrap(line, 18))
  const top = 100 + subtitle.length * 34
  const legendTop = top + HEIGHT * mapScale + 30
  const rows = Math.ceil((picture.legend.length + 1) / 3)
  canvas.width = width
  canvas.height = legendTop + rows * 36 + notes.length * 26 + margin

  context.fillStyle = color('var(--panel)')
  context.fillRect(0, 0, width, canvas.height)
  context.direction = picture.rtl ? 'rtl' : 'ltr'
  context.textAlign = 'start'
  const startX = picture.rtl ? width - margin : margin
  const text = (value: string, x: number, y: number, size: number, ink = 'var(--ink)', weight = 400) => {
    context.font = font(size, weight)
    context.fillStyle = color(ink)
    context.fillText(value, x, y)
  }
  text(picture.title, startX, 64, 36, 'var(--ink)', 600)
  subtitle.forEach((line, i) => text(line, startX, 104 + i * 34, 24, 'var(--muted)'))

  context.save()
  context.translate(margin, top)
  context.scale(mapScale, mapScale)
  context.fillStyle = color('var(--sea)')
  context.fillRect(0, 0, WIDTH, HEIGHT)
  context.strokeStyle = color('var(--muted)')
  context.lineWidth = 0.8
  for (const region of picture.regions) {
    const path = new Path2D(pathOf(region.geometry))
    const name = picture.fill(region.properties.code)
    context.fillStyle = color(name ?? 'var(--line)')
    context.fill(path)
    context.stroke(path)
  }
  context.restore()

  const entries: [string | null, string][] = [...picture.legend, [null, picture.noData]]
  entries.forEach(([name, label], i) => {
    const column = (i % 3) * (content / 3)
    const y = legendTop + Math.floor(i / 3) * 36
    const x = picture.rtl ? width - margin - column - 36 : margin + column
    context.fillStyle = color(name ?? 'var(--line)')
    context.fillRect(x, y, 36, 22)
    context.strokeRect(x, y, 36, 22)
    text(label, picture.rtl ? x - 10 : x + 46, y + 18, 20)
  })
  notes.forEach((line, i) => text(line, startX, legendTop + rows * 36 + 24 + i * 26, 18, 'var(--muted)'))
  probe.remove()

  canvas.toBlob((blob) => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob!)
    link.download = 'climundo-map.png'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  })
}
