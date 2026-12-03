import { describe, expect, it } from 'bun:test';
import { MEMBER, routeEvent } from '#lib/server/testing/index.js';
import type { HealthReport } from '#lib/server/services/health.js';
import { GET } from './+server';

/* `/healthz` (docs/dev/07 §7.5.1): 200 only while the database reads and writes, 503 otherwise. */

async function probe(report: HealthReport, signedIn: boolean) {
	const response = await GET(
		routeEvent({
			services: { health: { check: () => report } },
			user: signedIn ? MEMBER : null
		})
	);
	return { status: response.status, body: await response.json() };
}

describe('GET /healthz', () => {
	it('tells a signed-in member the version and the migrations applied', async () => {
		expect(await probe({ ok: true, version: '0.1.10', migrations: 46 }, true)).toEqual({
			status: 200,
			body: { status: 'ok', version: '0.1.10', migrations: 46 }
		});
	});

	it('tells an anonymous caller only that it is ok', async () => {
		expect(await probe({ ok: true, version: '0.1.10', migrations: 46 }, false)).toEqual({
			status: 200,
			body: { status: 'ok' }
		});
	});

	it('answers 503 with the version to a member when the database cannot be used', async () => {
		expect(await probe({ ok: false, version: '0.1.10' }, true)).toEqual({
			status: 503,
			body: { status: 'unavailable', version: '0.1.10' }
		});
	});

	it('answers 503 with the status only to an anonymous caller', async () => {
		expect(await probe({ ok: false, version: '0.1.10' }, false)).toEqual({
			status: 503,
			body: { status: 'unavailable' }
		});
	});
});
