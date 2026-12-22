import { describe, expect, it } from 'bun:test';
import { notConversing } from '../testing/models';
import type { AskRecord } from '../../../assistant/ask-records';
import { ask as askQuestion, type AskDeps, type AskInput, type AskLookups } from './ask';
import {
	AssistantAnswerUnreadableError,
	AssistantTimedOutError,
	AssistantUnreachableError,
	type CompletionRequest,
	type LanguageModel
} from './ports';

const viewer = { id: 'u', householdId: 'h' };
const today = '2026-12-02';
const language = 'en';

/** A deadline that never fires and a browser that never leaves. */
const open = () => new AbortController().signal;

/** `ask` with what a case does not care about filled in. */
const ask = (
	deps: Omit<AskDeps, 'deadline'> & Partial<Pick<AskDeps, 'deadline'>>,
	as: typeof viewer,
	input: Omit<AskInput, 'signal'> & Partial<Pick<AskInput, 'signal'>>
) => askQuestion({ deadline: open, ...deps }, as, { signal: open(), ...input });

const fondue: AskRecord = {
	key: 'gift:g1',
	kind: 'gift',
	person: 'Lea Brunner',
	personId: 'c1',
	text: 'A fondue set',
	label: 'A fondue set',
	day: null,
	href: '/contacts/c1#section-gifts',
	private: false
};
const bern: AskRecord = {
	key: 'note:n1',
	kind: 'note',
	person: 'Lea Brunner',
	personId: 'c1',
	text: 'Moved to Bern',
	label: 'Moved to Bern',
	day: '2026-03-02',
	href: '/contacts/c1#section-notes',
	private: true
};

/** A model that answers each round from `answers` in turn and keeps what it was asked. */
function scripted(...answers: unknown[]) {
	const asked: CompletionRequest[] = [];
	const model: LanguageModel = {
		converse: notConversing,
		complete: async (request) => {
			asked.push(request);
			return answers[asked.length - 1] ?? answers.at(-1);
		}
	};
	return { model, asked };
}

/** Lookups that find `records` for anything and keep what they were asked. */
function lookupsFinding(records: AskRecord[]) {
	const calls: string[] = [];
	const lookups: AskLookups = {
		person: async (v, name, day) => {
			calls.push(`person ${name} ${day} ${v.id}`);
			return records;
		},
		upcoming: async (v, days, day) => {
			calls.push(`upcoming ${days} ${day} ${v.id}`);
			return records;
		},
		search: async (v, words) => {
			calls.push(`search ${words} ${v.id}`);
			return records;
		}
	};
	return { lookups, calls };
}

const lookup = (tool: string, argument: string) => ({
	lookups: [{ tool, argument }],
	answer: '',
	sources: []
});
const answer = (text: string, sources: string[] = []) => ({ lookups: [], answer: text, sources });

describe('ask', () => {
	it('runs the lookups the model asks for as the member, then answers with the cited sources', async () => {
		const { model, asked } = scripted(
			lookup('person', 'Lea'),
			answer('Lea wishes for a fondue set [S1].', ['S1', 'S7'])
		);
		const { lookups, calls } = lookupsFinding([fondue, bern]);
		const answered = await ask({ model, lookups }, viewer, {
			question: ' What does Lea wish for? ',
			today,
			language
		});
		expect(calls).toEqual(['person Lea 2026-12-02 u']);
		expect(asked).toHaveLength(2);
		expect(asked[1].user).toContain(
			'1. person "Lea":\nS1 [gift · Lea Brunner]: A fondue set\nS2 [note · Lea Brunner · 2026-03-02 · private]: Moved to Bern'
		);
		expect(asked[0].user).toContain('<question>\nWhat does Lea wish for?\n</question>');
		expect(answered).toEqual({
			text: 'Lea wishes for a fondue set.',
			sources: [
				{
					kind: 'gift',
					label: 'A fondue set',
					person: 'Lea Brunner',
					href: '/contacts/c1#section-gifts',
					private: false
				}
			],
			lookedUp: [{ tool: 'person', argument: 'Lea' }]
		});
	});

	it('asks nothing for an empty question', async () => {
		const { model, asked } = scripted(answer('x'));
		const { lookups } = lookupsFinding([]);
		expect(await ask({ model, lookups }, viewer, { question: '  ', today, language })).toBeNull();
		expect(asked).toHaveLength(0);
	});

	it('answers straight away when the model needs no lookup, with no sources', async () => {
		const { model } = scripted(answer('I found nothing about that.', ['S1']));
		const { lookups, calls } = lookupsFinding([fondue]);
		expect(await ask({ model, lookups }, viewer, { question: 'Hi?', today, language })).toEqual({
			text: 'I found nothing about that.',
			sources: [],
			lookedUp: []
		});
		expect(calls).toEqual([]);
	});

	it('reads a number of days for upcoming, 30 when it is none, and says the days it read', async () => {
		const { model } = scripted(
			{
				lookups: [
					{ tool: 'upcoming', argument: '14' },
					{ tool: 'upcoming', argument: 'soon' },
					{ tool: 'upcoming', argument: '9999' }
				],
				answer: '',
				sources: []
			},
			answer('Nothing.')
		);
		const { lookups, calls } = lookupsFinding([]);
		const answered = await ask({ model, lookups }, viewer, {
			question: 'Coming up?',
			today,
			language
		});
		expect(answered?.lookedUp.map((l) => l.argument)).toEqual(['14', '30', '366']);
		expect(calls).toEqual([
			'upcoming 14 2026-12-02 u',
			'upcoming 30 2026-12-02 u',
			'upcoming 366 2026-12-02 u'
		]);
	});

	it('runs at most three lookups a round', async () => {
		const many = ['a', 'b', 'c', 'd'].map((argument) => ({ tool: 'search', argument }));
		const { model } = scripted({ lookups: many, answer: '', sources: [] }, answer('Done.'));
		const { lookups, calls } = lookupsFinding([]);
		const answered = await ask({ model, lookups }, viewer, { question: 'q', today, language });
		expect(calls).toEqual(['search a u', 'search b u', 'search c u']);
		expect(answered?.lookedUp.map((l) => l.argument)).toEqual(['a', 'b', 'c']);
	});

	it('asks five times at most, and the fifth time without lookups', async () => {
		const { model, asked } = scripted(
			lookup('search', '1'),
			lookup('search', '2'),
			lookup('search', '3'),
			lookup('search', '4'),
			{ lookups: [{ tool: 'search', argument: '5' }], answer: 'Bern.', sources: [] }
		);
		const { lookups, calls } = lookupsFinding([]);
		const answered = await ask({ model, lookups }, viewer, { question: 'q', today, language });
		expect(asked).toHaveLength(5);
		expect(JSON.stringify(asked[3].schema)).toContain('lookups');
		expect(JSON.stringify(asked[4].schema)).not.toContain('lookups');
		expect(calls).toHaveLength(4);
		expect(answered?.text).toBe('Bern.');
	});

	it('runs a lookup asked twice in one round once, and counts it once towards three', async () => {
		const { model } = scripted(
			{
				lookups: [
					{ tool: 'person', argument: 'Noah' },
					{ tool: 'person', argument: 'noah' },
					{ tool: 'upcoming', argument: '30' },
					{ tool: 'upcoming', argument: 'soon' },
					{ tool: 'search', argument: 'Lager' }
				],
				answer: '',
				sources: []
			},
			answer('Done.')
		);
		const { lookups, calls } = lookupsFinding([]);
		await ask({ model, lookups }, viewer, { question: 'q', today, language });
		expect(calls).toEqual([
			'person Noah 2026-12-02 u',
			'upcoming 30 2026-12-02 u',
			'search Lager u'
		]);
	});

	it('cuts a long question before the model reads it', async () => {
		const { model, asked } = scripted(answer('Fine.'));
		const { lookups } = lookupsFinding([]);
		await ask({ model, lookups }, viewer, { question: 'a'.repeat(600), today, language });
		expect(asked[0].user).toContain(`<question>\n${'a'.repeat(500)}\n</question>`);
	});

	it('makes the next round the last when the model only repeats a lookup it had', async () => {
		const { model, asked } = scripted(
			lookup('search', 'Bern'),
			lookup('search', 'bern'),
			answer('Lea moved to Bern.', ['S1'])
		);
		const { lookups, calls } = lookupsFinding([bern]);
		const answered = await ask({ model, lookups }, viewer, { question: 'q', today, language });
		expect(calls).toEqual(['search Bern u']);
		expect(asked).toHaveLength(3);
		expect(JSON.stringify(asked[2].schema)).not.toContain('lookups');
		expect(answered?.sources.map((s) => s.href)).toEqual(['/contacts/c1#section-notes']);
	});

	it('gives a record found twice one ref', async () => {
		const { model, asked } = scripted(
			lookup('person', 'Lea'),
			lookup('search', 'fondue'),
			answer('A fondue set.', ['S1'])
		);
		const { lookups } = lookupsFinding([fondue]);
		await ask({ model, lookups }, viewer, { question: 'q', today, language });
		expect(asked[2].user).toContain('2. search "fondue":\nS1 [gift · Lea Brunner]: A fondue set');
		expect(asked[2].user).not.toContain('S2');
	});

	it('throws the unreadable error for an answer that is no object or says nothing', async () => {
		const { lookups } = lookupsFinding([]);
		for (const reply of ['plain text', answer('  '), answer('[S1]')]) {
			const { model } = scripted(reply);
			await expect(
				ask({ model, lookups }, viewer, { question: 'q', today, language })
			).rejects.toBeInstanceOf(AssistantAnswerUnreadableError);
		}
	});

	it('passes the unreachable error on, so the question stays', async () => {
		const model: LanguageModel = {
			converse: notConversing,
			complete: async () => {
				throw new AssistantUnreachableError('timeout');
			}
		};
		const { lookups } = lookupsFinding([]);
		await expect(
			ask({ model, lookups }, viewer, { question: 'q', today, language })
		).rejects.toBeInstanceOf(AssistantUnreachableError);
	});
});

describe('ask — the deadline and the abort', () => {
	const input = { question: 'Lea?', today, language } as const;

	it('hands every round the one deadline of the request', async () => {
		let deadlines = 0;
		const { model, asked } = scripted(lookup('search', 'Lea'), answer('Yes.'));
		const deadline = () => {
			deadlines++;
			return open();
		};
		await ask({ model, lookups: lookupsFinding([fondue]).lookups, deadline }, viewer, input);
		expect(deadlines).toBe(1);
		expect(asked).toHaveLength(2);
		expect(asked[1]?.signal).toBe(asked[0]?.signal);
	});

	it.each([
		['the time is used up', new DOMException('late', 'TimeoutError'), 'deadline'],
		['the browser has gone', new DOMException('left', 'AbortError'), 'browser']
	] as const)('asks no second round once %s', async (_case, reason, who) => {
		const ending = new AbortController();
		const { model, asked } = scripted(lookup('search', 'Lea'), answer('Yes.'));
		const lookups: AskLookups = {
			...lookupsFinding([fondue]).lookups,
			search: async () => {
				ending.abort(reason);
				return [fondue];
			}
		};
		const run =
			who === 'deadline'
				? ask({ model, lookups, deadline: () => ending.signal }, viewer, input)
				: ask({ model, lookups }, viewer, { ...input, signal: ending.signal });
		if (who === 'deadline') await expect(run).rejects.toBeInstanceOf(AssistantTimedOutError);
		else await expect(run).rejects.toBe(reason);
		expect(asked).toHaveLength(1);
	});
});
