import { defineConfig } from '@playwright/test'

// Dedicated ports keep browser tests separate from the user's running instance.
const api = 'http://127.0.0.1:18008'
const baseURL = 'http://127.0.0.1:15173'

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: { baseURL, browserName: 'chromium', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'npm run api -- --port 18008',
      url: api + '/api/subscribers',
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -- --port 15173',
      env: { API_TARGET: api },
      url: baseURL,
      reuseExistingServer: false,
    },
  ],
})
