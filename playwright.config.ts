import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: 'http://localhost:4173',
    hasTouch: true,
    locale: 'he-IL',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    port: 4173,
  },
  projects: [
    // WebKit הוא המנוע של כל הדפדפנים באייפד
    { name: 'ipad-portrait', testMatch: /app|cloud/, use: { ...devices['Desktop Safari'], viewport: { width: 820, height: 1180 }, hasTouch: true } },
    { name: 'ipad-landscape', testMatch: /app|cloud/, use: { ...devices['Desktop Safari'], viewport: { width: 1180, height: 820 }, hasTouch: true } },
    { name: 'offline', testMatch: /offline/, use: { ...devices['Desktop Chrome'], viewport: { width: 820, height: 1180 } } },
  ],
})
