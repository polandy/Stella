import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildFrom } from './build';

const own = { version: '0.1.36', whatsNew: 'own' };
const dir = mkdtempSync(join(tmpdir(), 'stella-build-'));
const file = join(dir, 'build.json');
afterAll(() => rmSync(dir, { recursive: true }));

describe('buildFrom', () => {
	it('is this build without a fixed one, an empty value included', () => {
		expect(buildFrom(own, undefined)()).toEqual(own);
		expect(buildFrom(own, '')()).toEqual(own);
	});

	it('follows the file while it exists, so one server can update and roll back', () => {
		const build = buildFrom(own, file);
		expect(build()).toEqual(own);
		writeFileSync(file, JSON.stringify({ version: '9.0.2', whatsNew: 'b' }));
		expect(build()).toEqual({ version: '9.0.2', whatsNew: 'b' });
		writeFileSync(file, JSON.stringify({ version: '9.0.1', whatsNew: 'a' }));
		expect(build()).toEqual({ version: '9.0.1', whatsNew: 'a' });
		rmSync(file);
		expect(build()).toEqual(own);
	});

	it('refuses a file that names no version', () => {
		writeFileSync(file, JSON.stringify({ whatsNew: 'b' }));
		expect(buildFrom(own, file)).toThrow(
			'STELLA_FIXED_BUILD must name a JSON file with "version" and "whatsNew".'
		);
	});
});
