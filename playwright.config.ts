import { defineConfig } from '@playwright/test';
import * as path from 'path';

// Answers people gave to the AI's questions (HITL): uploaded files are in
// ./test-data, secret answers arrive as one JSON environment variable.
process.env.TEST_DATA_DIR = process.env.TEST_DATA_DIR || path.join(__dirname, 'test-data');
try { Object.assign(process.env, JSON.parse(process.env.HITL_SECRETS_JSON || '{}')); } catch { /* none */ }

// On a PUBLIC repo anyone signed in to GitHub can download the run's files, and a recording
// (trace, video, Playwright's HTML report, whose steps show what was typed) holds the app's
// password. The workflow says whether the repo is private; anything else counts as public, and
// then only the results, screenshots and failure notes are kept (security audit 2026-12-10).
const keepRecordings = process.env.REPO_PRIVATE === 'true';

// The browser's own sign-in box (HTTP Basic Auth), when the site has one:
// answered with the saved login, for the tested site only.
function siteLogin() {
  const username = process.env.APP_USERNAME;
  const password = process.env.APP_PASSWORD;
  const base = process.env.PLAYWRIGHT_BASE_URL;
  // '0': the latest scan saw no sign-in box, so the password stays out of the run's files.
  if (!username || !password || !base || process.env.APP_SITE_LOGIN === '0') return undefined;
  try { return { username, password, origin: new URL(base).origin }; } catch { return undefined; }
}

export default defineConfig({
  testDir: './tests/generated',
  retries: 0,
  // Only the tests that were just repaired; the next run pushes this file without it.
  grep: new RegExp("(?:^|[\\s/\\\\])contact\\-form\\.spec\\.ts\\s(?:.*\\s)?POSITIVE:\\ the\\ home\\ page\\ greets\\ the\\ visitor(?:\\s@\\S+)*$"),
  // A failed test's retry runs at the end, alone (Playwright 1.66): the tests around it can't
  // change what the retry sees, so a pass on retry is a fairer "flaky".
  retryStrategy: 'isolated',
  // One file at a time, like a local run: every test shares one signed-in account, and the
  // runner's default (a worker per CPU core) ran files side by side on it.
  workers: 1,
  // Logs in once and saves the session every test starts from (see
  // auth.setup.ts); a test that logs in by itself starts signed out.
  globalSetup: './auth.setup.ts',
  reporter: [
    ...(keepRecordings ? [['html', { outputFolder: 'playwright-report', open: 'never' }] as const] : []),
    ['json', { outputFile: 'playwright-report/results.json' }],
  ],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL,
    httpCredentials: siteLogin(),
    storageState: './.auth/state.json',
    browserName: 'chromium',
    // Same limits as a local run. Without them a click on a button that is no longer
    // there waited out the whole test (120s with test.setTimeout) -- seen live: a
    // renamed button made 5 tests x 2 tries take 16.9 minutes.
    actionTimeout: 15000,
    navigationTimeout: 20000,
    // The page's own animations off, as in a local run.
    contextOptions: { reducedMotion: 'reduce' },
    headless: true,
    // Captured for every test, not just failures -- same reasoning as local
    // headed execution's own config: this runs on a GitHub-hosted runner
    // with no one watching live, so the screenshot/video/trace in the
    // report is the only way to actually see what a passed run did too.
    screenshot: 'on',
    trace: keepRecordings ? 'on' : 'off',
    video: keepRecordings ? 'on' : 'off',
  },
});
