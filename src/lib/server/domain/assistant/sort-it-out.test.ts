import { describe, expect, it } from 'bun:test';
import { inMemoryContactDirectory, somebody } from '../testing/contacts';
import {
	AssistantAnswerUnreadableError,
	type CompletionRequest,
	type LanguageModel
} from './ports';
import { sortItOut } from './sort-it-out';

const viewer = { id: 'u', householdId: 'h' };
const directory = inMemoryContactDirectory([
	somebody('a1', 'Anna Müller', { firstName: 'Anna', lastName: 'Müller' }),
	somebody('a2', 'Anna Keller', { firstName: 'Anna', lastName: 'Keller' }),
	somebody('gone', 'Old Friend', { firstName: 'Old', archived: true })
]);

/** A model that answers `answer` and keeps what it was asked. */
function scripted(answer: unknown) {
	const asked: CompletionRequest[] = [];
	const model: LanguageModel = {
		complete: async (request) => {
			asked.push(request);
			return answer;
		}
	};
	return { model, asked };
}

const input = { text: 'Anna wünscht sich ein Fondue-Set.', named: [], today: '2026-12-01' };

describe('sortItOut', () => {
	it('asks about the people the member may browse, and reads the answer back onto them', async () => {
		const { model, asked } = scripted({
			people: [{ name: 'Anna', ref: 'P2' }],
			items: [{ kind: 'gift', name: 'Anna', ref: 'P2', text: 'Fondue-Set' }, { kind: 'nonsense' }]
		});
		const sorted = await sortItOut({ directory, model }, viewer, input);
		expect(asked).toHaveLength(1);
		expect(asked[0].user).toContain('P1: Anna Keller\nP2: Anna Müller\n');
		expect(asked[0].user).not.toContain('Old Friend');
		expect(sorted).toEqual({
			people: [{ status: 'known', id: 'a1' }],
			proposals: [
				{
					key: '0',
					kind: 'gift',
					person: { status: 'known', id: 'a1' },
					text: 'Fondue-Set',
					day: null,
					month: null,
					dateKind: null,
					given: false,
					occasion: null
				}
			],
			unread: 1,
			names: { a1: 'Anna Müller' }
		});
	});

	it('dates a gift given without a day on the household’s today', async () => {
		const { model } = scripted({
			items: [{ kind: 'gift', name: 'Anna', ref: 'P2', text: 'Buch', given: true, day: null }]
		});
		const sorted = await sortItOut({ directory, model }, viewer, { ...input, today: '2026-12-20' });
		expect(sorted.proposals[0]).toMatchObject({ given: true, day: '2026-12-20' });
	});

	it('lets a person the member already linked settle a name two people share', async () => {
		const { model, asked } = scripted({
			items: [{ kind: 'note', name: 'Anna', ref: null, text: 'Zieht nach Bern' }]
		});
		const sorted = await sortItOut({ directory, model }, viewer, { ...input, named: ['a2'] });
		expect(asked[0].user).toContain('The member already linked: P1 (Anna Keller).');
		expect(sorted.proposals[0].person).toEqual({ status: 'known', id: 'a2' });
	});

	it('names every candidate of a person left open', async () => {
		const { model } = scripted({
			items: [{ kind: 'gift', name: 'Anna', ref: null, text: 'Schal' }]
		});
		const sorted = await sortItOut({ directory, model }, viewer, input);
		expect(sorted.proposals[0].person).toEqual({
			status: 'open',
			said: 'Anna',
			candidateIds: ['a2', 'a1']
		});
		expect(sorted.names).toEqual({ a1: 'Anna Müller', a2: 'Anna Keller' });
	});

	it('sends only the people the text may mean, however large the household, and still settles a name it left out', async () => {
		const household = inMemoryContactDirectory([
			somebody('a1', 'Anna Müller', { firstName: 'Anna', lastName: 'Müller' }),
			somebody('t1', 'Thomas Brunner', { firstName: 'Thomas', lastName: 'Brunner' }),
			...Array.from({ length: 300 }, (_, i) =>
				somebody(`r${i}`, `Rosa Roster${i}`, { firstName: 'Rosa', lastName: `Roster${i}` })
			)
		]);
		const { model, asked } = scripted({
			people: [{ name: 'Thomas', ref: null }],
			items: [{ kind: 'gift', name: 'Thomas', ref: null, text: 'Momo' }]
		});
		const sorted = await sortItOut({ directory: household, model }, viewer, {
			text: 'Momo – Michael Ende\nLieferung in 2–3 Werktagen.\nfür Annas Fest',
			named: ['t1'],
			today: '2026-12-01'
		});
		expect(asked).toHaveLength(1);
		expect(asked[0]?.user).toContain('People:\nP1: Anna Müller\nP2: Thomas Brunner\n\n');
		expect(asked[0]?.user).not.toContain('Rosa');
		expect(sorted.proposals[0]?.person).toEqual({ status: 'known', id: 't1' });
		expect(sorted.names).toEqual({ t1: 'Thomas Brunner' });
	});

	it('refuses an answer that is no answer at all', async () => {
		const { model } = scripted('Sure! Here are the items: …');
		await expect(sortItOut({ directory, model }, viewer, input)).rejects.toBeInstanceOf(
			AssistantAnswerUnreadableError
		);
	});

	it('does not ask about an empty text', async () => {
		const { model, asked } = scripted({});
		expect(await sortItOut({ directory, model }, viewer, { ...input, text: '  \n' })).toEqual({
			people: [],
			proposals: [],
			unread: 0,
			names: {}
		});
		expect(asked).toHaveLength(0);
	});
});
