import { describe, expect, it } from 'bun:test';
import type { Proposal, SettledChange, SortedOut } from './proposals';
import type { NotYetAction } from './reading';
import { routeOf, type Route } from './route';

type Reading = Pick<SortedOut, 'intent' | 'proposals' | 'notYet' | 'unread'>;
const some = <T>(item: T) => [item];
const proposal: Proposal = {
	key: 'p',
	kind: 'gift',
	text: 'Fondue-Set',
	day: null,
	month: null,
	when: null,
	dateKind: null,
	given: false,
	occasion: null,
	age: null,
	birthYear: null,
	giver: null,
	previous: null,
	dated: null,
	person: { status: 'known', id: 'leo' }
};
const notYet: SettledChange<NotYetAction> = {
	action: 'person.add',
	person: { status: 'known', id: 'leo' },
	other: null,
	relation: null,
	text: 'Chor',
	when: null,
	day: null,
	month: null,
	occasion: null,
	age: null,
	said: ''
};
const read = (over: Partial<Reading>): Reading => ({
	intent: 'moment',
	proposals: [],
	notYet: [],
	unread: 0,
	...over
});

describe('routeOf', () => {
	const table: [string, Reading, Route][] = [
		['a question', read({ intent: 'question' }), 'ask'],
		[
			'a question with a stray change',
			read({ intent: 'question', proposals: some(proposal) }),
			'ask'
		],
		['a change', read({ intent: 'change', proposals: some(proposal) }), 'preview'],
		['a moment the model found a change in', read({ proposals: some(proposal) }), 'preview'],
		[
			'only a change Stella cannot make yet',
			read({ intent: 'change', notYet: some(notYet) }),
			'preview'
		],
		['only a part that could not be read', read({ intent: 'change', unread: 1 }), 'preview'],
		['a plain moment', read({}), 'nothing'],
		['a change that is already on record', read({ intent: 'change' }), 'nothing']
	];
	for (const [name, reading, route] of table)
		it(`sends ${name} to ${route}`, () => expect(routeOf(reading)).toBe(route));
});
