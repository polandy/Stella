import { describe, expect, it } from 'bun:test';
import { proposalsOf } from './filing';
import { newCircleRef, type Group } from './memberships';
import { NOBODY } from './person-facts';
import { previewOf, setItemsOf } from './preview';
import type { Proposal } from './proposals';
import type { RawChange } from './reading';
import {
	circleCreated,
	commandsOf,
	edited,
	fieldKey,
	reviewOf,
	toggled,
	unknownLines,
	unwritten,
	type Review
} from './review';
import { settle } from './settle';

// The rows that make, rename and give a role to a circle, and the join that waits for the one that makes it (docs/dev/02 §2.28.16).

const TODAY = '2026-12-21';
const people = [
	{
		...{ id: 'lea', displayName: 'Lea Brunner', firstName: 'Lea', lastName: 'Brunner' },
		...{ nickname: null, formerName: null }
	}
];
const raw = (action: string, text: string | null, person: string | null = null): RawChange => ({
	...{ action, person, other: null, relation: null, text, when: null }
});
const filed = (said: string, change: RawChange) => {
	const settled = settle([change], said, TODAY, { people, links: [], named: [] });
	const { proposals, unread } = proposalsOf(settled.changes, TODAY);
	return { proposals, unread: unread + settled.unread, settled };
};

const chor: Group = { id: 'chor', name: 'Chor', members: ['lea'], roles: { lea: 'Kassier' } };
const reviewed = (proposals: Proposal[], groups: Group[] = []): Review =>
	reviewOf(
		{
			...{ intent: 'change', notYet: [], unread: 0, context: {} },
			people: [{ status: 'known', id: 'lea' }],
			proposals: proposals.map((one) => ({ ...one, groups })),
			names: { lea: 'Lea Brunner', tim: 'Tim Huber' },
			records: {
				lea: { ...NOBODY, displayName: 'Lea Brunner' },
				tim: { ...NOBODY, displayName: 'Tim Huber' }
			}
		},
		'text'
	);
/** The rows of the changes; the moment is not under test here. */
const rowsIn = (review: Review) =>
	previewOf(review, {
		...{ photos: 0, anchorId: null, referenced: [], subjectIds: [], allowed: () => true },
		...{ locale: 'en', visibility: 'shared' }
	}).filter(({ action }) => action !== 'moment');
const itemsOf = (review: Review) => {
	let n = 0;
	return setItemsOf(review, rowsIn(review), {
		...{ visibility: 'shared', issuedAt: 1 },
		newId: () => `id${n++}`
	});
};

const MAKE = 'Leg bitte einen neuen Kreis Wandergruppe an';
const make = () => filed(MAKE, raw('circle_create', 'Wandergruppe')).proposals;

describe('the model’s answer as a proposal', () => {
	it('makes a circle about nobody, from the member’s own words', () => {
		const { proposals } = filed(MAKE, raw('circle_create', 'Wandergruppe', 'Lea'));
		expect(proposals).toMatchObject([
			{ kind: 'circleCreate', text: 'Wandergruppe', person: { status: 'known', id: '' } }
		]);
	});

	it('drops without a word a name the member did not say, such as one from a quoted letter', () => {
		const said = 'Im Brief steht: «Wir gründen den Kreis Skiclub für alle»';
		expect(filed(said, raw('circle_create', 'Skiclub'))).toMatchObject({
			proposals: [],
			unread: 0
		});
		expect(filed('Hallo', raw('circle_rename', 'Chor -> Kirchenchor')).proposals).toEqual([]);
	});

	it('keeps the name so far and the new one apart, for a rename and for a role', () => {
		const rename = filed(
			'Der Kreis Chor heisst jetzt Kirchenchor',
			raw('circle_rename', 'Chor -> Kirchenchor')
		);
		expect(rename.proposals).toMatchObject([
			{ kind: 'circleRename', text: 'Chor', renamed: 'Kirchenchor' }
		]);
		const role = filed(
			'Lea ist im Chor jetzt Leiterin',
			raw('circle_role', 'Chor -> Leiterin', 'Lea')
		);
		expect(role.proposals).toMatchObject([
			{ kind: 'circleRole', text: 'Chor', renamed: 'Leiterin', person: { id: 'lea' } }
		]);
	});

	it('counts as unread a rename or a role without both words, and a role without a person', () => {
		expect(filed('Chor umbenennen', raw('circle_rename', 'Chor'))).toMatchObject({ unread: 1 });
		expect(filed('Lea im Chor', raw('circle_role', 'Chor', 'Lea'))).toMatchObject({ unread: 1 });
		expect(filed('Der Chor ist Leiterin', raw('circle_role', 'Chor -> Leiterin'))).toMatchObject({
			unread: 1
		});
	});
});

describe('the row that makes a circle', () => {
	it('is an addition, ticked, with the name editable, and sends circle.create under its name', () => {
		const review = reviewed(make());
		expect(rowsIn(review)).toMatchObject([
			{
				...{ action: 'circle.create', risk: 'adds', ticked: true, blockedBy: null, person: null },
				fields: [{ name: 'circle', before: null, after: 'Wandergruppe', edit: { type: 'text' } }]
			}
		]);
		expect(itemsOf(review)).toMatchObject([
			{
				command: { type: 'circle.create', payload: { name: 'Wandergruppe' } },
				expect: null,
				as: newCircleRef('Wandergruppe')
			}
		]);
	});

	it('is no row where a circle of that name is there', () => {
		expect(rowsIn(reviewed(make(), [{ ...chor, name: 'wandergruppe', members: [] }]))).toEqual([]);
	});

	it('cannot be saved with the name taken out', () => {
		const review = edited(reviewed(make()), fieldKey('0', 'circle'), ' ');
		expect(rowsIn(review)).toMatchObject([{ blockedBy: 'empty' }]);
		expect(itemsOf(review)).toEqual([]);
	});
});

describe('the row that renames a circle', () => {
	const rename = () =>
		filed('Der Kreis Chor heisst jetzt Kirchenchor', raw('circle_rename', 'Chor -> Kirchenchor'))
			.proposals;

	it('shows the old name and the new one and expects the old one on record', () => {
		const review = reviewed(rename(), [chor]);
		expect(rowsIn(review)).toMatchObject([
			{
				action: 'circle.rename',
				risk: 'changes',
				fields: [{ name: 'circle', before: 'Chor', after: 'Kirchenchor' }]
			}
		]);
		expect(itemsOf(review)).toMatchObject([
			{
				command: { type: 'circle.rename', payload: { circleId: 'chor', name: 'Kirchenchor' } },
				expect: 'Chor'
			}
		]);
	});

	it('shows the name a save found meanwhile as its before, unticked, and expects that one next', () => {
		const review = unwritten(reviewed(rename(), [chor]), {
			stale: [{ key: '0', current: 'Männerchor' }],
			refused: null
		});
		expect(rowsIn(review)).toMatchObject([
			{ ticked: false, fields: [{ name: 'circle', before: 'Männerchor', after: 'Kirchenchor' }] }
		]);
		expect(itemsOf(toggled(review, '0'))).toMatchObject([
			{ command: { type: 'circle.rename' }, expect: 'Männerchor' }
		]);
	});

	it('is no row for the name it already has', () => {
		const same = filed('Der Kreis Chor heisst jetzt chor', raw('circle_rename', 'Chor -> chor'));
		expect(rowsIn(reviewed(same.proposals, [chor]))).toEqual([]);
	});

	it('asks which one where several circles fit', () => {
		const other: Group = { id: 'chor2', name: 'Choir', members: [] };
		const review = reviewed(rename(), [chor, other]);
		expect(rowsIn(review)).toMatchObject([
			{
				blockedBy: 'choose',
				fields: [{ name: 'which', edit: { type: 'choice' } }, { name: 'circle' }]
			}
		]);
		expect(itemsOf(review)).toEqual([]);
	});
});

describe('the row that gives somebody a role', () => {
	const role = (text = 'Chor -> Leiterin') =>
		filed(`Lea ist im ${text}`, raw('circle_role', text, 'Lea')).proposals;

	it('shows the role so far and the new one, and sends it for that person', () => {
		const review = reviewed(role(), [chor]);
		expect(rowsIn(review)).toMatchObject([
			{
				action: 'circle.setRole',
				risk: 'changes',
				fields: [
					{ name: 'circle', after: 'Chor', edit: null },
					{ name: 'role', before: 'Kassier', after: 'Leiterin' }
				]
			}
		]);
		expect(itemsOf(review)).toMatchObject([
			{
				command: {
					type: 'circle.setRole',
					payload: { contactId: 'lea', circleId: 'chor', role: 'Leiterin' }
				},
				expect: 'Kassier'
			}
		]);
	});

	it('shows the role a save found meanwhile as its before, unticked, and expects that one next', () => {
		const review = unwritten(reviewed(role(), [chor]), {
			stale: [{ key: '0', current: 'Sopran' }],
			refused: null
		});
		expect(rowsIn(review)).toMatchObject([
			{
				ticked: false,
				fields: [{ name: 'circle' }, { name: 'role', before: 'Sopran', after: 'Leiterin' }]
			}
		]);
		expect(itemsOf(toggled(review, '0'))).toMatchObject([
			{ command: { type: 'circle.setRole' }, expect: 'Sopran' }
		]);
	});

	it('is a row with nothing to save for somebody who is not in the circle, and says so', () => {
		const review = reviewed(role(), [{ ...chor, members: [], roles: {} }]);
		expect(rowsIn(review)).toMatchObject([{ blockedBy: 'notInCircle' }]);
		expect(itemsOf(review)).toEqual([]);
	});

	it('looks among every circle while it is open whom it is for, and saves nothing yet', () => {
		const open = role().map((one) => ({
			...one,
			person: { status: 'open' as const, said: 'Lea', candidateIds: ['lea', 'tim'] }
		}));
		const empty: Group = { id: 'chor-2', name: 'Chorus', members: [] };
		const review = reviewed(open, [chor, empty]);
		expect(rowsIn(review)).toMatchObject([
			{
				blockedBy: 'person',
				fields: [
					{ name: 'which', edit: { options: [{ value: 'chor' }, { value: 'chor-2' }] } },
					{ name: 'circle' },
					{ name: 'role', before: null, after: 'Leiterin' }
				]
			}
		]);
		expect(itemsOf(review)).toEqual([]);
	});

	it('is no row for the role the person has', () => {
		expect(rowsIn(reviewed(role('Chor -> Kassier'), [chor]))).toEqual([]);
	});
});

describe('a join of a circle nobody has', () => {
	const join = () =>
		filed('Lea ist neu im Kreis Wandergruppe', raw('circle_join', 'Wandergruppe', 'Lea')).proposals;
	const asked = () => circleCreated(reviewed(join()), '0');

	it('is no row until the member asks for the circle to be made', () => {
		expect(rowsIn(reviewed(join()))).toEqual([]);
	});

	it('then adds the row that makes the circle before the join, which sends the circle by its name', () => {
		const review = asked();
		expect(rowsIn(review).map(({ action, blockedBy }) => [action, blockedBy])).toEqual([
			['circle.create', null],
			['circle.join', null]
		]);
		const items = itemsOf(review);
		expect(items.map(({ command }) => command.type)).toEqual(['circle.create', 'circle.join']);
		expect(items[0]).toMatchObject({ as: newCircleRef('Wandergruppe') });
		expect(items[1]?.command).toMatchObject({
			payload: { contactId: 'lea', circleId: newCircleRef('Wandergruppe') }
		});
	});

	it('cannot be saved while the row that makes the circle is not, and says why', () => {
		const review = toggled(asked(), '0.circle');
		expect(
			rowsIn(review).map(({ action, ticked, blockedBy }) => [action, ticked, blockedBy])
		).toEqual([
			['circle.create', false, null],
			['circle.join', true, 'newCircle']
		]);
		expect(itemsOf(review)).toEqual([]);
		const again = toggled(review, '0.circle');
		expect(itemsOf(again)).toHaveLength(2);
	});

	it('cannot be saved while the name of the new circle is taken out', () => {
		const review = edited(asked(), fieldKey('0.circle', 'circle'), '');
		expect(rowsIn(review).map(({ blockedBy }) => blockedBy)).toEqual(['empty', 'newCircle']);
	});

	it('follows the name the member gives the new circle', () => {
		const review = edited(asked(), fieldKey('0.circle', 'circle'), 'Wanderfreunde');
		const items = itemsOf(review);
		expect(items[0]).toMatchObject({ as: newCircleRef('Wanderfreunde') });
		expect(items[1]?.command).toMatchObject({
			payload: { circleName: 'Wanderfreunde', circleId: newCircleRef('Wanderfreunde') }
		});
	});

	it('depends on a row of the text itself that makes the circle, with no question asked', () => {
		const both = [...make(), ...join().map((one) => ({ ...one, key: '1' }))];
		const review = reviewed(both);
		expect(rowsIn(review).map(({ action, blockedBy }) => [action, blockedBy])).toEqual([
			['circle.create', null],
			['circle.join', null]
		]);
		expect(
			commandsOf(toggled(review, '0'), { newId: () => 'x', issuedAt: 1, visibility: 'shared' })
		).toEqual([]);
	});

	describe('joined by two people', () => {
		const tim = (): Proposal => ({
			...join()[0]!,
			key: '1',
			person: { status: 'known', id: 'tim' }
		});
		const lines = [
			{ kind: 'circle' as const, name: 'Wandergruppe', personId: 'lea', key: '0' },
			{ kind: 'circle' as const, name: 'wandergruppe', personId: 'tim', key: '1' },
			{ kind: 'tag' as const, name: 'Wandergruppe', personId: 'lea' }
		];
		const both = () => {
			const review = reviewed([...join(), tim()]);
			return { ...review, sorted: { ...review.sorted, unknown: lines } };
		};

		it('makes the circle by one row, on which both joins wait, whichever line was tapped', () => {
			for (const tapped of ['0', '1']) {
				const review = circleCreated(both(), tapped);
				const items = itemsOf(review);
				expect(items.map(({ command }) => command.type)).toEqual([
					'circle.create',
					'circle.join',
					'circle.join'
				]);
				expect(items.slice(1).map(({ command }) => command.payload)).toMatchObject([
					{ contactId: 'lea', circleId: newCircleRef('Wandergruppe') },
					{ contactId: 'tim', circleId: newCircleRef('Wandergruppe') }
				]);
				expect(unknownLines(review)).toEqual([lines[2]!]);
			}
		});

		it('keeps both lines with *Create it* until one is tapped', () => {
			expect(unknownLines(both())).toEqual(lines);
			expect(rowsIn(both())).toEqual([]);
		});

		it('makes neither join savable while the one row that makes the circle is unticked', () => {
			const review = toggled(circleCreated(both(), '1'), '0.circle');
			expect(rowsIn(review).map(({ action, blockedBy }) => [action, blockedBy])).toEqual([
				['circle.create', null],
				['circle.join', 'newCircle'],
				['circle.join', 'newCircle']
			]);
			expect(itemsOf(review)).toEqual([]);
		});
	});

	it('stays a plain join where the circle is there', () => {
		const review = reviewed(join(), [{ id: 'w', name: 'Wandergruppe', members: [] }]);
		expect(rowsIn(review).map(({ action }) => action)).toEqual(['circle.join']);
	});
});
