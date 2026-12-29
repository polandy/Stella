import { describe, expect, it } from 'bun:test';
import { join } from 'node:path';
import * as v from 'valibot';
import { assertProductionSessionSecret, configKeys, getConfig } from './config';
import { RawSchema } from './config-schema';

// `env-test-preload.ts` stubs `$app/env/private` before any file, so defaults apply whatever ran first (docs/dev/08 §8.4); guards against a per-file `mock.module`, never reverted.
describe('getConfig', () => {
	it('builds from the stubbed empty env, local sign-in on and SSO off by default', () => {
		const config = getConfig();
		expect(config.auth).toEqual({ local: true, oidc: false });
	});

	it('logs plain text unless LOG_FORMAT says json', () => {
		expect(getConfig().logFormat).toBe('text');
	});

	it('logs from info up unless LOG_LEVEL says otherwise', () => {
		expect(getConfig().logLevel).toBe('info');
	});

	it('counts a gift in CHF unless GIFT_CURRENCY says otherwise', () => {
		expect(getConfig().giftCurrency).toBe('CHF');
	});

	it('looks no code up unless PRODUCT_LOOKUP says so', () => {
		expect(getConfig().productLookup).toBe(false);
		expect(v.parse(RawSchema, {}).PRODUCT_LOOKUP).toBe(false);
		expect(v.parse(RawSchema, { PRODUCT_LOOKUP: 'true' }).PRODUCT_LOOKUP).toBe(true);
	});
});

describe('assertProductionSessionSecret', () => {
	it('accepts `openssl rand -hex 32` output', () => {
		expect(() => assertProductionSessionSecret('a1'.repeat(32))).not.toThrow();
	});

	it.each([
		['the dev default', 'dev-insecure-secret-change-me'],
		['the docs placeholder', 'change-me-64-hex-chars'],
		['a placeholder padded past 32 characters', 'please-change-me-to-something-else-now'],
		['a short secret', 'short-but-unique-123'],
		['an empty secret', '']
	])('refuses %s', (_name, secret) => {
		expect(() => assertProductionSessionSecret(secret)).toThrow('SESSION_SECRET');
	});
});

// `.env.example` and docs/dev/04 §4.5 are the installer's checklist; a key missing there is a switch nobody finds.
describe('configKeys', () => {
	const repoRoot = join(import.meta.dir, '../../..');

	it.each([['.env.example'], ['docs/dev/architecture/4.5-configuration.md']])(
		'every key appears in %s',
		async (file) => {
			const text = await Bun.file(join(repoRoot, file)).text();
			const missing = configKeys.filter((key) => !new RegExp(`^#? ?${key}=`, 'm').test(text));
			expect(missing).toEqual([]);
		}
	);
});
