import { foundByFormerName } from '#lib/people/former-name.js';
import { foundByJob, jobOf, type Job } from '#lib/people/job.js';
import type { IconName } from '#lib/components/ui/icons.js';
import { matchesQuery, startsWithQuery } from '#lib/people/directory.js';
import type { PersonContext } from '#lib/people/context.js';
import type { Translate } from '#lib/i18n/translate.js';
import { tellApart, type Distinction } from '#lib/people/namesakes.js';
import {
	START,
	type PaletteCommand,
	type PaletteGroup,
	type PaletteStep
} from './palette-registry.js';

export type { PaletteGroup, PaletteStep };

// The first row on an empty query is always "Write a moment", so ⌘K then Enter lands in the capture field; notes are not searched; wording comes in as `PaletteLabels`.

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
			/** The line under the name that says who they are, or null when none is on record (docs/dev/02 §2.22.1). */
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
	| { kind: 'search'; id: 'search'; label: string; icon: IconName; href: string };

/** A row a search for people yields: a person, or the way into full search. Each goes somewhere. */
export type PersonSearchRow = Extract<PaletteRow, { kind: 'person' | 'search' }>;

/** A row of the home field: a person, the full search, or a list to open. */
export type FinderRow = Extract<PaletteRow, { kind: 'person' | 'search' | 'action' }>;

/** Most people shown at once; the query narrows the rest. */
export const PALETTE_PEOPLE_LIMIT = 6;

/** The rows Stella offers on top of the people, in the viewer's language. */
export interface PaletteLabels {
	/** Each command's label, by its id. */
	commands: Readonly<Record<string, string>>;
	/** The last row of a non-empty query: "Search everything for …". */
	searchEverything: (query: string) => string;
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
		ask: ask && { label: (q) => t('components.palette.askStella', { query: q }), href: ask.href }
	};
}

/** A run of rows under one heading; `group` is null where the palette shows no headings. */
export interface PaletteSection {
	group: PaletteGroup | null;
	rows: PaletteRow[];
}

/** Only an empty palette at its start is grouped; a typed query is one ranked list, a second step lists people alone. */
export function paletteSections(
	rows: PaletteRow[],
	commands: readonly PaletteCommand[],
	query: string,
	step: PaletteStep = START
): PaletteSection[] {
	const groupOf = new Map(commands.map((command) => [command.id, command.group]));
	if (query.trim() !== '' || step !== START) return rows.length ? [{ group: null, rows }] : [];
	const sections: PaletteSection[] = [];
	for (const row of rows) {
		const group = row.kind === 'person' ? 'people' : (groupOf.get(row.id) ?? null);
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
	step: PaletteStep = START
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

	const rows: PaletteRow[] = [];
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

	const found = personSearchRows(q, people, labels.searchEverything, contexts, {
		listAllWhenEmpty: true
	});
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
	rows.push(
		...found.filter((r) => r.kind === 'person'),
		...ask,
		...found.filter((r) => r.kind === 'search')
	);
	return rows;
}

/** The home search field's rows: the household's lists while empty (docs/dev/02 §2.22.1), people once something is typed. */
export function personFinderRows(
	query: string,
	people: PalettePerson[],
	commands: readonly PaletteCommand[],
	labels: PaletteLabels,
	contexts: ReadonlyMap<string, PersonContext> = new Map()
): FinderRow[] {
	if (query.trim() !== '') {
		return personSearchRows(query, people, labels.searchEverything, contexts);
	}
	const finderIds = new Set(
		commands.filter((command) => command.finder).map((command) => command.id)
	);
	return paletteRows('', [], commands, labels).filter(
		(row): row is FinderRow => row.kind === 'action' && finderIds.has(row.id)
	);
}

/** People whose name matches, then a way into full search; the home field has no actions (see `personFinderRows`). */
export function personSearchRows(
	query: string,
	people: PalettePerson[],
	searchEverything: PaletteLabels['searchEverything'],
	contexts: ReadonlyMap<string, PersonContext> = new Map(),
	/** The palette doubles as a jump list, so it shows people before anything is typed. */
	{ listAllWhenEmpty = false }: { listAllWhenEmpty?: boolean } = {}
): PersonSearchRow[] {
	const q = query.trim();
	if (q === '' && !listAllWhenEmpty) return [];

	const namesakes = tellApart(people, contexts);
	const rows: PersonSearchRow[] = people
		// Matched by name and job; the description is shown, not searched — full search reads it.
		// Blanked for the matchers, kept aside for the row's line.
		.map((p) => ({ ...p, description: null, shownDescription: p.description?.trim() || null }))
		.filter((p) => matchesQuery(p, q))
		.sort((a, b) => Number(startsWithQuery(b, q)) - Number(startsWithQuery(a, q)))
		.slice(0, PALETTE_PEOPLE_LIMIT)
		.map((p) => ({
			kind: 'person',
			id: p.id,
			label: p.displayName,
			avatarPhotoId: p.avatarPhotoId,
			description: p.shownDescription,
			distinction: p.shownDescription ? null : (namesakes.get(p.id) ?? null),
			formerly: foundByFormerName(p, q),
			job: jobOf(p),
			foundByJob: foundByJob(p, q),
			href: `/contacts/${p.id}`
		}));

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
