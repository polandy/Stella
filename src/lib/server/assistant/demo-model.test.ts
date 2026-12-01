import { describe, expect, it } from 'bun:test';
import { buildPrompt } from '../../assistant/prompt';
import { createDemoModel } from './demo-model';

const person = (id: string, displayName: string) => ({
	id,
	displayName,
	firstName: displayName.split(' ')[0],
	lastName: displayName.split(' ')[1] ?? null,
	nickname: null,
	formerName: null
});
const people = [
	person('a1', 'Anna Müller'),
	person('a2', 'Anna Keller'),
	person('t1', 'Tom Brunner')
];

const ask = (text: string) => {
	const { system, user, schema } = buildPrompt({ text, today: '2026-12-01', people, named: [] });
	return createDemoModel().complete({ system, user, schema });
};

describe('createDemoModel', () => {
	it('sorts each sentence by its cue, onto the first person it names', async () => {
		expect(
			await ask(
				'Tom wünscht sich ein Fondue-Set. Tom hat am 14.6. Geburtstag. Tom zieht nach Bern. Erinnern: Tom das Buch zurückgeben. Mit Tom im März in den Zoo.'
			)
		).toEqual({
			people: [{ name: 'Tom', ref: null }],
			items: [
				{
					kind: 'gift',
					name: 'Tom',
					ref: null,
					text: 'ein Fondue-Set',
					day: null,
					month: null,
					dateKind: null
				},
				{
					kind: 'date',
					name: 'Tom',
					ref: null,
					text: 'Geburtstag',
					day: '--06-14',
					month: null,
					dateKind: 'birthday'
				},
				{
					kind: 'note',
					name: 'Tom',
					ref: null,
					text: 'Tom zieht nach Bern',
					day: null,
					month: null,
					dateKind: null
				},
				{
					kind: 'todo',
					name: 'Tom',
					ref: null,
					text: 'Tom das Buch zurückgeben',
					day: null,
					month: null,
					dateKind: null
				},
				{
					kind: 'plan',
					name: 'Tom',
					ref: null,
					text: 'Mit Tom im März in den Zoo',
					day: null,
					month: '2027-03',
					dateKind: null
				}
			]
		});
	});

	it('reads English cues too', async () => {
		const answer = (await ask('Anna wishes for a scarf. Remind me: call Anna.')) as {
			items: { kind: string; text: string }[];
		};
		expect(answer.items.map((i) => [i.kind, i.text])).toEqual([
			['gift', 'a scarf'],
			['todo', 'call Anna']
		]);
	});

	it('names a person by their first name, so a shared one stays for the member to settle', async () => {
		expect(await ask('Anna wishes for a scarf.')).toMatchObject({
			people: [{ name: 'Anna', ref: null }]
		});
	});

	it('passes a name it does not know through, so the member settles it', async () => {
		expect(await ask('Kaffee mit Tom. Lea zieht nach Bern.')).toEqual({
			people: [
				{ name: 'Tom', ref: null },
				{ name: 'Lea', ref: null }
			],
			items: [
				{
					kind: 'note',
					name: 'Lea',
					ref: null,
					text: 'Lea zieht nach Bern',
					day: null,
					month: null,
					dateKind: null
				}
			]
		});
	});

	it('proposes nothing for a moment without a known name', async () => {
		expect(await ask('Wir waren spazieren.')).toEqual({ people: [], items: [] });
	});
});
