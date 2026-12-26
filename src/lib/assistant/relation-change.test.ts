import { describe, expect, it } from 'bun:test';
import { createTranslator } from '../i18n/translate';
import type { KinPerson, KinshipGraph } from '../kinship/kinship';
import { NO_ITEM } from './person-proposals';
import { countOf, openQuestionsOf, previewOf, setItemsOf, type PreviewRow } from './preview';
import type { LinkKind, Proposal, SortedOut } from './proposals';
import type { Relation } from './reading';
import { linkValue, NEW_LINK, RELATION_TYPES, type RecordedTie } from './relations';
import { chosenAs, datedAs, reviewOf, settledAs, toggled, unwritten, type Review } from './review';

const TODAY = '2026-12-23';
const tie = (id: string, relation: Relation, over: Partial<RecordedTie> = {}): RecordedTie => {
	const { typeKey, side, category } = RELATION_TYPES[relation];
	return {
		...{ id, typeId: typeKey, typeKey, side, category, label: 'one', otherLabel: 'other' },
		...{ parentKind: null, status: 'current', untilDate: null, description: null },
		...{ sinceDate: null, a: 'elias', b: 'theo' },
		...over
	};
};
const said = (
	kind: LinkKind,
	relation: Relation | null,
	over: Partial<Proposal> = {}
): Proposal => ({
	...NO_ITEM,
	...{ key: '0', kind, text: '', said: '', day: null, relation, instead: null },
	dated: { years: [], today: TODAY },
	person: { status: 'known', id: 'elias' },
	other: { status: 'known', id: 'theo' },
	...over
});

interface World {
	ties?: RecordedTie[];
	graph?: Partial<KinshipGraph>;
}
const person = (id: string, more: Partial<KinPerson> = {}): KinPerson => ({
	...{ id, displayName: id.charAt(0).toUpperCase() + id.slice(1), gender: 'male' },
	...more
});
const PEOPLE = [person('elias'), person('theo')];
/** Anna, Theo's mother, is Elias's sister: Stella works out that Theo is his nephew. */
const NEPHEW: Partial<KinshipGraph> = {
	people: [...PEOPLE, person('anna', { gender: 'female' })],
	parentEdges: [{ parentId: 'anna', childId: 'theo' }],
	siblingEdges: [{ a: 'anna', b: 'elias' }]
};
function reviewed(proposal: Proposal, { ties = [], graph = {} }: World = {}): Review {
	const kin = { parentEdges: [], siblingEdges: [], partnerEdges: [], storedPairs: [] };
	const sorted: SortedOut = {
		...{ intent: 'change', notYet: [], unread: 0, context: {} },
		names: { elias: 'Elias Zimmermann', theo: 'Theo Huber' },
		people: [{ status: 'known', id: 'elias' }],
		proposals: [proposal],
		links: { ties, graph: { ...kin, people: PEOPLE, ...graph } }
	};
	return reviewOf(sorted, 'x');
}
const rowsIn = (review: Review, locale: 'de' | 'en' = 'de') =>
	previewOf(review, {
		...{ photos: 0, anchorId: null, referenced: [], subjectIds: [] },
		...{ allowed: () => true, locale, visibility: 'shared' }
	}).filter((row) => row.action !== 'moment');
function rowIn(review: Review, locale?: 'de' | 'en'): PreviewRow {
	const [row, ...more] = rowsIn(review, locale);
	expect(more).toEqual([]);
	if (!row) throw new Error('The preview has no row');
	return row;
}
const linesOf = (row: PreviewRow) =>
	row.fields.map(({ name, before, after, page, about }) => [name, before, after, page, about]);
const optionsOf = (row: PreviewRow, name: string) => {
	const edit = row.fields.find((field) => field.name === name)?.edit;
	return edit?.type === 'choice' ? edit.options?.map(({ value, label }) => [value, label]) : null;
};
const commandsOf = (review: Review) =>
	setItemsOf(review, rowsIn(review), {
		newId: () => 'c',
		issuedAt: 1,
		visibility: 'shared'
	}).map(({ command, expect }) => ({ type: command.type, payload: command.payload, expect }));

describe('a link on both pages', () => {
	const uncle = tie('l1', 'aunt_uncle');
	const godfather = said('link', 'godparent', { instead: 'aunt_uncle' });

	it('changes the uncle into the godfather, a line for each page', () => {
		const row = rowIn(reviewed(godfather, { ties: [uncle] }));
		expect(linesOf(row)).toEqual([
			['atPerson', 'Neffe', 'l1', 'elias', 'theo'],
			['atOther', 'Onkel', 'Pate', 'theo', 'elias']
		]);
		expect(optionsOf(row, 'atPerson')).toEqual([
			['l1', 'Patenkind'],
			[NEW_LINK, 'Neffe und Patenkind']
		]);
		expect(row).toMatchObject({ risk: 'changes', ticked: true, blockedBy: null });
		expect(row.effects).toEqual([{ type: 'bothPages' }]);
		const english = rowIn(reviewed(godfather, { ties: [uncle] }), 'en');
		expect(linesOf(english)[1]).toEqual(['atOther', 'Uncle', 'Godfather', 'theo', 'elias']);
	});

	it('sends the edit with everything the link says besides, or the addition beside it', () => {
		const noted = { ...uncle, description: 'Mamas Bruder', sinceDate: '2020-01-01' };
		const review = reviewed(godfather, { ties: [noted] });
		expect(commandsOf(review)).toEqual([
			{
				type: 'relationship.edit',
				payload: {
					...{ contactId: 'elias', relationshipId: 'l1', typeChoice: 'forward:godparent_godchild' },
					...{ description: 'Mamas Bruder', sinceDate: '2020-01-01', untilDate: null },
					...{ status: 'current', parentKind: null }
				},
				expect: linkValue(noted)
			}
		]);
		const beside = chosenAs(review, '0.atPerson', NEW_LINK);
		expect(linesOf(rowIn(beside))[1]?.slice(1, 3)).toEqual(['Onkel', 'Onkel und Pate']);
		expect(commandsOf(beside)).toMatchObject([
			{
				type: 'relationship.add',
				payload: { contactId: 'elias', targetId: 'theo', typeChoice: 'forward:godparent_godchild' },
				expect: null
			}
		]);
	});

	it('reads the link from whichever end the text tells it', () => {
		const mirrored = {
			...said('link', 'godchild'),
			person: godfather.other,
			other: godfather.person
		};
		const sorted = reviewed(said('link', 'godparent'), { ties: [uncle] }).sorted;
		const row = rowIn(
			reviewOf(
				{ ...sorted, proposals: [{ ...mirrored, person: { status: 'known', id: 'theo' } }] },
				'x'
			)
		);
		expect(linesOf(row)).toEqual([
			['atPerson', 'Onkel', 'l1', 'theo', 'elias'],
			['atOther', 'Neffe', 'Patenkind', 'elias', 'theo']
		]);
	});

	it('adds where nothing was, each role by its person’s gender', () => {
		const graph = {
			people: [person('elias', { gender: 'female' }), person('theo', { gender: null })]
		};
		const row = rowIn(reviewed(said('link', 'sibling'), { graph }));
		expect(linesOf(row)).toEqual([
			['atPerson', null, 'Geschwister', 'elias', 'theo'],
			['atOther', null, 'Schwester', 'theo', 'elias']
		]);
		expect(row).toMatchObject({ risk: 'adds', ticked: true });
	});

	it('a friendship is added beside the family without touching it', () => {
		const review = reviewed(said('link', 'friend'), { ties: [uncle] });
		expect(rowIn(review).fields[0]?.before).toBeNull();
		expect(commandsOf(review)).toMatchObject([{ type: 'relationship.add', expect: null }]);
	});

	it('is no row when the link is there or Stella works it out', () => {
		expect(rowsIn(reviewed(said('link', 'aunt_uncle'), { ties: [uncle] }))).toEqual([]);
		expect(rowsIn(reviewed(said('link', 'aunt_uncle'), { graph: NEPHEW }))).toEqual([]);
	});

	it('asks which of several links is meant and counts as an open question', () => {
		const review = reviewed(said('link', 'godparent'), { ties: [uncle, tie('l2', 'cousin')] });
		const row = rowIn(review);
		expect(row).toMatchObject({ blockedBy: 'choose' });
		expect(row.fields[0]?.after).toBe('');
		expect([openQuestionsOf([row]), countOf([row]), commandsOf(review)]).toEqual([1, 0, []]);
		const picked = chosenAs(review, '0.atPerson', 'l2');
		expect(rowIn(picked).blockedBy).toBeNull();
		expect(commandsOf(picked)).toMatchObject([{ payload: { relationshipId: 'l2' } }]);
	});

	it('makes a former link hold again, without the day it ended', () => {
		const ended = tie('l1', 'friend', { status: 'former', untilDate: '2020-01-01' });
		const review = reviewed(said('link', 'friend'), { ties: [ended] });
		expect(linesOf(rowIn(review))[0]).toEqual([
			...['atPerson', 'Freund (ehemalig)', 'Freund'],
			...['elias', 'theo']
		]);
		expect(commandsOf(review)).toMatchObject([
			{ type: 'relationship.edit', payload: { status: 'current', untilDate: null } }
		]);
	});

	it('is held with today’s words where a guard refuses, and free where the other choice is allowed', () => {
		const review = reviewed(said('link', 'child'), { ties: [tie('l1', 'parent')] });
		expect(rowIn(review)).toMatchObject({ blockedBy: null, refusal: null });
		const beside = chosenAs(review, '0.atPerson', NEW_LINK);
		expect(rowIn(beside)).toMatchObject({
			blockedBy: 'refused',
			refusal: createTranslator('de')('errors.relationship.contradiction')
		});
		expect(rowIn(beside, 'en').refusal).toBe(
			createTranslator('en')('errors.relationship.contradiction')
		);
		expect(commandsOf(beside)).toEqual([]);
	});

	it('warns on an unticked row of what contradicts the family, and takes the member’s tick', () => {
		const review = reviewed(said('link', 'cousin'), { graph: NEPHEW });
		const row = rowIn(review);
		expect(row).toMatchObject({ ticked: false, blockedBy: null });
		expect(row.effects).toEqual([
			{ type: 'bothPages' },
			{ type: 'worksOut', personId: 'theo', role: 'Neffe', via: ['Anna'], differs: true }
		]);
		expect(commandsOf(review)).toEqual([]);
		expect(commandsOf(toggled(review, '0'))).toMatchObject([{ type: 'relationship.add' }]);
		expect(rowIn(toggled(toggled(review, '0'), '0')).ticked).toBe(false);
		// A godfather may be an uncle as well.
		const god = rowIn(reviewed(said('link', 'godparent'), { graph: NEPHEW }));
		expect(god.ticked).toBe(true);
		expect(god.effects).toContainEqual(
			expect.objectContaining({ type: 'worksOut', differs: false })
		);
	});
});

describe('ending and removing a link', () => {
	const couple = tie('l1', 'partner', { sinceDate: '2020-05-01', description: 'Zürich' });

	it('ends the couple on both pages, with the day said or none', () => {
		const review = reviewed(said('linkEnd', null, { day: '2026-12-01' }), { ties: [couple] });
		const row = rowIn(review);
		expect(linesOf(row)).toEqual([
			['atPerson', 'Partner', 'Partner (ehemalig)', 'elias', 'theo'],
			['atOther', 'Partner', 'Partner (ehemalig)', 'theo', 'elias'],
			['ended', null, '2026-12-01', undefined, undefined]
		]);
		expect(row).toMatchObject({ action: 'relationship.end', risk: 'changes', ticked: true });
		const command = (more: Review) => commandsOf(more)[0]?.payload;
		expect(command(review)).toEqual({
			...{ contactId: 'elias', relationshipId: 'l1', typeChoice: null, description: 'Zürich' },
			...{ sinceDate: '2020-05-01', untilDate: '2026-12-01', status: 'former', parentKind: null }
		});
		expect(command(datedAs(review, '0', ''))).toMatchObject({ untilDate: null, status: 'former' });
	});

	it.each([
		['after today', '2026-12-24'],
		['before it began', '2020-04-30']
	])('holds a day %s', (_name, day) => {
		const review = reviewed(said('linkEnd', null, { day }), { ties: [couple] });
		expect(rowIn(review).blockedBy).toBe('checkDay');
		expect(commandsOf(review)).toEqual([]);
	});

	it('takes today and the first day', () => {
		for (const day of [TODAY, '2020-05-01'])
			expect(
				rowIn(reviewed(said('linkEnd', null, { day }), { ties: [couple] })).blockedBy
			).toBeNull();
	});

	it('removes only with the member’s own tick', () => {
		const review = reviewed(said('linkRemove', 'aunt_uncle'), { ties: [tie('l1', 'aunt_uncle')] });
		const row = rowIn(review);
		expect(linesOf(row).map((line) => line.slice(0, 3))).toEqual([
			['atPerson', 'Neffe', ''],
			['atOther', 'Onkel', '']
		]);
		expect(row).toMatchObject({ risk: 'removes', ticked: false, blockedBy: null });
		expect(commandsOf(review)).toEqual([]);
		expect(commandsOf(toggled(review, '0'))).toMatchObject([
			{ type: 'relationship.remove', payload: { contactId: 'elias', relationshipId: 'l1' } }
		]);
	});

	it('takes the wrong link off, unticked, where the right one stands beside it already', () => {
		const ties = [tie('l1', 'aunt_uncle'), tie('l2', 'godparent')];
		const review = reviewed(said('link', 'godparent', { instead: 'aunt_uncle' }), { ties });
		const row = rowIn(review);
		expect(row).toMatchObject({
			...{ action: 'relationship.remove', risk: 'removes', ticked: false, blockedBy: null }
		});
		expect(linesOf(row)[0]?.slice(0, 3)).toEqual(['atPerson', 'Neffe', '']);
		expect(commandsOf(review)).toEqual([]);
		expect(commandsOf(toggled(review, '0'))).toMatchObject([
			{ type: 'relationship.remove', payload: { relationshipId: 'l1' } }
		]);
	});

	it('asks which one to remove while the text names none of several', () => {
		const ties = [tie('l1', 'aunt_uncle'), tie('l2', 'friend')];
		const review = reviewed(said('linkRemove', null), { ties });
		const row = rowIn(review);
		expect(row.blockedBy).toBe('choose');
		expect(optionsOf(row, 'which')).toEqual([
			['l1', 'Neffe'],
			['l2', 'Freund']
		]);
		const picked = toggled(chosenAs(review, '0.which', 'l2'), '0');
		expect(commandsOf(picked)).toMatchObject([{ payload: { relationshipId: 'l2' } }]);
	});

	it.each(['linkEnd', 'linkRemove'] as const)(
		'%s: knows no such link, and never one Stella works out',
		(kind) => {
			const row = rowIn(reviewed(said(kind, 'aunt_uncle'), { graph: NEPHEW }));
			expect(row).toMatchObject({ blockedBy: 'noLink' });
			expect(row.fields.map(({ name }) => name)).toEqual(['with']);
			expect(row.effects).toMatchObject([{ type: 'worksOut', via: ['Anna'] }]);
		}
	);
});

describe('a couple one of whom has died', () => {
	const late = person('theo', { isDeceased: true, deathDate: '2021-03-03' });
	const graph = { people: [person('elias'), late] };
	const married = tie('l1', 'spouse');
	const pages = (review: Review, locale?: 'de' | 'en') =>
		linesOf(rowIn(review, locale))
			.slice(0, 2)
			.map(([, before, after]) => [before, after]);

	it('reads widowed on both pages, before and after a correction', () => {
		const review = reviewed(said('link', 'partner'), { ties: [married], graph });
		expect(pages(review)).toEqual([
			['Ehemann (verwitwet)', 'Partner (verwitwet)'],
			['Ehemann (verwitwet)', 'Partner (verwitwet)']
		]);
		expect(pages(review, 'en')[0]).toEqual(['Husband (widowed)', 'Partner (widowed)']);
		expect(commandsOf(review)).toMatchObject([{ payload: { status: 'current' } }]);
	});

	it('reads widowed when the late partner is only now added, but a friendship does not', () => {
		expect(pages(reviewed(said('link', 'spouse'), { graph }))).toEqual([
			[null, 'Ehemann (verwitwet)'],
			[null, 'Ehemann (verwitwet)']
		]);
		expect(pages(reviewed(said('link', 'friend'), { graph }))[0]).toEqual([null, 'Freund']);
	});

	it('is on record, also where the day of death was entered as its end', () => {
		const ended = (untilDate: string) => tie('l1', 'spouse', { status: 'former', untilDate });
		const again = (one: RecordedTie) =>
			rowsIn(reviewed(said('link', 'spouse'), { ties: [one], graph }));
		expect(again(married)).toEqual([]);
		expect(again(ended('2021-03-03'))).toEqual([]);
		// Divorced before the death: said again, it is a change.
		expect(again(ended('2019-01-01'))).toHaveLength(1);
	});

	it('reads former once they are said to have parted before, and stays widowed on the day of death', () => {
		const parted = (day: string | null) =>
			pages(reviewed(said('linkEnd', null, { day }), { ties: [married], graph }))[0];
		expect(parted('2019-01-01')).toEqual(['Ehemann (verwitwet)', 'Ehemann (ehemalig)']);
		expect(parted(null)).toEqual(['Ehemann (verwitwet)', 'Ehemann (ehemalig)']);
		expect(parted('2021-03-03')).toEqual(['Ehemann (verwitwet)', 'Ehemann (verwitwet)']);
	});
});

describe('someone the text did not mean, picked by search', () => {
	const open = (name: string) => ({ status: 'open' as const, said: name, candidateIds: [] });

	it.each([
		['the other end', { other: open('Zorb') }, [['Zorb', 'theo']]],
		[
			'both ends',
			{ person: open('Egon'), other: open('Zorb') },
			[
				['Zorb', 'theo'],
				['Egon', 'elias']
			]
		]
	] as const)('is weighed like one it did, as %s', (_name, over, picked) => {
		const pick = (review: Review) =>
			picked.reduce((now, [name, id]) => settledAs(now, name, id), review);
		const doubtful = rowIn(pick(reviewed(said('link', 'cousin', over), { graph: NEPHEW })));
		expect(doubtful).toMatchObject({ ticked: false, blockedBy: null });
		expect(doubtful.effects).toContainEqual({
			...{ type: 'worksOut', personId: 'theo', role: 'Neffe', via: ['Anna'], differs: true }
		});
		const taken = {
			people: [...PEOPLE, person('anna')],
			partnerEdges: [{ a: 'theo', b: 'anna' }]
		};
		const refused = pick(reviewed(said('link', 'partner', over), { graph: taken }));
		expect(rowIn(refused)).toMatchObject({
			blockedBy: 'refused',
			refusal: createTranslator('de')('errors.relationship.romanticTaken', {
				...{ name: 'Theo', partner: 'Anna' }
			})
		});
		expect(commandsOf(refused)).toEqual([]);
	});
});

describe('the words of time beside a link', () => {
	const since = (review: Review) =>
		rowIn(review).fields.flatMap(({ name, before, after }) =>
			name === 'since' ? [[before, after]] : []
		);

	it('keeps the day a couple, a friendship or work began, which can be taken out', () => {
		const review = reviewed(said('link', 'neighbour', { day: '2026-05-01' }));
		expect(since(review)).toEqual([[null, '2026-05-01']]);
		expect(commandsOf(review)).toMatchObject([{ payload: { sinceDate: '2026-05-01' } }]);
		const without = datedAs(review, '0', '');
		expect(since(without)).toEqual([[null, '']]);
		expect(commandsOf(without)).toMatchObject([{ payload: { sinceDate: null } }]);
	});

	it('shows the day it replaces, and leaves the one on record while none is said', () => {
		const ties = [tie('l1', 'partner', { sinceDate: '2020-01-01' })];
		const wed = reviewed(said('link', 'spouse', { day: '2026-05-01' }), { ties });
		expect(since(wed)).toEqual([['2020-01-01', '2026-05-01']]);
		expect(commandsOf(wed)).toMatchObject([{ payload: { sinceDate: '2026-05-01' } }]);
		const undated = reviewed(said('link', 'spouse'), { ties });
		expect(since(undated)).toEqual([]);
		expect(commandsOf(undated)).toMatchObject([{ payload: { sinceDate: '2020-01-01' } }]);
	});

	it('holds a day after today, and takes none for a family link', () => {
		const ahead = reviewed(said('link', 'friend', { day: '2026-12-24' }));
		expect(rowIn(ahead).blockedBy).toBe('checkDay');
		expect(commandsOf(ahead)).toEqual([]);
		expect(rowIn(reviewed(said('link', 'friend', { day: TODAY }))).blockedBy).toBeNull();
		const family = reviewed(said('link', 'sibling', { day: '2026-05-01' }));
		expect(since(family)).toEqual([]);
		expect(commandsOf(family)).toMatchObject([{ payload: { sinceDate: null } }]);
	});

	it('says which words are not kept', () => {
		const ties = [tie('l1', 'partner')];
		const row = rowIn(reviewed(said('linkEnd', null, { timeLost: 'im Mai' }), { ties }));
		expect(row.effects).toContainEqual({ type: 'timeLost', words: 'im Mai' });
		expect(rowIn(reviewed(said('linkEnd', null), { ties })).effects).toEqual([
			{ type: 'bothPages' }
		]);
	});
});

describe('the other end and what a save finds', () => {
	it('waits while the other person is open, and never links somebody to themselves', () => {
		const other = { status: 'open' as const, said: 'Theo', candidateIds: ['theo', 'elias'] };
		const review = reviewed(said('link', 'friend', { other }));
		const row = rowIn(review);
		expect(row.blockedBy).toBe('other');
		expect(row.fields.map(({ name }) => name)).toEqual(['with']);
		expect(openQuestionsOf([row])).toBe(1);
		expect(commandsOf(settledAs(review, 'Theo', 'theo'))).toMatchObject([
			{ payload: { contactId: 'elias', targetId: 'theo' } }
		]);
		const oneself = rowIn(settledAs(review, 'Theo', 'elias'));
		expect([oneself.blockedBy, oneself.fields[0]?.name]).toEqual(['other', 'with']);
	});

	it('shows the link as the save found it, unticked, or a further one once it is gone', () => {
		const uncle = tie('l1', 'aunt_uncle');
		const review = reviewed(said('link', 'godparent'), { ties: [uncle] });
		const found = (current: string | null) =>
			unwritten(review, { stale: [{ key: '0', current }], refused: null });
		const cousin = rowIn(found(linkValue(tie('x', 'cousin'))));
		expect(cousin).toMatchObject({ ticked: false, changed: true });
		expect(cousin.fields[0]?.before).toBe('Cousin');
		expect(rowIn(found(null)).fields[0]).toMatchObject({ before: null, after: 'Patenkind' });
	});

	it('keeps a new link found on record as a row that has nothing to add', () => {
		const review = reviewed(said('link', 'friend'));
		const current = linkValue(tie('x', 'friend'));
		const row = rowIn(unwritten(review, { stale: [{ key: '0', current }], refused: null }));
		expect(row).toMatchObject({ blockedBy: 'onRecord', changed: true });
	});
});
