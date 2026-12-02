import { createServices, type AppServices } from './app-services';
import { APP_VERSION } from '../../version';
import { systemClock } from '../clock';
import { getConfig } from '../config';
import { getDb, getSqlite } from '../db';
import { ulidGenerator } from '../id';

// Composition root: the only place wiring concrete adapters into use-case `deps` (docs/dev/08 §8.3); lazy, so importing it never touches the Bun-only database during the build.

let services: AppServices | null = null;

/** The process's one `AppServices`, built on the first request; only `hooks.server.ts` calls this. */
export function getServices(): AppServices {
	return (services ??= createServices({
		config: getConfig(),
		db: getDb(),
		sqlite: getSqlite(),
		clock: systemClock,
		ids: ulidGenerator,
		version: APP_VERSION
	}));
}
