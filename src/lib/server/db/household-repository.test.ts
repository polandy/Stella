import { beforeEach, describe, expect, it } from 'bun:test';
import { testDb } from '../testing/test-db';
import { createDrizzleHouseholdRepository } from './household-repository';
import * as schema from './schema';

let repo: ReturnType<typeof createDrizzleHouseholdRepository>;

beforeEach(() => {
	const { db } = testDb();
	db.insert(schema.household)
		.values([
			{ id: 'h1', name: 'Ours' },
			{ id: 'h2', name: 'Theirs' }
		])
		.run();
	repo = createDrizzleHouseholdRepository(db);
});

describe('the description form in the database', () => {
	it('is null until saved, and again once cleared', async () => {
		expect(await repo.descriptionFormOf('h1')).toBeNull();

		await repo.saveDescriptionForm('h1', 'a\nb');
		expect(await repo.descriptionFormOf('h1')).toBe('a\nb');

		await repo.saveDescriptionForm('h1', null);
		expect(await repo.descriptionFormOf('h1')).toBeNull();
	});

	it('writes and reads one household only', async () => {
		await repo.saveDescriptionForm('h2', 'Theirs.');
		expect(await repo.descriptionFormOf('h1')).toBeNull();

		await repo.saveDescriptionForm('h1', 'Ours.');

		expect(await repo.descriptionFormOf('h2')).toBe('Theirs.');
	});
});
