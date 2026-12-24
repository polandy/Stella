import { foundByFormerName } from '#lib/people/former-name.js';
import { foundByJob, jobOf, type Job } from '#lib/people/job.js';
import type { IconName } from '#lib/components/ui/icons.js';
import { matchesQuery, startsWithQuery } from '#lib/people/directory.js';
import { newPersonHref, isNameWorthCreating } from '#lib/people/new-person.js';
import type { QuickHit, QuickMoment, QuickState } from '#lib/search/quick-hits.js';
import type { PersonContext } from '#lib/people/context.js';
import type { MessageKey, Translate } from '#lib/i18n/translate.js';
import { tellApart, type Distinction } from '#lib/people/namesakes.js';
import {
	START,
	type PaletteCommand,
	type PaletteGroup,
	type PaletteStep
} from './palette-registry.js';

export type { PaletteGroup, PaletteStep };

// On an empty query the recently opened people come first and Enter opens the first; before anyone was opened that row is "Write a moment". Notes are not searched; wording comes in as `PaletteLabels`.

/** An action's label as typed: *to do*, *to-do* and *todo* all find *To-do for …*. */
const foldAction = (text: string): string => text.toLowerCase().replace(/[\s-]+/g, '');

/** A person with names to match, an avatar, and what tells them apart from a namesake (docs/dev/02 §2.2.3). */
export interface PalettePerson {
	id: string;
	displayName: string;
	firstName: string | null;
	lastName: string | null;
	nickname: string | null;
	/** An earlier name, which finds them too (docs/dev/02 §2.2). */
	formerName?: string | null;
	avatarPhotoId: string | null;
	description?: string | null;
	metPlace?: string | null;
	metDate?: string | null;
	/** What they do and where, which finds them too and is shown on its own line (docs/dev/02 §2.2). */
	jobTitle?: string | null;
	company?: string | null;
}

/** One row of the palette; `href` is where Enter goes, `step` what the palette asks next. */
export type PaletteRow =
	| { kind: 'action'; id: string; label: string; icon: IconName; href: string }
	| { kind: 'step'; id: string; label: string; icon: IconName; step: PaletteStep }
	| {
			kind: 'person';
			id: string;
			label: string;
			avatarPhotoId: string | null;
			/** The line under the name that says who they are, or null when none is on record (docs/dev/02 §2.9). */
			description: string | null;
			/** The namesake line (docs/dev/02 §2.2.3), only where a shared name has no description to tell it apart. */
			distinction: Distinction | null;
			/** The former name the query found them by, said after the name (docs/dev/02 §2.9). */
			formerly: string | null;
			/** Their job, for its own line under the name, or null when none is on record. */
			job: Job | null;
			/** Only the job explains the match, so the row says *Job* (docs/dev/02 §2.9). */
			foundByJob: boolean;
			href: string;
	  }
	| { kind: 'search'; id: 'search'; label: string; icon: IconName; href: string }
	/** A gift, to-do or moment the search found (docs/dev/02 §2.9); `line` is its second line, `veilId` a private moment's veil (§2.10.1). */
	| {
			kind: 'hit';
			id: string;
			label: string;
			line: string;
			icon: IconName;
			href: string;
			veilId: string | null;
	  };

type PersonRow = Extract<PaletteRow, { kind: 'person' }>;

/** A row a search for people yields: a person, or the way into full search. Each goes somewhere. */
export type PersonSearchRow = Extract<PaletteRow, { kind: 'person' | 'search' }>;

/** Most people shown at once; the query narrows the rest. */
export const PALETTE_PEOPLE_LIMIT = 6;

/** Most recently opened people offered before anything is typed. */
export const PALETTE_RECENT_LIMIT = 5;

/** The muted line of an untyped palette. */
export function paletteHint(people: readonly PalettePerson[]): MessageKey {
	return people.length === 0 ? 'components.palette.hintEmpty' : 'components.palette.hint';
}

/** The rows Stella offers on top of the people, in the viewer's language. */
export interface PaletteLabels {
	/** Each command's label, by its id. */
	commands: Readonly<Record<string, string>>;
	/** The last row of a non-empty query: "Search everything for …". */
	searchEverything: (query: string) => string;
	/** *Add “…” as a new person*, offered where nobody matches the typed name. */
	addAsPerson: (name: string) => string;
	/** *Ask Stella: “…”*, only where the household has an assistant (docs/dev/02 §2.28.8). */
	ask?: { label: (query: string) => string; href: (query: string) => string };
}

/** The viewer's wording for the rows, from the translator. */
export function paletteLabels(
	t: Translate,
	commands: readonly PaletteCommand[],
	ask?: { href: (query: string) => string }
): PaletteLabels {
	return {
		commands: Object.fromEntries(commands.map((command) => [command.id, command.label(t)])),
		searchEverything: (q) => t('components.palette.searchEverything', { query: q }),
		addAsPerson: (name) => t('components.palette.addAsPerson', { name }),
		ask: ask && { label: (q) => t('components.palette.askStella', { query: q }), href: ask.href }
	};
}

/** The heading a run of rows sits under; *records* are the gifts, to-dos and moments the search found, *nomatch* the offers when nothing matched. */
export type SectionGroup = PaletteGroup | 'records' | 'nomatch';

/** A run of rows under one heading; `group` is null where the palette shows no headings. */
export interface PaletteSection {
	group: SectionGroup | null;
	rows: PaletteRow[];
	/** The line under the *records* heading while the search runs or could not run. */
	notice?: 'searching' | 'failed' | null;
}

/** Ask, Add and the full search: what a typed query always offers after the matches. */
const isOffer = (row: PaletteRow): boolean =>
	row.kind === 'search' || (row.kind === 'action' && (row.id === 'ask' || row.id === ADD_ID));

/** The typed query's rows as the finder shows them: matches, then what the search found, then the offers; or only the offers once nothing matched at all. */
function typedSections(rows: PaletteRow[], quick: QuickState): PaletteSection[] {
	const hits = rows.filter((row) => row.kind === 'hit');
	const lead = rows.filter((row) => row.kind !== 'hit' && !isOffer(row));
	const offers = rows.filter(isOffer);
	if (hits.length === 0 && lead.length === 0 && quick.status === 'ready') {
		return [{ group: 'nomatch', rows: offers }];
	}
	const notice =
		quick.status === 'loading' ? 'searching' : quick.status === 'failed' ? 'failed' : null;
	if (hits.length === 0 && notice === null) return [{ group: null, rows }];
	return [
		...(lead.length ? [{ group: null, rows: lead }] : []),
		{ group: 'records' as const, rows: hits, notice },
		...(offers.length ? [{ group: null, rows: offers }] : [])
	];
}

/** Only an empty palette at its start is grouped, its people being the recently opened ones; a typed query is one ranked list, with the finder's hits under their own heading, a second step lists people alone. */
export function paletteSections(
	rows: PaletteRow[],
	commands: readonly PaletteCommand[],
	query: string,
	step: PaletteStep = START,
	quick?: QuickState
): PaletteSection[] {
	const groupOf = new Map(commands.map((command) => [command.id, command.group]));
	if (query.trim() !== '' && step === START && quick) return typedSections(rows, quick);
	if (query.trim() !== '' || step !== START) return rows.length ? [{ group: null, rows }] : [];
	const sections: PaletteSection[] = [];
	for (const row of rows) {
		const group = row.kind === 'person' ? 'recent' : (groupOf.get(row.id) ?? null);
		const last = sections.at(-1);
		if (last && last.group === group) last.rows.push(row);
		else sections.push({ group, rows: [row] });
	}
	return sections;
}

/** Where each person of a command's second step leads. */
function personPathOf(
	commands: readonly PaletteCommand[],
	step: PaletteStep
): (contactId: string) => string {
	const command = commands.find((c) => 'step' in c && c.step === step);
	if (!command || !('personPath' in command)) throw new Error(`No palette command asks "${step}".`);
	return command.personPath;
}

/** The rows for a query, in the order they are shown. */
export function paletteRows(
	query: string,
	people: PalettePerson[],
	commands: readonly PaletteCommand[],
	labels: PaletteLabels,
	/** What the namesake line falls back on, by person (docs/dev/02 §2.2.3). */
	contexts: ReadonlyMap<string, PersonContext> = new Map(),
	step: PaletteStep = START,
	/** Whom the member opened last, newest first; shown before anything is typed. */
	recent: readonly string[] = [],
	/** What the search found for the typed query, once asked. */
	quick?: QuickState
): PaletteRow[] {
	const q = query.trim();
	if (step !== START) {
		// Only whom it is for: a name nobody matches has no form to land on.
		const pathOf = personPathOf(commands, step);
		return personSearchRows(q, people, labels.searchEverything, contexts, {
			listAllWhenEmpty: true
		})
			.filter((row) => row.kind === 'person')
			.map((row) => ({ ...row, href: pathOf(row.id) }));
	}

	const rows: PaletteRow[] = q === '' ? recentPersonRows(recent, people, contexts) : [];
	for (const action of commands) {
		const label = labels.commands[action.id];
		if (label === undefined) throw new Error(`No palette label for the command "${action.id}".`);
		if (q !== '' && !foldAction(label).includes(foldAction(q))) continue;
		const { id, icon } = action;
		rows.push(
			'href' in action
				? { kind: 'action', id, label, icon, href: action.href }
				: { kind: 'step', id, label, icon, step: action.step }
		);
	}

	const found = personSearchRows(q, people, labels.searchEverything, contexts);
	// A question goes to the assistant just before the full search, the other way to look.
	const ask: PaletteRow[] =
		q && labels.ask
			? [
					{
						kind: 'action',
						id: 'ask',
						label: labels.ask.label(q),
						icon: 'sparkle',
						href: labels.ask.href(q)
					}
				]
			: [];
	const matched = found.filter((r) => r.kind === 'person');
	// Nobody matched: the typed name may be somebody new.
	const add: PaletteRow[] =
		q && matched.length === 0 && isNameWorthCreating(q)
			? [
					{
						kind: 'action',
						id: ADD_ID,
						label: labels.addAsPerson(q),
						icon: 'add',
						href: newPersonHref({ name: q })
					}
				]
			: [];
	rows.push(
		...matched,
		...(quick?.status === 'ready' ? hitRows(quick.hits) : []),
		...ask,
		...add,
		...found.filter((r) => r.kind === 'search')
	);
	return rows;
}

const ADD_ID = 'add-as-person';

const HIT_ICONS = { gift: 'gift', todo: 'todo', moment: 'note' } as const;

/** Gifts, then to-dos, then moments, each with its own icon. */
function hitRows(hits: QuickState['hits']): PaletteRow[] {
	const rowsOf = (
		type: 'gift' | 'todo' | 'moment',
		list: (QuickHit & Partial<QuickMoment>)[]
	): PaletteRow[] =>
		list.map((hit) => ({
			kind: 'hit',
			id: `${type}-${hit.id}`,
			label: hit.title,
			line: hit.line,
			icon: HIT_ICONS[type],
			href: hit.href,
			veilId: hit.visibility === 'private' ? `journal:${hit.id}` : null
		}));
	return [
		...rowsOf('gift', hits.gifts),
		...rowsOf('todo', hits.todos),
		...rowsOf('moment', hits.moments)
	];
}

/** The recently opened people still among `people`: a removed or archived one is skipped. */
function recentPersonRows(
	recent: readonly string[],
	people: PalettePerson[],
	contexts: ReadonlyMap<string, PersonContext>
): PersonRow[] {
	const byId = new Map(people.map((p) => [p.id, p]));
	const namesakes = tellApart(people, contexts);
	return recent
		.flatMap((id) => byId.get(id) ?? [])
		.slice(0, PALETTE_RECENT_LIMIT)
		.map((person) => personRow(person, '', namesakes));
}

function personRow(
	p: PalettePerson,
	q: string,
	namesakes: ReadonlyMap<string, Distinction>
): PersonRow {
	const description = p.description?.trim() || null;
	return {
		kind: 'person',
		id: p.id,
		label: p.displayName,
		avatarPhotoId: p.avatarPhotoId,
		description,
		distinction: description ? null : (namesakes.get(p.id) ?? null),
		formerly: foundByFormerName(p, q),
		job: jobOf(p),
		foundByJob: foundByJob({ ...p, description: null }, q),
		href: `/contacts/${p.id}`
	};
}

/** People whose name matches, then a way into full search. */
export function personSearchRows(
	query: string,
	people: PalettePerson[],
	searchEverything: PaletteLabels['searchEverything'],
	contexts: ReadonlyMap<string, PersonContext> = new Map(),
	/** A command's second step shows people before anything is typed. */
	{ listAllWhenEmpty = false }: { listAllWhenEmpty?: boolean } = {}
): PersonSearchRow[] {
	const q = query.trim();
	if (q === '' && !listAllWhenEmpty) return [];

	const namesakes = tellApart(people, contexts);
	const rows: PersonSearchRow[] = people
		// Matched by name and job; the description is shown, not searched — full search reads it.
		.map((record) => ({ ...record, description: null, record }))
		.filter((p) => matchesQuery(p, q))
		.sort((a, b) => Number(startsWithQuery(b, q)) - Number(startsWithQuery(a, q)))
		.slice(0, PALETTE_PEOPLE_LIMIT)
		.map(({ record }) => personRow(record, q, namesakes));

	if (q !== '') {
		rows.push({
			kind: 'search',
			id: 'search',
			label: searchEverything(q),
			icon: 'search',
			href: `/search?q=${encodeURIComponent(q)}`
		});
	}
	return rows;
}
