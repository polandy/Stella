import { describe, expect, it } from 'bun:test';
import { buildAskPrompt, type Finding } from '../../assistant/ask-prompt';
import { answerOfCalls } from '../../assistant/answer';
import { buildPrompt } from '../../assistant/prompt';
import { AssistantTimedOutError, type ChatMessage } from '../domain/assistant/ports';
import { createDemoModel, DEMO_TOO_SLOW_CUE } from './demo-model';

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

/** The demo's first turn for a moment, and its second once each call there is answered. */
const turns = async (text: string, today = '2026-12-01') => {
	const { system, user, tools } = buildPrompt({ text, today, people, named: [] });
	const model = createDemoModel();
	const { signal } = new AbortController();
	const messages: ChatMessage[] = [
		{ role: 'system', content: system },
		{ role: 'user', content: user }
	];
	const first = (await model.converse({ messages, tools, signal }))?.toolCalls ?? [];
	const answered: ChatMessage[] = [
		...messages,
		{ role: 'assistant', content: '', toolCalls: first },
		...first.map((call) => ({ role: 'tool' as const, toolCallId: call.id, content: '{}' }))
	];
	const second = (await model.converse({ messages: answered, tools, signal }))?.toolCalls ?? [];
	return { first, second };
};

/** What the demo proposes for a moment over both turns, read back into the answer shape. */
const ask = async (text: string, today = '2026-12-01') => {
	const { first, second } = await turns(text, today);
	return answerOfCalls([...first, ...second]);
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
					dateKind: null,
					given: false,
					occasion: null
				},
				{
					kind: 'birthday',
					name: 'Tom',
					ref: null,
					text: '',
					day: '--06-14',
					month: null,
					dateKind: null,
					given: false,
					occasion: null,
					age: null
				},
				{
					kind: 'note',
					name: 'Tom',
					ref: null,
					text: 'Tom zieht nach Bern',
					day: null,
					month: null,
					dateKind: null,
					given: false,
					occasion: null
				},
				{
					kind: 'todo',
					name: 'Tom',
					ref: null,
					text: 'Tom das Buch zurückgeben',
					day: null,
					month: null,
					dateKind: null,
					given: false,
					occasion: null
				},
				{
					kind: 'plan',
					name: 'Tom',
					ref: null,
					text: 'Mit Tom im März in den Zoo',
					day: null,
					month: '2027-03',
					dateKind: null,
					given: false,
					occasion: null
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
					dateKind: null,
					given: false,
					occasion: null
				}
			]
		});
	});

	it('reads a pasted order given today as one given gift per product, each once, for its birthday', async () => {
		const order = [
			'Folgende Bücher schenken wir heute Tom zu seinem Geburtstagsfest Zugestellt: 17. Dezember',
			'Die Sendung wurde im Briefkasten zugestellt.',
			' Anissa - Tome 1 La naissance d’une peste (1)',
			'Anissa - Tome 1 La naissance d’une peste (1)',
			'Widerruf, Rückgabe oder Ersatz: Berechtigt bis zum 15. Januar 2027',
			'Nochmals kaufen',
			' Mistinguette - tome 3 La reine du collège (3)',
			'Mistinguette - tome 3 La reine du collège (3)',
			'Nochmals kaufen'
		].join('\n');
		expect(await ask(order)).toEqual({
			people: [{ name: 'Tom', ref: null }],
			items: [
				'Anissa - Tome 1 La naissance d’une peste',
				'Mistinguette - tome 3 La reine du collège'
			].map((text) => ({
				kind: 'gift',
				name: 'Tom',
				ref: null,
				text,
				when: 'heute',
				given: true,
				occasion: 'birthday'
			}))
		});
	});

	it('copies the words of time of a gift given yesterday, and leaves it without an occasion when none is said', async () => {
		const answer = (await ask('We gave Tom yesterday:\nTeapot (1)')) as {
			items: { text: string; when: string; occasion: string | null; given: boolean }[];
		};
		expect(answer.items).toMatchObject([
			{ text: 'Teapot', given: true, when: 'yesterday', occasion: null }
		]);
	});

	it('knows a person mentioned by their handle, first and last name run together', async () => {
		expect(await ask('Heute geschenkt an @TomMeier:\nTeapot (1)')).toMatchObject({
			people: [{ name: 'Tom', ref: null }],
			items: [{ kind: 'gift', name: 'Tom', text: 'Teapot', given: true, when: 'Heute' }]
		});
	});

	it('names the people alone first and proposes once that call is answered, as the live model does', async () => {
		const { first, second } = await turns('Tom wünscht sich ein Fondue-Set.');
		expect(first.map((call) => call.name)).toEqual(['moment_people']);
		expect(second.map((call) => call.name)).toEqual(['propose_gift']);
	});

	it('proposes nothing on the second turn when the moment holds nothing to keep', async () => {
		const { first, second } = await turns('Tom war heute da.');
		expect(first.map((call) => call.name)).toEqual(['moment_people']);
		expect(second).toEqual([]);
	});

	it('reads several gifts a person received in one sentence as one given gift each, the "von" kept in the title', async () => {
		expect(
			await ask(
				'Heute hat @TomBrunner ein YB-Tshirt und 50.- Metro Gutschein und eine YB Autogrammkarte von Spielername erhalten',
				'2026-12-20'
			)
		).toEqual({
			people: [{ name: 'Tom', ref: null }],
			items: ['YB-Tshirt', '50.- Metro Gutschein', 'YB Autogrammkarte von Spielername'].map(
				(text) => ({
					name: 'Tom',
					ref: null,
					kind: 'gift',
					text,
					when: 'Heute',
					given: true,
					occasion: null
				})
			)
		});
	});

	it('puts a gift one person handed another on the first name it reads, as a small model did', async () => {
		expect(
			await ask('Gestern hat @TomBrunner der @AnnaKeller ein Buch geschenkt', '2026-12-21')
		).toEqual({
			people: [
				{ name: 'Anna', ref: null },
				{ name: 'Tom', ref: null }
			],
			items: [
				{
					name: 'Tom',
					ref: null,
					kind: 'gift',
					text: 'Buch',
					when: 'Gestern',
					given: true,
					occasion: null,
					from: null
				}
			]
		});
	});

	it('copies the words of time of gifts received yesterday', async () => {
		const { items } = await ask('Gestern hat Tom ein Buch und eine Tasse bekommen', '2026-12-20');
		expect(items.map((item) => (item as { when: string }).when)).toEqual(['Gestern', 'Gestern']);
		expect(items.map((item) => (item as { text: string }).text)).toEqual(['Buch', 'Tasse']);
	});

	it('reads a gift for an occasion with both people named, its words of time as written', async () => {
		expect(
			await ask('Clara Muster hat zu Weihnachten Tom das Buch Die unendliche Geschichte geschenkt.')
		).toEqual({
			people: [{ name: 'Tom', ref: null }],
			items: [
				{
					name: 'Tom',
					ref: null,
					kind: 'gift',
					text: 'Die unendliche Geschichte',
					when: 'zu Weihnachten',
					given: true,
					occasion: null,
					from: { name: 'Clara Muster', ref: null }
				}
			]
		});
	});

	it('proposes nothing for a moment without a known name', async () => {
		expect(await ask('Wir waren spazieren.')).toEqual({ people: [], items: [] });
	});

	it('reads a birthday, the age and the school stage of one sentence, in German and English', async () => {
		const facts = async (text: string) =>
			((await ask(text)).items as Record<string, unknown>[]).map(
				({ kind, name, text, day, age }) => ({
					kind,
					name,
					text,
					day,
					age
				})
			);
		expect(
			await facts(
				'@TomBrunner hat am 17. Oktober Geburtstag, ist jetzt 5 Jahre alt und im 1. Kindergartenjahr.'
			)
		).toEqual([
			{ kind: 'birthday', name: 'Tom', text: '', day: '--10-17', age: 5 },
			{ kind: 'school', name: 'Tom', text: '1. Kindergartenjahr', day: null, age: undefined }
		]);
		expect(
			await facts(
				'Tom has his birthday on 17 October, is 5 years old now and in his first kindergarten year.'
			)
		).toEqual([
			{ kind: 'birthday', name: 'Tom', text: '', day: '--10-17', age: 5 },
			{ kind: 'school', name: 'Tom', text: 'first kindergarten year', day: null, age: undefined }
		]);
		expect(await facts('Tom ist 8 Jahre alt und in der 2. Klasse.')).toEqual([
			{ kind: 'birthday', name: 'Tom', text: '', day: null, age: 8 },
			{ kind: 'school', name: 'Tom', text: '2. Klasse', day: null, age: undefined }
		]);
	});

	it('copies a mistyped giver as written, the recipient being the only one it knows', async () => {
		const answer = await ask('Alxe Brunr hat zu Weihnachten Tom das Buch Momo geschenkt');
		expect(answer.items).toMatchObject([
			{ kind: 'gift', name: 'Tom', text: 'Momo', from: { name: 'Alxe Brunr', ref: null } }
		]);
	});

	it('proposes a move under the first name two people share', async () => {
		const answer = await ask('Anna zieht nach Thun.');
		expect(answer.items).toMatchObject([
			{ kind: 'note', name: 'Anna', text: 'Anna zieht nach Thun' }
		]);
	});

	it('plays a model slower than the timeout for a moment holding the cue', async () => {
		expect(DEMO_TOO_SLOW_CUE).toBe('[demo: too slow]');
		await expect(ask(`Tom wünscht sich Socken. ${DEMO_TOO_SLOW_CUE}`)).rejects.toBeInstanceOf(
			AssistantTimedOutError
		);
	});
});

const question = (text: string, findings: Finding[] = [], final = false) => {
	const { system, user, schema } = buildAskPrompt({
		question: text,
		today: '2026-12-02',
		findings,
		final,
		language: 'en'
	});
	return createDemoModel().complete({
		system,
		user,
		schema,
		signal: new AbortController().signal
	});
};

describe('createDemoModel, asked a question', () => {
	it('looks up the dates for a birthday cue, a name past the first word, else the longest word', async () => {
		const lookups = async (text: string) =>
			((await question(text)) as { lookups: unknown[] }).lookups;
		expect(await lookups('Wer hat bald Geburtstag?')).toEqual([
			{ tool: 'upcoming', argument: '30' }
		]);
		expect(await lookups('What does Lea wish for?')).toEqual([{ tool: 'person', argument: 'Lea' }]);
		expect(await lookups('where is the fondue?')).toEqual([{ tool: 'search', argument: 'fondue' }]);
	});

	it('answers with the first three records found and cites them', async () => {
		const lines = [
			'S1 [person · Lea Brunner]: Lea Brunner',
			'S2 [note · Lea Brunner · 2026-03-02 · private]: Moved to Bern',
			'S3 [gift · Lea Brunner]: idea: A fondue set',
			'S4 [todo · Lea Brunner]: Call'
		];
		expect(
			await question('What about Lea?', [{ lookup: { tool: 'person', argument: 'Lea' }, lines }])
		).toEqual({
			lookups: [],
			answer:
				'Lea Brunner: Lea Brunner\nLea Brunner: Moved to Bern\nLea Brunner: idea: A fondue set',
			sources: ['S1', 'S2', 'S3']
		});
	});

	it('says it found nothing, in the question’s language, also on the last round', async () => {
		const nothing = [{ lookup: { tool: 'search' as const, argument: 'x' }, lines: [] }];
		expect(await question('Was wünscht sich Lea?', nothing)).toMatchObject({
			answer: 'Dazu habe ich in euren Einträgen nichts gefunden.',
			sources: []
		});
		expect(await question('What about Lea?', [], true)).toMatchObject({
			answer: 'I found nothing about that in your records.'
		});
	});
});
