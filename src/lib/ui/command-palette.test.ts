import { describe, expect, it } from 'bun:test';
import {
	paletteRows as rowsFor,
	paletteHint,
	PALETTE_RECENT_LIMIT,
	paletteSections as sectionsFor,
	personSearchRows,
	PALETTE_PEOPLE_LIMIT,
	type PaletteLabels,
	type PaletteRow,
	type PalettePerson
} from './command-palette';
import { giftPaletteCommands } from '#lib/gifts/palette.js';
import { memoryPaletteCommands } from '#lib/memories/palette.js';
import { peoplePaletteCommands } from '#lib/people/palette.js';
import { planPaletteCommands } from '#lib/plans/palette.js';
import { todoPaletteCommands } from '#lib/todos/palette.js';
import type { QuickState } from '#lib/search/quick-hits.js';
import { askPath } from '#lib/assistant/ask-link.js';
import { keepSelection } from './palette-selection';
import { corePaletteCommands } from './palette-core';
import { orderedCommands } from './palette-registry';

// Pure, so the row order and that an empty palette still leads to the capture field are stated here.

function person(
	id: string,
	displayName: string,
	extra: Partial<PalettePerson> = {}
): PalettePerson {
	return {
		id,
		displayName,
		firstName: null,
		lastName: null,
		nickname: null,
		avatarPhotoId: null,
		...extra
	};
}

/** English wording, as a component in an English session would pass it. */
const labels: PaletteLabels = {
	commands: {
		write: 'Write a moment',
		'gift-idea': 'Gift idea for …',
		'gift-several': 'Gift idea for several …',
		'gift-ideas': 'All gift ideas',
		'gift-stock': 'Gift stock',
		'stock-add': 'Add to stock',
		todo: 'To-do for …',
		brief: 'Brief for …',
		'all-todos': 'All to-dos',
		plan: 'Outing with …',
		'all-plans': 'All outings',
		'on-this-day': 'On this day',
		'add-person': 'Add person'
	},
	searchEverything: (query) => `Search everything for “${query}”`,
	addAsPerson: (name) => `Add “${name}” as a new person`
};

const commands = orderedCommands([
	...corePaletteCommands,
	...giftPaletteCommands,
	...todoPaletteCommands,
	...planPaletteCommands,
	...memoryPaletteCommands,
	...peoplePaletteCommands
]);

const paletteRows = (
	query: string,
	ppl: PalettePerson[],
	lbl: PaletteLabels,
	contexts?: Parameters<typeof rowsFor>[4],
	step?: string,
	recent?: readonly string[],
	quick?: QuickState
) => rowsFor(query, ppl, commands, lbl, contexts, step, recent, quick);
const recentRows = (query: string, ppl: PalettePerson[], recent: readonly string[]) =>
	paletteRows(query, ppl, labels, undefined, undefined, recent);
const paletteSections = (rows: PaletteRow[], query: string, step?: string, quick?: QuickState) =>
	sectionsFor(rows, commands, query, step, quick);

const people = [
	person('lena', 'Lena Brunner', { lastName: 'Brunner' }),
	person('oma', 'Oma'),
	person('markus', 'Markus Lang')
];

describe('a person found by their former name', () => {
	it('says so on the row, and not when the shown name matched', () => {
		const franziska = person('franziska', 'Franziska Abab', {
			lastName: 'Abab',
			formerName: 'Widmer'
		});
		const rows = (q: string) =>
			personSearchRows(q, [franziska], labels.searchEverything).filter((r) => r.kind === 'person');

		expect(rows('widmer')).toMatchObject([{ id: 'franziska', formerly: 'Widmer' }]);
		expect(rows('abab')).toMatchObject([{ id: 'franziska', formerly: null }]);
	});
});

describe('a person found by their job (docs/dev/02 §2.9)', () => {
	const anna = person('anna', 'Anna Meier', {
		lastName: 'Meier',
		jobTitle: 'Lab technician',
		company: 'Roche'
	});
	const rows = (q: string) =>
		personSearchRows(q, [anna], labels.searchEverything).filter((r) => r.kind === 'person');

	it('is found by the company, and the row says it was the job', () => {
		expect(rows('roche')).toMatchObject([{ id: 'anna', foundByJob: true }]);
	});

	it('does not say so when the name matched', () => {
		expect(rows('anna')).toMatchObject([{ id: 'anna', foundByJob: false }]);
	});

	it('carries the job for the row to show, or null when there is none', () => {
		expect(rows('anna')).toMatchObject([{ job: { jobTitle: 'Lab technician', company: 'Roche' } }]);
		const lena = person('lena', 'Lena Brunner');
		expect(personSearchRows('lena', [lena], labels.searchEverything)[0]).toMatchObject({
			job: null
		});
	});
});

describe('a person’s description on their row (docs/dev/02 §2.9)', () => {
	const lena = person('lena', 'Lena Brunner', {
		lastName: 'Brunner',
		description: '  Plays the piano  '
	});
	const rows = (q: string, ppl: PalettePerson[]) =>
		personSearchRows(q, ppl, labels.searchEverything).filter((r) => r.kind === 'person');

	it('carries the description, trimmed, for the line under the name', () => {
		expect(rows('lena', [lena])).toMatchObject([{ id: 'lena', description: 'Plays the piano' }]);
	});

	it('carries null when there is none or only blanks, so no empty line is drawn', () => {
		expect(rows('oma', [person('oma', 'Oma')])).toMatchObject([{ description: null }]);
		expect(rows('oma', [person('oma', 'Oma', { description: '   ' })])).toMatchObject([
			{ description: null }
		]);
	});

	it('still does not find anybody by it: full search reads descriptions', () => {
		expect(rows('piano', [lena])).toEqual([]);
	});

	it('does not hide that only the job matched when the description shares the word', () => {
		const anna = person('anna', 'Anna Meier', {
			description: 'Works in a lab',
			jobTitle: 'Lab technician'
		});
		expect(rows('lab', [anna])).toMatchObject([
			{ id: 'anna', description: 'Works in a lab', foundByJob: true }
		]);
	});

	it('gives a recently opened row the same lines as a typed one', () => {
		const typed = paletteRows('lena', [lena], labels).find((r) => r.kind === 'person');
		const recent = recentRows('', [lena], ['lena']).find((r) => r.kind === 'person');
		expect(recent).toEqual(typed);
		expect(recent).toMatchObject({ description: 'Plays the piano' });
	});

	it('leaves the namesake line to a namesake without a description', () => {
		const household = [
			person('hut', 'Thomas', { description: 'SAC hut' }),
			person('gym', 'Thomas', { metPlace: 'Gym club' })
		];
		expect(rows('thomas', household)).toMatchObject([
			{ id: 'hut', description: 'SAC hut', distinction: null },
			{ id: 'gym', description: null, distinction: { kind: 'met', place: 'Gym club', year: null } }
		]);
	});
});

describe('the line that says what can be typed', () => {
	it('invites a search once the household has anybody', () => {
		expect(paletteHint(people)).toBe('components.palette.hint');
	});

	it('says there is nothing to search yet in a household without people', () => {
		expect(paletteHint([])).toBe('components.palette.hintEmpty');
	});
});

describe('paletteRows', () => {
	it('leads with writing a moment before anyone was opened, so ⌘K then Enter captures', () => {
		const rows = paletteRows('', people, labels);

		expect(rows[0]).toMatchObject({ kind: 'action', id: 'write', href: '/?compose' });
		expect(rows.filter((r) => r.kind === 'action').map((r) => r.id)).toEqual([
			'write',
			'add-person',
			'stock-add',
			'gift-ideas',
			'gift-stock',
			'all-todos',
			'all-plans',
			'on-this-day'
		]);
	});

	it('an empty query lists recently opened people before the commands', () => {
		const rows = recentRows('', people, ['markus', 'lena']);

		expect(rows.slice(0, 3).map((r) => r.id)).toEqual(['markus', 'lena', 'write']);
		expect(rows.filter((r) => r.kind === 'person')).toHaveLength(2);
		expect(rows[0]).toMatchObject({ kind: 'person', href: '/contacts/markus' });
	});

	it('an empty query lists nobody before anyone was opened', () => {
		expect(paletteRows('', people, labels).filter((r) => r.kind === 'person')).toEqual([]);
	});

	it('a recent id that is not among the people is skipped', () => {
		const rows = recentRows('', people, ['gone', 'oma']);

		expect(rows.filter((r) => r.kind === 'person').map((r) => r.id)).toEqual(['oma']);
		expect(rows[0]).toMatchObject({ id: 'oma' });
	});

	it('offers five of those still here, filling up past a removed one', () => {
		const many = Array.from({ length: 8 }, (_, i) => person(`p${i}`, `Person ${i}`));
		const rows = recentRows('', many, ['gone', 'p0', 'p1', 'p2', 'p3', 'p4', 'p5']);

		expect(PALETTE_RECENT_LIMIT).toBe(5);
		expect(rows.filter((r) => r.kind === 'person').map((r) => r.id)).toEqual([
			'p0',
			'p1',
			'p2',
			'p3',
			'p4'
		]);
	});

	it('a typed query shows no recent section', () => {
		expect(recentRows('len', people, ['markus', 'oma'])).toEqual(
			paletteRows('len', people, labels)
		);
	});

	it('a second step lists everybody, not the recent ones', () => {
		expect(paletteRows('', people, labels, undefined, 'todo', ['markus'])).toEqual(
			paletteRows('', people, labels, undefined, 'todo')
		);
	});

	it('narrows people to the query and keeps only the actions the query names', () => {
		const rows = paletteRows('len', people, labels);

		expect(rows.filter((r) => r.kind === 'person').map((r) => r.id)).toEqual(['lena']);
		expect(rows.filter((r) => r.kind === 'action')).toEqual([]);
	});

	it('ranks a name that starts with the query above one that merely contains it', () => {
		const rows = paletteRows(
			'le',
			[person('corinne', 'Corinne Keller', { lastName: 'Keller' }), ...people],
			labels
		);

		expect(rows.filter((r) => r.kind === 'person').map((r) => r.id)).toEqual(['lena', 'corinne']);
	});

	it('finds an action by what it does', () => {
		expect(
			paletteRows('add', people, labels)
				.filter((r) => r.kind === 'action' && r.id !== 'add-as-person')
				.map((r) => r.id)
		).toEqual(['add-person', 'stock-add']);
		expect(
			paletteRows('moment', people, labels)
				.filter((r) => r.kind === 'action' && r.id !== 'add-as-person')
				.map((r) => r.id)
		).toEqual(['write']);
	});

	it('always ends a typed query with a way into full search, for notes the palette cannot see', () => {
		const rows = paletteRows('lake', people, labels);

		expect(rows.at(-1)).toMatchObject({ kind: 'search', href: '/search?q=lake' });
		expect(paletteRows('', people, labels).find((r) => r.kind === 'search')).toBeUndefined();
	});

	it('shows at most a handful of people, whatever the household size', () => {
		const many = Array.from({ length: 30 }, (_, i) => person(`p${i}`, `Person ${i}`));

		expect(paletteRows('person', many, labels).filter((r) => r.kind === 'person')).toHaveLength(
			PALETTE_PEOPLE_LIMIT
		);
	});

	it('encodes the query into the search link rather than trusting it', () => {
		expect(paletteRows('a&b', people, labels).at(-1)).toMatchObject({ href: '/search?q=a%26b' });
	});

	it('offers the actions in the wording it was given, so a German session searches German', () => {
		const german: PaletteLabels = {
			commands: {
				write: 'Moment festhalten',
				'gift-idea': 'Geschenkidee für …',
				'gift-several': 'Geschenkidee für mehrere …',
				'gift-ideas': 'Alle Geschenkideen',
				'gift-stock': 'Geschenkvorrat',
				'stock-add': 'In den Vorrat',
				todo: 'Todo für …',
				brief: 'Steckbrief für …',
				'all-todos': 'Alle Todos',
				plan: 'Unternehmung mit …',
				'all-plans': 'Alle Unternehmungen',
				'on-this-day': 'An diesem Tag',
				'add-person': 'Person hinzufügen'
			},
			searchEverything: (query) => `Überall nach „${query}“ suchen`,
			addAsPerson: (name) => `„${name}“ als neue Person anlegen`
		};

		const rows = paletteRows('moment', people, german);

		expect(
			rows.filter((r) => r.kind === 'action' && r.id !== 'add-as-person').map((r) => r.label)
		).toEqual(['Moment festhalten']);
		expect(paletteRows('lake', people, german).at(-1)?.label).toBe('Überall nach „lake“ suchen');
	});

	it('says which Thomas is which when the household has more than one', () => {
		const household = [
			person('hut', 'Thomas', { description: 'SAC hut, Aug 2026' }),
			person('gym', 'Thomas', { metPlace: 'Gym club', metDate: '2021-03-01' }),
			person('meier', 'Thomas Meier', { lastName: 'Meier', description: 'Neighbour' })
		];
		const rows = paletteRows('thom', household, labels).filter((r) => r.kind === 'person');

		// The description is the row's own line, so the namesake line does not say it twice.
		expect(rows.find((r) => r.id === 'hut')).toMatchObject({
			description: 'SAC hut, Aug 2026',
			distinction: null
		});
		expect(rows.find((r) => r.id === 'gym')).toMatchObject({
			distinction: { kind: 'met', place: 'Gym club', year: '2021' }
		});
		expect(rows.find((r) => r.id === 'meier')).toMatchObject({ distinction: null });
	});
});

describe('a gift idea from the palette (docs/dev/02 §2.25.2)', () => {
	it('sits with the other new things, and leads to a second step rather than a page', () => {
		const rows = paletteRows('', people, labels);

		expect(rows.slice(0, 8).map((r) => r.id)).toEqual([
			'write',
			'add-person',
			'gift-idea',
			'gift-several',
			'stock-add',
			'todo',
			'plan',
			'gift-ideas'
		]);
		expect(rows[2]).toMatchObject({ kind: 'step', step: 'giftIdea', label: 'Gift idea for …' });
	});

	it('is found by what it does', () => {
		expect(paletteRows('gift', people, labels).map((r) => r.id)).toContain('gift-idea');
	});

	it('opens the household’s gift stock, and its add form straight away (docs/dev/02 §2.25.17)', () => {
		expect(paletteRows('stock', people, labels).slice(0, 2)).toEqual([
			expect.objectContaining({ kind: 'action', id: 'stock-add', href: '/gifts/stock?add' }),
			expect.objectContaining({ kind: 'action', id: 'gift-stock', href: '/gifts/stock' })
		]);
	});

	it('opens the household’s list of every open idea (docs/dev/02 §2.25.6)', () => {
		expect(paletteRows('ideas', people, labels)[0]).toMatchObject({
			kind: 'action',
			id: 'gift-ideas',
			href: '/gifts'
		});
	});

	it('opens the household’s list of every open to-do (docs/dev/02 §2.26.6)', () => {
		expect(paletteRows('all to-dos', people, labels)[0]).toMatchObject({
			kind: 'action',
			id: 'all-todos',
			href: '/todos'
		});
	});

	it('opens *On this day* (docs/dev/02 §2.12.1)', () => {
		expect(paletteRows('on this day', people, labels)[0]).toMatchObject({
			kind: 'action',
			id: 'on-this-day',
			href: '/on-this-day'
		});
	});

	it('then asks only whom it is for: people, each landing on their idea form', () => {
		const rows = paletteRows('', people, labels, new Map(), 'giftIdea');

		expect(rows.every((r) => r.kind === 'person')).toBe(true);
		expect(rows.map((r) => r.id)).toEqual(['lena', 'oma', 'markus']);
		expect(rows[0]).toMatchObject({ href: '/contacts/lena?gift=idea' });
	});

	it('notes one for several, starting from the person picked (docs/dev/02 §2.25.11)', () => {
		expect(paletteRows('several', people, labels)[0]).toMatchObject({
			kind: 'step',
			step: 'giftForSeveral'
		});
		const rows = paletteRows('', people, labels, new Map(), 'giftForSeveral');
		expect(rows[0]).toMatchObject({ href: '/gifts/several?for=lena' });
	});

	it('narrows that list as a name is typed, and offers no full search there', () => {
		const rows = paletteRows('oma', people, labels, new Map(), 'giftIdea');

		expect(rows.map((r) => r.id)).toEqual(['oma']);
	});
});

describe('a to-do from the palette (docs/dev/02 §2.26)', () => {
	it('sits beside the gift idea, and leads to a second step rather than a page', () => {
		const rows = paletteRows('to do', people, labels);

		expect(rows[0]).toMatchObject({ kind: 'step', id: 'todo', step: 'todo' });
	});

	it('is found however the word is typed: *to do*, *to-do* or *todo*', () => {
		for (const typed of ['to do', 'to-do', 'todo', 'To-do f'])
			expect(paletteRows(typed, people, labels)[0]).toMatchObject({ id: 'todo' });
	});

	it('then asks only whom it is for: people, each landing on their To-dos card’s form', () => {
		const rows = paletteRows('ma', people, labels, new Map(), 'todo');

		expect(rows.every((r) => r.kind === 'person')).toBe(true);
		expect(rows.find((r) => r.id === 'markus')).toMatchObject({
			href: '/contacts/markus?todo=new'
		});
	});
});

describe('an outing idea from the palette (docs/dev/02 §2.27.10)', () => {
	it('is found by its name, and leads to a second step rather than a page', () => {
		expect(paletteRows('outing w', people, labels)[0]).toMatchObject({
			kind: 'step',
			id: 'plan',
			step: 'plan'
		});
	});

	it('then asks only whom it is with: people, each landing on their Outings card’s form', () => {
		const rows = paletteRows('ma', people, labels, new Map(), 'plan');

		expect(rows.every((r) => r.kind === 'person')).toBe(true);
		expect(rows.find((r) => r.id === 'markus')).toMatchObject({
			href: '/contacts/markus?plan=new'
		});
	});

	it('offers the household’s list of every open idea', () => {
		expect(paletteRows('all outings', people, labels)[0]).toMatchObject({
			kind: 'action',
			href: '/plans'
		});
	});
});

describe('a person’s brief from the palette (docs/dev/02 §2.2.5)', () => {
	it('is found by its name, and leads to a second step rather than a page', () => {
		expect(paletteRows('brief', people, labels)[0]).toMatchObject({
			kind: 'step',
			id: 'brief',
			step: 'brief',
			label: 'Brief for …'
		});
	});

	it('then asks only whose it is: people, each landing on their brief', () => {
		const rows = paletteRows('len', people, labels, new Map(), 'brief');

		expect(rows.every((r) => r.kind === 'person')).toBe(true);
		expect(rows[0]).toMatchObject({ id: 'lena', href: '/contacts/lena/brief' });
	});
});

describe('personSearchRows', () => {
	const searchEverything = labels.searchEverything;

	it('offers nothing until something is typed, so the home field stays a plain field', () => {
		expect(personSearchRows('', people, searchEverything)).toEqual([]);
		expect(personSearchRows('   ', people, searchEverything)).toEqual([]);
	});

	it('finds people by name, the best-starting name first, and never offers an action', () => {
		const rows = personSearchRows(
			'le',
			[person('corinne', 'Corinne Keller', { lastName: 'Keller' }), ...people],
			searchEverything
		);

		expect(rows.filter((r) => r.kind === 'person').map((r) => r.id)).toEqual(['lena', 'corinne']);
		expect(rows.map((r) => r.kind)).toEqual(['person', 'person', 'search']);
	});

	it('puts a former name before a job, and cuts to the limit only then (docs/dev/02 §2.9)', () => {
		const cooks = Array.from({ length: PALETTE_PEOPLE_LIMIT }, (_, i) =>
			person(`cook${i}`, `Beat ${i}`, { jobTitle: 'Koch' })
		);
		const vera = person('vera', 'Vera Zubler', { lastName: 'Zubler', formerName: 'Koch' });
		const rows = personSearchRows('koch', [...cooks, vera], searchEverything);

		expect(rows.filter((r) => r.kind === 'person').map((r) => r.id)).toEqual([
			'vera',
			'cook0',
			'cook1',
			'cook2',
			'cook3',
			'cook4'
		]);
	});

	it('ends with full search, so a query nobody matches still leads somewhere', () => {
		const rows = personSearchRows('garden', people, searchEverything);

		expect(rows).toEqual([
			{
				kind: 'search',
				id: 'search',
				label: 'Search everything for “garden”',
				icon: 'search',
				href: '/search?q=garden'
			}
		]);
	});

	it('shows no more people than the palette does', () => {
		const many = Array.from({ length: PALETTE_PEOPLE_LIMIT + 3 }, (_, i) =>
			person(`p${i}`, `Anna ${i}`)
		);

		expect(
			personSearchRows('anna', many, searchEverything).filter((r) => r.kind === 'person')
		).toHaveLength(PALETTE_PEOPLE_LIMIT);
	});
});

describe('paletteSections', () => {
	it('files an empty palette under New and Lists, with Write a moment first', () => {
		const sections = paletteSections(paletteRows('', people, labels), '');

		expect(sections.map((s) => s.group)).toEqual(['new', 'lists']);
		expect(sections[0]?.rows.map((r) => r.id)).toEqual([
			'write',
			'add-person',
			'gift-idea',
			'gift-several',
			'stock-add',
			'todo',
			'plan'
		]);
		expect(sections[1]?.rows.map((r) => r.id)).toEqual([
			'gift-ideas',
			'gift-stock',
			'all-todos',
			'all-plans',
			'on-this-day',
			'brief'
		]);
	});

	it('heads the recently opened people, before New', () => {
		const sections = paletteSections(recentRows('', people, ['oma', 'lena']), '');

		expect(sections.map((s) => s.group)).toEqual(['recent', 'new', 'lists']);
		expect(sections[0]?.rows.map((r) => r.id)).toEqual(['oma', 'lena']);
	});

	it('no people at all: no recent section', () => {
		const sections = paletteSections(recentRows('', [], ['lena']), '');

		expect(sections.map((s) => s.group)).toEqual(['new', 'lists']);
	});

	it('keeps every row, in the order paletteRows gave them', () => {
		const rows = paletteRows('', people, labels);
		expect(paletteSections(rows, '').flatMap((s) => s.rows)).toEqual(rows);
	});

	it('shows a typed query as one ranked list without headings', () => {
		const rows = paletteRows('lena', people, labels);
		expect(paletteSections(rows, 'lena')).toEqual([{ group: null, rows }]);
	});

	it('shows a second step as people alone, without headings', () => {
		const rows = paletteRows('', people, labels, new Map(), 'todo');
		expect(paletteSections(rows, '', 'todo')).toEqual([{ group: null, rows }]);
	});

	it('has no section when nothing matched', () => {
		expect(paletteSections([], 'zzz')).toEqual([]);
	});
});

describe('asking Stella from the palette (docs/dev/02 §2.28.8)', () => {
	const asking: PaletteLabels = {
		...labels,
		ask: { label: (q) => `Ask Stella: “${q}”`, href: askPath }
	};

	it('offers the typed question to the assistant, before the full search', () => {
		const rows = paletteRows(' What does Lena wish for? ', people, asking);
		expect(rows.map((r) => r.id)).toEqual(['ask', 'add-as-person', 'search']);
		expect(rows[0]).toEqual({
			kind: 'action',
			id: 'ask',
			label: 'Ask Stella: “What does Lena wish for?”',
			icon: 'sparkle',
			href: '/?compose&ask=What%20does%20Lena%20wish%20for%3F'
		});
	});

	it('comes after the people a name finds', () => {
		expect(paletteRows('lena', people, asking).map((r) => r.id)).toEqual(['lena', 'ask', 'search']);
	});

	it('is not offered for an empty query, nor without an assistant', () => {
		expect(paletteRows('', people, asking).some((r) => r.id === 'ask')).toBe(false);
		expect(paletteRows('What now?', people, labels).some((r) => r.id === 'ask')).toBe(false);
	});
});

describe('the command registry', () => {
	it('refuses two commands with one id', () => {
		expect(() => orderedCommands([...corePaletteCommands, ...corePaletteCommands])).toThrow(
			'Two palette commands share the id "write".'
		);
	});

	it('refuses to build rows for a command without a label', () => {
		const { write: _write, ...rest } = labels.commands;
		expect(() => paletteRows('', people, { ...labels, commands: rest })).toThrow(
			'No palette label for the command "write".'
		);
	});

	it('refuses a second step no command asks', () => {
		expect(() => paletteRows('', people, labels, new Map(), 'nobody')).toThrow(
			'No palette command asks "nobody".'
		);
	});

	it('gives every step command a question and a person path', () => {
		const steps = commands.filter((c) => 'step' in c);
		expect(steps.map((c) => c.id)).toEqual(['gift-idea', 'gift-several', 'todo', 'plan', 'brief']);
		for (const command of steps)
			expect('personPath' in command && command.personPath('x')).toMatch(/x/);
	});
});

describe('gifts, to-dos and moments in the finder, and adding a new person', () => {
	const hit = (id: string, title: string) => ({ id, href: `/x/${id}`, title, line: 'line' });
	const moment = (id: string, title: string, visibility: 'shared' | 'private' = 'shared') => ({
		...hit(id, title),
		visibility
	});
	const ready = (q: string, hits: Partial<QuickState['hits']> = {}): QuickState => ({
		q,
		status: 'ready',
		hits: { gifts: [], todos: [], moments: [], ...hits }
	});
	const state = (q: string, status: QuickState['status']): QuickState => ({
		...ready(q),
		status
	});
	const withQuick = (q: string, quick: QuickState, lbl: PaletteLabels = labels) =>
		paletteRows(q, people, lbl, undefined, undefined, undefined, quick);
	const asking: PaletteLabels = {
		...labels,
		ask: { label: (q) => `Ask Stella: “${q}”`, href: askPath }
	};

	it('hits follow the people in the order gifts, to-dos, moments', () => {
		const quick = ready('lena', {
			moments: [moment('m1', 'Moment')],
			gifts: [hit('g1', 'Gift')],
			todos: [hit('t1', 'Todo')]
		});
		const rows = withQuick('lena', quick, asking);
		expect(rows.map((r) => r.id)).toEqual([
			'lena',
			'gift-g1',
			'todo-t1',
			'moment-m1',
			'ask',
			'search'
		]);
		expect(rows[1]).toEqual({
			kind: 'hit',
			id: 'gift-g1',
			label: 'Gift',
			line: 'line',
			icon: 'gift',
			href: '/x/g1',
			veilId: null
		});
		expect(rows.slice(2, 4).map((r) => r.kind === 'hit' && r.icon)).toEqual(['todo', 'note']);
	});

	it('a private moment carries the veil it has on every other page, a shared one, a gift and a to-do none (docs/dev/02 §2.10.1)', () => {
		const quick = ready('lena', {
			gifts: [hit('g1', 'Gift')],
			todos: [hit('t1', 'Todo')],
			moments: [moment('m1', 'Secret', 'private'), moment('m2', 'Open')]
		});
		const veils = withQuick('lena', quick).flatMap((r) =>
			r.kind === 'hit' ? [[r.id, r.veilId]] : []
		);
		expect(veils).toEqual([
			['gift-g1', null],
			['todo-t1', null],
			['moment-m1', 'journal:m1'],
			['moment-m2', null]
		]);
	});

	it('shows no hit while the request runs or after it failed', () => {
		const stale = { ...ready('lena', { gifts: [hit('g1', 'Gift')] }) };
		expect(withQuick('lena', { ...stale, status: 'loading' }).some((r) => r.kind === 'hit')).toBe(
			false
		);
		expect(withQuick('lena', { ...stale, status: 'failed' }).some((r) => r.kind === 'hit')).toBe(
			false
		);
	});

	it('Add as a new person appears only when no person matches', () => {
		const none = withQuick('Anna Berger', ready('Anna Berger'));
		expect(none.map((r) => r.id)).toEqual(['add-as-person', 'search']);
		expect(none[0]).toMatchObject({
			kind: 'action',
			label: 'Add “Anna Berger” as a new person',
			icon: 'add',
			href: '/contacts/new?name=Anna+Berger'
		});
		expect(withQuick('lena', ready('lena')).some((r) => r.id === 'add-as-person')).toBe(false);
	});

	it('Add comes after Ask and before the full search', () => {
		expect(withQuick('Anna', ready('Anna'), asking).map((r) => r.id)).toEqual([
			'ask',
			'add-as-person',
			'search'
		]);
	});

	it('a one-letter query offers no Add row', () => {
		expect(paletteRows('q', people, labels).some((r) => r.id === 'add-as-person')).toBe(false);
		expect(paletteRows('qq', people, labels).some((r) => r.id === 'add-as-person')).toBe(true);
	});

	it('an empty or untyped palette offers no Add row, nor a second step', () => {
		expect(paletteRows('', people, labels).some((r) => r.id === 'add-as-person')).toBe(false);
		expect(
			paletteRows('qq', people, labels, new Map(), 'todo').some((r) => r.id === 'add-as-person')
		).toBe(false);
	});

	it('with nothing found the three offers remain, under the no-match lines', () => {
		const quick = ready('Zzyx');
		const sections = paletteSections(withQuick('Zzyx', quick, asking), 'Zzyx', undefined, quick);
		expect(sections.map((s) => s.group)).toEqual(['nomatch']);
		expect(sections[0]?.rows.map((r) => r.id)).toEqual(['ask', 'add-as-person', 'search']);
	});

	it('is no no-match while the search runs, failed, or a person was found', () => {
		for (const quick of [state('Zzyx', 'loading'), state('Zzyx', 'failed')]) {
			expect(
				paletteSections(withQuick('Zzyx', quick), 'Zzyx', undefined, quick).map((s) => s.group)
			).not.toContain('nomatch');
		}
		const found = ready('lena');
		expect(
			paletteSections(withQuick('lena', found), 'lena', undefined, found).map((s) => s.group)
		).not.toContain('nomatch');
	});

	it('heads the hits between the people and the offers, with a notice while searching or failed', () => {
		const quick = ready('lena', { gifts: [hit('g1', 'Gift')] });
		const sections = paletteSections(withQuick('lena', quick), 'lena', undefined, quick);
		expect(sections.map((s) => s.group)).toEqual([null, 'records', null]);
		expect(sections[1]).toMatchObject({ notice: null });
		const loading = state('lena', 'loading');
		const waiting = paletteSections(withQuick('lena', loading), 'lena', undefined, loading);
		expect(waiting.map((s) => s.group)).toEqual([null, 'records', null]);
		expect(waiting[1]).toMatchObject({ rows: [], notice: 'searching' });
		const failed = state('lena', 'failed');
		expect(paletteSections(withQuick('lena', failed), 'lena', undefined, failed)[1]).toMatchObject({
			rows: [],
			notice: 'failed'
		});
	});

	it('keeps one list when the search found nothing and nothing is pending', () => {
		const quick = ready('lena');
		const rows = withQuick('lena', quick);
		expect(paletteSections(rows, 'lena', undefined, quick)).toEqual([{ group: null, rows }]);
	});

	it('keeps every row, in order, whatever the sections', () => {
		const quick = ready('lena', { todos: [hit('t1', 'Todo')] });
		const rows = withQuick('lena', quick, asking);
		expect(paletteSections(rows, 'lena', undefined, quick).flatMap((s) => s.rows)).toEqual(rows);
	});

	it('a command row that matches is no no-match', () => {
		const quick = ready('gift');
		const rows = withQuick('gift', quick, asking);
		expect(rows.some((r) => r.id === 'gift-idea')).toBe(true);
		expect(paletteSections(rows, 'gift', undefined, quick).map((s) => s.group)).not.toContain(
			'nomatch'
		);
	});
});

describe('keepSelection', () => {
	const row = (id: string): PaletteRow => ({
		kind: 'action',
		id,
		label: id,
		icon: 'search',
		href: `/${id}`
	});
	const hitRow = (id: string): PaletteRow => ({ ...row(id), kind: 'hit', line: 'l' }) as PaletteRow;

	it('keeps the same row highlighted when hits arrive before it', () => {
		const before = [row('lena'), row('ask'), row('search')];
		const after = [row('lena'), hitRow('gift-g1'), hitRow('todo-t1'), row('ask'), row('search')];
		const at = keepSelection(before, 2, after);
		expect(at).toBe(4);
		expect(after[at]?.id).toBe('search');
	});

	it('moves back when rows before it go', () => {
		const before = [row('a'), hitRow('h'), row('search')];
		expect(keepSelection(before, 2, [row('a'), row('search')])).toBe(1);
	});

	it('falls on the nearest real row when the highlighted one is gone', () => {
		expect(keepSelection([row('a'), row('b'), row('c')], 2, [row('a')])).toBe(0);
		expect(keepSelection([], 0, [])).toBe(0);
	});

	it('an untouched highlight stays on its position, so the first hit is the one Enter opens', () => {
		const before = [row('ask'), row('search')];
		const after = [hitRow('gift-g1'), row('ask'), row('search')];
		expect(keepSelection(before, 0, after, false)).toBe(0);
		expect(keepSelection(before, 0, after, true)).toBe(1);
		expect(keepSelection(before, 1, [row('ask')], false)).toBe(0);
	});

	it('tells a hit from an action of the same id', () => {
		const before = [row('x'), row('y')];
		const after = [hitRow('x'), row('x'), row('y')];
		expect(keepSelection(before, 0, after)).toBe(1);
	});
});
