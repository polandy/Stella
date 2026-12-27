import { existsSync, readFileSync } from 'node:fs';
import type { RunningBuild } from '../domain/household/whats-new';

/** This build, or the one the JSON file at `STELLA_FIXED_BUILD` describes while it exists, so the e2e suite can update and roll back one server (docs/dev/08 §8.4.2). */
export function buildFrom(own: RunningBuild, fixedAt: string | undefined): () => RunningBuild {
	if (!fixedAt) return () => own;
	return () => {
		if (!existsSync(fixedAt)) return own;
		const { version, whatsNew }: Partial<RunningBuild> = JSON.parse(readFileSync(fixedAt, 'utf8'));
		if (typeof version !== 'string' || typeof whatsNew !== 'string') {
			throw new Error('STELLA_FIXED_BUILD must name a JSON file with "version" and "whatsNew".');
		}
		return { version, whatsNew };
	};
}
