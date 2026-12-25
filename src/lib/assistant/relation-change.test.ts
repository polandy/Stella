import { describe, expect, it } from 'bun:test';
import type { KinVariant } from '../kinship/kinship';
import type { LifeFacts } from '../relationships/widowed';
import { NO_ITEM } from './person-proposals';
import { countOf, openQuestionsOf, previewOf, setItemsOf, type PreviewRow } from './preview';
import type { LinkKind, Proposal, SortedOut } from './proposals';
import type { Relation } from './reading';
import { linkValue, NEW_LINK, RELATION_TYPES, type RecordedTie } from './relations';
import { pairKey, type WeighedPair } from './relation-change';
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
	pair?: Partial<WeighedPair>;
	variants?: Record<string, KinVariant>;
	lives?: Record<string, LifeFacts>;
}
function reviewed(
	proposal: Proposal,
	{ ties = [], pair = {}, variants = { elias: 'male', theo: 'male' }, lives = {} }: World = {}
): Review {
	const pairs = { [pairKey('elias', 'theo')]: { workedOut: null, refused: {}, ...pair } };
	const sorted: SortedOut = {
		...{ intent: 'change', notYet: [], unread: 0, context: {} },
		names: { elias: 'Elias Zimmermann', theo: 'Theo Huber' },
		people: [{ status: 'known', id: 'elias' }],
		proposals: [{ ...proposal, pairs }],
		links: { ties, variants, lives }
	};
	return reviewOf(sorted, 'x');
}
const rowsIn = (review: Review, locale: 'de' | 'en' = 'de') =>
	previewOf(review, {
		...{ photos: 0, anchorId: null, referenced: [], subjectIds: [] },
		...{ allowed: () => true, locale }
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
		const variants = { elias: 'female' as const };
		const row = rowIn(reviewed(said('link', 'sibling'), { variants }));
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
		const workedOut = { term: 'niece-nephew' as const, variant: 'male' as const, via: ['Anna'] };
		expect(rowsIn(reviewed(said('link', 'aunt_uncle'), { pair: { workedOut } }))).toEqual([]);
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
		const review = reviewed(said('link', 'godparent'), {
			...{ ties: [uncle], pair: { refused: { l1: 'Geht nicht.' } } }
		});
		expect(rowIn(review)).toMatchObject({ blockedBy: 'refused', refusal: 'Geht nicht.' });
		expect(commandsOf(review)).toEqual([]);
		expect(rowIn(chosenAs(review, '0.atPerson', NEW_LINK))).toMatchObject({
			...{ blockedBy: null, refusal: null }
		});
	});

	it('warns on an unticked row of what contradicts the family, and takes the member’s tick', () => {
		const workedOut = { term: 'niece-nephew' as const, variant: 'male' as const, via: ['Anna'] };
		const review = reviewed(said('link', 'cousin'), { pair: { workedOut } });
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
		const god = rowIn(reviewed(said('link', 'godparent'), { pair: { workedOut } }));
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
			const workedOut = { term: 'niece-nephew' as const, variant: 'male' as const, via: ['Anna'] };
			const row = rowIn(reviewed(said(kind, 'aunt_uncle'), { pair: { workedOut } }));
			expect(row).toMatchObject({ blockedBy: 'noLink' });
			expect(row.fields.map(({ name }) => name)).toEqual(['with']);
			expect(row.effects).toMatchObject([{ type: 'worksOut', via: ['Anna'] }]);
		}
	);
});

describe('a couple one of whom has died', () => {
	const lives = { theo: { isDeceased: true, deathDate: '2021-03-03' } };
	const married = tie('l1', 'spouse');
	const pages = (review: Review, locale?: 'de' | 'en') =>
		linesOf(rowIn(review, locale))
			.slice(0, 2)
			.map(([, before, after]) => [before, after]);

	it('reads widowed on both pages, before and after a correction', () => {
		const review = reviewed(said('link', 'partner'), { ties: [married], lives });
		expect(pages(review)).toEqual([
			['Ehemann (verwitwet)', 'Partner (verwitwet)'],
			['Ehemann (verwitwet)', 'Partner (verwitwet)']
		]);
		expect(pages(review, 'en')[0]).toEqual(['Husband (widowed)', 'Partner (widowed)']);
		expect(commandsOf(review)).toMatchObject([{ payload: { status: 'current' } }]);
	});

	it('reads widowed when the late partner is only now added, but a friendship does not', () => {
		expect(pages(reviewed(said('link', 'spouse'), { lives }))).toEqual([
			[null, 'Ehemann (verwitwet)'],
			[null, 'Ehemann (verwitwet)']
		]);
		expect(pages(reviewed(said('link', 'friend'), { lives }))[0]).toEqual([null, 'Freund']);
	});

	it('is on record, also where the day of death was entered as its end', () => {
		const ended = (untilDate: string) => tie('l1', 'spouse', { status: 'former', untilDate });
		const again = (one: RecordedTie) =>
			rowsIn(reviewed(said('link', 'spouse'), { ties: [one], lives }));
		expect(again(married)).toEqual([]);
		expect(again(ended('2021-03-03'))).toEqual([]);
		// Divorced before the death: said again, it is a change.
		expect(again(ended('2019-01-01'))).toHaveLength(1);
	});

	it('reads former once they are said to have parted before, and stays widowed on the day of death', () => {
		const parted = (day: string | null) =>
			pages(reviewed(said('linkEnd', null, { day }), { ties: [married], lives }))[0];
		expect(parted('2019-01-01')).toEqual(['Ehemann (verwitwet)', 'Ehemann (ehemalig)']);
		expect(parted(null)).toEqual(['Ehemann (verwitwet)', 'Ehemann (ehemalig)']);
		expect(parted('2021-03-03')).toEqual(['Ehemann (verwitwet)', 'Ehemann (verwitwet)']);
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
