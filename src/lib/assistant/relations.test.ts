import { describe, expect, it } from 'bun:test';
import { BUILT_IN_RELATIONSHIP_TYPES } from '../server/domain/relationships/built-in-types';
import { RELATIONS, type Relation } from './reading';
import {
	choiceOf,
	contradicts,
	endingLinks,
	inverseOf,
	isRelation,
	linkFrom,
	linksBetween,
	linkValue,
	NEW_LINK,
	planLink,
	RELATION_TYPES,
	removableLinks,
	seenFromOther,
	worksOut,
	type RecordedLink,
	type RecordedTie
} from './relations';

/** A link on record that is `relation` as its first person sees it. */
export const linkOf = (
	id: string,
	relation: Relation,
	fields: Partial<RecordedLink> = {}
): RecordedLink => {
	const { typeKey, side, category } = RELATION_TYPES[relation];
	return {
		...{ id, typeId: typeKey, typeKey, side, category, label: 'here', otherLabel: 'there' },
		...{ parentKind: null, status: 'current', untilDate: null },
		...{ description: null, sinceDate: null },
		...fields
	};
};

const WORDS: [Relation, string, Relation][] = [
	['parent', 'forward:parent_child', 'child'],
	['child', 'reverse:parent_child', 'parent'],
	['sibling', 'forward:sibling', 'sibling'],
	['half_sibling', 'forward:half_sibling', 'half_sibling'],
	['partner', 'forward:partner', 'partner'],
	['spouse', 'forward:spouse', 'spouse'],
	['grandparent', 'forward:grandparent_grandchild', 'grandchild'],
	['grandchild', 'reverse:grandparent_grandchild', 'grandparent'],
	['aunt_uncle', 'forward:aunt_uncle_niece_nephew', 'niece_nephew'],
	['niece_nephew', 'reverse:aunt_uncle_niece_nephew', 'aunt_uncle'],
	['cousin', 'forward:cousin', 'cousin'],
	['godparent', 'forward:godparent_godchild', 'godchild'],
	['godchild', 'reverse:godparent_godchild', 'godparent'],
	['parent_in_law', 'forward:parent_in_law_child_in_law', 'child_in_law'],
	['child_in_law', 'reverse:parent_in_law_child_in_law', 'parent_in_law'],
	['sibling_in_law', 'forward:sibling_in_law', 'sibling_in_law'],
	['friend', 'forward:friend', 'friend'],
	['neighbour', 'forward:neighbor', 'neighbour'],
	['colleague', 'forward:colleague', 'colleague'],
	['knows', 'forward:knows', 'knows']
];

describe('the words for a link', () => {
	it('covers every word the model has', () => {
		expect(WORDS.map(([word]) => word).toSorted()).toEqual([...RELATIONS].toSorted());
	});

	it.each(WORDS)('%s is %s, and %s from the other end', (word, choice, inverse) => {
		expect(choiceOf(word)).toBe(choice);
		expect(inverseOf(word)).toBe(inverse);
		const link = linkOf('l', word);
		expect(isRelation(seenFromOther(link), inverse)).toBe(true);
		expect(isRelation(seenFromOther(link), word)).toBe(word === inverse);
	});

	it('says of each type what Stella has built in', () => {
		for (const { typeKey, symmetric, category } of Object.values(RELATION_TYPES))
			expect(BUILT_IN_RELATIONSHIP_TYPES.find((type) => type.id === typeKey)).toMatchObject({
				symmetric,
				category
			});
	});
});

describe('a link on record', () => {
	const tie: RecordedTie = { ...linkOf('l', 'aunt_uncle'), a: 'elias', b: 'theo' };

	it('is read from whichever end is asked for, and from nobody else’s', () => {
		expect(linksBetween([tie], 'elias', 'theo')).toEqual([tie]);
		expect(linksBetween([tie], 'theo', 'elias')).toMatchObject([
			{ id: 'l', side: 'reverse', label: 'there', otherLabel: 'here' }
		]);
		expect(linksBetween([tie], 'elias', 'lea')).toEqual([]);
	});

	it('is told by its value alone what it is now, its id kept', () => {
		const now = linkOf('other', 'godparent', { status: 'former', untilDate: '2026-05-01' });
		expect(linkFrom(tie, linkValue(now))).toEqual({ ...now, id: 'l', a: 'elias', b: 'theo' });
	});

	it('has another value once anything of it changes, its id aside', () => {
		const value = linkValue(linkOf('l', 'parent'));
		for (const changed of [
			linkOf('l', 'child'),
			linkOf('l', 'grandparent'),
			linkOf('l', 'parent', { status: 'former' }),
			linkOf('l', 'parent', { untilDate: '2026-05-01' }),
			linkOf('l', 'parent', { parentKind: 'step' }),
			linkOf('l', 'parent', { sinceDate: '2020-01-01' }),
			linkOf('l', 'parent', { description: 'x' })
		])
			expect(linkValue(changed)).not.toBe(value);
		expect(linkValue(linkOf('other', 'parent'))).toBe(value);
	});
});

describe('planLink', () => {
	const uncle = linkOf('uncle', 'aunt_uncle');
	const friend = linkOf('friend', 'friend');
	const plan = (relation: Relation, links: RecordedLink[], instead: Relation | null = null) => {
		const { changes, ...rest } = planLink(relation, instead, links);
		return { ...rest, changes: changes.map(({ id }) => id) };
	};

	it('adds where nothing is on record', () => {
		expect(plan('godparent', [])).toEqual({
			onRecord: false,
			changes: [],
			beside: true,
			choice: NEW_LINK
		});
	});

	it('is on record when it is there already, told from its own side only', () => {
		expect(plan('aunt_uncle', [uncle]).onRecord).toBe(true);
		expect(plan('niece_nephew', [uncle])).toMatchObject({ onRecord: false, choice: 'uncle' });
		expect(plan('friend', [seenFromOther(friend)]).onRecord).toBe(true);
	});

	it('a family word changes the family link, or stands beside it, and leaves a friendship', () => {
		expect(plan('godparent', [friend, uncle])).toEqual({
			onRecord: false,
			changes: ['uncle'],
			beside: true,
			choice: 'uncle'
		});
		expect(plan('sibling', [friend])).toMatchObject({ changes: [], choice: NEW_LINK });
	});

	it('asks which of several family links is meant, unless the text corrects one', () => {
		const links = [uncle, linkOf('cousin', 'cousin')];
		expect(plan('godparent', links)).toMatchObject({ changes: ['uncle', 'cousin'], choice: null });
		expect(plan('godparent', links, 'cousin')).toMatchObject({
			changes: ['cousin'],
			choice: 'cousin'
		});
	});

	it('does not add a second one where the corrected one becomes a link that is there', () => {
		const links = [uncle, linkOf('god', 'godparent')];
		expect(plan('godparent', links, 'aunt_uncle')).toEqual({
			onRecord: false,
			changes: ['uncle'],
			beside: false,
			choice: 'uncle'
		});
	});

	it('a couple’s link changes and never gets a second one, an ended one included', () => {
		const partner = linkOf('partner', 'partner');
		expect(plan('spouse', [partner])).toEqual({
			onRecord: false,
			changes: ['partner'],
			beside: false,
			choice: 'partner'
		});
		const ended = { ...partner, status: 'former' };
		expect(plan('spouse', [ended])).toMatchObject({ beside: false, choice: 'partner' });
		expect(plan('partner', [ended])).toMatchObject({ onRecord: false, choice: 'partner' });
	});

	it('a social word is added beside others', () => {
		expect(plan('colleague', [friend, uncle])).toEqual({
			onRecord: false,
			changes: [],
			beside: true,
			choice: NEW_LINK
		});
		expect(plan('neighbour', [friend])).toMatchObject({ changes: [], choice: NEW_LINK });
	});
});

describe('ending and removing', () => {
	const uncle = linkOf('uncle', 'aunt_uncle');
	const friend = linkOf('friend', 'friend');
	const colleague = linkOf('work', 'colleague');
	const partner = linkOf('partner', 'partner');
	const ids = (links: RecordedLink[]) => links.map(({ id }) => id);

	it('ends the couple, else friendship and work, and never the family unasked', () => {
		expect(ids(endingLinks(null, [uncle, friend, partner]))).toEqual(['partner']);
		expect(ids(endingLinks(null, [uncle, friend, colleague]))).toEqual(['friend', 'work']);
		expect(ids(endingLinks(null, [uncle]))).toEqual([]);
		expect(ids(endingLinks('friend', [friend, colleague]))).toEqual(['friend']);
	});

	it('a marriage said may be the partnership on record; an ended link ends no more', () => {
		expect(ids(endingLinks('spouse', [partner]))).toEqual(['partner']);
		expect(ids(endingLinks('spouse', [{ ...partner, status: 'former' }]))).toEqual([]);
	});

	it('removes only what is named, an ended link too', () => {
		expect(ids(removableLinks('spouse', [partner]))).toEqual([]);
		expect(ids(removableLinks('niece_nephew', [uncle]))).toEqual([]);
		expect(ids(removableLinks('aunt_uncle', [uncle, friend]))).toEqual(['uncle']);
		expect(ids(removableLinks(null, [uncle, { ...friend, status: 'former' }]))).toEqual([
			'uncle',
			'friend'
		]);
	});
});

describe('what Stella works out itself', () => {
	const nephew = { term: 'niece-nephew' as const, variant: 'male' as const, via: ['Anna'] };

	it('fits the same word, and contradicts another word of the family', () => {
		expect([worksOut('aunt_uncle', nephew), contradicts('aunt_uncle', nephew)]).toEqual([
			true,
			false
		]);
		expect([worksOut('niece_nephew', nephew), contradicts('niece_nephew', nephew)]).toEqual([
			false,
			true
		]);
		expect(contradicts('cousin', nephew)).toBe(true);
	});

	it('leaves a godparent, a friend and nothing worked out in peace', () => {
		for (const word of ['godparent', 'godchild', 'friend', 'spouse'] as const)
			expect(contradicts(word, nephew)).toBe(false);
		expect(contradicts('cousin', null)).toBe(false);
		expect(worksOut('cousin', null)).toBe(false);
	});
});
