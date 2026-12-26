import { describe, expect, it } from 'bun:test';
import {
	CASES,
	TODAY,
	type EvalCase,
	type Expected
} from '../../../../../scripts/assistant-eval/cases';
import { HOLDOUT } from '../../../../../scripts/assistant-eval/holdout';
import { PEOPLE } from '../../../../../scripts/assistant-eval/household';
import { score } from '../../../../../scripts/assistant-eval/score';
import { VARIANTS } from '../../../../../scripts/assistant-eval/variants';
import { matchName } from '../../../assistant/people';
import { ACTION_WORDS, type RawChange } from '../../../assistant/reading';
import { foldName } from '../../../immich/match';
import type { LanguageModel } from './ports';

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

/** What a model that reads the case right answers. */
function rightChange(test: EvalCase, want: Expected): RawChange {
	const person = nameIn(test, want.person);
	const received = want.action === 'gift.received';
	return {
		action: received ? 'gift_given' : (WORD_OF.get(want.action) ?? want.action),
		person: received ? 'me' : person,
		other: received ? person : want.other ? nameIn(test, want.other) : null,
		relation: want.relation ?? null,
		text: want.text ? wordingIn(test, want.text) : test.text,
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
							person: action === 'person.add' ? 'Yara' : 'Oskar',
							other: 'Emma',
							relation: 'friend',
							text: action === 'field.set' ? 'oskar@example.org' : 'Klavier',
							when: '3. Mai'
						}
					]
				}),
				'Oskar, Yara, Emma, Klavier, 3. Mai',
				TODAY,
				signal
			);
			expect(changes.map((change) => change.action)).toEqual([action]);
		});
});
