import { describe, expect, it } from 'bun:test';
import {
	deriveKinship,
	deriveKinshipForAll,
	reciprocalKinTerm,
	type KinshipGraph,
	type KinTerm
} from './kinship';
import { createTranslator } from '#lib/i18n/translate.js';
import { directClaimLabel, kinshipLabel } from './labels';
import { directClaimFor } from './claims';

// Derived kinship (docs/dev/02 §2.4.1). From the primary links a household actually enters —
// parent/child, sibling, partner — Stella names the extended relatives *for display only*:
// nothing here is stored, and a pair that already has a stored link is never re-derived.
// The family used throughout:
//   Otto ── Rosa            (partners, Otto male, Rosa female)
//      └── Bettina ── Kurt  (Bettina their child; Kurt her partner)
//      │      ├── Hans      (Bettina's children)
//      │      └── Lisa
//      └── Peter            (Bettina's brother; Otto+Rosa's child)
//             └── Nina      (Peter's child ⇒ Hans's cousin)

const p = (id: string, gender?: 'male' | 'female') => ({
	id,
	displayName: id,
	gender: gender ?? null
});

function family(over: Partial<KinshipGraph> = {}): KinshipGraph {
	return {
		people: [
			p('Otto', 'male'),
			p('Rosa', 'female'),
			p('Bettina', 'female'),
			p('Kurt', 'male'),
			p('Peter', 'male'),
			p('Hans', 'male'),
			p('Lisa', 'female'),
			p('Nina', 'female')
		],
		parentEdges: [
			{ parentId: 'Otto', childId: 'Bettina' },
			{ parentId: 'Rosa', childId: 'Bettina' },
			{ parentId: 'Otto', childId: 'Peter' },
			{ parentId: 'Rosa', childId: 'Peter' },
			{ parentId: 'Bettina', childId: 'Hans' },
			{ parentId: 'Bettina', childId: 'Lisa' },
			{ parentId: 'Peter', childId: 'Nina' }
		],
		siblingEdges: [],
		partnerEdges: [
			{ a: 'Otto', b: 'Rosa' },
			{ a: 'Bettina', b: 'Kurt' }
		],
		storedPairs: [],
		...over
	};
}

/** The English catalogue, so the terms below are the words a reader actually sees. */
const en = createTranslator('en');

/** Terms derived for `subject`, as `[person, label]` pairs. */
const kinOf = (subject: string, graph: KinshipGraph = family()) =>
	deriveKinship(graph, subject).map((k) => [k.personId, kinshipLabel(en, k)]);

describe('deriveKinship', () => {
	it('names grandparents by gender and says who they come through', () => {
		const found = deriveKinship(family(), 'Hans');
		expect(found.find((k) => k.personId === 'Otto')).toMatchObject({
			term: 'grandparent',
			variant: 'male',
			via: ['Bettina']
		});
		expect(kinOf('Hans')).toContainEqual(['Rosa', 'Grandmother']);
	});

	it('carries the ids of the people a relative comes through, beside their names', () => {
		// Ids apart from names, so a mix-up between the two cannot pass.
		const graph: KinshipGraph = {
			people: [
				{ id: 'id-otto', displayName: 'Otto' },
				{ id: 'id-rita', displayName: 'Rita' },
				{ id: 'id-nils', displayName: 'Nils' }
			],
			parentEdges: [
				{ parentId: 'id-otto', childId: 'id-rita' },
				{ parentId: 'id-rita', childId: 'id-nils' }
			],
			siblingEdges: [],
			partnerEdges: [],
			storedPairs: []
		};
		expect(deriveKinship(graph, 'id-nils')).toMatchObject([
			{ personId: 'id-otto', term: 'grandparent', via: ['Rita'], viaIds: ['id-rita'] }
		]);
	});

	it('names grandchildren from the other end', () => {
		expect(kinOf('Otto')).toContainEqual(['Hans', 'Grandson']);
		expect(kinOf('Otto')).toContainEqual(['Lisa', 'Granddaughter']);
	});

	it('reaches great-grandparents but stops there', () => {
		const graph = family({
			people: [...family().people, p('Ur', 'female')],
			parentEdges: [...family().parentEdges, { parentId: 'Ur', childId: 'Otto' }]
		});
		expect(kinOf('Hans', graph)).toContainEqual(['Ur', 'Great-grandmother']);
		// A fifth generation is past what a label can honestly carry.
		const deeper = family({
			people: [...graph.people, p('Ahn')],
			parentEdges: [...graph.parentEdges, { parentId: 'Ahn', childId: 'Ur' }]
		});
		expect(kinOf('Hans', deeper).map(([id]) => id)).not.toContain('Ahn');
	});

	it('derives siblings from a shared parent, and half-siblings from only one', () => {
		expect(kinOf('Hans')).toContainEqual(['Lisa', 'Sister']);
		const half = family({
			people: [...family().people, p('Tom', 'male')],
			parentEdges: [...family().parentEdges, { parentId: 'Kurt', childId: 'Tom' }]
		});
		// Sharing no parent is not a sibling: Tom arrives through Kurt's partnership instead.
		expect(kinOf('Hans', half)).toContainEqual(['Tom', 'Stepbrother']);
		// Half only when both sides have two known parents and share exactly one: with one
		// parent recorded, "half" would be a claim the data cannot back.
		const halfShared = family({
			people: [...family().people, p('Tom', 'male'), p('Xaver', 'male')],
			parentEdges: [
				...family().parentEdges,
				{ parentId: 'Kurt', childId: 'Hans' },
				{ parentId: 'Bettina', childId: 'Tom' },
				{ parentId: 'Xaver', childId: 'Tom' }
			]
		});
		expect(kinOf('Hans', halfShared)).toContainEqual(['Tom', 'Half-brother']);
		expect(kinOf('Hans', halfShared)).toContainEqual(['Lisa', 'Sister']);
	});

	it('names aunts and uncles, nieces and nephews, and cousins', () => {
		expect(kinOf('Hans')).toContainEqual(['Peter', 'Uncle']);
		expect(kinOf('Peter')).toContainEqual(['Hans', 'Nephew']);
		expect(kinOf('Peter')).toContainEqual(['Lisa', 'Niece']);
		expect(kinOf('Hans')).toContainEqual(['Nina', 'Cousin']);
		expect(kinOf('Nina')).toContainEqual(['Hans', 'Cousin']);
	});

	it('names in-laws through a partner', () => {
		// Kurt is Bettina's partner: her parents are his parents-in-law, her brother his
		// brother-in-law.
		expect(kinOf('Kurt')).toContainEqual(['Otto', 'Father-in-law']);
		expect(kinOf('Kurt')).toContainEqual(['Peter', 'Brother-in-law']);
		expect(kinOf('Peter')).toContainEqual(['Kurt', 'Brother-in-law']);
	});

	it('names a step-parent and step-siblings, never the biological parent again', () => {
		// Kurt partners Bettina but is not Hans's parent ⇒ stepfather.
		expect(kinOf('Hans')).toContainEqual(['Kurt', 'Stepfather']);
		expect(kinOf('Hans').map(([id]) => id)).not.toContain('Bettina');
		const step = family({
			people: [...family().people, p('Timo', 'male')],
			parentEdges: [...family().parentEdges, { parentId: 'Kurt', childId: 'Timo' }]
		});
		expect(kinOf('Hans', step)).toContainEqual(['Timo', 'Stepbrother']);
	});

	it('keeps deriving in-laws and step-family through a widowed partnership', () => {
		const widowed = family({
			people: [...family().people, p('Timo', 'male')],
			parentEdges: [...family().parentEdges, { parentId: 'Kurt', childId: 'Timo' }],
			partnerEdges: [
				{ a: 'Otto', b: 'Rosa' },
				{ a: 'Bettina', b: 'Kurt', widowed: true, endDay: '2021-03-03' }
			]
		});
		expect(kinOf('Kurt', widowed)).toEqual(
			expect.arrayContaining([
				['Otto', 'Father-in-law'],
				['Peter', 'Brother-in-law'],
				['Hans', 'Stepson']
			])
		);
		expect(kinOf('Hans', widowed)).toEqual(
			expect.arrayContaining([
				['Kurt', 'Stepfather'],
				['Timo', 'Stepbrother']
			])
		);
	});

	describe('step terms through a widowed partnership', () => {
		/** Kurt died on 3 March 2021; Hans is Bettina's child and Timo is Kurt's. */
		const after = (born: { Hans?: string; Timo?: string }, endDay: string | null = '2021-03-03') =>
			family({
				people: [...family().people, p('Timo', 'male')].map((person) => ({
					...person,
					birthDate: born[person.id as 'Hans' | 'Timo'] ?? null
				})),
				parentEdges: [...family().parentEdges, { parentId: 'Kurt', childId: 'Timo' }],
				partnerEdges: [{ a: 'Bettina', b: 'Kurt', widowed: true, endDay }]
			});
		const names = (subject: string, graph: KinshipGraph) => kinOf(subject, graph).map(([id]) => id);

		it('name a child born on or before the end day', () => {
			for (const day of ['2010-05-05', '2021-03-03']) {
				expect(names('Hans', after({ Hans: day }))).toEqual(
					expect.arrayContaining(['Kurt', 'Timo'])
				);
				expect(names('Kurt', after({ Hans: day }))).toContain('Hans');
			}
		});

		it('leave out a child born after it, from every side', () => {
			const graph = after({ Hans: '2021-03-04' });
			expect(names('Hans', graph)).not.toContain('Kurt');
			expect(names('Hans', graph)).not.toContain('Timo');
			expect(names('Kurt', graph)).not.toContain('Hans');
			expect(names('Timo', graph)).not.toContain('Hans');
			// Lisa's birth is not known and she keeps both, so the gap above is the day talking.
			expect(names('Lisa', graph)).toEqual(expect.arrayContaining(['Kurt', 'Timo']));
			expect(names('Timo', graph)).toEqual(expect.arrayContaining(['Bettina', 'Lisa']));
		});

		it('are not ruled out by an unknown or undecidable date', () => {
			expect(names('Hans', after({}))).toContain('Kurt');
			expect(names('Hans', after({ Hans: '--06-01' }))).toContain('Kurt');
			expect(names('Hans', after({ Hans: '2021' }))).toContain('Kurt');
			expect(names('Hans', after({ Hans: '2024-01-01' }, null))).toContain('Kurt');
		});
	});

	it('says of a relative who has died that they have', () => {
		const people = family().people.map((person) =>
			person.id === 'Otto' ? { ...person, isDeceased: true } : person
		);
		const derived = deriveKinship(family({ people }), 'Hans');
		expect(derived.find((kin) => kin.personId === 'Otto')?.deceased).toBe(true);
		expect(derived.find((kin) => kin.personId === 'Rosa')?.deceased).toBeUndefined();
	});

	it('derives nothing at all behind a former partnership', () => {
		// Bettina and Kurt have separated: he stops being Hans's stepfather, his son Timo
		// stops being a stepbrother, and Bettina's family stops being Kurt's in-laws.
		const separated = family({
			people: [...family().people, p('Timo', 'male')],
			parentEdges: [...family().parentEdges, { parentId: 'Kurt', childId: 'Timo' }],
			partnerEdges: [
				{ a: 'Otto', b: 'Rosa' },
				{ a: 'Bettina', b: 'Kurt', former: true }
			]
		});

		const forHans = kinOf('Hans', separated).map(([id]) => id);
		expect(forHans).not.toContain('Kurt');
		expect(forHans).not.toContain('Timo');
		const forKurt = kinOf('Kurt', separated).map(([id]) => id);
		expect(forKurt).not.toContain('Otto');
		expect(forKurt).not.toContain('Peter');
		// The partnership that still holds keeps deriving, so the emptiness above is the
		// status talking and not a broken graph.
		expect(kinOf('Hans', separated)).toContainEqual(['Otto', 'Grandfather']);
	});

	it('drops a step-child once the household enters the direct link instead', () => {
		// Kurt partners Bettina, so her children read as his step-children.
		expect(kinOf('Kurt')).toContainEqual(['Hans', 'Stepson']);
		// Confirming that Hans is really his own child settles the pair: it is entered now,
		// so it is no longer worked out at all, under any term.
		const confirmed = family({
			parentEdges: [...family().parentEdges, { parentId: 'Kurt', childId: 'Hans' }]
		});
		expect(kinOf('Kurt', confirmed).map(([id]) => id)).not.toContain('Hans');
		// The sibling who was not confirmed still reads as a step-child.
		expect(kinOf('Kurt', confirmed)).toContainEqual(['Lisa', 'Stepdaughter']);
	});

	it('falls back to a neutral term when the gender is not recorded', () => {
		const neutral = family({ people: family().people.map((x) => ({ ...x, gender: null })) });
		expect(kinOf('Hans', neutral)).toContainEqual(['Otto', 'Grandparent']);
		expect(kinOf('Hans', neutral)).toContainEqual(['Peter', 'Aunt or uncle']);
		expect(kinOf('Hans', neutral)).toContainEqual(['Lisa', 'Sibling']);
		expect(kinOf('Kurt', neutral)).toContainEqual(['Otto', 'Parent-in-law']);
	});

	it('never re-derives a pair that already has a stored relationship', () => {
		const stored = family({ storedPairs: [{ a: 'Hans', b: 'Otto' }] });
		expect(kinOf('Hans', stored).map(([id]) => id)).not.toContain('Otto');
		// Everyone else is still derived: the exclusion is per pair, not global.
		expect(kinOf('Hans', stored)).toContainEqual(['Rosa', 'Grandmother']);
	});

	it('never derives the subject as their own relative, and reports each person once', () => {
		for (const subject of ['Hans', 'Otto', 'Kurt', 'Nina']) {
			const ids = deriveKinship(family(), subject).map((k) => k.personId);
			expect(ids).not.toContain(subject);
			expect(new Set(ids).size).toBe(ids.length);
		}
	});

	it('orders closer relatives before distant ones, then by name', () => {
		const order = deriveKinship(family(), 'Hans').map((k) => k.term);
		expect(order.indexOf('sibling')).toBeLessThan(order.indexOf('grandparent'));
		expect(order.indexOf('grandparent')).toBeLessThan(order.indexOf('cousin'));
	});

	it('has nothing to say about someone with no primary links', () => {
		const lonely = family({ people: [...family().people, p('Solo')] });
		expect(deriveKinship(lonely, 'Solo')).toEqual([]);
	});
});

describe('deriveKinshipForAll', () => {
	it('gives every person exactly what asking about them one by one gives', () => {
		const graph = family();

		const all = deriveKinshipForAll(graph);

		expect([...all.keys()]).toEqual(graph.people.map((person) => person.id));
		for (const person of graph.people) {
			expect(all.get(person.id)).toEqual(deriveKinship(graph, person.id));
		}
		// …and the shared set-up really did have something to share.
		expect(all.get('Hans')?.length).toBeGreaterThan(0);
	});
});

describe('kinshipLabel', () => {
	it('says the same relative in German', () => {
		const de = createTranslator('de');
		const found = deriveKinship(family(), 'Hans');

		expect(
			kinshipLabel(
				de,
				found.find((k) => k.personId === 'Otto')!
			)
		).toBe('Großvater');
		expect(
			kinshipLabel(
				de,
				found.find((k) => k.personId === 'Rosa')!
			)
		).toBe('Großmutter');
	});
});

describe('directClaimLabel', () => {
	it('words the correction each step term offers, in both languages', () => {
		const de = createTranslator('de');
		const claim = (term: KinTerm) => directClaimFor(term)!;

		expect(directClaimLabel(en, claim('step-child'))).toBe('Actually the child');
		expect(directClaimLabel(en, claim('step-parent'))).toBe('Actually the parent');
		expect(directClaimLabel(en, claim('step-sibling'))).toBe('Actually a sibling');
		expect(directClaimLabel(de, claim('step-child'))).toBe('Doch das eigene Kind');
		expect(directClaimLabel(de, claim('step-parent'))).toBe('Doch ein eigener Elternteil');
		// Singular, as `kinship.reason.siblingOf` already words it — "Geschwister" is the plural.
		expect(directClaimLabel(de, claim('step-sibling'))).toBe('Doch ein Geschwisterteil');
	});
});

describe('reciprocalKinTerm', () => {
	it('reads a relation down the generations from the other end: a grandparent has a grandchild', () => {
		expect(reciprocalKinTerm('grandparent')).toBe('grandchild');
		expect(reciprocalKinTerm('grandchild')).toBe('grandparent');
		expect(reciprocalKinTerm('aunt-uncle')).toBe('niece-nephew');
		expect(reciprocalKinTerm('great-grandchild')).toBe('great-grandparent');
		expect(reciprocalKinTerm('step-parent')).toBe('step-child');
		expect(reciprocalKinTerm('child-in-law')).toBe('parent-in-law');
	});

	it('leaves a relation that reads the same from both ends as it is', () => {
		for (const term of [
			'sibling',
			'half-sibling',
			'cousin',
			'step-sibling',
			'sibling-in-law'
		] as KinTerm[])
			expect(reciprocalKinTerm(term)).toBe(term);
	});

	it('gives back the term it started from when read twice, for every term', () => {
		const terms: KinTerm[] = [
			'sibling',
			'half-sibling',
			'grandparent',
			'grandchild',
			'aunt-uncle',
			'niece-nephew',
			'great-grandparent',
			'great-grandchild',
			'cousin',
			'step-parent',
			'step-child',
			'step-sibling',
			'foster-sibling',
			'parent-in-law',
			'child-in-law',
			'sibling-in-law'
		];
		for (const term of terms) expect(reciprocalKinTerm(reciprocalKinTerm(term))).toBe(term);
	});
});
