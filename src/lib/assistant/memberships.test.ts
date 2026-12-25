import { describe, expect, it } from 'bun:test';
import { groupsNamed, groupsNow, membershipChange, type Group } from './memberships';
import { NO_ITEM } from './person-proposals';
import type { MembershipKind, Proposal } from './proposals';
import { reviewOf, rowsOf, toggled } from './review';

const group = (id: string, name: string, members: string[] = []): Group => ({ id, name, members });
const named = (said: string, ...names: string[]) =>
	groupsNamed(
		names.map((name) => ({ name })),
		said
	).map(({ name }) => name);

describe('groupsNamed', () => {
	it('finds a name whatever its case and accents, with or without the #', () => {
		expect(named('turnverein', 'Turnverein', 'Chor')).toEqual(['Turnverein']);
		expect(named('#Velo', 'Vélo')).toEqual(['Vélo']);
	});

	it('forgives one slip a word from four letters on', () => {
		expect(named('Turnverien', 'Turnverein')).toEqual(['Turnverein']);
		expect(named('Kirchen Chro', 'Kirchen Chor')).toEqual(['Kirchen Chor']);
		expect(named('Yga', 'Yoga')).toEqual([]);
		expect(named('Ski', 'Ski', 'Skat')).toEqual(['Ski']);
		expect(named('Tunverien', 'Turnverein')).toEqual([]);
	});

	it('takes the exact name before a near one, and all near ones otherwise', () => {
		expect(named('Chor', 'Chor', 'Thor')).toEqual(['Chor']);
		expect(named('Chox', 'Chor', 'Chox A', 'Chop')).toEqual(['Chor', 'Chop']);
	});

	it('finds nothing for no words or part of a name', () => {
		expect(named(' # ', 'Chor')).toEqual([]);
		expect(named('Kirchen', 'Kirchen Chor')).toEqual([]);
	});
});

const picks = (choices: Record<string, string> = {}, contactId = 'lea') => ({
	contactId,
	text: () => undefined,
	choice: (name: string) => choices[name],
	day: undefined
});

describe('the row of a circle or a tag', () => {
	const rowOf = (kind: MembershipKind, members: string[]) => {
		const proposal: Proposal = {
			...{ ...NO_ITEM, key: '0', kind, text: 'Chor', day: null, dated: null },
			...{ person: { status: 'known', id: 'lea' }, groups: [group('c1', 'Chor', members)] }
		};
		const sorted = {
			...{ intent: 'change' as const, people: [], proposals: [proposal], notYet: [], unread: 0 },
			...{ names: {}, context: {} }
		};
		const review = reviewOf(sorted, 'x');
		return { row: rowsOf(review)[0], after: rowsOf(toggled(review, '0'))[0] };
	};

	it.each(['circleLeave', 'tagRemove'] as const)('%s waits for the member’s tick', (kind) => {
		const { row, after } = rowOf(kind, ['lea']);
		expect([row?.ticked, after?.ticked]).toEqual([false, true]);
	});

	it.each(['circleJoin', 'tagAdd'] as const)('%s starts ticked', (kind) => {
		const { row, after } = rowOf(kind, []);
		expect([row?.ticked, after?.ticked]).toEqual([true, false]);
	});
});

describe('membershipChange', () => {
	const chor = group('c1', 'Chor');
	const mine = group('c1', 'Chor', ['lea']);

	it.each<[MembershipKind, Group, object, string | null]>([
		[
			'circleJoin',
			chor,
			{
				type: 'circle.join',
				payload: { contactId: 'lea', circleName: 'Chor', role: null, circleId: 'c1' }
			},
			null
		],
		[
			'circleLeave',
			mine,
			{ type: 'circle.leave', payload: { contactId: 'lea', circleId: 'c1' } },
			'Chor'
		],
		[
			'tagAdd',
			chor,
			{ type: 'tag.assign', payload: { contactId: 'lea', name: 'Chor', color: null, tagId: 'c1' } },
			null
		],
		['tagRemove', mine, { type: 'tag.remove', payload: { contactId: 'lea', tagId: 'c1' } }, 'Chor']
	])('%s names the one there is by its id', (kind, one, command, expected) => {
		const change = membershipChange(kind, [one], picks());
		expect(change).toMatchObject({ command, expect: expected, blocked: null });
		expect(change.fields).toHaveLength(1);
		expect(change.fields[0]).toMatchObject(
			expected ? { before: 'Chor', after: '' } : { before: null, after: 'Chor' }
		);
	});

	it('has nothing to say of someone in it already, or out of it', () => {
		expect(membershipChange('circleJoin', [mine], picks())).toMatchObject({
			...{ blocked: 'onRecord', command: null }
		});
		expect(membershipChange('tagRemove', [chor], picks())).toMatchObject({
			...{ blocked: 'gone', command: null }
		});
	});

	it('asks which of several, leaving out those the person is in', () => {
		const thor = group('c2', 'Thor');
		const open = membershipChange('circleJoin', [chor, thor], picks());
		expect(open).toMatchObject({ blocked: 'choose', command: null });
		expect(open.fields[0]?.edit).toEqual([
			{ value: 'c1', label: 'Chor' },
			{ value: 'c2', label: 'Thor' }
		]);
		expect(
			membershipChange('circleJoin', [chor, thor], picks({ circle: 'c2' })).command
		).toMatchObject({ payload: { circleId: 'c2' } });
		expect(membershipChange('circleJoin', [mine, thor], picks()).command).toMatchObject({
			payload: { circleId: 'c2' }
		});
	});

	it('sends nothing while the person is open', () => {
		expect(membershipChange('circleJoin', [mine], picks({}, '')).command).toBeNull();
	});

	it('shows a join found done, and a leaving found done', () => {
		const joined = groupsNow([chor], membershipChange('circleJoin', [chor], picks()), 'Chor');
		expect(joined).toEqual([mine]);
		const left = groupsNow([mine], membershipChange('tagRemove', [mine], picks()), null);
		expect(left).toEqual([chor]);
	});
});
