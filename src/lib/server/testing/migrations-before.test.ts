import { describe, expect, it } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { withMigrationsBefore } from './migrations-before';

const TAG = '0002_bouncy_kree';

const tags = (folder: string): string[] =>
	(
		JSON.parse(readFileSync(join(folder, 'meta', '_journal.json'), 'utf8')) as {
			entries: { tag: string }[];
		}
	).entries.map((entry) => entry.tag);

describe('withMigrationsBefore', () => {
	it('hands over the migrations before the tag and removes the folder', () => {
		const seen = withMigrationsBefore(TAG, (folder) => ({
			folder,
			tags: tags(folder),
			sql: readdirSync(folder).filter((name) => name.endsWith('.sql'))
		}));

		expect(seen.tags).toEqual(tags('./drizzle').slice(0, 2));
		expect(seen.sql).toContain(`${seen.tags[0]}.sql`);
		expect(existsSync(seen.folder)).toBe(false);
	});

	it('removes the folder when the use fails, and keeps the failure', () => {
		let used = '';

		expect(() =>
			withMigrationsBefore(TAG, (folder) => {
				used = folder;
				throw new Error('boom');
			})
		).toThrow('boom');

		expect(used).not.toBe('');
		expect(existsSync(used)).toBe(false);
	});

	it('refuses a tag no migration has', () => {
		let ran = false;

		expect(() => withMigrationsBefore('9999_none', () => (ran = true))).toThrow(
			'no migration 9999_none'
		);
		expect(ran).toBe(false);
	});
});
