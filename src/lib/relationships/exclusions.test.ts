import { describe, expect, it } from 'bun:test';
import { ANY_PARENT_KIND, exclusionFor, MAX_PARENTS, type ExclusionFacts } from './exclusions';

// Facts are written out per test so the starting point reads at a glance.

const spouse = { key: 'spouse', category: 'romantic' } as const;
const partner = { key: 'partner', category: 'romantic' } as const;
const parentChild = { key: 'parent_child', category: 'family' } as const;
const sibling = { key: 'sibling', category: 'family' } as const;
const friend = { key: 'friend', category: 'social' } as const;
const colleague = { key: 'colleague', category: 'professional' } as const;

const NOTHING_KNOWN: ExclusionFacts = {
	subjectTies: [],
	romanticPairs: [],
	widowedPairs: [],
	deceasedIds: [],
	parentEdges: []
};

const facts = (overrides: Partial<ExclusionFacts>): ExclusionFacts => ({
	...NOTHING_KNOWN,
	...overrides
});

const ask = (given: ExclusionFacts, query: Parameters<typeof exclusionFor>[1]) =>
	exclusionFor(given, query);

describe('exclusionFor — nothing on record', () => {
	it('lets any type be claimed between two people who are not linked', () => {
		for (const type of [spouse, partner, parentChild, sibling, friend]) {
			expect(
				ask(NOTHING_KNOWN, { subjectId: 'anna', targetId: 'bert', type, side: 'forward' })
			).toBeNull();
		}
	});
});

describe('exclusionFor — one active romantic tie per person', () => {
	const marriedToCarl = facts({
		subjectTies: [
			{
				relationshipId: 'r1',
				otherContactId: 'carl',
				category: 'romantic',
				typeKey: 'spouse',
				side: 'forward',
				label: 'Spouse of'
			}
		],
		romanticPairs: [{ a: 'anna', b: 'carl' }]
	});

	it('refuses a second spouse while the first marriage still holds', () => {
		expect(
			ask(marriedToCarl, { subjectId: 'anna', targetId: 'bert', type: spouse, side: 'forward' })
		).toEqual({ reason: 'romanticTaken', personId: 'anna', partnerId: 'carl' });
	});

	it('lets a former partner be added beside the current one, from either side', () => {
		for (const [subjectId, targetId] of [
			['anna', 'bert'],
			['bert', 'anna']
		]) {
			expect(
				ask(marriedToCarl, { subjectId, targetId, type: partner, side: 'forward', former: true })
			).toBeNull();
		}
	});

	it('refuses a partner too — partner and spouse are the same claim', () => {
		expect(
			ask(marriedToCarl, { subjectId: 'anna', targetId: 'bert', type: partner, side: 'forward' })
		).toEqual({ reason: 'romanticTaken', personId: 'anna', partnerId: 'carl' });
	});

	// The reason must say who is spoken for; naming only the partner puts a stranger in Anna's sentence.
	it('refuses it from the other end as well, and says it is the target who is taken', () => {
		const bertIsMarried = facts({ romanticPairs: [{ a: 'bert', b: 'carl' }] });
		expect(
			ask(bertIsMarried, { subjectId: 'anna', targetId: 'bert', type: spouse, side: 'forward' })
		).toEqual({ reason: 'romanticTaken', personId: 'bert', partnerId: 'carl' });
	});

	it('names the subject when it is the subject who is spoken for', () => {
		expect(
			ask(marriedToCarl, { subjectId: 'anna', targetId: 'bert', type: spouse, side: 'forward' })
		).toMatchObject({ personId: 'anna' });
	});

	it('leaves every other kind of tie alone — a married person still gains friends', () => {
		expect(
			ask(marriedToCarl, { subjectId: 'anna', targetId: 'bert', type: friend, side: 'forward' })
		).toBeNull();
	});

	it('frees the claim once the marriage is over — a former tie is not in the facts', () => {
		const divorced = facts({
			subjectTies: [
				{
					relationshipId: 'r1',
					otherContactId: 'carl',
					category: 'romantic',
					typeKey: 'spouse',
					side: 'forward',
					label: 'Spouse of'
				}
			]
		});
		expect(
			ask(divorced, { subjectId: 'anna', targetId: 'bert', type: spouse, side: 'forward' })
		).toBeNull();
	});
});

describe('exclusionFor — one romantic band per pair', () => {
	const partnered = facts({
		subjectTies: [
			{
				relationshipId: 'r1',
				otherContactId: 'bert',
				category: 'romantic',
				typeKey: 'partner',
				side: 'forward',
				label: 'Partner of'
			}
		],
		romanticPairs: [{ a: 'anna', b: 'bert' }]
	});

	it('refuses a second romantic claim — partner becoming spouse is an edit, not a new row', () => {
		expect(
			ask(partnered, { subjectId: 'anna', targetId: 'bert', type: spouse, side: 'forward' })
		).toEqual({
			reason: 'alreadyRomantic',
			personId: 'bert',
			tie: { typeKey: 'partner', side: 'forward', label: 'Partner of' }
		});
	});

	it('still refuses it once the tie is former — one at a time means one on record', () => {
		const divorced = facts({
			subjectTies: [
				{
					relationshipId: 'r1',
					otherContactId: 'bert',
					category: 'romantic',
					typeKey: 'spouse',
					side: 'forward',
					label: 'Spouse of'
				}
			]
		});
		expect(
			ask(divorced, { subjectId: 'anna', targetId: 'bert', type: partner, side: 'forward' })
		).toEqual({
			reason: 'alreadyRomantic',
			personId: 'bert',
			tie: { typeKey: 'spouse', side: 'forward', label: 'Spouse of' }
		});
	});

	// Two family claims about one pair are two facts, not a contradiction.
	it('lets family stack — a second kinship about the same two is information', () => {
		const mothers = facts({
			subjectTies: [
				{
					relationshipId: 'r1',
					otherContactId: 'bert',
					category: 'family',
					typeKey: 'parent_child',
					side: 'forward',
					label: 'Parent of'
				}
			]
		});
		for (const type of [
			sibling,
			parentChild,
			{ key: 'godparent_of', category: 'family' } as const
		]) {
			expect(
				ask(mothers, { subjectId: 'anna', targetId: 'bert', type, side: 'forward' })
			).toBeNull();
		}
	});

	it('leaves the loose categories combinable — a colleague can be a friend', () => {
		const colleagues = facts({
			subjectTies: [
				{
					relationshipId: 'r1',
					otherContactId: 'bert',
					category: 'professional',
					typeKey: 'colleague',
					side: 'forward',
					label: 'Colleague of'
				}
			]
		});
		expect(
			ask(colleagues, { subjectId: 'anna', targetId: 'bert', type: friend, side: 'forward' })
		).toBeNull();
		expect(
			ask(colleagues, { subjectId: 'anna', targetId: 'bert', type: colleague, side: 'forward' })
		).toBeNull();
	});

	it('says nothing about a third person — the band is about this pair', () => {
		expect(
			ask(partnered, { subjectId: 'anna', targetId: 'dora', type: spouse, side: 'forward' })
		).toEqual({ reason: 'romanticTaken', personId: 'anna', partnerId: 'bert' });
	});

	it('does not measure a link being retyped against itself', () => {
		expect(
			ask(partnered, {
				subjectId: 'anna',
				targetId: 'bert',
				type: spouse,
				side: 'forward',
				exceptId: 'r1'
			})
		).toBeNull();
	});
});

describe('exclusionFor — at most two parents', () => {
	const bertHasTwoParents = facts({
		parentEdges: [
			{ parentId: 'carl', childId: 'bert' },
			{ parentId: 'dora', childId: 'bert' }
		]
	});

	it('refuses a third parent for the child named by the forward side', () => {
		expect(
			ask(bertHasTwoParents, {
				subjectId: 'anna',
				targetId: 'bert',
				type: parentChild,
				side: 'forward'
			})
		).toEqual({ reason: 'parentsComplete', personId: 'bert', parentKind: 'biological' });
	});

	it('reads the reverse side the other way round — the subject is the child then', () => {
		const annaHasTwoParents = facts({
			parentEdges: [
				{ parentId: 'carl', childId: 'anna' },
				{ parentId: 'dora', childId: 'anna' }
			]
		});
		expect(
			ask(annaHasTwoParents, {
				subjectId: 'anna',
				targetId: 'bert',
				type: parentChild,
				side: 'reverse'
			})
		).toEqual({ reason: 'parentsComplete', personId: 'anna', parentKind: 'biological' });
	});

	it('allows the second parent', () => {
		const oneParent = facts({ parentEdges: [{ parentId: 'carl', childId: 'bert' }] });
		expect(
			ask(oneParent, { subjectId: 'anna', targetId: 'bert', type: parentChild, side: 'forward' })
		).toBeNull();
		expect(MAX_PARENTS).toBe(2);
	});

	it('does not count the pair being asked about — flipping a parent link is not a third parent', () => {
		const annaAlreadyParents = facts({
			parentEdges: [
				{ parentId: 'anna', childId: 'bert' },
				{ parentId: 'carl', childId: 'bert' }
			]
		});
		expect(
			ask(annaAlreadyParents, {
				subjectId: 'anna',
				targetId: 'bert',
				type: parentChild,
				side: 'forward'
			})
		).toBeNull();
	});

	it('leaves grandparents uncapped — that cap would be a guess', () => {
		const fourGrandparents = facts({
			subjectTies: [],
			parentEdges: [
				{ parentId: 'carl', childId: 'bert' },
				{ parentId: 'dora', childId: 'bert' }
			]
		});
		expect(
			ask(fourGrandparents, {
				subjectId: 'anna',
				targetId: 'bert',
				type: { key: 'grandparent_grandchild', category: 'family' },
				side: 'forward'
			})
		).toBeNull();
	});
});

describe('exclusionFor — which reason answers first', () => {
	it('names the pair before the person: correcting the existing link is the way out', () => {
		const partnered = facts({
			subjectTies: [
				{
					relationshipId: 'r1',
					otherContactId: 'bert',
					category: 'romantic',
					typeKey: 'partner',
					side: 'forward',
					label: 'Partner of'
				}
			],
			romanticPairs: [
				{ a: 'anna', b: 'bert' },
				{ a: 'anna', b: 'carl' }
			]
		});
		expect(
			ask(partnered, { subjectId: 'anna', targetId: 'bert', type: spouse, side: 'forward' })
		).toEqual({
			reason: 'alreadyRomantic',
			personId: 'bert',
			tie: { typeKey: 'partner', side: 'forward', label: 'Partner of' }
		});
	});
});

describe('exclusionFor — a godparent blocks no kinship', () => {
	const godchildOfTheOther: ExclusionFacts = {
		subjectTies: [
			{
				relationshipId: 'r-god',
				otherContactId: 'bert',
				category: 'family',
				typeKey: 'godparent_of',
				side: 'reverse',
				label: 'Godchild of'
			}
		],
		romanticPairs: [],
		parentEdges: []
	};

	const askTheOther = (type: { key: string; category: 'family' | 'romantic' | 'professional' }) =>
		exclusionFor(godchildOfTheOther, {
			subjectId: 'nora',
			targetId: 'bert',
			type,
			side: 'forward'
		});

	it('offers every kinship beside it — grandparent, sibling, the lot', () => {
		expect(
			[parentChild, sibling, { key: 'grandparent_grandchild', category: 'family' } as const].map(
				askTheOther
			)
		).toEqual([null, null, null]);
	});

	it('offers romance too — the godparent link says nothing about that', () => {
		expect([spouse, partner].map(askTheOther)).toEqual([null, null]);
	});

	it('offers work and social, as it always did', () => {
		expect(askTheOther(colleague)).toBeNull();
	});
});

describe('exclusionFor — parents counted per kind', () => {
	const bertHasTwoBirthParents = facts({
		parentEdges: [
			{ parentId: 'carl', childId: 'bert' },
			{ parentId: 'dora', childId: 'bert', kind: 'biological' }
		]
	});
	const claim = (parentKind?: Parameters<typeof exclusionFor>[1]['parentKind']) =>
		ask(bertHasTwoBirthParents, {
			subjectId: 'anna',
			targetId: 'bert',
			type: parentChild,
			side: 'forward',
			parentKind
		});

	it('takes adoptive parents beside two birth parents', () => {
		expect(claim('adoptive')).toBeNull();
	});

	it('refuses a third adoptive parent, naming the kind', () => {
		const twoAdoptive = facts({
			parentEdges: [
				{ parentId: 'carl', childId: 'bert', kind: 'adoptive' },
				{ parentId: 'dora', childId: 'bert', kind: 'adoptive' }
			]
		});
		expect(
			ask(twoAdoptive, {
				subjectId: 'anna',
				targetId: 'bert',
				type: parentChild,
				side: 'forward',
				parentKind: 'adoptive'
			})
		).toEqual({ reason: 'parentsComplete', personId: 'bert', parentKind: 'adoptive' });
	});

	it('has no limit on foster and step parents', () => {
		const manyFoster = facts({
			parentEdges: ['carl', 'dora', 'emil'].map((parentId) => ({
				parentId,
				childId: 'bert',
				kind: 'foster' as const
			}))
		});
		expect(
			ask(manyFoster, {
				subjectId: 'anna',
				targetId: 'bert',
				type: parentChild,
				side: 'forward',
				parentKind: 'foster'
			})
		).toBeNull();
		expect(claim('step')).toBeNull();
	});

	it('reads a claim without a kind as biological', () => {
		expect(claim()?.reason).toBe('parentsComplete');
	});

	it('leaves the type open to the picker while some kind still has room', () => {
		expect(claim(ANY_PARENT_KIND)).toBeNull();
	});
});

describe('exclusionFor — a partnership with somebody who has died', () => {
	const annaWithJonas = facts({
		romanticPairs: [{ a: 'anna', b: 'jonas' }],
		deceasedIds: ['karl']
	});

	it('lets a late partner be recorded beside a current one, from either page', () => {
		for (const [subjectId, targetId] of [
			['anna', 'karl'],
			['karl', 'anna']
		]) {
			expect(ask(annaWithJonas, { subjectId, targetId, type: spouse, side: 'forward' })).toBeNull();
		}
	});

	it('still refuses a living second partner, and a second tie to the late one', () => {
		expect(
			ask(annaWithJonas, { subjectId: 'anna', targetId: 'bert', type: partner, side: 'forward' })
		).toEqual({ reason: 'romanticTaken', personId: 'anna', partnerId: 'jonas' });
		const tied = facts({
			subjectTies: [
				{
					relationshipId: 'r1',
					otherContactId: 'karl',
					category: 'romantic',
					typeKey: 'spouse',
					side: 'forward',
					label: 'Spouse of'
				}
			],
			deceasedIds: ['karl']
		});
		expect(
			ask(tied, { subjectId: 'anna', targetId: 'karl', type: partner, side: 'forward' })?.reason
		).toBe('alreadyRomantic');
	});
});
