import { describe, expect, it } from 'bun:test';
import type { AskRecord } from '../../../assistant/ask-records';
import type { RecordedFacts } from '../../../assistant/person-facts';
import type { Proposal } from '../../../assistant/proposals';
import { createAssistantTools } from './tools';

const viewer = { id: 'u', householdId: 'h' };
const today = '2026-12-20';

const note: AskRecord = {
	key: 'n1',
	kind: 'note',
	person: 'Lea Brunner',
	personId: 'c1',
	text: 'x'.repeat(400),
	label: 'Long',
	day: '2026-03-02',
	href: '/contacts/c1#section-notes',
	private: false
};

function toolsOver(recorded: Record<string, RecordedFacts> = {}) {
	const asked: string[] = [];
	const tools = createAssistantTools({
		lookups: {
			person: async (_v, name, day) => {
				asked.push(`person ${name} ${day}`);
				return [note];
			},
			upcoming: async (_v, days, day) => {
				asked.push(`upcoming ${days} ${day}`);
				return [];
			},
			search: async (_v, words) => {
				asked.push(`search ${words}`);
				return [];
			}
		},
		facts: {
			recordedFacts: async (_v, contactId) => {
				asked.push(`facts ${contactId}`);
				return recorded[contactId] ?? { birthday: null, birthYear: null, school: null };
			}
		}
	});
	return { tools, asked };
}

const proposal = (over: Partial<Proposal>): Proposal => ({
	key: '0',
	kind: 'school',
	person: { status: 'known', id: 'c1' },
	text: '',
	day: null,
	month: null,
	dateKind: null,
	given: false,
	occasion: null,
	age: null,
	birthYear: null,
	giver: null,
	previous: null,
	...over
});

describe('createAssistantTools — read', () => {
	it('runs a lookup as the member and hands back only what the model needs, the text cut', async () => {
		const { tools, asked } = toolsOver();
		const result = await tools.read(
			viewer,
			{ name: 'person', arguments: { name: ' Lea ' } },
			today
		);
		expect(asked).toEqual([`person Lea ${today}`]);
		expect(result).toEqual({
			records: [
				{ kind: 'note', person: 'Lea Brunner', text: `${'x'.repeat(299)}…`, day: '2026-03-02' }
			]
		});
	});

	it('hands a client that writes the ids to name the person and the record by, none for a date', async () => {
		const gift: AskRecord = { ...note, key: 'gift:g7', kind: 'gift', text: 'Fondue set' };
		const birthday: AskRecord = {
			...note,
			key: 'date:c1:birthday::2019-03-02',
			kind: 'date',
			text: 'birthday',
			occasion: 'birthday'
		};
		const tools = createAssistantTools({
			lookups: {
				person: async () => [gift, birthday],
				upcoming: async () => [],
				search: async () => []
			},
			facts: { recordedFacts: async () => ({ birthday: null, birthYear: null, school: null }) }
		});
		const call = { name: 'person', arguments: { name: 'Lea' } };
		expect(await tools.read(viewer, call, today, { ids: true })).toEqual({
			records: [
				{
					kind: 'gift',
					person: 'Lea Brunner',
					text: 'Fondue set',
					day: '2026-03-02',
					personId: 'c1',
					id: 'g7'
				},
				{
					kind: 'date',
					person: 'Lea Brunner',
					text: 'birthday',
					day: '2026-03-02',
					personId: 'c1',
					id: null
				}
			]
		});
		expect(await tools.read(viewer, call, today)).toEqual({
			records: [
				{ kind: 'gift', person: 'Lea Brunner', text: 'Fondue set', day: '2026-03-02' },
				{ kind: 'date', person: 'Lea Brunner', text: 'birthday', day: '2026-03-02' }
			]
		});
	});

	it('looks a month ahead when the model gives no number of days', async () => {
		const { tools, asked } = toolsOver();
		await tools.read(viewer, { name: 'upcoming', arguments: { days: null } }, today);
		await tools.read(viewer, { name: 'upcoming', arguments: { days: 7 } }, today);
		expect(asked).toEqual([`upcoming 30 ${today}`, `upcoming 7 ${today}`]);
	});

	it('answers a tool it does not know, or arguments that do not fit, with an error and runs nothing', async () => {
		const { tools, asked } = toolsOver();
		expect(await tools.read(viewer, { name: 'propose_note', arguments: {} }, today)).toEqual({
			error: 'No read tool is called propose_note.'
		});
		expect(await tools.read(viewer, { name: 'search', arguments: { words: '  ' } }, today)).toEqual(
			{
				error: 'The arguments do not fit the tool.'
			}
		);
		expect(await tools.read(viewer, { name: 'person', arguments: 'Lea' }, today)).toEqual({
			error: 'The arguments do not fit the tool.'
		});
		expect(
			await tools.read(viewer, { name: 'search', arguments: { words: 'Fondue' } }, today)
		).toEqual({
			records: []
		});
		expect(asked).toEqual(['search Fondue']);
	});
});

describe('createAssistantTools — weigh', () => {
	it('drops a fact already on record, shows the one a new fact replaces, and reads each person once', async () => {
		const { tools, asked } = toolsOver({
			c1: { birthday: '2021-10-17', birthYear: null, school: 'Krippe (2025/26)' }
		});
		const weighed = await tools.weigh(
			viewer,
			[
				proposal({ key: '0', kind: 'birthday', day: '2021-10-17' }),
				proposal({ key: '1', kind: 'school', text: '1. Kindergartenjahr (2026/27)' }),
				proposal({ key: '2', kind: 'note', text: 'Mag Käse' })
			],
			today
		);
		expect(weighed.map(({ key, previous }) => ({ key, previous }))).toEqual([
			{ key: '1', previous: 'Krippe (2025/26)' },
			{ key: '2', previous: null }
		]);
		expect(asked).toEqual(['facts c1']);
	});

	it('weighs a fact on a person still to be settled against each candidate', async () => {
		const { tools, asked } = toolsOver({
			c1: { birthday: '2021-10-17', birthYear: null, school: null },
			c2: { birthday: '2019-03-02', birthYear: null, school: null }
		});
		const open = proposal({
			kind: 'birthday',
			day: null,
			age: 5,
			birthYear: '2021',
			person: { status: 'open', said: 'Lea', candidateIds: ['c1', 'c2', 'c3'] }
		});
		const [weighed] = await tools.weigh(viewer, [open], today);
		expect(weighed?.byCandidate).toEqual({
			c1: null,
			c2: { ...open, day: '2021-03-02', birthYear: null, previous: '2019-03-02' },
			c3: open
		});
		expect(asked).toEqual(['facts c1', 'facts c2', 'facts c3']);
	});
});
