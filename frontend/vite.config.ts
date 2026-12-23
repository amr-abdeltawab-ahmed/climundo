import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The content security policy allows files from this origin only, so nothing is inlined as data:.
  build: { assetsInlineLimit: 0 },
  test: { include: ['src/**/*.test.ts'] },
})
