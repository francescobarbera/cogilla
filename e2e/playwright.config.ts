import { defineConfig } from "@playwright/test";

const executablePath = process.env.CHROME_PATH || (process.env.CI ? undefined : "/opt/google/chrome/chrome");

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.ts/,
  timeout: 60_000,
  use: {
    baseURL: "http://127.0.0.1:4173",
    launchOptions: executablePath ? { executablePath, args: ["--no-sandbox"] } : {},
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce"
  },
  webServer: { command: "npx tsx server.ts", url: "http://127.0.0.1:4173/__e2e/state", reuseExistingServer: false, timeout: 120_000 }
});
