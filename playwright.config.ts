import { defineConfig, devices } from '@playwright/test';
import { AUTH_STATE_PATH, CHRISTMAS_AUTH_STATE_PATH } from './e2e/auth-state';
import { CHRISTMAS_NOW, type ClockOptions } from './e2e/test';

/*
 * End-to-end suite (docs/dev/08 §8.4.1). The browser runs in the pinned Playwright container
 * (`./e2e/run.sh`), the app server runs on the host under Bun — hence `reuseExistingServer`
 * and a loopback base URL both sides can reach via `--network host`.
 */

// Overridable so two worktrees can run the suite at once without silently sharing a server.
const PORT = Number(process.env.E2E_PORT ?? 4173);
const BASE_URL = `http://127.0.0.1:${PORT}`;

// The app asks this instead of GitHub for the release check, so the About card has a fixed
// answer to render (`e2e/release-feed-stub.ts`).
const FEED_PORT = Number(process.env.E2E_FEED_PORT ?? 4174);

// The second app server, started in December (`e2e:server:christmas`, docs/dev/08 §8.4.2).
const CHRISTMAS_PORT = Number(process.env.E2E_CHRISTMAS_PORT ?? 4176);
const CHRISTMAS_URL = `http://127.0.0.1:${CHRISTMAS_PORT}`;

// The identity provider the SSO sign-in goes through (`e2e/oidc-stub.ts`).
const OIDC_PORT = Number(process.env.E2E_OIDC_PORT ?? 4175);

/** The one spec that belongs to the `setup` project and to no other. */
const SETUP_SPEC = /auth\.setup\.ts$/;

/** The setup that signs in on the Christmas server, and the specs that run against it. */
const CHRISTMAS_SETUP_SPEC = /christmas\.setup\.ts$/;
const CHRISTMAS_SPECS = /(^|\/)christmas-[^/]*\.spec\.ts$/;

/** The specs that need the service worker running, and so get a project of their own. */
const PWA_SPECS = /pwa-[^/]*\.spec\.ts$/;

/*
 * No service worker outside the `pwa` project: with one registered in every per-test context,
 * Chromium's browser process died with a SIGSEGV (measured: two of four runs without the block,
 * none of four with it). The pwa rules are unit-tested in `src/lib/pwa/`, and the offline specs use
 * `context.setOffline`, so only `e2e/pwa-*.spec.ts` needs a running worker. If the crash returns,
 * re-run an untouched commit before blaming the diff.
 */
const NO_SERVICE_WORKER = 'block' as const;

/*
 * A disclosure caught mid-crossfade holds both alternatives, and a locator that finds two fails
 * instead of retrying. A spec about the motion opts back in with
 * `test.use({ contextOptions: { reducedMotion: 'no-preference' } })`.
 */
const LESS_MOTION = 'reduce' as const;

export default defineConfig<ClockOptions>({
	testDir: 'e2e',
	// One app instance and one database are shared by the suite, so tests run in order.
	fullyParallel: false,
	workers: 1,
	forbidOnly: !!process.env.CI,
	// On CI the `github` reporter also turns each failure into a check annotation, so a red
	// run can be read as a short list (`scripts/ci-failures.sh`) instead of the full log.
	reporter: process.env.CI ? [['list'], ['github'], ['./e2e/running-test-reporter.ts']] : 'list',
	use: {
		baseURL: BASE_URL,
		trace: 'retain-on-failure',
		serviceWorkers: NO_SERVICE_WORKER,
		contextOptions: { reducedMotion: LESS_MOTION }
	},
	projects: [
		// Signs in once; the other projects start from the session it stores.
		{ name: 'setup', testMatch: SETUP_SPEC, use: { ...devices['Desktop Chrome'] } },
		{
			name: 'chromium',
			testIgnore: [SETUP_SPEC, CHRISTMAS_SETUP_SPEC, CHRISTMAS_SPECS, PWA_SPECS],
			dependencies: ['setup'],
			use: { ...devices['Desktop Chrome'], storageState: AUTH_STATE_PATH }
		},
		// The server that starts on 15 December, for what the 15 June suite cannot reach.
		{
			name: 'setup-christmas',
			testMatch: CHRISTMAS_SETUP_SPEC,
			use: { ...devices['Desktop Chrome'], baseURL: CHRISTMAS_URL }
		},
		{
			name: 'christmas',
			testMatch: CHRISTMAS_SPECS,
			dependencies: ['setup-christmas'],
			use: {
				...devices['Desktop Chrome'],
				baseURL: CHRISTMAS_URL,
				storageState: CHRISTMAS_AUTH_STATE_PATH,
				clockStart: CHRISTMAS_NOW
			}
		},
		// Phone-sized, and full Chromium: the headless shell segfaulted closing these specs' contexts.
		{
			name: 'pwa',
			testMatch: PWA_SPECS,
			dependencies: ['setup'],
			use: {
				...devices['Pixel 7'],
				channel: 'chromium',
				storageState: AUTH_STATE_PATH,
				serviceWorkers: 'allow'
			}
		}
	],
	webServer: [
		{
			command: 'bun run e2e:server',
			url: `${BASE_URL}/healthz`,
			timeout: 180_000,
			reuseExistingServer: true
		},
		// After the first, which builds: this one only runs the build it leaves.
		{
			command: 'bun run e2e:server:christmas',
			url: `${CHRISTMAS_URL}/healthz`,
			timeout: 60_000,
			reuseExistingServer: true
		},
		{
			command: 'bun e2e/release-feed-stub.ts',
			url: `http://127.0.0.1:${FEED_PORT}/latest`,
			env: { PORT: String(FEED_PORT) },
			timeout: 30_000,
			reuseExistingServer: true
		},
		{
			command: 'bun e2e/oidc-stub.ts',
			url: `http://127.0.0.1:${OIDC_PORT}/.well-known/openid-configuration`,
			env: { PORT: String(OIDC_PORT) },
			timeout: 30_000,
			reuseExistingServer: true
		}
	]
});
