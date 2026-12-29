import { describe, expect, test } from 'bun:test';
import type { LinkedPhrase } from '#lib/i18n/linked.js';
import { createTranslator } from '#lib/i18n/translate.js';
import * as schema from '#lib/server/db/schema/index.js';
import { changeSetDb } from '#lib/server/domain/testing/change-set-db.js';
import { createServices } from '#lib/server/services/app-services.js';
import { lastNameChips, readPersonPage } from './read-person-page';

const t = createTranslator('en');
const because =
	(text: string): LinkedPhrase =>
	() => ({ people: {}, say: () => text });

describe('lastNameChips', () => {
	test('one proposal is one chip, its reasons joined', () => {
		const chips = lastNameChips(
			{
				kind: 'one',
				name: 'Meier',
				confidence: 'certain',
				alternatives: ['Muster'],
				reasons: [because('as her father'), because('as her brother')]
			},
			t
		);
		expect(chips).toEqual([{ name: 'Meier', why: 'as her father · as her brother' }]);
	});

	test('equally sure names are a chip each', () => {
		const chips = lastNameChips(
			{
				kind: 'choose',
				options: [
					{ name: 'Meier', confidence: 'likely', reasons: [because('as her father')] },
					{ name: 'Muster', confidence: 'likely', reasons: [because('as her mother')] }
				]
			},
			t
		);
		expect(chips.map((chip) => chip.name)).toEqual(['Meier', 'Muster']);
	});

	test('no proposal, no chips', () => {
		expect(lastNameChips({ kind: 'none' }, t)).toEqual([]);
	});
});

describe('readPersonPage', () => {
	test('reads the stock as the viewer is shown it, another member’s private item left out', async () => {
		const { db, services } = changeSetDb(createServices);
		db.insert(schema.giftStockItem)
			.values(
				(['shared', 'private'] as const).map((visibility) => ({
					id: visibility,
					householdId: 'h1',
					createdBy: 'u1',
					visibility,
					title: visibility,
					count: 1,
					createdAt: 1,
					updatedAt: 1
				}))
			)
			.run();
		const stockFor = async (id: string) => {
			const viewer = { id, householdId: 'h1' };
			const read = await readPersonPage(services, viewer, 'lea', {
				reviewOpen: false,
				proposeFor: []
			});
			return read.stock.map((item) => item.id).sort();
		};
		expect(await stockFor('u1')).toEqual(['private', 'shared']);
		expect(await stockFor('u2')).toEqual(['shared']);
	});
});
