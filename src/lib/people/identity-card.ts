// The identity card (docs/dev/05 §5.5): facts edited where read, and one quiet button for what is missing.

import { compareMonthDay, dayParts } from '#lib/dates/calendar.js';
import { estimatedAge } from '#lib/dates/partial-date.js';
import type { Translate } from '#lib/i18n/translate.js';

/** A fact the card states, in the order it states them. */
export type IdentityFact =
	'birthday' | 'died' | 'dates' | 'address' | 'job' | 'lastContact' | 'circles';

/** A row below the facts: what has no fact of its own (*How we met* is the card's, not a rule's). */
export type ProfileRow = 'contact' | 'tags';

/** What the record can hold nothing of: behind the quiet button until pressed, then a slot or empty row. */
export type Fillable = 'birthday' | 'address' | 'job' | 'circles' | 'contact' | 'tags';

/** What the quiet button names; an empty *Contact* row stands in for a phone and an email. */
export type Missing = 'address' | 'birthday' | 'job' | 'phone' | 'email' | 'tags' | 'circles';

const FACT_ORDER: readonly IdentityFact[] = [
	'birthday',
	'died',
	'dates',
	'address',
	'job',
	'lastContact',
	'circles'
];
const ROW_ORDER: readonly ProfileRow[] = ['contact', 'tags'];
const FILLABLE: readonly Fillable[] = ['birthday', 'address', 'job', 'circles', 'contact', 'tags'];
/** Where they live and their birthday first, circles last. */
const MISSING_ORDER: readonly { missing: Missing; for: Fillable }[] = [
	{ missing: 'address', for: 'address' },
	{ missing: 'birthday', for: 'birthday' },
	{ missing: 'job', for: 'job' },
	{ missing: 'phone', for: 'contact' },
	{ missing: 'email', for: 'contact' },
	{ missing: 'tags', for: 'tags' },
	{ missing: 'circles', for: 'circles' }
];

const isFillable = (fact: IdentityFact | ProfileRow): fact is Fillable =>
	(FILLABLE as readonly string[]).includes(fact);

/** The facts held, rows without a fact, and one quiet button for anything empty, as six invitations read as a form. */
export function identityLayout(
	holds: Record<Exclude<IdentityFact, 'dates'> | ProfileRow | 'otherDates', boolean>,
	{
		revealed = false,
		kept = [],
		editingDates = false
	}: {
		/** Whether the quiet button was pressed, so the empty facts and rows are on the card too. */
		revealed?: boolean;
		/** One just emptied stays as a slot, or it would take its own Undo with it. */
		kept?: readonly Fillable[];
		/** Keeps the birthday's place while the dates' editor is open. */
		editingDates?: boolean;
	} = {}
): {
	facts: { name: IdentityFact; slot: boolean }[];
	rows: ProfileRow[];
	/** What the quiet button names; empty once pressed, or with nothing left to add. */
	behindAddMore: Missing[];
	/** What the card lists right now that could be emptied, for the caller to keep. */
	listed: Fillable[];
} {
	const held = (name: IdentityFact | ProfileRow) =>
		name === 'dates' ? holds.otherDates : holds[name];
	const waiting = (name: Fillable) => revealed || kept.includes(name);
	const onCard = (name: IdentityFact | ProfileRow) =>
		held(name) || (isFillable(name) && waiting(name));

	const facts = FACT_ORDER.filter(
		(name) =>
			onCard(name) ||
			(name === 'birthday' && editingDates && !holds.otherDates && !holds.birthday && !holds.died)
	).map((name) => ({ name, slot: !held(name) }));
	const rows = ROW_ORDER.filter(onCard);
	const behindAddMore = revealed
		? []
		: MISSING_ORDER.filter((entry) => !holds[entry.for] && !kept.includes(entry.for)).map(
				(entry) => entry.missing
			);
	return {
		facts,
		rows,
		behindAddMore,
		listed: FILLABLE.filter(onCard)
	};
}

/** The quiet button, naming what it holds: "Add address, phone, email …" (three at most). */
export function addMoreLabel(behind: readonly Missing[], t: Translate): string {
	const named = behind
		.slice(0, 3)
		.map((missing) => t(`contact.identity.missing.${missing}`))
		.join(', ');
	return t('contact.identity.addThings', {
		things: behind.length > 3 ? `${named} …` : named
	});
}

/** Whole years from a `YYYY-MM-DD` birth day to `today`; null without a year or before birth. */
export function ageOn(birthDate: string, today: string): number | null {
	const birth = dayParts(birthDate);
	const now = dayParts(today);
	if (birth === null || birth.year === null || now === null || now.year === null) return null;
	const age = now.year - birth.year - (compareMonthDay(now, birth) < 0 ? 1 : 0);
	return age >= 0 ? age : null;
}

/** A day (with an age when the year is known), or an estimated year as an age; a deceased person has no age. */
export type BirthdayFact =
	| { kind: 'day'; date: string; age: number | null; estimatedAge: number | null }
	| { kind: 'estimate'; year: string; age: number | null }
	| null;

/** A birthday among the dates wins over the profile's. */
export function birthdayFact(
	record: {
		derivedBirthday: string | null;
		estimatedBirthYear: string | null;
		isDeceased: boolean;
		dates: readonly { kind: string; date: string }[];
	},
	today: string
): BirthdayFact {
	const day = record.dates.find((date) => date.kind === 'birthday')?.date ?? record.derivedBirthday;
	const estimate =
		record.estimatedBirthYear && !record.isDeceased
			? estimatedAge(record.estimatedBirthYear, today)
			: null;
	if (day) {
		const age = record.isDeceased ? null : ageOn(day, today);
		return { kind: 'day', date: day, age, estimatedAge: dayParts(day)?.year ? null : estimate };
	}
	if (record.estimatedBirthYear) {
		return { kind: 'estimate', year: record.estimatedBirthYear, age: estimate };
	}
	return null;
}

/** Every other date as its own fact; a second birthday stands here. */
export function otherDateFacts<
	Date extends { id: string; kind: string; label: string | null; date: string }
>(
	dates: readonly Date[],
	today: string
): { id: string; kind: string; label: string | null; date: string; years: number | null }[] {
	const birthday = dates.find((date) => date.kind === 'birthday');
	return dates
		.filter((date) => date !== birthday)
		.map(({ id, kind, label, date }) => ({ id, kind, label, date, years: ageOn(date, today) }));
}

/** How this person came into the household's life, as one line, or null when nothing says. */
export function metLine(contact: {
	howWeMet: string | null;
	metPlace: string | null;
	metDate: string | null;
}): string | null {
	const parts = [contact.howWeMet, contact.metPlace, contact.metDate].filter(Boolean);
	return parts.length > 0 ? parts.join(' · ') : null;
}

/** A map search for an address line; shown as a link that opens in a new tab. */
export function mapHref(line: string): string {
	return `https://www.openstreetmap.org/search?query=${encodeURIComponent(line)}`;
}

/** Where they live: every address among the contact details, each on one line. */
export function addressLines(
	fields: readonly { id: string; kind: string; label: string | null; value: string }[]
): { id: string; label: string | null; line: string }[] {
	return fields
		.filter((field) => field.kind === 'address')
		.map((field) => ({
			id: field.id,
			label: field.label,
			line: field.value
				.split('\n')
				.map((line) => line.trim())
				.filter(Boolean)
				.join(', ')
		}));
}

/** The confirm step a page opens on its own (merge from *same person?*, or a refused merge or delete); re-read on client navigation so an open step never follows the reader to another person. */
export function initialPanel(
	mergeTargetId: string | null,
	isAdmin: boolean,
	deleteRefused = false
): 'archive' | 'merge' | 'delete' | null {
	if (!isAdmin) return null;
	if (deleteRefused) return 'delete';
	return mergeTargetId !== null ? 'merge' : null;
}

/** An entry of the card's ⋯ menu, or the line between the two groups. */
export type RecordMenuEntry =
	| 'logContact'
	| 'brief'
	| 'divider'
	| 'thisIsMe'
	| 'notMe'
	| 'tracePath'
	| 'died'
	| 'archive'
	| 'restore'
	| 'merge'
	| 'delete';

/** Touchpoint and brief first, then record actions (docs/dev/02 §2.2, §2.1.3); merge and delete are an admin's, the connection question needs another member. */
export function recordMenu(viewer: {
	isAdmin: boolean;
	archived: boolean;
	isSelf: boolean;
	canTracePath: boolean;
}): RecordMenuEntry[] {
	const entries: RecordMenuEntry[] = [
		'logContact',
		'brief',
		'divider',
		viewer.isSelf ? 'notMe' : 'thisIsMe'
	];
	if (viewer.canTracePath) entries.push('tracePath');
	// The label is the same whether or not a death is on record, so the menu never changes shape (docs/dev/concepts/person-death.md §3).
	entries.push('died', viewer.archived ? 'restore' : 'archive');
	if (viewer.isAdmin) entries.push('merge', 'delete');
	return entries;
}

const EDIT_PARAM = 'edit';

/** The person's page with the dates editor open, to estimate a birth year (docs/dev/02 §2.25.8). */
export function datesEditorPath(contactId: string): string {
	return `/contacts/${contactId}?${EDIT_PARAM}=dates`;
}

/** Whether a page address asks for the dates editor (`datesEditorPath`). */
export function asksForDatesEditor(url: { searchParams: Pick<URLSearchParams, 'get'> }): boolean {
	return url.searchParams.get(EDIT_PARAM) === 'dates';
}

const DIED_PARAM = 'died';

/** The dates editor with the death form open, or the recorded line in view when a death is on record. */
export function deathEditorPath(contactId: string): string {
	return `${datesEditorPath(contactId)}&${DIED_PARAM}=1`;
}

/** Whether a page address asks for the death form (`deathEditorPath`). */
export function asksForDeath(url: { searchParams: Pick<URLSearchParams, 'get'> }): boolean {
	return asksForDatesEditor(url) && url.searchParams.get(DIED_PARAM) === '1';
}

export interface HoldingPartner {
	kind: 'marriage' | 'partnership';
	name: string;
}

/** The partnership a death would end, as the hint on the death form and the review card name it. */
export function holdingPartner(
	ties: readonly {
		typeKey: string;
		status: string;
		otherDisplayName: string;
		otherIsDeceased?: boolean;
	}[]
): HoldingPartner | null {
	const holding = ties.filter(
		(tie) =>
			tie.status === 'current' &&
			!tie.otherIsDeceased &&
			(tie.typeKey === 'spouse' || tie.typeKey === 'partner')
	);
	const found = holding.find((tie) => tie.typeKey === 'spouse') ?? holding[0];
	if (!found) return null;
	return {
		kind: found.typeKey === 'spouse' ? 'marriage' : 'partnership',
		name: found.otherDisplayName
	};
}
