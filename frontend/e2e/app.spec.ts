import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

// One flow against a running stack with the demo data: the map, the Arabic view and a download.
const clean = async (page: Page, id: string) => (await page.getByTestId(id).innerText()).replace(/[\u2066\u2069]/g, '')
const one = (n: number) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }).format(n)

test('map, Arabic view and download agree with the API', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('pageerror', (error) => problems.push(String(error)))
  const cairo = async (query: string) => {
    const data = await (await page.request.get(`/api/map?${query}`)).json()
    return one(data.values.find((v: { region: string }) => v.region === 'EGY.001').value)
  }

  await page.goto('/')
  const observed = await cairo('parameter=tas&from=1995&to=2014')
  await expect.poll(() => clean(page, 'value-EGY.001')).toBe(`${observed} °C`)
  await page.getByLabel('Scenario').selectOption('ssp370')
  const projected = await cairo('parameter=tas&scenario=ssp370&from=2041&to=2060')
  await expect.poll(() => clean(page, 'value-EGY.001')).toBe(`${projected} °C`)
  expect(projected).not.toBe(observed)

  await page.getByRole('button', { name: 'العربية' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('متوسط درجة الحرارة')
  await expect.poll(() => clean(page, 'value-EGY.001')).toBe(`${projected} °C`)

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByText('CSV، القيم السنوية').click()])
  const csv = (await readFile(await download.path())).toString()
  expect(csv).toContain('EGY.001,Cairo')
  expect(csv).toContain('ssp370')
  expect(problems).toEqual([])
})
