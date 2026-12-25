import { describe, expect, it } from 'bun:test';
import { textOf } from '#lib/i18n/linked.js';
import { createTranslator } from '../../../i18n/translate';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import { BUILT_IN_RELATIONSHIP_TYPES } from './built-in-types';
import { InvalidRelationshipTypeError } from './relationship-types';
import type { KinshipGraph } from '../../../kinship/kinship';
import type { Viewer } from '../../access/visibility';
import {
	canonicalEndpoints,
	createRelationship,
	describeRelationshipFor,
	ContradictoryRelationshipError,
	DuplicateRelationshipError,
	removeRelationship,
	removeRelationships,
	type RelationshipUpdate,
	type NewRelationship,
	type RelationshipRepository,
	type RelationshipType,
	type RelationshipView,
	type StoredRelationship
} from './relationships';
import { InvalidRelationshipDetailsError, parseRelationshipDetails } from './details';
import { editRelationship } from './edit';
import { RelationshipExcludedError } from './exclusions';
import { readKinship } from './kinship';
import type { KinshipGraphReads } from './suggestion-review';
import { inMemoryKinshipGraph, someTie } from '../testing';

const parentChild: RelationshipType = {
	id: 'parent_child',
	householdId: null,
	key: 'parent_child',
	forwardLabel: 'Parent of',
	reverseLabel: 'Child of',
	category: 'family',
	symmetric: false,
	sortOrder: 0
};

const sibling: RelationshipType = {
	id: 'sibling',
	householdId: null,
	key: 'sibling',
	forwardLabel: 'Sibling of',
	reverseLabel: 'Sibling of',
	category: 'family',
	symmetric: true,
	sortOrder: 1
};

const grandparent: RelationshipType = {
	id: 'grandparent_grandchild',
	householdId: null,
	key: 'grandparent_grandchild',
	forwardLabel: 'Grandparent of',
	reverseLabel: 'Grandchild of',
	category: 'family',
	symmetric: false,
	sortOrder: 2
};

/** A household's own asymmetric type: directed, but no generation and nothing inferred from it. */
const landlord: RelationshipType = {
	id: 'landlord_of',
	householdId: 'h',
	key: 'landlord_of',
	forwardLabel: 'Landlord of',
	reverseLabel: 'Tenant of',
	category: 'other',
	symmetric: false,
	sortOrder: 100
};

describe('canonicalEndpoints', () => {
	it('keeps the given order for an asymmetric type', () => {
		expect(canonicalEndpoints('a', 'b', false)).toEqual({ fromContactId: 'a', toContactId: 'b' });
	});

	it('orders endpoints deterministically for a symmetric type', () => {
		expect(canonicalEndpoints('b', 'a', true)).toEqual({ fromContactId: 'a', toContactId: 'b' });
		expect(canonicalEndpoints('a', 'b', true)).toEqual({ fromContactId: 'a', toContactId: 'b' });
	});

	it('rejects a self relationship', () => {
		expect(() => canonicalEndpoints('a', 'a', false)).toThrow();
	});
});

describe('describeRelationshipFor', () => {
	const endpoints = { fromContactId: 'hans', toContactId: 'bettina' };

	it('shows the forward label from the "from" side', () => {
		expect(describeRelationshipFor('hans', endpoints, parentChild)).toEqual({
			otherContactId: 'bettina',
			label: 'Parent of',
			side: 'forward',
			category: 'family'
		});
	});

	it('shows the reverse label from the "to" side', () => {
		expect(describeRelationshipFor('bettina', endpoints, parentChild)).toEqual({
			otherContactId: 'hans',
			label: 'Child of',
			side: 'reverse',
			category: 'family'
		});
	});

	it('shows the same label both ways for a symmetric type', () => {
		const e = { fromContactId: 'x', toContactId: 'y' };
		expect(describeRelationshipFor('x', e, sibling).label).toBe('Sibling of');
		expect(describeRelationshipFor('y', e, sibling).label).toBe('Sibling of');
	});

	it('throws when the viewed contact is not an endpoint', () => {
		expect(() => describeRelationshipFor('someone-else', endpoints, parentChild)).toThrow();
	});
});

function fakeRepo(opts: {
	type?: RelationshipType | null;
	/** The types a retype can resolve, by id; falls back to `type` for a single-type test. */
	typesById?: Record<string, RelationshipType>;
	exists?: boolean;
	/** Answers `exists` per pair, where a test needs one stored direction but not the other. */
	existsFor?: (
		fromContactId: string,
		toContactId: string,
		typeId: string,
		exceptId?: string
	) => boolean;
	visible?: boolean;
	/** The link an edit reads back; null stands for one the viewer may not see. */
	stored?: StoredRelationship | null;
	/** What the subject already carries, for the exclusion rules (docs/dev/02 §2.4). */
	ties?: RelationshipView[];
	/** What the household already carries, for the same rules. */
	graph?: Partial<KinshipGraph>;
}) {
	let inserted: NewRelationship | null = null;
	const updates: { id: string; update: RelationshipUpdate; updatedAt: number }[] = [];
	const removals: string[] = [];
	const types = {
		getType: async (_viewer: Viewer, typeId: string) =>
			opts.typesById ? (opts.typesById[typeId] ?? null) : (opts.type ?? null)
	};
	const repo: RelationshipRepository = {
		exists: async (from, to, typeId, exceptId) =>
			opts.existsFor ? opts.existsFor(from, to, typeId, exceptId) : (opts.exists ?? false),
		insert: async (r) => {
			inserted = r;
		},
		findVisibleTo: async () => opts.stored ?? null,
		updateVisibleTo: async (_viewer, id, update, updatedAt) => {
			if (opts.visible === false) return false;
			updates.push({ id, update, updatedAt });
			return true;
		},
		removeVisibleTo: async (_viewer, id) => {
			if (opts.visible === false) return false;
			removals.push(id);
			return true;
		},
		insertAll: async () => {
			throw new Error('a single link is never stored as a batch');
		},
		removeAllVisibleTo: async (_viewer, ids) => {
			if (opts.visible === false) return false;
			removals.push(...ids);
			return true;
		}
	};
	return {
		repo,
		types,
		/** Everything a use-case reads it through: the store, the two read models, the types. */
		deps: {
			relationships: repo,
			kinship: inMemoryKinshipGraph(opts.graph),
			ties: { listForContactVisibleTo: async () => opts.ties ?? [] },
			types
		},
		updates,
		removals,
		get inserted() {
			return inserted;
		}
	};
}

const idGen = (v: string): IdGenerator => ({ next: () => v });
const clock: Clock = { now: () => 1_700_000_000_000 };

describe('createRelationship', () => {
	it('inserts a relationship for a valid type, returning the id', async () => {
		const f = fakeRepo({ type: parentChild });
		const id = await createRelationship(
			{ ...f.deps, ids: idGen('rel-1'), clock },
			{ id: 'user-1', householdId: 'household-1' },
			{
				fromContactId: 'hans',
				toContactId: 'bettina',
				typeId: 'parent_child',
				description: ' met at reunion '
			}
		);
		expect(id).toBe('rel-1');
		expect(f.inserted).toMatchObject({
			id: 'rel-1',
			fromContactId: 'hans',
			toContactId: 'bettina',
			typeId: 'parent_child',
			description: 'met at reunion',
			householdId: 'household-1',
			createdBy: 'user-1'
		});
	});

	it('stores a link that ended before today as former, with its end day', async () => {
		const f = fakeRepo({ type: parentChild });
		await createRelationship(
			{ ...f.deps, ids: idGen('rel-1'), clock },
			{ id: 'user-1', householdId: 'household-1' },
			{
				fromContactId: 'hans',
				toContactId: 'bettina',
				typeId: 'parent_child',
				status: 'current',
				untilDate: '2000-01-01',
				parentKind: 'biological'
			}
		);
		expect(f.inserted).toMatchObject({ untilDate: '2000-01-01', status: 'former' });
	});

	it('stores symmetric relationships in canonical order', async () => {
		const f = fakeRepo({ type: sibling });
		await createRelationship(
			{ ...f.deps, ids: idGen('rel-2'), clock },
			{ id: 'u', householdId: 'h' },
			{
				fromContactId: 'y',
				toContactId: 'x',
				typeId: 'sibling'
			}
		);
		expect(f.inserted).toMatchObject({ fromContactId: 'x', toContactId: 'y' });
	});

	it('rejects an unknown type', async () => {
		const f = fakeRepo({ type: null });
		await expect(
			createRelationship(
				{ ...f.deps, ids: idGen('x'), clock },
				{ id: 'u', householdId: 'h' },
				{
					fromContactId: 'a',
					toContactId: 'b',
					typeId: 'nope'
				}
			)
		).rejects.toBeInstanceOf(InvalidRelationshipTypeError);
	});

	it('rejects a duplicate relationship', async () => {
		const f = fakeRepo({ type: parentChild, exists: true });
		await expect(
			createRelationship(
				{ ...f.deps, ids: idGen('x'), clock },
				{ id: 'u', householdId: 'h' },
				{
					fromContactId: 'a',
					toContactId: 'b',
					typeId: 'parent_child'
				}
			)
		).rejects.toBeInstanceOf(DuplicateRelationshipError);
	});

	// A generation runs one way, and the picker offers both sides from one screen, so the flipped pair must be refused.
	describe('the flipped pair of a generation type', () => {
		/** Answers `exists` for one stored direction only, so the guard cannot pass by accident. */
		const withStoredPair = (type: RelationshipType, from: string, to: string) =>
			fakeRepo({
				type,
				existsFor: (f, t, typeId) => f === from && t === to && typeId === type.id
			});

		it('is refused: A is already a parent of B, so B cannot be a parent of A', async () => {
			const f = withStoredPair(parentChild, 'a', 'b');
			await expect(
				createRelationship(
					{ ...f.deps, ids: idGen('x'), clock },
					{ id: 'u', householdId: 'h' },
					{
						fromContactId: 'b',
						toContactId: 'a',
						typeId: 'parent_child'
					}
				)
			).rejects.toBeInstanceOf(ContradictoryRelationshipError);
			expect(f.inserted).toBeNull();
		});

		it('is refused for grandparents too', async () => {
			const f = withStoredPair(grandparent, 'a', 'b');
			await expect(
				createRelationship(
					{ ...f.deps, ids: idGen('x'), clock },
					{ id: 'u', householdId: 'h' },
					{
						fromContactId: 'b',
						toContactId: 'a',
						typeId: 'grandparent_grandchild'
					}
				)
			).rejects.toBeInstanceOf(ContradictoryRelationshipError);
			expect(f.inserted).toBeNull();
		});

		// The positive control: the same fake, the same stored pair, the direction that is fine.
		it('leaves a third person alone — only the two ends of the stored link are refused', async () => {
			const f = withStoredPair(parentChild, 'a', 'b');
			await createRelationship(
				{ ...f.deps, ids: idGen('rel-9'), clock },
				{ id: 'u', householdId: 'h' },
				{
					fromContactId: 'c',
					toContactId: 'a',
					typeId: 'parent_child'
				}
			);
			expect(f.inserted).toMatchObject({ id: 'rel-9', fromContactId: 'c', toContactId: 'a' });
		});

		// A household's own asymmetric type is no generation: two people can each be the other's landlord.
		it("does not touch a household's own asymmetric type", async () => {
			const f = withStoredPair(landlord, 'a', 'b');
			await createRelationship(
				{ ...f.deps, ids: idGen('rel-8'), clock },
				{ id: 'u', householdId: 'h' },
				{
					fromContactId: 'b',
					toContactId: 'a',
					typeId: 'landlord_of'
				}
			);
			expect(f.inserted).toMatchObject({ id: 'rel-8', fromContactId: 'b', toContactId: 'a' });
		});
	});

	it('rejects a self relationship', async () => {
		const f = fakeRepo({ type: parentChild });
		await expect(
			createRelationship(
				{ ...f.deps, ids: idGen('x'), clock },
				{ id: 'u', householdId: 'h' },
				{
					fromContactId: 'a',
					toContactId: 'a',
					typeId: 'parent_child'
				}
			)
		).rejects.toThrow();
	});
});

describe('BUILT_IN_RELATIONSHIP_TYPES', () => {
	it('is a non-empty set with unique ids', () => {
		const ids = BUILT_IN_RELATIONSHIP_TYPES.map((t) => t.id);
		expect(ids.length).toBeGreaterThan(0);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('gives symmetric types the same forward and reverse label', () => {
		for (const t of BUILT_IN_RELATIONSHIP_TYPES.filter((t) => t.symmetric)) {
			expect(t.forwardLabel).toBe(t.reverseLabel);
		}
	});
});

describe('readKinship', () => {
	// The fake records the viewer, so the scoping is asserted; the ranking is covered in kinship.test.ts.
	const viewer: Viewer = { id: 'u1', householdId: 'h1' };

	function kinRepo(
		over: {
			siblingEdges?: KinshipGraph['siblingEdges'];
			partnerEdges?: KinshipGraph['partnerEdges'];
			extraPeople?: KinshipGraph['people'];
		} = {}
	) {
		const asked: Viewer[] = [];
		const repo: KinshipGraphReads = {
			async loadKinshipGraphVisibleTo(v) {
				asked.push(v);
				return {
					people: [
						{ id: 'hans', displayName: 'Hans', gender: 'male' },
						{ id: 'bettina', displayName: 'Bettina', gender: 'female' },
						{ id: 'otto', displayName: 'Otto', gender: 'male' },
						...(over.extraPeople ?? [])
					],
					parentEdges: [
						{ parentId: 'otto', childId: 'bettina' },
						{ parentId: 'bettina', childId: 'hans' }
					],
					siblingEdges: over.siblingEdges ?? [],
					partnerEdges: over.partnerEdges ?? [],
					storedPairs: []
				};
			}
		};
		return { repo, asked };
	}

	/** The two ports `readKinship` reads, with nothing declined yet (§6.4). */
	const kinDeps = (repo: KinshipGraphReads) => ({
		kinship: repo,
		dismissals: { listForHousehold: async () => [] }
	});

	it('derives from the graph the viewer may see, and proposes nothing unasked', async () => {
		const { repo, asked } = kinRepo();
		const found = await readKinship(kinDeps(repo), viewer, 'hans');
		expect(found.derived).toEqual([
			{
				personId: 'otto',
				displayName: 'Otto',
				term: 'grandparent',
				variant: 'male',
				via: ['Bettina'],
				viaIds: ['bettina']
			}
		]);
		expect(found.proposals).toEqual([]);
		expect(asked).toEqual([viewer]);
	});

	it('proposes the links implied by the pair it is pointed at, named for the interface', async () => {
		const { repo } = kinRepo({
			siblingEdges: [{ a: 'hans', b: 'lisa' }],
			extraPeople: [{ id: 'lisa', displayName: 'Lisa', gender: 'female' }]
		});
		const found = await readKinship(kinDeps(repo), viewer, 'hans', [{ a: 'bettina', b: 'hans' }]);
		expect(found.proposals).toMatchObject([
			{
				kind: 'link',
				relation: 'parent',
				ruleId: 'L1',
				confidence: 'certain',
				fromId: 'bettina',
				toId: 'lisa',
				fromName: 'Bettina',
				toName: 'Lisa'
			}
		]);
		// The reason travels unsaid; the route renders it in the reader's language.
		expect(textOf(found.proposals[0]!.reason(createTranslator('en')))).toBe(
			'Bettina is a parent of Hans, and Hans and Lisa are siblings.'
		);
	});

	it('proposes nothing for a pair with no primary link the viewer can see', async () => {
		const { repo } = kinRepo();
		const found = await readKinship(kinDeps(repo), viewer, 'hans', [{ a: 'hans', b: 'nobody' }]);
		expect(found.proposals).toEqual([]);
	});

	// A batch stored together gets one list for all its links, each claim once (docs/dev/02 §2.4).
	it('proposes across every pair of a batch at once, each claim once', async () => {
		const { repo } = kinRepo({
			siblingEdges: [
				{ a: 'hans', b: 'lisa' },
				{ a: 'hans', b: 'nina' }
			],
			extraPeople: [
				{ id: 'lisa', displayName: 'Lisa', gender: 'female' },
				{ id: 'nina', displayName: 'Nina', gender: 'female' }
			]
		});
		const found = await readKinship(kinDeps(repo), viewer, 'hans', [
			{ a: 'hans', b: 'lisa' },
			{ a: 'hans', b: 'nina' }
		]);
		expect(found.proposals.map((s) => [s.fromId, s.toId])).toEqual([
			['bettina', 'lisa'],
			['bettina', 'nina']
		]);
	});

	// L3 after a write (docs/dev/02 §2.4.1): the child's page already offered the partner in the form.
	describe('the likely second parent', () => {
		const withPartner = () =>
			kinRepo({
				partnerEdges: [{ a: 'bettina', b: 'kurt' }],
				extraPeople: [{ id: 'kurt', displayName: 'Kurt', gender: 'male' }]
			}).repo;

		it('offers the parent’s partner when the link was entered on the parent’s page', async () => {
			const found = await readKinship(kinDeps(withPartner()), viewer, 'bettina', [
				{ a: 'bettina', b: 'hans' }
			]);
			expect(found.proposals.map((s) => [s.ruleId, s.fromId, s.toId])).toEqual([
				['L3', 'kurt', 'hans']
			]);
		});

		it('stays quiet when it was entered on the child’s page', async () => {
			const found = await readKinship(kinDeps(withPartner()), viewer, 'hans', [
				{ a: 'hans', b: 'bettina' }
			]);
			expect(found.proposals).toEqual([]);
		});
	});
});

describe('parseRelationshipDetails', () => {
	const TODAY = '2026-11-21';
	const parse = (input: Parameters<typeof parseRelationshipDetails>[0]) =>
		parseRelationshipDetails(input, 'friend', TODAY);

	it('reads a parent link without a kind as biological, and keeps a named one', () => {
		expect(parseRelationshipDetails({}, 'parent_child', TODAY).parentKind).toBe('biological');
		expect(parseRelationshipDetails({ parentKind: 'step' }, 'parent_child', TODAY).parentKind).toBe(
			'step'
		);
	});

	it('refuses a kind on any other link, and a kind that does not exist', () => {
		expect(() => parse({ parentKind: 'foster' })).toThrow(InvalidRelationshipDetailsError);
		expect(() =>
			parseRelationshipDetails({ parentKind: 'godparent' }, 'parent_child', TODAY)
		).toThrow(InvalidRelationshipDetailsError);
	});

	it('keeps the text as written, trimmed', () => {
		expect(parse({ description: '  met at the ski course ' })).toEqual({
			description: 'met at the ski course',
			sinceDate: null,
			untilDate: null,
			parentKind: null,
			status: 'current'
		});
	});

	it('reads nothing given, and nothing but blanks, as nothing said for the free fields', () => {
		expect(parse({})).toEqual({
			description: null,
			sinceDate: null,
			untilDate: null,
			parentKind: null,
			status: 'current'
		});
		expect(parse({ description: '   ', sinceDate: '', status: '' })).toEqual({
			description: null,
			sinceDate: null,
			untilDate: null,
			parentKind: null,
			status: 'current'
		});
	});

	// A link holds until someone ends it, so a form silent about status says `current` (docs/dev/02 §2.4).
	it('reads a status left unsaid as current, never as unset', () => {
		expect(parse({}).status).toBe('current');
		expect(parse({ status: null }).status).toBe('current');
		expect(parse({ status: '  ' }).status).toBe('current');
	});

	it('takes a real day and refuses one that never happened', () => {
		expect(parse({ sinceDate: '2019-06-01' }).sinceDate).toBe('2019-06-01');
		expect(() => parse({ sinceDate: '2019-02-30' })).toThrow(InvalidRelationshipDetailsError);
	});

	it('wants the whole day, not a recurring one', () => {
		// `--06-01` is legal for a birthday (docs/dev/03), but "since" names a point in time.
		expect(() => parse({ sinceDate: '--06-01' })).toThrow(InvalidRelationshipDetailsError);
	});

	it('accepts only the two statuses the model knows', () => {
		expect(parse({ status: 'current' }).status).toBe('current');
		expect(parse({ status: 'former' }).status).toBe('former');
		expect(() => parse({ status: 'complicated' })).toThrow(InvalidRelationshipDetailsError);
	});

	it('reads an until day like a since day: whole and real', () => {
		expect(parse({ untilDate: '2018-06-30' }).untilDate).toBe('2018-06-30');
		expect(parse({ untilDate: ' ' }).untilDate).toBeNull();
		expect(() => parse({ untilDate: '2019-02-30' })).toThrow(InvalidRelationshipDetailsError);
		expect(() => parse({ untilDate: '--06-01' })).toThrow(InvalidRelationshipDetailsError);
	});

	it('refuses a link that ends before it began', () => {
		expect(() => parse({ sinceDate: '2018-06-30', untilDate: '2015-01-01' })).toThrow(
			InvalidRelationshipDetailsError
		);
		expect(parse({ sinceDate: '2018-06-30', untilDate: '2018-06-30' }).untilDate).toBe(
			'2018-06-30'
		);
	});

	it('makes a link whose until day is past a former one, whatever status came with it', () => {
		expect(parse({ untilDate: '2018-06-30' }).status).toBe('former');
		expect(parse({ untilDate: '2026-11-20', status: 'current' }).status).toBe('former');
	});

	it('leaves the status alone while the until day is today or ahead', () => {
		expect(parse({ untilDate: TODAY }).status).toBe('current');
		expect(parse({ untilDate: '2030-01-01' }).status).toBe('current');
		expect(parse({ untilDate: '2030-01-01', status: 'former' }).status).toBe('former');
	});

	it('keeps a former link former without an until day', () => {
		expect(parse({ status: 'former' })).toMatchObject({ untilDate: null, status: 'former' });
	});
});

describe('createRelationship with details', () => {
	const partner: RelationshipType = {
		id: 'partner',
		householdId: null,
		key: 'partner',
		forwardLabel: 'Partner of',
		reverseLabel: 'Partner of',
		category: 'romantic',
		symmetric: true,
		sortOrder: 3
	};

	it('stores the specifics alongside the link', async () => {
		const f = fakeRepo({ type: partner });

		await createRelationship(
			{ ...f.deps, ids: idGen('rel-2'), clock },
			{ id: 'u1', householdId: 'h1' },
			{
				fromContactId: 'a',
				toContactId: 'b',
				typeId: 'partner',
				description: 'met at the ski course',
				sinceDate: '2019-06-01',
				untilDate: null,
				parentKind: null,
				status: 'former'
			}
		);

		expect(f.inserted).toMatchObject({
			description: 'met at the ski course',
			sinceDate: '2019-06-01',
			untilDate: null,
			parentKind: null,
			status: 'former'
		});
	});

	it('writes nothing when a detail is not a real one', async () => {
		const f = fakeRepo({ type: partner });

		await expect(
			createRelationship(
				{ ...f.deps, ids: idGen('rel-3'), clock },
				{ id: 'u1', householdId: 'h1' },
				{
					fromContactId: 'a',
					toContactId: 'b',
					typeId: 'partner',
					sinceDate: '2019-02-30'
				}
			)
		).rejects.toThrow(InvalidRelationshipDetailsError);
		expect(f.inserted).toBeNull();
	});
});

describe('editRelationship', () => {
	const viewer: Viewer = { id: 'u1', householdId: 'h1' };
	const deps = (f: ReturnType<typeof fakeRepo>) => ({ ...f.deps, clock });
	const stored: StoredRelationship = {
		id: 'rel-1',
		fromContactId: 'a',
		toContactId: 'b',
		typeId: 'friend',
		parentKind: null
	};

	it('writes the checked details, stamped from the clock, leaving the type alone', async () => {
		const f = fakeRepo({ stored });

		const written = await editRelationship(deps(f), viewer, {
			relationshipId: 'rel-1',
			perspectiveContactId: 'a',
			description: '  they met skiing ',
			sinceDate: '2019-06-01',
			untilDate: null,
			parentKind: null,
			status: 'former'
		});

		expect(written).toBe(true);
		expect(f.updates).toEqual([
			{
				id: 'rel-1',
				update: {
					description: 'they met skiing',
					sinceDate: '2019-06-01',
					untilDate: null,
					parentKind: null,
					status: 'former',
					retype: null
				},
				updatedAt: clock.now()
			}
		]);
	});

	it('refuses an unreal detail without writing it', async () => {
		const f = fakeRepo({ stored });

		await expect(
			editRelationship(deps(f), viewer, {
				relationshipId: 'rel-1',
				perspectiveContactId: 'a',
				status: 'complicated'
			})
		).rejects.toThrow(InvalidRelationshipDetailsError);
		expect(f.updates).toEqual([]);
	});

	it('reports false for a relationship the viewer may not see', async () => {
		const f = fakeRepo({ visible: false });

		expect(
			await editRelationship(deps(f), viewer, {
				relationshipId: 'rel-hidden',
				perspectiveContactId: 'a',
				description: 'x'
			})
		).toBe(false);
		expect(f.updates).toEqual([]);
	});

	describe('changing the type', () => {
		/** Partner and spouse are both symmetric: the tie moved on, the pair did not. */
		const partner: RelationshipType = {
			id: 'partner',
			householdId: null,
			key: 'partner',
			forwardLabel: 'Partner of',
			reverseLabel: 'Partner of',
			category: 'romantic',
			symmetric: true,
			sortOrder: 3
		};
		const spouse: RelationshipType = { ...partner, id: 'spouse', key: 'spouse', sortOrder: 4 };
		const typesById = { partner, spouse, parent_child: parentChild };

		it('carries a symmetric link over to another type, keeping the canonical pair', async () => {
			const f = fakeRepo({
				typesById,
				stored: {
					id: 'rel-1',
					fromContactId: 'anna',
					toContactId: 'bert',
					typeId: 'partner',
					parentKind: null
				}
			});

			const written = await editRelationship(deps(f), viewer, {
				relationshipId: 'rel-1',
				perspectiveContactId: 'bert',
				typeChoice: { typeId: 'spouse', side: 'forward' },
				description: 'married in June'
			});

			expect(written).toBe(true);
			expect(f.updates[0]?.update.retype).toEqual({
				endpoints: { fromContactId: 'anna', toContactId: 'bert' },
				typeId: 'spouse'
			});
			expect(f.updates[0]?.update.description).toBe('married in June');
		});

		it('flips the stored direction when the other side of the type is chosen', async () => {
			const f = fakeRepo({
				typesById,
				stored: {
					id: 'rel-1',
					fromContactId: 'bettina',
					toContactId: 'hans',
					typeId: 'parent_child',
					parentKind: 'biological'
				}
			});

			const written = await editRelationship(deps(f), viewer, {
				relationshipId: 'rel-1',
				perspectiveContactId: 'hans',
				typeChoice: { typeId: 'parent_child', side: 'forward' }
			});

			expect(written).toBe(true);
			expect(f.updates[0]?.update.retype).toEqual({
				endpoints: { fromContactId: 'hans', toContactId: 'bettina' },
				typeId: 'parent_child'
			});
		});

		// Without leaving the link out, each retype would read as its own duplicate and each flipped generation as its own contradiction.
		it('leaves the link itself out of both guards', async () => {
			const asked: { from: string; to: string; exceptId?: string }[] = [];
			const f = fakeRepo({
				typesById,
				stored: {
					id: 'rel-1',
					fromContactId: 'bettina',
					toContactId: 'hans',
					typeId: 'parent_child',
					parentKind: 'biological'
				},
				existsFor: (from, to, _typeId, exceptId) => {
					asked.push({ from, to, exceptId });
					// The stored row, seen by a guard that forgot to exclude it.
					return from === 'bettina' && to === 'hans' && exceptId === undefined;
				}
			});

			expect(
				await editRelationship(deps(f), viewer, {
					relationshipId: 'rel-1',
					perspectiveContactId: 'hans',
					typeChoice: { typeId: 'parent_child', side: 'forward' }
				})
			).toBe(true);
			expect(asked.every((call) => call.exceptId === 'rel-1')).toBe(true);
		});

		it('refuses a type that would duplicate another link between the two', async () => {
			const f = fakeRepo({
				typesById,
				stored: {
					id: 'rel-1',
					fromContactId: 'anna',
					toContactId: 'bert',
					typeId: 'partner',
					parentKind: null
				},
				exists: true
			});

			await expect(
				editRelationship(deps(f), viewer, {
					relationshipId: 'rel-1',
					perspectiveContactId: 'bert',
					typeChoice: { typeId: 'spouse', side: 'forward' }
				})
			).rejects.toThrow(DuplicateRelationshipError);
			expect(f.updates).toEqual([]);
		});

		it('refuses a generation that another link already claims the other way round', async () => {
			const f = fakeRepo({
				typesById,
				stored: {
					id: 'rel-1',
					fromContactId: 'bettina',
					toContactId: 'hans',
					typeId: 'partner',
					parentKind: null
				},
				// Hans is already stored as Bettina's parent by some other row.
				existsFor: (from, to, typeId, exceptId) =>
					from === 'hans' && to === 'bettina' && typeId === 'parent_child' && exceptId === 'rel-1'
			});

			await expect(
				editRelationship(deps(f), viewer, {
					relationshipId: 'rel-1',
					perspectiveContactId: 'bettina',
					typeChoice: { typeId: 'parent_child', side: 'forward' }
				})
			).rejects.toThrow(ContradictoryRelationshipError);
			expect(f.updates).toEqual([]);
		});

		it('reports false, writing nothing, for a link the viewer may not read back', async () => {
			const f = fakeRepo({ typesById, stored: null });

			expect(
				await editRelationship(deps(f), viewer, {
					relationshipId: 'rel-hidden',
					perspectiveContactId: 'bert',
					typeChoice: { typeId: 'spouse', side: 'forward' }
				})
			).toBe(false);
			expect(f.updates).toEqual([]);
		});

		it('reports false when the edit comes from a profile that is not an endpoint', async () => {
			const f = fakeRepo({
				typesById,
				stored: {
					id: 'rel-1',
					fromContactId: 'anna',
					toContactId: 'bert',
					typeId: 'partner',
					parentKind: null
				}
			});

			expect(
				await editRelationship(deps(f), viewer, {
					relationshipId: 'rel-1',
					perspectiveContactId: 'someone-else',
					typeChoice: { typeId: 'spouse', side: 'forward' }
				})
			).toBe(false);
			expect(f.updates).toEqual([]);
		});

		it('refuses a type it cannot resolve, and writes nothing', async () => {
			const f = fakeRepo({
				typesById,
				stored: {
					id: 'rel-1',
					fromContactId: 'anna',
					toContactId: 'bert',
					typeId: 'partner',
					parentKind: null
				}
			});

			await expect(
				editRelationship(deps(f), viewer, {
					relationshipId: 'rel-1',
					perspectiveContactId: 'bert',
					typeChoice: { typeId: 'another-households-type', side: 'forward' }
				})
			).rejects.toBeInstanceOf(InvalidRelationshipTypeError);
			expect(f.updates).toEqual([]);
		});
	});
});

describe('removeRelationship', () => {
	const viewer: Viewer = { id: 'u1', householdId: 'h1' };

	it('takes back the link it was given', async () => {
		const f = fakeRepo({});

		expect(await removeRelationship(f.deps, viewer, 'rel-1')).toBe(true);
		expect(f.removals).toEqual(['rel-1']);
	});

	it('reports false for one the viewer may not see, and removes nothing', async () => {
		const f = fakeRepo({ visible: false });

		expect(await removeRelationship(f.deps, viewer, 'rel-x')).toBe(false);
		expect(f.removals).toEqual([]);
	});
});

describe('removeRelationships', () => {
	const viewer: Viewer = { id: 'u1', householdId: 'h1' };
	const deps = (f: ReturnType<typeof fakeRepo>) => ({ ...f.deps, clock });

	it('takes back a whole batch in one step — the undo of links added together', async () => {
		const f = fakeRepo({});
		expect(await removeRelationships(deps(f), viewer, ['rel-1', 'rel-2'])).toBe(true);
		expect(f.removals).toEqual(['rel-1', 'rel-2']);
	});

	it('reports false when the store will not remove them all, and nothing is taken', async () => {
		const f = fakeRepo({ visible: false });
		expect(await removeRelationships(deps(f), viewer, ['rel-1', 'rel-x'])).toBe(false);
		expect(f.removals).toEqual([]);
	});

	it('reports false for an empty batch rather than claiming to have undone something', async () => {
		const f = fakeRepo({});
		expect(await removeRelationships(deps(f), viewer, [])).toBe(false);
		expect(f.removals).toEqual([]);
	});
});

// The picker only greys out; a hand-written POST reaches the same use-case, so the refusal lives here too (rules in `exclusions.test.ts`).
const spouse: RelationshipType = {
	id: 'spouse',
	householdId: null,
	key: 'spouse',
	forwardLabel: 'Spouse of',
	reverseLabel: 'Spouse of',
	category: 'romantic',
	symmetric: true,
	sortOrder: 4
};
const friend: RelationshipType = {
	...spouse,
	id: 'friend',
	key: 'friend',
	forwardLabel: 'Friend of',
	reverseLabel: 'Friend of',
	category: 'social',
	sortOrder: 20
};

/** One row of `listForContactVisibleTo`, in the fields the exclusion rules read. */
const tie = (
	id: string,
	otherContactId: string,
	category: RelationshipType['category'],
	named?: { typeKey: string; side: 'forward' | 'reverse'; label: string }
): RelationshipView => someTie(id, otherContactId, { category, ...named });

const peopleNamed = (...ids: string[]) => ids.map((id) => ({ id, displayName: id }));

describe('createRelationship — what is already on record', () => {
	const married = (a: string, b: string, former = false): Partial<KinshipGraph> => ({
		people: peopleNamed(a, b),
		partnerEdges: [{ a, b, former }]
	});

	/** Entered from `from`'s profile, the way the person page posts it. */
	const create = (f: ReturnType<typeof fakeRepo>, from: string, to: string, typeId: string) =>
		createRelationship(
			{ ...f.deps, ids: idGen('rel-x'), clock },
			{ id: 'u', householdId: 'h' },
			{ fromContactId: from, toContactId: to, typeId, perspectiveContactId: from }
		);

	it('refuses a second spouse while the first marriage still holds', async () => {
		const f = fakeRepo({ type: spouse, graph: married('anna', 'carl') });
		await expect(create(f, 'anna', 'bert', 'spouse')).rejects.toBeInstanceOf(
			RelationshipExcludedError
		);
		expect(f.inserted).toBeNull();
	});

	it('allows a former spouse beside a marriage that holds, and refuses making it current', async () => {
		const stored = {
			id: 'rel-9',
			fromContactId: 'anna',
			toContactId: 'bert',
			typeId: 'spouse',
			parentKind: null
		};
		const f = fakeRepo({ type: spouse, graph: married('anna', 'carl'), stored });
		await createRelationship(
			{ ...f.deps, ids: idGen('rel-x'), clock },
			{ id: 'u', householdId: 'h' },
			{
				fromContactId: 'anna',
				toContactId: 'bert',
				typeId: 'spouse',
				perspectiveContactId: 'anna',
				status: 'former'
			}
		);
		expect(f.inserted).toMatchObject({ status: 'former' });

		const edit = (status: string) =>
			editRelationship(
				{ ...f.deps, clock },
				{ id: 'u', householdId: 'h' },
				{ relationshipId: 'rel-9', perspectiveContactId: 'anna', status }
			);
		expect(await edit('former')).toBe(true);
		await expect(edit('current')).rejects.toBeInstanceOf(RelationshipExcludedError);
	});

	it('allows it once that marriage is former — the way back in', async () => {
		const f = fakeRepo({ type: spouse, graph: married('anna', 'carl', true) });
		await create(f, 'anna', 'bert', 'spouse');
		expect(f.inserted).toMatchObject({ fromContactId: 'anna', toContactId: 'bert' });
	});

	it('accepts a new partner once the first has died, and refuses one before', async () => {
		const annaAndKarl = (dead: boolean) =>
			fakeRepo({
				type: spouse,
				graph: {
					people: [
						...peopleNamed('anna', 'jonas'),
						{ id: 'karl', displayName: 'karl', isDeceased: dead }
					],
					partnerEdges: [{ a: 'anna', b: 'karl', ...(dead ? { widowed: true } : {}) }]
				}
			});
		const before = annaAndKarl(false);
		await expect(create(before, 'anna', 'jonas', 'spouse')).rejects.toThrow(
			'anna is already with karl, and that partnership still holds. Mark it as former first.'
		);
		expect(before.inserted).toBeNull();

		const after = annaAndKarl(true);
		await create(after, 'anna', 'jonas', 'spouse');
		expect(after.inserted).toMatchObject({ toContactId: 'jonas', status: 'current' });
	});

	it('lets a second kinship stand beside the first — a godparent is often the uncle too', async () => {
		const f = fakeRepo({ type: sibling, ties: [tie('r1', 'bert', 'family')] });
		await create(f, 'anna', 'bert', 'sibling');
		expect(f.inserted).toMatchObject({ fromContactId: 'anna', toContactId: 'bert' });
	});

	it('refuses a second romantic claim about the same two', async () => {
		const f = fakeRepo({
			type: spouse,
			ties: [
				tie('r1', 'bert', 'romantic', {
					typeKey: 'partner',
					side: 'forward',
					label: 'Partner of'
				})
			]
		});
		await expect(create(f, 'anna', 'bert', 'spouse')).rejects.toBeInstanceOf(
			RelationshipExcludedError
		);
		expect(f.inserted).toBeNull();
	});

	it('leaves a loose category alone — a colleague can be a friend as well', async () => {
		const f = fakeRepo({ type: sibling, ties: [tie('r1', 'bert', 'professional')] });
		await create(f, 'anna', 'bert', 'sibling');
		expect(f.inserted).toMatchObject({ fromContactId: 'anna', toContactId: 'bert' });
	});

	it("stores a sibling link Stella already works out from shared parents — confirming it is the household's call", async () => {
		const f = fakeRepo({
			type: sibling,
			graph: {
				people: peopleNamed('anna', 'bert', 'carl', 'dora'),
				parentEdges: [
					{ parentId: 'carl', childId: 'anna' },
					{ parentId: 'dora', childId: 'anna' },
					{ parentId: 'carl', childId: 'bert' },
					{ parentId: 'dora', childId: 'bert' }
				]
			}
		});
		await create(f, 'anna', 'bert', 'sibling');
		expect(f.inserted).toMatchObject({ fromContactId: 'anna', toContactId: 'bert' });
	});

	it('refuses a third parent', async () => {
		const f = fakeRepo({
			type: parentChild,
			graph: {
				people: peopleNamed('bert'),
				parentEdges: [
					{ parentId: 'carl', childId: 'bert' },
					{ parentId: 'dora', childId: 'bert' }
				]
			}
		});
		await expect(create(f, 'anna', 'bert', 'parent_child')).rejects.toBeInstanceOf(
			RelationshipExcludedError
		);
		expect(f.inserted).toBeNull();
	});

	it('stores an adoptive parent beside two biological ones — the limit is counted per kind', async () => {
		const f = fakeRepo({
			type: parentChild,
			graph: {
				people: peopleNamed('bert'),
				parentEdges: [
					{ parentId: 'carl', childId: 'bert', kind: 'biological' },
					{ parentId: 'dora', childId: 'bert', kind: 'biological' }
				]
			}
		});
		await createRelationship(
			{ ...f.deps, ids: idGen('rel-x'), clock },
			{ id: 'u', householdId: 'h' },
			{ fromContactId: 'anna', toContactId: 'bert', typeId: 'parent_child', parentKind: 'adoptive' }
		);
		expect(f.inserted).toMatchObject({ fromContactId: 'anna', parentKind: 'adoptive' });
	});

	it('refuses a third adoptive parent, and leaves foster and step parents unlimited', async () => {
		const graph = {
			people: peopleNamed('bert'),
			parentEdges: [
				{ parentId: 'carl', childId: 'bert', kind: 'adoptive' as const },
				{ parentId: 'dora', childId: 'bert', kind: 'adoptive' as const },
				{ parentId: 'emil', childId: 'bert', kind: 'foster' as const },
				{ parentId: 'fred', childId: 'bert', kind: 'foster' as const }
			]
		};
		const adding = (f: ReturnType<typeof fakeRepo>, parentKind: string) =>
			createRelationship(
				{ ...f.deps, ids: idGen('rel-x'), clock },
				{ id: 'u', householdId: 'h' },
				{ fromContactId: 'anna', toContactId: 'bert', typeId: 'parent_child', parentKind }
			);

		const refused = fakeRepo({ type: parentChild, graph });
		await expect(adding(refused, 'adoptive')).rejects.toBeInstanceOf(RelationshipExcludedError);
		expect(refused.inserted).toBeNull();

		const foster = fakeRepo({ type: parentChild, graph });
		await adding(foster, 'foster');
		expect(foster.inserted).toMatchObject({ parentKind: 'foster' });
	});

	// A refusal with only the other's name reads as about the refused entry, so it names the link from the subject's side.
	it('names the link that is in the way, not just the person', async () => {
		const f = fakeRepo({
			type: spouse,
			ties: [
				tie('r-eng', 'bert', 'romantic', {
					typeKey: 'engaged_to',
					side: 'forward',
					label: 'Engaged to'
				})
			],
			graph: {
				people: [{ id: 'bert', displayName: 'Bert Weber' }]
			}
		});
		const failure = await create(f, 'nora', 'bert', 'spouse').then(
			() => null,
			(e: unknown) => e as RelationshipExcludedError
		);
		expect(failure?.reason).toBe('alreadyRomantic');
		// A household's own type is shown as it was typed, in either language.
		expect(failure?.phrase(createTranslator('en'))).toContain('Engaged to Bert Weber');
		expect(failure?.phrase(createTranslator('de'))).toContain('Engaged to Bert Weber');
	});

	it('translates a built-in type in the refusal', async () => {
		const f = fakeRepo({
			type: spouse,
			ties: [
				tie('r1', 'bert', 'romantic', {
					typeKey: 'partner',
					side: 'forward',
					label: 'Partner of'
				})
			],
			graph: {
				people: [{ id: 'bert', displayName: 'Bert' }]
			}
		});
		const failure = await create(f, 'anna', 'bert', 'spouse').then(
			() => null,
			(e: unknown) => e as RelationshipExcludedError
		);
		expect(failure?.phrase(createTranslator('de'))).toContain('Partner von Bert');
	});

	it('names the person the refusal is about, in the reader language', async () => {
		const f = fakeRepo({
			type: spouse,
			graph: {
				people: [
					{ id: 'anna', displayName: 'Anna' },
					{ id: 'carl', displayName: 'Carl Meier' }
				],
				partnerEdges: [{ a: 'anna', b: 'carl' }]
			}
		});
		const failure = await create(f, 'anna', 'bert', 'spouse').then(
			() => null,
			(e: unknown) => e as RelationshipExcludedError
		);
		expect(failure?.reason).toBe('romanticTaken');
		expect(failure?.phrase(createTranslator('de'))).toContain('Carl Meier');
		expect(failure?.phrase(createTranslator('de'))).toContain('ehemalig');
	});
});

describe('editRelationship — what is already on record', () => {
	const edit = (f: ReturnType<typeof fakeRepo>, typeId: string) =>
		editRelationship(
			{ ...f.deps, clock },
			{ id: 'u', householdId: 'h' },
			{
				relationshipId: 'r1',
				perspectiveContactId: 'anna',
				typeChoice: { typeId, side: 'forward' }
			}
		);

	it('lets a partner be retyped to a spouse — that is an edit, not a second partnership', async () => {
		const f = fakeRepo({
			typesById: { spouse },
			stored: {
				id: 'r1',
				fromContactId: 'anna',
				toContactId: 'bert',
				typeId: 'partner',
				parentKind: null
			},
			ties: [
				tie('r1', 'bert', 'romantic', {
					typeKey: 'partner',
					side: 'forward',
					label: 'Partner of'
				})
			],
			graph: {
				people: peopleNamed('anna', 'bert'),
				partnerEdges: [{ a: 'anna', b: 'bert' }]
			}
		});
		expect(await edit(f, 'spouse')).toBe(true);
		expect(f.updates[0]?.update.retype).toEqual({
			endpoints: { fromContactId: 'anna', toContactId: 'bert' },
			typeId: 'spouse'
		});
	});

	describe('a widowed partnership', () => {
		const karl = { id: 'karl', displayName: 'karl', isDeceased: true, deathDate: '2021-03-03' };
		const widowed = (row: Partial<RelationshipView>, typesById = { spouse, friend }) =>
			fakeRepo({
				typesById,
				stored: {
					id: 'r1',
					fromContactId: 'anna',
					toContactId: 'karl',
					typeId: 'spouse',
					parentKind: null
				},
				ties: [
					someTie('r1', 'karl', {
						typeKey: 'spouse',
						category: 'romantic',
						reading: 'widowed',
						endDay: '2021-03-03',
						...row
					})
				],
				graph: {
					people: [...peopleNamed('anna', 'jonas'), karl],
					partnerEdges: [
						{ a: 'anna', b: 'karl', widowed: true, endDay: '2021-03-03' },
						{ a: 'anna', b: 'jonas' }
					]
				}
			});
		const save = (
			f: ReturnType<typeof fakeRepo>,
			fields: { status: string; untilDate: string | null; typeId?: string }
		) =>
			editRelationship(
				{ ...f.deps, clock },
				{ id: 'u', householdId: 'h' },
				{
					relationshipId: 'r1',
					perspectiveContactId: 'anna',
					status: fields.status,
					untilDate: fields.untilDate,
					typeChoice: { typeId: fields.typeId ?? 'spouse', side: 'forward' }
				}
			);

		it('can be corrected beside a new partner', async () => {
			const f = widowed({});
			expect(await save(f, { status: 'current', untilDate: null })).toBe(true);
			expect(f.updates[0]?.update).toMatchObject({ status: 'current', untilDate: null });
		});

		it('keeps its status when an until day once planned has passed since', async () => {
			const f = widowed({ untilDate: '2022-12-31' });
			expect(await save(f, { status: 'current', untilDate: '2022-12-31' })).toBe(true);
			expect(f.updates[0]?.update).toMatchObject({ status: 'current', untilDate: '2022-12-31' });
		});

		it('keeps status and until day of a tie stored as former on the death day', async () => {
			const f = widowed({ status: 'former', untilDate: '2021-03-03' });
			expect(await save(f, { status: 'former', untilDate: '2021-03-03' })).toBe(true);
			expect(f.updates[0]?.update).toMatchObject({ status: 'former', untilDate: '2021-03-03' });
		});

		it('becomes former with a past until day that is new, or with another type', async () => {
			const f = widowed({ untilDate: '2022-12-31' });
			await save(f, { status: 'current', untilDate: '2015-01-01' });
			await save(f, { status: 'current', untilDate: '2022-12-31', typeId: 'friend' });
			expect(f.updates.map((u) => u.update.status)).toEqual(['former', 'former']);
		});

		it('becomes former for a tie the reads do not show as widowed', async () => {
			const f = widowed({ untilDate: '2022-12-31', reading: 'current', endDay: null });
			await save(f, { status: 'current', untilDate: '2022-12-31' });
			expect(f.updates[0]?.update.status).toBe('former');
		});
	});

	it('refuses a retype that would make a married person married twice', async () => {
		const f = fakeRepo({
			typesById: { spouse },
			stored: {
				id: 'r1',
				fromContactId: 'anna',
				toContactId: 'bert',
				typeId: 'friend',
				parentKind: null
			},
			graph: {
				people: peopleNamed('anna', 'carl'),
				partnerEdges: [{ a: 'anna', b: 'carl' }]
			}
		});
		await expect(edit(f, 'spouse')).rejects.toBeInstanceOf(RelationshipExcludedError);
		expect(f.updates).toHaveLength(0);
	});

	describe('a parent link’s kind', () => {
		const fosterLink: StoredRelationship = {
			id: 'r1',
			fromContactId: 'anna',
			toContactId: 'bert',
			typeId: 'parent_child',
			parentKind: 'foster'
		};
		const editing = (f: ReturnType<typeof fakeRepo>, parentKind?: string) =>
			editRelationship(
				{ ...f.deps, clock },
				{ id: 'u', householdId: 'h' },
				{ relationshipId: 'r1', perspectiveContactId: 'anna', description: 'x', parentKind }
			);

		it('keeps the stored kind when the edit names none', async () => {
			const f = fakeRepo({ type: parentChild, stored: fosterLink });
			expect(await editing(f)).toBe(true);
			expect(f.updates[0]?.update.parentKind).toBe('foster');
		});

		it('refuses a kind that would give the child a third parent of it', async () => {
			const f = fakeRepo({
				type: parentChild,
				stored: fosterLink,
				graph: {
					people: peopleNamed('anna', 'bert'),
					parentEdges: [
						{ parentId: 'carl', childId: 'bert', kind: 'adoptive' },
						{ parentId: 'dora', childId: 'bert', kind: 'adoptive' },
						{ parentId: 'anna', childId: 'bert', kind: 'foster' }
					]
				}
			});
			await expect(editing(f, 'adoptive')).rejects.toBeInstanceOf(RelationshipExcludedError);
			expect(f.updates).toHaveLength(0);
		});

		it('drops the kind when the link is retyped away from a parent link', async () => {
			const f = fakeRepo({ typesById: { friend }, stored: fosterLink });
			const written = await editRelationship(
				{ ...f.deps, clock },
				{ id: 'u', householdId: 'h' },
				{
					relationshipId: 'r1',
					perspectiveContactId: 'anna',
					typeChoice: { typeId: 'friend', side: 'forward' }
				}
			);
			expect(written).toBe(true);
			expect(f.updates[0]?.update.parentKind).toBeNull();
		});
	});
});

// A symmetric type is stored sorted by id, so the stored `from` is often not the entry's profile; the wording follows the profile.
describe('createRelationship — the profile a refusal is read from', () => {
	/** Ids chosen so the symmetric canonical order puts `bert` first, ahead of `nora`. */
	const courtshipTies = (subject: string, other: string, label: string) =>
		fakeRepo({
			type: spouse,
			ties: [
				tie(`r-court-${subject}`, other, 'romantic', {
					typeKey: 'suitor_of',
					side: label === 'Courted by' ? 'reverse' : 'forward',
					label
				})
			],
			graph: {
				people: [
					{ id: 'bert', displayName: 'Bert Weber' },
					{ id: 'nora', displayName: 'Nora' }
				]
			}
		});

	const enterFrom = (f: ReturnType<typeof fakeRepo>, profile: string, other: string) =>
		createRelationship(
			{ ...f.deps, ids: idGen('rel-x'), clock },
			{ id: 'u', householdId: 'h' },
			{
				fromContactId: profile,
				toContactId: other,
				typeId: 'spouse',
				perspectiveContactId: profile
			}
		).then(
			() => null,
			(e: unknown) => e as RelationshipExcludedError
		);

	it('reads the blocking link from the page it was entered on, not from the stored end', async () => {
		// Nora's page: his row reads "Courted by Bert Weber".
		const onNora = courtshipTies('nora', 'bert', 'Courted by');
		const refusedOnNora = await enterFrom(onNora, 'nora', 'bert');
		expect(refusedOnNora?.phrase(createTranslator('en'))).toContain('Courted by Bert Weber');

		// Bert's page, the same pair the other way: his row reads "Suitor of Nora".
		const onBert = courtshipTies('bert', 'nora', 'Suitor of');
		const refusedOnBert = await enterFrom(onBert, 'bert', 'nora');
		expect(refusedOnBert?.phrase(createTranslator('en'))).toContain('Suitor of Nora');
	});
});
