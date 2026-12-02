import type { Database } from 'bun:sqlite';
import { checkDatabase } from '../db/database-health';

// What `/healthz` answers (docs/dev/07 §7.5.1); the version shows the operator which image runs.
export type HealthReport =
	{ ok: true; version: string; migrations: number } | { ok: false; version: string };

export interface HealthServices {
	check(): HealthReport;
}

export interface HealthWiring {
	sqlite: Database;
	/** The version this build is (`APP_VERSION`). */
	version: string;
}

export function createHealthServices({ sqlite, version }: HealthWiring): HealthServices {
	return {
		check() {
			const database = checkDatabase(sqlite);
			return database.ok
				? { ok: true, version, migrations: database.migrations }
				: { ok: false, version };
		}
	};
}
