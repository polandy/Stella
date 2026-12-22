import { describe, expect, it } from 'bun:test';
import type { Proposal, SortedOut } from './proposals';
import {
	allTicked,
	datedAs,
	edited,
	momentToggled,
	isStale,
	momentPeople,
	primaryOf,
	reviewOf,
	rowsOf,
	settledAs,
	withPhotos,
	spinOffsOf,
	toggled,
	withoutGiver,
	withReviewAnchor
} from './review';
import type { ComposerReading } from '../stream/composer-reading';

const proposal = (key: string, fields: Partial<Proposal>): Proposal => ({
	key,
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
	person: { status: 'known', id: 'anna' },
	...fields
});

const sorted = (over: Partial<SortedOut> = {}): SortedOut => ({
	intent: 'change',
	notYet: [],
	people: [{ status: 'known', id: 'anna' }],
	proposals: [
		proposal('0', {}),
		proposal('1', { kind: 'todo', text: 'Rezept schicken', day: '2026-12-04' })
	],
	unread: 0,
	names: { anna: 'Anna Muster' },
	context: {},
	...over
});

const text = 'Kaffee mit Anna, sie wünscht sich ein Fondue-Set';
const frame = (ids = ['c1', 'c2', 'c3']) => ({
	visibility: 'shared' as const,
	issuedAt: 1000,
	newId: () => ids.shift() ?? 'none'
});

describe('the rows', () => {
	it('starts with every row ticked, each savable once its person is known', () => {
		const rows = rowsOf(reviewOf(sorted(), text));
		expect(rows.map((r) => [r.key, r.ticked, r.savable])).toEqual([
			['0', true, true],
			['1', true, true]
		]);
	});

	it('cannot save a row whose person is still open, nor one whose text was emptied', () => {
		const review = edited(
			reviewOf(
				sorted({
					proposals: [
						proposal('0', { person: { status: 'open', said: 'Tom', candidateIds: [] } }),
						proposal('1', {})
					]
				}),
				text
			),
			'1',
			'   '
		);
		expect(rowsOf(review).map((r) => r.savable)).toEqual([false, false]);
	});

	it('settles an open name on every row that said it, whatever its case', () => {
		const open = (said: string) => ({
			status: 'open' as const,
			said,
			candidateIds: ['anna', 'anna-k']
		});
		const review = settledAs(
			reviewOf(
				sorted({
					people: [open('Anna')],
					proposals: [
						proposal('0', { person: open('Anna') }),
						proposal('1', { person: open('ANNA') })
					]
				}),
				text
			),
			'anna',
			'anna-k'
		);
		expect(rowsOf(review).map((r) => r.person)).toEqual([
			{ status: 'known', id: 'anna-k', candidateIds: ['anna', 'anna-k'] },
			{ status: 'known', id: 'anna-k', candidateIds: ['anna', 'anna-k'] }
		]);
	});

	it('unticks and ticks a row again, and ticks all at once', () => {
		const once = toggled(reviewOf(sorted(), text), '1');
		expect(rowsOf(once).map((r) => r.ticked)).toEqual([true, false]);
		expect(rowsOf(toggled(once, '1')).map((r) => r.ticked)).toEqual([true, true]);
		const none = toggled(toggled(reviewOf(sorted(), text), '0'), '1');
		expect(rowsOf(allTicked(none)).map((r) => r.ticked)).toEqual([true, true]);
	});

	it('shows an edited text in place of the model’s', () => {
		expect(rowsOf(edited(reviewOf(sorted(), text), '0', 'Raclette')).map((r) => r.text)).toEqual([
			'Raclette',
			'Rezept schicken'
		]);
	});

	it('keeps an edited title on one line, a line break becoming one space', () => {
		const pasted = edited(reviewOf(sorted(), text), '0', 'Raclette\r\n\nfür vier\n');
		expect(rowsOf(pasted)[0]?.text).toBe('Raclette für vier ');
	});
});

describe('the primary button', () => {
	it('takes all while every row is ticked and every person known', () => {
		expect(primaryOf(reviewOf(sorted(), text))).toEqual({ kind: 'takeAll' });
	});

	it('counts the moment and the ticked rows once one is unticked', () => {
		expect(primaryOf(toggled(reviewOf(sorted(), text), '0'))).toEqual({ kind: 'save', count: 2 });
	});

	it('counts only the rows it can save while a person is open', () => {
		const review = reviewOf(
			sorted({
				proposals: [
					proposal('0', { person: { status: 'open', said: 'Tom', candidateIds: [] } }),
					proposal('1', {}),
					proposal('2', {})
				]
			}),
			text
		);
		expect(primaryOf(review)).toEqual({ kind: 'save', count: 3 });
	});

	it('is a plain save of the moment when nothing was proposed', () => {
		expect(primaryOf(reviewOf(sorted({ proposals: [] }), text))).toEqual({
			kind: 'save',
			count: 1
		});
	});
});

describe('staleness', () => {
	it('is stale once the text changed, not for whitespace at its ends', () => {
		const review = reviewOf(sorted(), text);
		expect(isStale(review, `${text}  `)).toBe(false);
		expect(isStale(review, `${text}!`)).toBe(true);
		expect(isStale(review, '')).toBe(true);
	});
});

describe('the moment’s people', () => {
	const people = (...ids: string[]) =>
		sorted({ people: ids.map((id) => ({ status: 'known' as const, id })) });
	const everyone = () => true;

	it('goes to the first person when the text names nobody and has no anchor', () => {
		expect(
			momentPeople(reviewOf(people('anna', 'tom'), text), {
				anchorId: null,
				referenced: [],
				subjectIds: [],
				allowed: everyone
			})
		).toEqual({ anchorId: 'anna', subjectIds: ['tom'] });
	});

	it('leaves the moment with its first @ and adds the rest beside it', () => {
		expect(
			momentPeople(reviewOf(people('anna', 'tom', 'lea'), text), {
				anchorId: null,
				referenced: ['tom'],
				subjectIds: ['mia'],
				allowed: everyone
			})
		).toEqual({ anchorId: null, subjectIds: ['mia', 'anna', 'lea'] });
	});

	it('keeps the page’s anchor and never names it twice', () => {
		expect(
			momentPeople(reviewOf(people('anna', 'tom'), text), {
				anchorId: 'anna',
				referenced: [],
				subjectIds: [],
				allowed: everyone
			})
		).toEqual({ anchorId: 'anna', subjectIds: ['tom'] });
	});

	it('adds nobody the moment’s audience may not name, and nobody still open', () => {
		const review = reviewOf(
			sorted({
				people: [
					{ status: 'known', id: 'anna' },
					{ status: 'known', id: 'secret' },
					{ status: 'open', said: 'Tom', candidateIds: [] }
				]
			}),
			text
		);
		expect(
			momentPeople(review, {
				anchorId: null,
				referenced: ['lea'],
				subjectIds: [],
				allowed: (id) => id !== 'secret'
			})
		).toEqual({ anchorId: null, subjectIds: ['anna'] });
	});

	it('counts a settled name among the people', () => {
		const review = settledAs(
			reviewOf(sorted({ people: [{ status: 'open', said: 'Tom', candidateIds: [] }] }), text),
			'Tom',
			'tom-b'
		);
		expect(
			momentPeople(review, { anchorId: null, referenced: [], subjectIds: [], allowed: everyone })
		).toEqual({ anchorId: 'tom-b', subjectIds: [] });
	});
});

describe('a person fact on an open person', () => {
	const said = { status: 'open' as const, said: 'Lea', candidateIds: ['lea-a', 'lea-b', 'lea-c'] };
	const estimate = proposal('0', {
		kind: 'birthday',
		text: '',
		age: 5,
		birthYear: '2021',
		person: said
	});
	const fact = {
		...estimate,
		byCandidate: {
			'lea-a': null,
			'lea-b': { ...estimate, day: '2021-03-02', birthYear: null, previous: '2019-03-02' }
		}
	};
	const settledOnto = (id: string) =>
		settledAs(reviewOf(sorted({ people: [said], proposals: [fact] }), text), 'Lea', id);

	it('takes the settled candidate weighing, the date it replaces shown and filed', () => {
		const review = settledOnto('lea-b');
		expect(rowsOf(review).map((r) => [r.day, r.birthYear, r.previous, r.person])).toEqual([
			[
				'2021-03-02',
				null,
				'2019-03-02',
				{ status: 'known', id: 'lea-b', candidateIds: ['lea-a', 'lea-b', 'lea-c'] }
			]
		]);
		expect(spinOffsOf(review, frame())).toEqual([
			{
				type: 'date.add',
				id: 'c1',
				issuedAt: 1000,
				payload: expect.objectContaining({ contactId: 'lea-b', date: '2021-03-02' })
			}
		]);
	});

	it('drops the row for a candidate it tells nothing new, so Save files nothing', () => {
		const review = settledOnto('lea-a');
		expect(rowsOf(review)).toEqual([]);
		expect(spinOffsOf(review, frame())).toEqual([]);
		expect(primaryOf(review)).toEqual({ kind: 'save', count: 0 });
	});

	it('keeps the fact as said for someone who was not weighed', () => {
		expect(rowsOf(settledOnto('lea-c')).map((r) => [r.birthYear, r.previous])).toEqual([
			['2021', null]
		]);
	});
});

describe('the spin-offs', () => {
	it('makes a command of each ticked, savable row, each under a name of its own', () => {
		const review = edited(
			toggled(
				reviewOf(
					sorted({
						proposals: [
							proposal('0', {}),
							proposal('1', { kind: 'note', text: 'Zieht nach Bern' }),
							proposal('2', { person: { status: 'open', said: 'Tom', candidateIds: [] } }),
							proposal('3', { kind: 'todo', text: 'Rezept', day: '2026-12-04' })
						]
					}),
					text
				),
				'1'
			),
			'0',
			'  Raclette-Set '
		);
		expect(spinOffsOf(review, frame())).toEqual([
			{
				id: 'c1',
				issuedAt: 1000,
				type: 'gift.add',
				payload: {
					contactId: 'anna',
					state: 'idea',
					title: 'Raclette-Set',
					note: null,
					url: null,
					givenOn: null,
					occasion: null,
					when: null,
					visibility: 'shared',
					giver: null,
					coGivers: []
				}
			},
			{
				id: 'c2',
				issuedAt: 1000,
				type: 'todo.add',
				payload: { contactId: 'anna', title: 'Rezept', dueOn: '2026-12-04', visibility: 'shared' }
			}
		]);
	});

	const fromAlex = proposal('0', {
		given: true,
		day: '2026-12-20',
		giver: { status: 'open', said: 'Alex', candidateIds: ['alex-a', 'alex-b'] }
	});

	it('holds a gift back while its giver is open, out of the count and never filed', () => {
		const open = reviewOf(sorted({ proposals: [fromAlex, proposal('1', {})] }), text);
		expect(rowsOf(open).map((row) => [row.key, row.savable, row.giver])).toEqual([
			['0', false, fromAlex.giver],
			['1', true, null]
		]);
		// The moment and the other gift.
		expect(primaryOf(open)).toEqual({ kind: 'save', count: 2 });
		expect(spinOffsOf(open, frame()).map((c) => c.payload)).toEqual([
			expect.objectContaining({ state: 'idea' })
		]);
	});

	it('files the gift without a giver once the member says it is none of them', () => {
		const none = withoutGiver(reviewOf(sorted({ proposals: [fromAlex] }), text), 'ALEX');
		expect(rowsOf(none).map((row) => [row.savable, row.giver])).toEqual([[true, null]]);
		expect(primaryOf(none)).toEqual({ kind: 'takeAll' });
		expect(spinOffsOf(none, frame())[0]?.payload).toMatchObject({
			contactId: 'anna',
			state: 'given',
			giver: null
		});
	});

	it('keeps a person open whom the member only ruled out as a giver', () => {
		const alex = { status: 'open' as const, said: 'Alex', candidateIds: [] };
		const none = withoutGiver(
			reviewOf(sorted({ proposals: [proposal('0', { person: alex })] }), text),
			'Alex'
		);
		expect(rowsOf(none).map((row) => [row.savable, row.person])).toEqual([[false, alex]]);
	});

	it('names no giver when the member settles them as the one who gets the gift', () => {
		const same = settledAs(reviewOf(sorted({ proposals: [fromAlex] }), text), 'Alex', 'anna');
		expect(rowsOf(same).map((row) => [row.savable, row.giver])).toEqual([[true, null]]);
	});

	it('files a gift on the day the member picked, over any candidate’s own', () => {
		const said = { status: 'open' as const, said: 'Lea', candidateIds: ['lea-a', 'lea-b'] };
		const gift = proposal('0', { given: true, day: '2026-12-21', person: said });
		const weighed = {
			...gift,
			byCandidate: {
				'lea-a': { ...gift, day: '2027-01-08' },
				'lea-b': { ...gift, day: '2026-07-01' }
			}
		};
		const settled = settledAs(reviewOf(sorted({ proposals: [weighed] }), text), 'Lea', 'lea-b');
		expect(rowsOf(settled)[0]?.day).toBe('2026-07-01');
		const picked = datedAs(settled, '0', '2025-07-01');
		expect(rowsOf(picked)[0]?.day).toBe('2025-07-01');
		expect(spinOffsOf(picked, frame())[0]?.payload).toMatchObject({
			contactId: 'lea-b',
			state: 'given',
			givenOn: '2025-07-01'
		});
	});

	it('files a gift with the giver the member settled', () => {
		const open = reviewOf(sorted({ proposals: [fromAlex] }), text);
		const settled = settledAs(open, 'alex', 'alex-b');
		expect(rowsOf(settled)[0]?.giver).toMatchObject({ status: 'known', id: 'alex-b' });
		expect(spinOffsOf(settled, frame())[0]?.payload).toMatchObject({
			contactId: 'anna',
			state: 'given',
			giver: { contactId: 'alex-b' }
		});
	});

	it('files a row under the person it was settled as', () => {
		const review = settledAs(
			reviewOf(
				sorted({
					proposals: [proposal('0', { person: { status: 'open', said: 'Tom', candidateIds: [] } })]
				}),
				text
			),
			'tom',
			'tom-b'
		);
		expect(spinOffsOf(review, frame()).map((c) => c.payload)).toEqual([
			expect.objectContaining({ contactId: 'tom-b' })
		]);
	});

	it('is nothing when every row is unticked', () => {
		const none = toggled(toggled(reviewOf(sorted(), text), '0'), '1');
		expect(spinOffsOf(none, frame())).toEqual([]);
	});
});

describe('the reading with the proposals taken', () => {
	const reading = (blocked: ComposerReading['blocked']): ComposerReading => ({
		referenced: [],
		unclear: [],
		blocked,
		canSave: blocked === null,
		saveHint: blocked === 'noPerson' ? 'mentionSomeone' : null,
		unfitSubject: null
	});

	it('lets a moment that names nobody save once the proposals give it its person', () => {
		expect(withReviewAnchor(reading('noPerson'), 'anna')).toMatchObject({
			blocked: null,
			canSave: true,
			saveHint: null
		});
	});

	it('stays blocked without that person, and for any other reason', () => {
		expect(withReviewAnchor(reading('noPerson'), null)).toMatchObject({
			blocked: 'noPerson',
			canSave: false,
			saveHint: 'mentionSomeone'
		});
		expect(withReviewAnchor(reading('unclear'), 'anna')).toMatchObject({
			blocked: 'unclear',
			canSave: false
		});
	});
});

describe('the moment', () => {
	const birthday = proposal('0', { kind: 'birthday', text: '', day: '2021-10-17', age: 5 });
	const school = proposal('1', { kind: 'school', text: '1. Kindergartenjahr (2026/27)' });
	const factsOnly = () => reviewOf(sorted({ proposals: [birthday, school] }), text);

	it('starts ticked while anything but a person fact is proposed, or nothing at all', () => {
		expect(reviewOf(sorted(), text).momentTicked).toBe(true);
		expect(reviewOf(sorted({ proposals: [birthday, proposal('2', {})] }), text).momentTicked).toBe(
			true
		);
		expect(reviewOf(sorted({ proposals: [] }), text).momentTicked).toBe(true);
	});

	it('starts unticked when the text only states person facts', () => {
		expect(factsOnly().momentTicked).toBe(false);
	});

	it('saves only the ticked rows while unticked, and the moment once ticked again', () => {
		expect(primaryOf(factsOnly())).toEqual({ kind: 'save', count: 2 });
		expect(primaryOf(toggled(factsOnly(), '1'))).toEqual({ kind: 'save', count: 1 });
		expect(primaryOf(toggled(toggled(factsOnly(), '0'), '1'))).toEqual({ kind: 'save', count: 0 });
		expect(primaryOf(momentToggled(factsOnly()))).toEqual({ kind: 'takeAll' });
		expect(primaryOf(momentToggled(reviewOf(sorted(), text)))).toEqual({ kind: 'save', count: 2 });
	});

	it('keeps the moment while photos ride along, unticked or not', () => {
		expect(withPhotos(factsOnly(), 1).momentTicked).toBe(true);
		expect(withPhotos(factsOnly(), 0).momentTicked).toBe(false);
		expect(primaryOf(withPhotos(factsOnly(), 2))).toEqual({ kind: 'takeAll' });
	});

	it('ticks the moment with everything else on Take all', () => {
		expect(allTicked(factsOnly()).momentTicked).toBe(true);
	});

	it('files a birthday row without text, still each ticked fact once', () => {
		expect(rowsOf(factsOnly()).map((row) => row.savable)).toEqual([true, true]);
		const commands = spinOffsOf(factsOnly(), frame());
		expect(commands.map((command) => command.type)).toEqual(['date.add', 'field.add']);
	});
});

describe('changing a settled person', () => {
	const annas = { status: 'known' as const, id: 'anna', candidateIds: ['anna', 'annb'] };
	const changed = (over: Partial<Proposal>, id = 'annb') => {
		const review = reviewOf(sorted({ people: [annas], proposals: [proposal('0', over)] }), text);
		return settledAs(review, rowsOf(review)[0]!.personKey, id);
	};

	it('files on the one picked instead, keeping whom else it could be', () => {
		const [row] = rowsOf(changed({ person: annas }));
		expect(row?.person).toEqual({ status: 'known', id: 'annb', candidateIds: ['anna', 'annb'] });
		expect(
			momentPeople(changed({ person: annas }), {
				anchorId: null,
				referenced: [],
				subjectIds: [],
				allowed: () => true
			})
		).toEqual({ anchorId: 'annb', subjectIds: [] });
	});

	it('forgets what was written once the member picked', () => {
		const corrected = { ...annas, said: 'Ana Muster' };
		const review = reviewOf(sorted({ proposals: [proposal('0', { person: corrected })] }), text);
		const [row] = rowsOf(settledAs(review, rowsOf(review)[0]!.personKey, 'annb'));
		expect(row?.person).toEqual({ status: 'known', id: 'annb', candidateIds: ['anna', 'annb'] });
	});

	it('takes the new person’s weighing, and can be changed back', () => {
		const fact = proposal('0', { kind: 'school', text: '4. Klasse', person: annas });
		const weighed = {
			anna: { ...fact, previous: '3. Klasse' },
			annb: { ...fact, previous: '2. Klasse' }
		};
		const review = changed({ ...fact, previous: '3. Klasse', byCandidate: weighed });
		expect(rowsOf(review)[0]?.previous).toBe('2. Klasse');
		const back = settledAs(review, rowsOf(review)[0]!.personKey, 'anna');
		expect(rowsOf(back)[0]?.previous).toBe('3. Klasse');
	});

	it('drops the day of a to-do told by a birthday for someone not weighed', () => {
		const todo = proposal('0', { kind: 'todo', day: '2027-05-09', when: 'zum Geburtstag' });
		const said = { ...todo, person: { status: 'known' as const, id: 'anna', written: 'Anna' } };
		const review = settledAs(reviewOf(sorted({ proposals: [said] }), text), 'Anna', 'tom');
		expect(rowsOf(review)[0]).toMatchObject({ person: { id: 'tom' }, day: null });
	});

	it('drops the old value and the old birthday’s day for someone not weighed', () => {
		const review = changed(
			{
				kind: 'gift',
				given: true,
				when: 'zum Geburtstag',
				day: '2026-03-01',
				dated: { years: ['2025', '2026', '2027'], today: '2026-12-01' },
				previous: 'old',
				person: annas
			},
			'stranger'
		);
		expect(rowsOf(review)[0]).toMatchObject({ previous: null, day: '2026-12-01' });
	});

	it('changes a giver, and takes a wrong one off', () => {
		const giver = { status: 'known' as const, id: 'tom', said: 'Tmo Muster' };
		const review = reviewOf(sorted({ proposals: [proposal('0', { giver })] }), text);
		const { giverKey } = rowsOf(review)[0]!;
		expect(rowsOf(settledAs(review, giverKey!, 'max'))[0]?.giver).toEqual({
			status: 'known',
			id: 'max'
		});
		expect(rowsOf(withoutGiver(review, giverKey!))[0]?.giver).toBeNull();
	});
});

describe('rows that wrote different names', () => {
	const tied = {
		status: 'known' as const,
		id: 'noahneu',
		written: 'Noah',
		tied: true as const,
		candidateIds: ['noahalt', 'noahneu']
	};
	const plain = { status: 'known' as const, id: 'noahneu' };
	const nicknamed = { status: 'known' as const, id: 'noahneu', written: 'Nono' };

	it.each([
		['the shown name', plain],
		['a nickname', nicknamed]
	])('leaves the row that wrote %s alone when another name is changed', (_, other) => {
		const review = reviewOf(
			sorted({ proposals: [proposal('0', { person: tied }), proposal('1', { person: other })] }),
			text
		);
		const changed = settledAs(review, rowsOf(review)[0]!.personKey, 'noahalt');
		expect(rowsOf(changed).map((r) => (r.person.status === 'known' ? r.person.id : null))).toEqual([
			'noahalt',
			'noahneu'
		]);
	});
});

describe('a fact a guessed person already has', () => {
	const guesses = {
		'a corrected spelling': {
			status: 'known' as const,
			id: 'anna',
			said: 'Ana Muster',
			candidateIds: ['anna', 'annb']
		},
		'a tie-settled namesake': {
			status: 'known' as const,
			id: 'anna',
			written: 'Anna',
			tied: true as const,
			candidateIds: ['anna', 'annb']
		}
	};
	const fact = (person: Proposal['person']) => {
		const school = proposal('0', { kind: 'school', text: '4. Klasse', person });
		return { ...school, byCandidate: { anna: null, annb: { ...school, previous: '3. Klasse' } } };
	};

	it.each(Object.entries(guesses))(
		'keeps the row of %s, unsavable, so another may be picked',
		(_, person) => {
			const review = reviewOf(sorted({ proposals: [fact(person)] }), text);
			expect(rowsOf(review).map((r) => [r.nothingNew, r.savable])).toEqual([[true, false]]);
			const changed = settledAs(review, rowsOf(review)[0]!.personKey, 'annb');
			expect(rowsOf(changed).map((r) => [r.nothingNew, r.savable, r.previous])).toEqual([
				[false, true, '3. Klasse']
			]);
			const back = settledAs(changed, rowsOf(review)[0]!.personKey, 'anna');
			expect(rowsOf(back).map((r) => r.nothingNew)).toEqual([true]);
		}
	);

	it('keeps the moment ticked and Take all, as such a row files nothing', () => {
		const review = reviewOf(sorted({ proposals: [fact(guesses['a corrected spelling'])] }), text);
		expect(review.momentTicked).toBe(true);
		expect(primaryOf(review)).toEqual({ kind: 'save', count: 1 });
		const beside = reviewOf(
			sorted({ proposals: [fact(guesses['a corrected spelling']), proposal('1', {})] }),
			text
		);
		expect(primaryOf(beside)).toEqual({ kind: 'takeAll' });
	});
});
