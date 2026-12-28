import { describe, expect, it } from 'bun:test';
import type { Proposal, SortedOut } from './proposals';
import { contactRemovalOf, contactValueOf } from './contact-values';
import { NOBODY, type RecordedPerson } from './person-facts';
import type { RecordEntry } from './records';
import {
	addedInstead,
	chosenAs,
	commandsOf,
	datedAs,
	edited,
	fieldKey,
	fieldRestored,
	isStale,
	occasionAs,
	momentPeople,
	newPeopleOf,
	notYetShown,
	reviewOf,
	rowsOf,
	settledAs,
	suggestionCount,
	toggled,
	unwritten,
	withoutGiver,
	withReviewAnchor
} from './review';
import { previewOf, rowsSent, setItemsOf } from './preview';
import type { ComposerReading } from '../stream/composer-reading';
import { newPersonId } from './people';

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

const spinOffsOf = (...args: Parameters<typeof commandsOf>) =>
	commandsOf(...args).map((one) => one.command);

const at = {
	anchorId: null,
	referenced: [],
	subjectIds: [],
	allowed: () => true
};
const settledChange = {
	other: null,
	relation: null,
	text: '',
	when: null,
	day: null,
	month: null,
	occasion: null,
	age: null,
	said: ''
};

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

	it('unticks and ticks a row again', () => {
		const once = toggled(reviewOf(sorted(), text), '1');
		expect(rowsOf(once).map((r) => r.ticked)).toEqual([true, false]);
		expect(rowsOf(toggled(once, '1')).map((r) => r.ticked)).toEqual([true, true]);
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
				type: 'contact.setBirthday',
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
	});

	it('keeps the fact as said for someone who was not weighed', () => {
		expect(rowsOf(settledOnto('lea-c')).map((r) => [r.birthYear, r.previous])).toEqual([
			['2021', null]
		]);
	});
});

describe('the commands of the ticked rows', () => {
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
		expect(spinOffsOf(open, frame()).map((c) => c.payload)).toEqual([
			expect.objectContaining({ state: 'idea' })
		]);
	});

	it('files the gift without a giver once the member says it is none of them', () => {
		const none = withoutGiver(reviewOf(sorted({ proposals: [fromAlex] }), text), 'ALEX');
		expect(rowsOf(none).map((row) => [row.savable, row.giver])).toEqual([[true, null]]);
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

	it('files a given gift with the occasion the member chose, none included', () => {
		const gift = proposal('0', { given: true, day: '2026-12-24', occasion: 'christmas' });
		const review = reviewOf(sorted({ proposals: [gift] }), text);
		const filed = (occasion: 'birthday' | null) =>
			spinOffsOf(occasionAs(review, '0', occasion), frame())[0]?.payload;
		expect(filed('birthday')).toMatchObject({ occasion: 'birthday' });
		expect(filed(null)).toMatchObject({ occasion: null });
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
		saveHint: null,
		asksAbout: blocked === 'noPerson',
		unfitSubject: null
	});

	it('lets a moment that names nobody save once the proposals give it its person', () => {
		expect(withReviewAnchor(reading('noPerson'), true)).toMatchObject({
			blocked: null,
			canSave: true,
			asksAbout: false
		});
	});

	it('stays blocked without that person, and for any other reason', () => {
		expect(withReviewAnchor(reading('noPerson'), false)).toMatchObject({
			blocked: 'noPerson',
			canSave: false,
			asksAbout: true
		});
		expect(withReviewAnchor(reading('unclear'), true)).toMatchObject({
			blocked: 'unclear',
			canSave: false
		});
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
});

describe('an editor left with Escape', () => {
	const said = { status: 'open' as const, said: 'Lea', candidateIds: ['lea-a', 'lea-b'] };
	const gift = proposal('0', { given: true, day: '2026-12-21', person: said });
	const weighed = {
		...gift,
		byCandidate: {
			'lea-a': { ...gift, day: '2027-01-08' },
			'lea-b': { ...gift, day: '2026-07-01' }
		}
	};
	const opened = settledAs(reviewOf(sorted({ proposals: [weighed] }), text), 'Lea', 'lea-a');

	it('leaves no day behind, so a person picked afterwards brings their own', () => {
		const closed = fieldRestored(datedAs(opened, '0', '2027-01-08'), opened, '0', 'days');
		expect(closed).toEqual(opened);
		expect(rowsOf(settledAs(closed, 'Lea', 'lea-b'))[0]?.day).toBe('2026-07-01');
	});

	it('puts back what the member had written before, and keeps what else changed', () => {
		const written = edited(opened, '0', 'Schal');
		const closed = fieldRestored(toggled(edited(written, '0', 'Rot'), '0'), written, '0', 'edits');
		expect(closed.edits).toEqual({ '0': 'Schal' });
		expect(closed.unticked).toEqual(['0']);
	});
});

describe('a save that wrote nothing', () => {
	const review = reviewOf(sorted(), text);
	const stale = unwritten(review, { stale: [{ key: '1', current: 'Rezept' }], refused: null });

	it('unticks a row found changed and keeps the others', () => {
		expect(rowsOf(stale).map((row) => [row.key, row.ticked])).toEqual([
			['0', true],
			['1', false]
		]);
		expect(stale.current).toEqual({ '1': 'Rezept' });
		expect(commandsOf(stale, frame()).map((one) => one.key)).toEqual(['0']);
	});

	it('keeps a row unticked that is found changed twice', () => {
		const again = unwritten(stale, { stale: [{ key: '1', current: null }], refused: null });
		expect(again.unticked).toEqual(['1']);
		expect(again.current).toEqual({ '1': null });
	});

	it('gives a refused row its reason and leaves it ticked, until the next answer', () => {
		const refused = unwritten(review, { stale: [], refused: { key: '0', reason: 'Too long' } });
		expect(refused.refused).toEqual({ '0': 'Too long' });
		expect(rowsOf(refused).every((row) => row.ticked)).toBe(true);
		expect(unwritten(refused, { stale: [], refused: null }).refused).toEqual({});
	});

	it('forgets what was found on record once another person is picked', () => {
		expect(settledAs(stale, 'anna', 'tom').current).toEqual({});
	});
});

describe('a change to the person', () => {
	const NEW = '044 555 12 34';
	const rename = proposal('0', { kind: 'name', text: 'Meier', said: 'Anna heisst jetzt Meier' });
	const number = proposal('1', {
		...{ kind: 'contact', text: NEW, said: NEW },
		contact: contactValueOf(NEW, NEW)!
	});
	const removal = proposal('2', {
		...{ kind: 'contactRemove', text: 'die Nummer', said: '' },
		removal: contactRemovalOf('die Nummer', '')
	});
	const died = proposal('3', {
		...{ kind: 'death', text: '', day: '2026-12-18' },
		dated: { years: [], today: '2026-12-23' }
	});
	const anna: RecordedPerson = {
		...NOBODY,
		...{ displayName: 'Anna Muster', firstName: 'Anna', lastName: 'Muster' },
		fields: [{ id: 'p', kind: 'phone', label: null, value: '044 555 77 00' }]
	};
	const told = (
		proposals: Proposal[],
		records: Record<string, RecordedPerson> = { anna, ben: NOBODY }
	) => reviewOf(sorted({ proposals, records }), text);
	const changesIn = (review: ReturnType<typeof told>) =>
		rowsOf(review).map((row) => [row.key, row.ticked, row.savable, row.change?.expect]);

	it('is compared with the record, a removing row never ticked by itself', () => {
		const review = told([rename, number, removal, died]);
		expect(changesIn(review)).toEqual([
			['0', true, true, 'Muster\n'],
			['1', true, true, '044 555 77 00'],
			['2', false, true, '044 555 77 00'],
			['3', true, true, null]
		]);
		const types = (one: typeof review) => spinOffsOf(one, frame()).map(({ type }) => type);
		expect(types(review)).toEqual(['contact.editName', 'field.edit', 'contact.setDeath']);
		const picked = toggled(toggled(review, '2'), '0');
		expect(types(picked)).toEqual(['field.edit', 'field.remove', 'contact.setDeath']);
		expect(types(toggled(toggled(picked, '2'), '0'))).toEqual(types(review));
	});

	it('names the person and the frame in its command', () => {
		expect(spinOffsOf(told([died]), frame())).toEqual([
			{
				...{ id: 'c1', issuedAt: 1000, type: 'contact.setDeath' },
				payload: { contactId: 'anna', deceased: true, day: '2026-12-18' }
			}
		]);
	});

	it('is no row when it says nothing new, unless the person was a guess or the member made it so', () => {
		const same = { ...rename, text: 'Muster' };
		expect(rowsOf(told([same]))).toEqual([]);
		const guessed = {
			...same,
			person: { status: 'known' as const, id: 'anna', said: 'Ana' }
		};
		expect(rowsOf(told([guessed]))).toMatchObject([{ nothingNew: true, savable: false }]);
		const typed = edited(told([number]), fieldKey('1', 'phone'), '044 555 77 00');
		expect(rowsOf(typed)).toMatchObject([{ nothingNew: true, savable: false }]);
		expect(rowsOf(told([removal], { anna: { ...anna, fields: [] } }))).toEqual([]);
	});

	it('is worked out again for another person, and keeps what the member typed and chose', () => {
		const open = { status: 'open' as const, said: 'Tom', candidateIds: ['anna', 'ben'] };
		const waiting = told([{ ...number, person: open }]);
		expect(rowsOf(waiting)).toMatchObject([{ savable: false, change: { expect: null } }]);
		const typed = edited(settledAs(waiting, 'Tom', 'ben'), fieldKey('1', 'phone'), '1');
		expect(rowsOf(typed)[0]?.change?.command).toMatchObject({
			type: 'field.add',
			payload: { contactId: 'ben', value: '1' }
		});
		expect(rowsOf(settledAs(waiting, 'Tom', 'anna'))[0]?.change?.command?.type).toBe('field.edit');
		const asMail = chosenAs(typed, fieldKey('1', 'contactKind'), 'email');
		expect(rowsOf(asMail)[0]?.change?.action).toBe('email.set');
	});

	it('takes its day from the member, none included', () => {
		const day = (picked: string) => rowsOf(datedAs(told([died]), '3', picked))[0]?.change?.command;
		expect(day('2026-12-17')).toMatchObject({ payload: { day: '2026-12-17' } });
		expect(day('')).toMatchObject({ payload: { day: null } });
	});

	it('shows what a save found, whichever change it was, and is unticked', () => {
		const review = toggled(told([rename, number, removal, died]), '2');
		const stale = (key: string, current: string | null) =>
			rowsOf(unwritten(review, { stale: [{ key, current }], refused: null })).find(
				(row) => row.key === key
			);
		expect(stale('0', 'Keller\nHuber')).toMatchObject({
			ticked: false,
			change: {
				fields: [
					{ name: 'lastName', before: 'Keller' },
					{ name: 'formerName', before: 'Huber', after: 'Keller' }
				]
			}
		});
		expect(stale('1', '1')).toMatchObject({ ticked: false, change: { expect: '1' } });
		expect(stale('1', null)).toMatchObject({ change: { command: { type: 'field.add' } } });
		expect(stale('2', '1')).toMatchObject({ ticked: false, change: { expect: '1' } });
		expect(stale('2', null)).toMatchObject({ savable: false, change: { blocked: 'gone' } });
		expect(stale('3', '2026-12-17')).toMatchObject({ change: { expect: '2026-12-17' } });
		expect(stale('3', 'deceased')).toMatchObject({ change: { expect: 'deceased' } });
		expect(stale('3', '2026-12-18')).toMatchObject({ change: { blocked: 'onRecord' } });
	});

	it('adds another value beside one a save found, whose field nobody can name', () => {
		const found = unwritten(told([number], { anna: NOBODY }), {
			stale: [{ key: '1', current: NEW }],
			refused: null
		});
		expect(rowsOf(found)).toMatchObject([{ nothingNew: true, savable: false }]);
		const typed = edited(found, fieldKey('1', 'phone'), '044 555 77 00');
		expect(rowsOf(typed)[0]?.change).toMatchObject({
			expect: null,
			command: { type: 'field.add', payload: { contactId: 'anna', value: '044 555 77 00' } }
		});
	});

	it('shows a value added meanwhile, a job and a shared home as a save found them', () => {
		const job = proposal('4', {
			kind: 'contact',
			text: 'Koch',
			contact: contactValueOf('Koch', '')!
		});
		const place = 'Rosenstrasse 4';
		const address = proposal('5', {
			...{ kind: 'contact', text: place },
			contact: contactValueOf(place, '')!
		});
		const homes = [{ id: 'h', label: null, value: 'Seeweg 9', livesWith: ['Mia'] }];
		const review = told([number, job, address], { anna: { ...NOBODY, homes } });
		const stale = [
			{ key: '1', current: NEW },
			{ key: '4', current: 'Kellner' },
			{ key: '5', current: 'Bergweg 1' }
		];
		expect(
			rowsOf(unwritten(review, { stale, refused: null })).map(({ change }) => [
				change?.blocked,
				change?.expect
			])
		).toEqual([
			['onRecord', NEW],
			[null, 'Kellner'],
			[null, 'Bergweg 1']
		]);
	});
});

describe('a new person', () => {
	const yara = { status: 'open' as const, said: 'Yara Stein', candidateIds: [] };
	const id = newPersonId('Yara Stein');
	const two = (over: Partial<SortedOut> = {}) =>
		sorted({
			people: [yara],
			proposals: [
				proposal('0', { person: yara, text: 'Stirnlampe' }),
				proposal('1', { person: yara, kind: 'todo', text: 'Karte' })
			],
			...over
		});
	const sent = (review: ReturnType<typeof reviewOf>) =>
		commandsOf(review, frame(['c1', 'c2', 'c3', 'c4']));

	it('is one row for two changes, added first and named by both as new:<key>', () => {
		const review = reviewOf(two(), text);
		expect(newPeopleOf(review).map((one) => [one.key, one.firstName, one.lastName])).toEqual([
			[id, 'Yara', 'Stein']
		]);
		expect(sent(review)).toEqual([
			{
				key: id,
				as: id,
				command: {
					id: 'c1',
					issuedAt: 1000,
					type: 'contact.add',
					payload: {
						firstName: 'Yara',
						lastName: 'Stein',
						nickname: null,
						description: null,
						howWeMet: null,
						metPlace: null,
						birthDate: null,
						birthYearEstimate: null,
						gender: null,
						visibility: 'shared',
						isSelf: false
					}
				}
			},
			expect.objectContaining({ key: '0' }),
			expect.objectContaining({ key: '1' })
		]);
		expect(sent(review)[1]?.command.payload).toMatchObject({ contactId: id });
	});

	it('takes the composer’s visibility', () => {
		const [added] = commandsOf(reviewOf(two(), text), { ...frame(), visibility: 'private' });
		expect(added?.command.payload).toMatchObject({ visibility: 'private' });
	});

	it('left out, blocks its other rows and nothing is sent', () => {
		const review = toggled(reviewOf(two(), text), id);
		expect(rowsOf(review).map((row) => [row.lacksNew, row.savable])).toEqual([
			[true, false],
			[true, false]
		]);
		expect(sent(review)).toEqual([]);
	});

	it('takes the names the member types, and cannot be added without a last name', () => {
		const typed = edited(reviewOf(two(), text), fieldKey(id, 'lastName'), 'Kohl');
		expect(sent(typed)[0]?.command.payload).toMatchObject({ lastName: 'Kohl' });
		const emptied = edited(typed, fieldKey(id, 'lastName'), '  ');
		expect(newPeopleOf(emptied)[0]?.savable).toBe(false);
		expect(sent(emptied)).toEqual([]);
	});

	it('is proposed for a person only said to be new, and not for one of a change not made here', () => {
		const onlyAdded = (action: 'person.add' | 'gift.received') =>
			reviewOf(
				two({
					proposals: [],
					notYet: [{ ...settledChange, action, person: yara }]
				}),
				text
			);
		expect(newPeopleOf(onlyAdded('person.add')).map((one) => one.key)).toEqual([id]);
		expect(newPeopleOf(onlyAdded('gift.received'))).toEqual([]);
		expect(momentPeople(onlyAdded('gift.received'), at).anchorId).toBeNull();
	});

	it('asks in a row of its own for a first name only said to be new', () => {
		const first = { status: 'open' as const, said: 'Yara', candidateIds: [] };
		const review = reviewOf(
			two({
				proposals: [],
				notYet: [{ ...settledChange, action: 'person.add', person: first }]
			}),
			text
		);
		expect(newPeopleOf(review).map((one) => [one.choice.status, one.savable])).toEqual([
			['open', false]
		]);
		expect(sent(review)).toEqual([]);
	});

	it('is what a first name becomes once the member says so', () => {
		const first = { status: 'open' as const, said: 'Yara', candidateIds: [] };
		const review = reviewOf(two({ proposals: [proposal('0', { person: first })] }), text);
		expect(newPeopleOf(review)).toEqual([]);
		const picked = settledAs(review, 'Yara', newPersonId('Yara'));
		expect(newPeopleOf(picked).map((one) => [one.firstName, one.lastName, one.savable])).toEqual([
			['Yara', '', false]
		]);
		expect(rowsOf(picked)[0]?.lacksNew).toBe(true);
	});

	it('has no line of its own among what is not possible yet', () => {
		const review = reviewOf(
			two({
				notYet: [
					{ action: 'person.add', person: yara, other: null },
					{ action: 'gift.received', person: { status: 'known', id: 'anna' }, other: null }
				] as SortedOut['notYet']
			}),
			text
		);
		expect(notYetShown(review).map((line) => line.action)).toEqual(['gift.received']);
	});

	it('counts among the suggestions beside the changes', () => {
		expect(suggestionCount(reviewOf(two(), text))).toBe(3);
		expect(suggestionCount(reviewOf(two({ proposals: [] }), text))).toBe(0);
	});

	it('gives way to the person picked instead', () => {
		const picked = settledAs(reviewOf(two(), text), 'Yara Stein', 'anna');
		expect(newPeopleOf(picked)).toEqual([]);
		expect(rowsOf(picked).map((row) => row.savable)).toEqual([true, true]);
	});

	it('is named as the other end of a link and as a giver', () => {
		const review = reviewOf(
			two({
				proposals: [
					proposal('0', { kind: 'link', other: yara, relation: 'sibling' }),
					proposal('1', { given: true, day: '2026-12-04', giver: yara })
				]
			}),
			text
		);
		expect(newPeopleOf(review).map((one) => one.key)).toEqual([id]);
		expect(rowsOf(toggled(review, id)).map((row) => row.lacksNew)).toEqual([true, true]);
	});

	it('is the moment’s person, unless left out', () => {
		const review = reviewOf(two(), text);
		const hidden = { ...at, allowed: () => false };
		expect(momentPeople(review, hidden).anchorId).toBe(id);
		expect(momentPeople(toggled(review, id), at).anchorId).toBeNull();
	});

	it('becomes the question who is meant once somebody of that name was added', () => {
		const stale = unwritten(reviewOf(two(), text), {
			stale: [{ key: id, current: 'other-yara' }],
			refused: null
		});
		expect(rowsOf(stale)[0]?.person).toEqual({
			status: 'open',
			said: 'Yara Stein',
			candidateIds: ['other-yara']
		});
		expect(newPeopleOf(stale)[0]?.choice.status).toBe('open');
		expect(sent(stale)).toEqual([]);
		const insisted = settledAs(stale, 'Yara Stein', id);
		expect(newPeopleOf(insisted)[0]?.ticked).toBe(true);
		expect(insisted.current[id]).toBe('other-yara');
		expect(sent(insisted)[0]?.command.type).toBe('contact.add');
		const gone = unwritten(insisted, { stale: [{ key: id, current: null }], refused: null });
		expect(newPeopleOf(gone)[0]?.choice).toEqual({ status: 'known', id });
	});
});

describe('a change to a record', () => {
	const idea = (id: string, title: string, over: Partial<RecordEntry> = {}): RecordEntry => ({
		id,
		kind: 'gift',
		title,
		stage: 'open',
		notedOn: '2026-10-03',
		doneOn: null,
		mine: true,
		author: null,
		also: null,
		...over
	});
	const recordsSorted = (rows: Proposal[]) =>
		sorted({
			proposals: rows,
			people: [{ status: 'known', id: 'anna' }]
		});
	const bought = (found: RecordEntry[]) =>
		proposal('0', { kind: 'giftBought', text: 'Teleskop', found: { anna: found } });
	const removal = (found: RecordEntry[], over: Partial<Proposal> = {}) =>
		proposal('1', { kind: 'giftRemove', text: 'Teleskop', found: { anna: found }, ...over });

	it('is a row ticked by itself for a record found, a removing one never', () => {
		const review = reviewOf(
			recordsSorted([bought([idea('g1', 'Teleskop')]), removal([idea('g2', 'Teleskop')])]),
			text
		);
		expect(rowsOf(review).map((r) => [r.key, r.ticked, r.savable])).toEqual([
			['0', true, true],
			['1', false, true]
		]);
		expect(commandsOf(review, frame()).map(({ key }) => key)).toEqual(['0']);
		const picked = toggled(review, '1');
		expect(commandsOf(picked, frame()).map(({ command }) => command.type)).toEqual([
			'gift.markBought',
			'gift.remove'
		]);
	});

	it('cannot be saved with no record, or one of somebody else', () => {
		const review = reviewOf(
			recordsSorted([
				bought([]),
				proposal('1', {
					kind: 'noteRemove',
					text: 'Lakritze',
					found: {
						anna: [idea('n1', 'Mag Lakritze', { kind: 'note', mine: false, author: 'Ben' })]
					}
				})
			]),
			text
		);
		expect(rowsOf(review).map((r) => [r.change?.blocked, r.savable])).toEqual([
			['noRecord', false],
			['notMine', false]
		]);
		expect(commandsOf(toggled(review, '1'), frame())).toEqual([]);
	});

	it('asks which of several, and sends the one picked', () => {
		const two = [idea('g1', 'Teleskop'), idea('g2', 'Teleskop gross')];
		const review = reviewOf(recordsSorted([removal(two)]), text);
		expect(rowsOf(review)[0]).toMatchObject({ savable: false, change: { blocked: 'choose' } });
		const picked = chosenAs(review, fieldKey('1', 'record'), 'g2');
		expect(commandsOf(toggled(picked, '1'), frame()).map(({ command }) => command.payload)).toEqual(
			[{ contactId: 'anna', giftId: 'g2' }]
		);
	});

	it('files the place and the value typed on a gift bought', () => {
		let review = reviewOf(recordsSorted([bought([idea('g1', 'Teleskop')])]), text);
		review = edited(review, fieldKey('0', 'place'), 'Box 3');
		review = edited(review, fieldKey('0', 'value'), '120');
		expect(commandsOf(review, frame())[0]?.command).toMatchObject({
			type: 'gift.markBought',
			payload: { giftId: 'g1', storedAt: 'Box 3', value: 120 }
		});
	});

	it('takes another person’s records once another is picked', () => {
		const review = reviewOf(
			recordsSorted([
				{
					...bought([idea('g1', 'Teleskop')]),
					found: { anna: [idea('g1', 'Teleskop')], ben: [] }
				}
			]),
			text
		);
		expect(rowsOf(settledAs(review, 'anna', 'ben'))[0]?.change?.blocked).toBe('noRecord');
	});

	it('adds the gift idea or the to-do instead of the change that found nothing', () => {
		const review = reviewOf(
			recordsSorted([
				bought([]),
				proposal('1', { kind: 'todoDone', text: 'Rezept senden', found: { anna: [] } })
			]),
			text
		);
		const instead = addedInstead(addedInstead(review, '0'), '1');
		expect(rowsOf(instead).map((r) => [r.kind, r.text, r.given, r.savable])).toEqual([
			['gift', 'Teleskop', false, true],
			['todo', 'Rezept senden', false, true]
		]);
		expect(commandsOf(instead, frame()).map(({ command }) => command.type)).toEqual([
			'gift.add',
			'todo.add'
		]);
	});

	it('files an idea with the giver instead of setting who gives a gift not found', () => {
		const review = reviewOf(
			recordsSorted([
				proposal('0', {
					kind: 'giftAssign',
					text: 'Teleskop',
					giver: { status: 'known', id: 'ben' },
					found: { anna: [] }
				})
			]),
			text
		);
		expect(commandsOf(addedInstead(review, '0'), frame()).map(({ command }) => command)).toEqual([
			expect.objectContaining({
				type: 'gift.add',
				payload: expect.objectContaining({ title: 'Teleskop', giver: { contactId: 'ben' } })
			})
		]);
	});

	it('marks the one idea given, instead of adding a gift, and adds one where none fits', () => {
		const given = proposal('0', {
			kind: 'gift',
			text: 'Teleskop',
			given: true,
			day: '2026-12-24',
			found: { anna: [idea('g1', 'Teleskop')], ben: [] }
		});
		const review = reviewOf(recordsSorted([given]), text);
		expect(rowsOf(review)[0]).toMatchObject({ kind: 'giftGiven', ticked: true, savable: true });
		expect(commandsOf(review, frame())[0]?.command).toMatchObject({
			type: 'gift.markGiven',
			payload: { giftId: 'g1', givenOn: '2026-12-24' }
		});
		const elsewhere = settledAs(review, 'anna', 'ben');
		expect(commandsOf(elsewhere, frame())[0]?.command.type).toBe('gift.add');
	});

	it('files a gift given by a named giver as a gift, so the giver is not lost', () => {
		const given = proposal('0', {
			kind: 'gift',
			text: 'Teleskop',
			given: true,
			day: '2026-12-24',
			giver: { status: 'known', id: 'clara' },
			found: { anna: [idea('g1', 'Teleskop')] }
		});
		const review = reviewOf(recordsSorted([given]), text);
		expect(rowsOf(review)[0]?.kind).toBe('gift');
		expect(commandsOf(review, frame())[0]?.command).toMatchObject({
			type: 'gift.add',
			payload: { giver: { contactId: 'clara' } }
		});
	});

	it('adds a gift given beside two ideas of that title, never choosing for the member', () => {
		const given = proposal('0', {
			kind: 'gift',
			text: 'Teleskop',
			given: true,
			day: '2026-12-24',
			found: { anna: [idea('g1', 'Teleskop'), idea('g2', 'Teleskop gross')] }
		});
		expect(commandsOf(reviewOf(recordsSorted([given]), text), frame())[0]?.command.type).toBe(
			'gift.add'
		);
	});

	it('shows a record done or removed meanwhile as not found, unticked', () => {
		const review = reviewOf(recordsSorted([bought([idea('g1', 'Teleskop')])]), text);
		const stale = unwritten(review, { stale: [{ key: '0', current: null }], refused: null });
		expect(rowsOf(stale)[0]).toMatchObject({ ticked: false, change: { blocked: 'noRecord' } });
	});
});

describe('the slice 14 rows', () => {
	const who = { status: 'known' as const, id: 'ben' };
	const record = (
		content: NonNullable<RecordEntry['content']>,
		kind: RecordEntry['kind'],
		title: string
	): RecordEntry => ({
		id: 'r1',
		title,
		kind,
		stage: 'open',
		notedOn: '2026-10-03',
		doneOn: null,
		mine: true,
		author: null,
		also: null,
		content
	});
	const of = (...proposals: Proposal[]) =>
		reviewOf(sorted({ proposals, names: { anna: 'Anna Muster', ben: 'Ben' } }), text);
	const context = {
		photos: 0,
		anchorId: null,
		referenced: [],
		subjectIds: [],
		allowed: () => true,
		locale: 'en' as const,
		visibility: 'shared' as const
	};
	const assign = () =>
		of(
			proposal('0', {
				kind: 'giftAssign',
				text: 'Teleskop',
				giver: who,
				found: { anna: [record({ givers: ['Clara'] }, 'gift', 'Teleskop')] }
			})
		);
	const outing = () =>
		of(
			proposal('0', {
				kind: 'planBook',
				text: 'Zoo',
				day: '2027-06-01',
				found: {
					anna: [record({ when: { kind: 'on_date', on: '2027-05-01' } }, 'plan', 'Zoo')]
				}
			})
		);

	it('keeps who gives to pick, and saves nothing, once the giver is taken out', () => {
		const none = withoutGiver(assign(), 'ben');
		expect(rowsOf(none)[0]).toMatchObject({ savable: false, giverKey: 'ben' });
		expect(commandsOf(none, frame())).toEqual([]);
		const row = previewOf(none, context)[0];
		expect(row?.blockedBy).toBe('noGiver');
		expect(row?.fields.map(({ name, after }) => [name, after])).toContainEqual(['from', '']);
	});

	const froms = (review: ReturnType<typeof of>) =>
		previewOf(review, context)[0]
			?.fields.filter((one) => one.name === 'from')
			.map((one) => one.after);
	const assignWithUs = (over: Partial<Proposal> = {}) =>
		of(
			proposal('0', {
				kind: 'giftAssign',
				text: 'Teleskop',
				giver: who,
				withUs: true,
				found: { anna: [record({ givers: ['Clara'] }, 'gift', 'Teleskop')] },
				...over
			})
		);

	it('shows the household beside a named giver it gives with', () => {
		expect(froms(assignWithUs())).toEqual(['ben', '@us']);
	});

	it.each<[string, Partial<Proposal>]>([
		['the household', {}],
		['another giver', { withUs: false, coGivers: [{ status: 'known', id: 'anna2' }] }]
	])('writes nothing once the named giver is taken out, though %s gives too', (_, over) => {
		const none = withoutGiver(assignWithUs(over), 'ben');
		expect(commandsOf(none, frame())).toEqual([]);
		expect(previewOf(none, context)[0]?.blockedBy).toBe('noGiver');
		expect(froms(none)).toEqual(['']);
	});

	it('shows the household wherever a gift given is filed as from it too', () => {
		const given = of(
			proposal('0', { kind: 'gift', given: true, text: 'Teleskop', giver: who, withUs: true })
		);
		expect(froms(given)).toEqual(['ben', '@us']);
		const none = withoutGiver(given, 'ben');
		expect(froms(none)).toEqual(['', '@us']);
		expect(commandsOf(none, frame())[0]?.command.payload).toMatchObject({
			giver: { household: true }
		});
	});

	it('shows who gave so far as what is replaced', () => {
		const from = previewOf(assign(), context)[0]?.fields.find((one) => one.name === 'from');
		expect(from).toMatchObject({ before: 'Clara', after: 'ben' });
	});

	it.each<[string, Proposal]>([
		['a log entry', proposal('0', { kind: 'contactLog', text: 'telefoniert', day: '2026-12-01' })],
		['a group', proposal('0', { kind: 'giftGroup', text: 'Zelt', together: [who] })],
		[
			'a stock item',
			proposal('0', { kind: 'stock', text: 'Zelt', person: { status: 'known', id: '' } })
		]
	])('keeps %s private when the member says so', (_, one) => {
		const sent = commandsOf(of(one), { ...frame(), visibility: 'private' });
		expect(sent.map(({ command }) => command.payload)).toEqual([
			expect.objectContaining({ visibility: 'private' })
		]);
	});

	it('sends the booking after the new day, and reads both as one saved row', () => {
		const review = outing();
		expect(commandsOf(review, frame()).map(({ command }) => command.type)).toEqual([
			'plan.edit',
			'plan.book'
		]);
		const preview = previewOf(review, context);
		const items = setItemsOf(review, preview, frame());
		expect(items).toHaveLength(2);
		expect(rowsSent(items, preview).map((row) => row.key)).toEqual(['0']);
	});

	it.each<[string, Proposal]>([
		['a log entry', proposal('0', { kind: 'contactLog', text: 'telefoniert', day: '2026-12-01' })],
		[
			'a stock item',
			proposal('0', { kind: 'stock', text: 'Zelt', person: { status: 'known', id: '' } })
		]
	])('leaves the moment unticked beside %s alone', (_, one) => {
		const moment = previewOf(of(one), context).find((row) => row.action === 'moment');
		expect(moment?.ticked).toBe(false);
	});
});
