// The browser tests and the screenshots. `pnpm test:browser` runs them; `pnpm shots` runs them and
// writes the pictures into each feature's `__screenshots__` folder. How to add one:
// tests/browser/harness.ts.
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testMatch: ['tests/browser/**/*.spec.ts', 'src/app/**/*.browser.ts'],
  // What git ignores is not looked at, other checkouts under .claude/worktrees/ among it.
  respectGitIgnore: true,
  globalSetup: './tests/browser/servers.ts',
  outputDir: 'test-results/browser',
  reporter: [['list']],
  // One database stands behind every test, so they take turns.
  workers: 1,
  forbidOnly: !!process.env.CI,
  timeout: 30_000,
  use: {
    browserName: 'chromium',
    colorScheme: 'dark',
    locale: 'en-US',
    trace: 'retain-on-failure',
    // The map needs WebGL, which a machine with no graphics card draws in software.
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  },
  projects: [
    { name: 'phone', use: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  ],
})
