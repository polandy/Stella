import { describe, expect, it } from 'bun:test';
import { recordChange } from './record-change';
import type { Picks } from './person-change';
import { NO_ITEM } from './person-proposals';
import type { Proposal, RecordChangeKind } from './proposals';
import type { RecordEntry } from './records';

const entry = (over: Partial<RecordEntry> & Pick<RecordEntry, 'id' | 'title'>): RecordEntry => ({
	kind: 'gift',
	stage: 'open',
	notedOn: '2026-10-03',
	doneOn: null,
	mine: true,
	author: null,
	also: null,
	...over
});

const picksOf = (
	picked: { text?: Record<string, string>; choice?: Record<string, string>; day?: string } = {}
): Picks => ({
	contactId: 'oskar',
	text: (name) => picked.text?.[name],
	choice: (name) => picked.choice?.[name],
	day: picked.day
});

const proposal = (
	kind: RecordChangeKind,
	found: RecordEntry[],
	over: Partial<Proposal> = {}
): Proposal => ({
	...NO_ITEM,
	kind,
	text: 'Teleskop',
	day: null,
	key: '0',
	person: { status: 'known', id: 'oskar' },
	dated: null,
	found: { oskar: found },
	...over
});

const teleskop = entry({ id: 'g1', title: 'Teleskop für Kinder' });

describe('recordChange of a gift bought', () => {
	it('marks the idea bought, with neither place nor value by default', () => {
		const change = recordChange(
			'giftBought',
			proposal('giftBought', [teleskop]),
			'oskar',
			picksOf()
		);
		expect(change).toMatchObject({
			action: 'gift.markBought',
			blocked: null,
			expect: 'Teleskop für Kinder',
			command: {
				type: 'gift.markBought',
				payload: { contactId: 'oskar', giftId: 'g1', bought: true, storedAt: null }
			}
		});
		// An empty value is left out so that the idea keeps its own.
		expect(change.command?.payload).not.toHaveProperty('value');
		expect(
			change.fields.map(({ name, before, after, edit }) => [name, before, after, edit])
		).toEqual([
			['title', null, 'Teleskop für Kinder', null],
			['place', null, '', 'text'],
			['value', null, '', 'text']
		]);
	});

	it('sends the place and the value the member typed', () => {
		const picks = picksOf({ text: { place: ' Estrich, Box 3 ', value: ' 1 200 ' } });
		const { command } = recordChange(
			'giftBought',
			proposal('giftBought', [teleskop]),
			'oskar',
			picks
		);
		expect(command).toMatchObject({
			payload: { storedAt: 'Estrich, Box 3', value: 1200 }
		});
	});

	it('takes a value of nought for one, and holds back one that is no whole number', () => {
		const sent = (value: string) =>
			recordChange(
				'giftBought',
				proposal('giftBought', [teleskop]),
				'oskar',
				picksOf({ text: { value } })
			);
		expect(sent('0').command?.payload).toMatchObject({ value: 0 });
		for (const bad of ['12.5', '-3', 'viel', '1234567890'])
			expect([bad, sent(bad).blocked, sent(bad).command]).toEqual([bad, 'badValue', null]);
	});
});

describe('recordChange of a gift given on an idea', () => {
	it('files the day and the occasion the row carries, and says which idea it is', () => {
		const given = proposal('giftGiven', [teleskop], {
			day: '2026-12-24',
			given: true,
			occasion: 'christmas'
		});
		expect(recordChange('giftGiven', given, 'oskar', picksOf())).toMatchObject({
			action: 'gift.markGiven',
			blocked: null,
			fromIdea: '2026-10-03',
			expect: 'Teleskop für Kinder',
			command: {
				type: 'gift.markGiven',
				payload: { contactId: 'oskar', giftId: 'g1', givenOn: '2026-12-24', occasion: 'christmas' }
			}
		});
	});

	it('takes the day and the occasion the member picked over those of the text', () => {
		const given = proposal('giftGiven', [teleskop], { day: '2026-12-24', occasion: 'christmas' });
		const picks = { ...picksOf({ day: '2026-12-25' }), occasion: null };
		expect(recordChange('giftGiven', given, 'oskar', picks).command?.payload).toMatchObject({
			givenOn: '2026-12-25',
			occasion: null
		});
	});

	it('holds the row back while the day is taken out', () => {
		const given = proposal('giftGiven', [teleskop], { day: '2026-12-24' });
		expect(recordChange('giftGiven', given, 'oskar', picksOf({ day: '' }))).toMatchObject({
			blocked: 'checkDay',
			command: null
		});
	});
});

describe('recordChange of each other kind', () => {
	it.each([
		['giftRemove', 'gift.remove', { giftId: 'r1' }, 'title'],
		['todoDone', 'todo.tick', { todoId: 'r1' }, 'task'],
		['todoRemove', 'todo.remove', { todoId: 'r1' }, 'task'],
		['planDone', 'plan.done', { planId: 'r1' }, 'title'],
		['planRemove', 'plan.remove', { planId: 'r1' }, 'title'],
		['noteRemove', 'note.remove', { noteId: 'r1' }, 'fact'],
		['dateRemove', 'date.remove', { dateId: 'r1' }, 'label']
	] as const)('%s sends %s for the record found', (kind, type, ids, word) => {
		const found = entry({ id: 'r1', title: 'Das Ding' });
		const change = recordChange(kind, proposal(kind, [found]), 'oskar', picksOf());
		expect(change).toMatchObject({
			action: type,
			blocked: null,
			expect: 'Das Ding',
			command: { type, payload: { contactId: 'oskar', ...ids } }
		});
		expect(change.fields[0]).toMatchObject({ name: word });
	});

	it('shows what a removal takes off as before, and nothing after', () => {
		const change = recordChange(
			'todoRemove',
			proposal('todoRemove', [entry({ id: 'r1', title: 'Rezept' })]),
			'oskar',
			picksOf()
		);
		expect(change.fields).toEqual([{ name: 'task', before: 'Rezept', after: '', edit: null }]);
	});

	it('names an unlabelled yearly date by its kind', () => {
		const plain = entry({
			id: 'd1',
			kind: 'date',
			title: 'anniversary',
			also: 'Hochzeitstag',
			kindOnly: true
		});
		const change = recordChange(
			'dateRemove',
			proposal('dateRemove', [plain], { text: 'Hochzeitstag' }),
			'oskar',
			picksOf()
		);
		expect(change.fields[0]).toMatchObject({ name: 'kind', before: 'anniversary' });
	});

	it('names an unlabelled yearly date by its kind even when it has no other words', () => {
		const plain = entry({
			id: 'd1',
			kind: 'date',
			title: 'anniversary',
			also: null,
			kindOnly: true
		});
		const change = recordChange(
			'dateRemove',
			proposal('dateRemove', [plain], { text: 'Jahrestag' }),
			'oskar',
			picksOf()
		);
		expect(change.fields[0]).toMatchObject({ name: 'kind', before: 'anniversary' });
	});
});

describe('recordChange where no single record fits', () => {
	it('says none was found, with the words that were looked for and no command', () => {
		for (const kind of ['giftBought', 'todoDone', 'noteRemove'] as const) {
			expect(recordChange(kind, proposal(kind, []), 'oskar', picksOf())).toMatchObject({
				blocked: 'noRecord',
				command: null,
				expect: null,
				fields: [{ name: 'title', before: null, after: 'Teleskop', edit: null }]
			});
		}
	});

	it('finds none for a person nobody weighed', () => {
		const { found: _none, ...unweighed } = proposal('giftBought', [teleskop]);
		expect(recordChange('giftBought', unweighed, 'oskar', picksOf()).blocked).toBe('noRecord');
		expect(
			recordChange('giftBought', proposal('giftBought', [teleskop]), '', picksOf()).blocked
		).toBe('noRecord');
	});

	it('asks which of several, and holds the row back until one is picked', () => {
		const two = [teleskop, entry({ id: 'g2', title: 'Teleskop gross', notedOn: '2026-11-01' })];
		const asked = recordChange('giftRemove', proposal('giftRemove', two), 'oskar', picksOf());
		expect(asked).toMatchObject({ blocked: 'choose', command: null, expect: null });
		expect(asked.fields).toEqual([
			{
				name: 'record',
				before: null,
				after: '',
				edit: [
					{ value: 'g1', label: 'Teleskop für Kinder' },
					{ value: 'g2', label: 'Teleskop gross' }
				],
				records: two
			}
		]);
		const picked = recordChange(
			'giftRemove',
			proposal('giftRemove', two),
			'oskar',
			picksOf({ choice: { record: 'g2' } })
		);
		expect(picked).toMatchObject({
			blocked: null,
			expect: 'Teleskop gross',
			command: { type: 'gift.remove', payload: { giftId: 'g2' } }
		});
	});

	it('ignores a pick that is no record of the person', () => {
		const two = [teleskop, entry({ id: 'g2', title: 'Teleskop gross' })];
		const stray = picksOf({ choice: { record: 'elsewhere' } });
		expect(recordChange('giftRemove', proposal('giftRemove', two), 'oskar', stray).blocked).toBe(
			'choose'
		);
	});
});

describe('recordChange of a note', () => {
	const theirs = entry({
		id: 'n1',
		kind: 'note',
		title: 'Mag Lakritze',
		mine: false,
		author: 'Anna'
	});

	it('says who wrote a note of somebody else and sends nothing', () => {
		const change = recordChange('noteRemove', proposal('noteRemove', [theirs]), 'oskar', picksOf());
		expect(change).toMatchObject({ blocked: 'notMine', command: null, expect: null });
		expect(change.fields.map(({ name, before, after }) => [name, before, after])).toEqual([
			['fact', 'Mag Lakritze', ''],
			['author', null, 'Anna']
		]);
	});

	it('removes the note of the member', () => {
		const mine = { ...theirs, mine: true, author: null };
		expect(
			recordChange('noteRemove', proposal('noteRemove', [mine]), 'oskar', picksOf()).blocked
		).toBeNull();
	});
});
