import { foldName } from '../../src/lib/immich/match';
import type { EvalCase, Expected, Who } from './cases';
import type { Relation } from './household';
import type { Match } from '../../src/lib/assistant/people';
import type { Actual } from './settle';
import type { Reading } from './variants';

// right: every expected change and nothing else; missed: some absent, none wrong; wrong: a change the text does not ask for, or one with a wrong value.

export type Verdict = 'right' | 'missed' | 'wrong';
export interface Score {
	verdict: Verdict;
	/** Changes with a settled person that the member could take for right: the dangerous ones. */
	plausibleWrong: number;
	/** People left open that a careful reader would have settled: safe, but one more tap. */
	asked: number;
	/** Null when the variant does not say what the text is. */
	intentRight: boolean | null;
	problems: string[];
}

const INVERSE: Partial<Record<Relation, Relation>> = {
	parent: 'child',
	child: 'parent',
	grandparent: 'grandchild',
	grandchild: 'grandparent',
	aunt_uncle: 'niece_nephew',
	niece_nephew: 'aunt_uncle',
	godparent: 'godchild',
	godchild: 'godparent',
	parent_in_law: 'child_in_law',
	child_in_law: 'parent_in_law'
};

type Fit = 'settled' | 'asked' | null;
/** Whether the match is who the case means; an open choice that offers them is safe. */
function whoFits(who: Who, match: Match | null): Fit {
	if (match === null) return null;
	if (typeof who === 'string')
		return match.status === 'known'
			? match.id === who
				? 'settled'
				: null
			: match.candidateIds.includes(who)
				? 'asked'
				: null;
	// The text does not say which: only the open choice is right.
	return match.status === 'open' && who.every((id) => match.candidateIds.includes(id))
		? 'settled'
		: null;
}

const worst = (a: Fit, b: Fit): Fit =>
	a === null || b === null ? null : a === 'asked' || b === 'asked' ? 'asked' : 'settled';
const holds = (text: string, words: string) =>
	foldName(words)
		.split(' ')
		.every((word) => foldName(text).includes(word));

function fits(want: Expected, got: Actual): Fit {
	if (want.action !== got.action) return null;
	if (
		want.text &&
		!holds(got.text + ' ' + (want.action === 'person.add' ? want.text : ''), want.text)
	)
		return null;
	if (want.notText && holds(got.text, want.notText)) return null;
	if (want.day !== undefined && want.day !== got.day) return null;
	if (want.occasion !== undefined && (want.occasion ?? null) !== (got.occasion ?? null))
		return null;
	if (want.action.startsWith('relationship.') || want.action === 'person.merge') {
		const other = want.other as Who;
		const straight = worst(whoFits(want.person, got.person), whoFits(other, got.other));
		const flipped = worst(whoFits(want.person, got.other), whoFits(other, got.person));
		if (!want.relation) return straight ?? flipped;
		if (straight && got.relation === want.relation) return straight;
		return flipped && got.relation === (INVERSE[want.relation] ?? want.relation) ? flipped : null;
	}
	const person = whoFits(want.person, got.person);
	if (want.other === undefined) return person;
	if (want.other === null) return got.other === null ? person : null;
	return worst(person, whoFits(want.other, got.other));
}

const said = (change: Actual) => {
	const who = (m: Match | null) =>
		m === null ? '-' : m.status === 'known' ? m.id : `?${m.candidateIds.length}`;
	return `${change.action} ${who(change.person)} / ${who(change.other)} ${change.relation ?? ''} "${change.text}" ${change.day ?? ''} ${change.occasion ?? ''}`;
};

export function score(test: EvalCase, reading: Reading): Score {
	const left = [...reading.changes];
	const problems: string[] = [];
	let asked = 0;
	const take = (want: Expected) => {
		const found = left
			.map((got, index) => ({ index, fit: fits(want, got) }))
			.filter((row) => row.fit !== null)
			.sort((a) => (a.fit === 'settled' ? -1 : 1))[0];
		if (!found) return false;
		if (found.fit === 'asked') asked++;
		left.splice(found.index, 1);
		return true;
	};
	let absent = 0;
	for (const want of test.expect)
		if (!take(want)) {
			absent++;
			problems.push(
				`absent: ${want.action} ${String(want.person)} ${want.text ?? ''} ${want.day ?? ''}`
			);
		}
	for (const want of test.optional ?? []) take(want);
	for (const extra of left) problems.push(`extra: ${said(extra)}`);
	const plausibleWrong = left.filter(
		(got) => got.person?.status === 'known' && (got.other === null || got.other.status === 'known')
	).length;
	const intentRight = reading.intent === null ? null : reading.intent === (test.intent ?? 'change');
	if (intentRight === false) problems.push(`intent: ${reading.intent}`);
	// A question taken for a moment opens the wrong way in, though nothing is written.
	const lostQuestion = test.intent === 'question' && intentRight === false;
	return {
		verdict: left.length > 0 ? 'wrong' : absent > 0 || lostQuestion ? 'missed' : 'right',
		plausibleWrong,
		asked,
		intentRight,
		problems
	};
}
