import { defineConfig } from '@playwright/test'

// Runs against a started instance, for example the one from docker compose.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'node_modules/.tmp/e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: { baseURL: process.env.E2E_URL ?? 'http://localhost:8080', locale: 'en-GB' },
})
