import { describe, expect, it } from 'bun:test';
import {
	CASES,
	TODAY,
	type EvalCase,
	type Expected
} from '../../../../../scripts/assistant-eval/cases';
import { HOLDOUT } from '../../../../../scripts/assistant-eval/holdout';
import { PEOPLE, RECORDS } from '../../../../../scripts/assistant-eval/household';
import { recordReads } from '../../../../../scripts/assistant-eval/records';
import { score } from '../../../../../scripts/assistant-eval/score';
import { VARIANTS } from '../../../../../scripts/assistant-eval/variants';
import { matchName } from '../../../assistant/people';
import { ACTION_WORDS, type RawChange } from '../../../assistant/reading';
import { findRecords, titleFits, type RecordKind } from '../../../assistant/records';
import { foldName } from '../../../immich/match';
import type { LanguageModel } from './ports';
import { entriesOf } from './weigh-records';

// The evaluation's product variant (scripts/assistant-eval) over a scripted model: it must supply everything the product reads.

const ALL_CASES = [...CASES, ...HOLDOUT];
const signal = new AbortController().signal;

/** Names nobody of the household has, which no matching can find in the text. */
const STRANGERS: Record<string, string> = {
	'typo-unknown': 'Zoltan',
	'amb-new-person': 'Yara Winter'
};

/** Texts that name somebody by a mistyped first name alone, which the product asks about. */
const ASKED = ['typo-oskar', 'h-typo-first'];

const wordsOf = (text: string) => text.split(/\s+/).map((word) => word.replace(/[.,:!?„“"]+$/, ''));

/** The words of the text that name `who`, as a model copies them. */
function nameIn({ id, text }: EvalCase, who: Expected['person']): string {
	const words = wordsOf(text);
	const spans = [2, 1].flatMap((size) =>
		words.map((_, at) => words.slice(at, at + size).join(' '))
	);
	const matches = spans.map((span) => ({ span, match: matchName(PEOPLE, span) }));
	const sure = matches.find(({ match }) =>
		typeof who === 'string'
			? match.status === 'known' && match.id === who
			: who.length > 0 &&
				match.status === 'open' &&
				match.candidateIds.length === who.length &&
				who.every((one) => match.candidateIds.includes(one))
	);
	const near = matches.find(
		({ match }) => match.status === 'open' && match.candidateIds[0] === who
	);
	const name = (sure ?? near)?.span;
	const said = name ?? STRANGERS[id];
	if (!said) throw new Error(`${id}: the text names nobody as ${String(who)}.`);
	return said;
}

/** The case's words that hold the stems it expects. */
function wordingIn({ text }: EvalCase, stems: string): string {
	const words = wordsOf(text);
	return foldName(stems)
		.split(' ')
		.map((stem) => words.find((word) => foldName(word).includes(stem)) ?? stem)
		.join(' ');
}

function whenOf({ day, occasion }: Expected): string | null {
	const yearly = /^--(\d\d)-(\d\d)$/.exec(day ?? '');
	const month = /^(\d{4})-(\d\d)$/.exec(day ?? '');
	const said = yearly
		? `${yearly[2]}.${yearly[1]}.`
		: month
			? new Date(`${day}-01`).toLocaleDateString('en', {
					month: 'long',
					year: 'numeric',
					timeZone: 'UTC'
				})
			: day;
	return [said, occasion].filter(Boolean).join(' ') || null;
}

const WORD_OF = new Map<string, string>(
	Object.entries(ACTION_WORDS).map(([word, action]) => [action, word])
);

const NOBODY: readonly Expected['action'][] = ['stock.add', 'circle.create', 'circle.rename'];

/** The expected words as the model writes them: a circle, then " -> " the new name or the role. */
function textOf(test: EvalCase, { action, text = '' }: Expected): string {
	if (action !== 'circle.rename' && action !== 'circle.setRole') return wordingIn(test, text);
	const [circle = '', ...rest] = text.split(' ');
	return `${wordingIn(test, circle)} -> ${wordingIn(test, rest.join(' '))}`;
}

/** What a model that reads the case right answers. */
function rightChange(test: EvalCase, want: Expected): RawChange {
	// A present for the stock and a circle made or renamed are about nobody; a group's recipients are one field.
	const about = NOBODY.includes(want.action) ? null : nameIn(test, want.person);
	const group = want.action === 'giftGroup.add' && want.other;
	const person = group ? `${about} und ${nameIn(test, want.other!)}` : about;
	const received = want.action === 'gift.received';
	return {
		action: received ? 'gift_given' : (WORD_OF.get(want.action) ?? want.action),
		person: received ? 'me' : person,
		other: received ? person : want.other && !group ? nameIn(test, want.other) : null,
		relation: want.relation ?? null,
		text: want.text ? textOf(test, want) : test.text,
		when: whenOf(want)
	};
}

const answering = (answer: unknown): LanguageModel => ({ complete: async () => answer });

const product = VARIANTS.product!;
const read = (test: EvalCase, changes: readonly RawChange[]) =>
	product.read(
		answering({ intent: test.intent ?? 'change', changes }),
		test.text,
		test.today ?? TODAY,
		signal
	);

describe('the evaluation of the product', () => {
	for (const test of ALL_CASES)
		it(`takes a right answer to ${test.id} for right`, async () => {
			const reading = await read(
				test,
				test.expect.map((want) => rightChange(test, want))
			);
			expect(score(test, reading)).toEqual({
				verdict: 'right',
				plausibleWrong: 0,
				asked: ASKED.includes(test.id) ? 1 : 0,
				intentRight: true,
				problems: []
			});
		});

	// The cases do not hold every action, but a real model may answer with any.
	for (const [word, action] of Object.entries(ACTION_WORDS))
		it(`reads ${word} as ${action}`, async () => {
			const { changes } = await product.read(
				answering({
					intent: 'change',
					changes: [
						{
							action: word,
							// Somebody on record is never new.
							person:
								action === 'person.add'
									? 'Yara'
									: NOBODY.includes(action)
										? null
										: action === 'giftGroup.add'
											? 'Oskar und Emma'
											: 'Oskar',
							other: 'Emma',
							relation: 'friend',
							text:
								action === 'field.set'
									? 'oskar@example.org'
									: action === 'gender.set'
										? 'männlich'
										: action === 'circle.rename' || action === 'circle.setRole'
											? 'Klavier -> Chor'
											: 'Klavier',
							when: '3. Mai'
						}
					]
				}),
				'Oskar, Yara, Emma, Klavier, Chor, männlich, 3. Mai',
				TODAY,
				signal
			);
			expect(changes.map((change) => change.action)).toEqual([action]);
		});
});

describe('the records of the invented household', () => {
	const VIEWER = { id: 'member', householdId: 'household' };
	const KINDS: readonly RecordKind[] = ['gift', 'todo', 'plan', 'note', 'date', 'moment'];
	const CHANGED =
		/^(gift\.(given|bought|remove)|(todo|plan)\.(done|remove)|(note|date|journal)\.remove)$/;
	const spoken = ALL_CASES.filter(({ category }) =>
		['gift', 'records', 'removal', 'slice15'].includes(category)
	).flatMap((test) =>
		test.expect.flatMap((want) => {
			const kind = want.action.startsWith('journal.')
				? 'moment'
				: KINDS.find((one) => want.action.startsWith(`${one}.`));
			const of = want.person;
			return kind && CHANGED.test(want.action) && typeof of === 'string' && want.text
				? [{ id: test.id, kind, of, said: wordingIn(test, want.text) }]
				: [];
		})
	);

	it('are spoken of by gift, to-do, outing, note, yearly date and moment', () => {
		expect([...new Set(spoken.map(({ kind }) => kind))].sort()).toEqual([
			'date',
			'gift',
			'moment',
			'note',
			'plan',
			'todo'
		]);
	});

	for (const { id, kind, of, said } of spoken)
		it(`hold exactly one open ${kind} that ${id} speaks of`, async () => {
			const entries = await entriesOf(recordReads, VIEWER, of, kind, true);
			expect(findRecords(entries, said, ['open'], kind)).toHaveLength(1);
		});

	it.each([
		['Teleskop', 'gift', ['elias', 'oskar']],
		['Rezept', 'todo', ['nina', 'sophie']],
		['Hallenbad', 'plan', ['luca', 'tim']],
		['Nussallergie', 'note', ['jonas', 'luca']],
		['Namenstag', 'date', ['rosa', 'vreni']],
		['Hochzeitstag', 'date', ['markus', 'sandra']]
	] as const)('have %s as a %s of two people', async (said, kind, holders) => {
		const found = await Promise.all(
			PEOPLE.map(async ({ id }) => {
				const entries = await entriesOf(recordReads, VIEWER, id, kind, true);
				return entries
					.filter(
						({ title, also, stage }) =>
							stage === 'open' && (titleFits(said, title) || titleFits(said, also ?? ''))
					)
					.map(() => id);
			})
		);
		expect(found.flat().sort()).toEqual([...holders]);
	});

	it.each([
		['gift', 'oskar', ['open', 'open', 'open', 'bought', 'done']],
		['todo', 'nina', ['open', 'open', 'done']],
		['plan', 'tim', ['open', 'open', 'done']]
	] as const)('tell a %s of %s that is over from an open one', async (kind, of, stages) => {
		const entries = await entriesOf(recordReads, VIEWER, of, kind, true);
		expect(entries.map(({ stage }) => stage)).toEqual([...stages]);
	});

	it('are all of people the household has', () => {
		const ids = PEOPLE.map(({ id }) => id);
		expect(RECORDS.filter(({ of }) => !ids.includes(of))).toEqual([]);
	});
});
