import * as v from 'valibot';
import { cut } from '../../../assistant/ask-records';
import { ARGUMENTS_NOT_FITTING, type ToolCall } from '../../../assistant/tools';
import { partialDateOfDay } from '../../../dates/partial-date';
import { daysBetween } from '../../../dates/month';
import { holdersOf, STOCK_OCCASIONS, stockWhen } from '../../../gifts/stock-assign';
import { itemsFor, peopleFor } from '../../../gifts/stock-fit';
import { mentionSnippet } from '../../../mentions/snippet';
import { ageOn } from '../../../when/resolve';
import type { Viewer } from '../../access/visibility';
import type { ContactDirectoryReads } from '../contacts/directory';
import type { GiftRepository } from '../gifts/gifts';
import { entryOf, type StockRepository } from '../gifts/stock';
import type { NoteRepository } from '../notes/notes';
import type { RelationshipTieReads } from '../relationships/relationships';
import type { OwnPersonReads } from '../shared/idea-on-person';
import type { PersonFactReads } from './person-fact-reads';

// `list_stock` and `suggest_stock` (docs/dev/02 §2.28.14): what a client's own model matches with, read as the member; Stella calls no model here.

export interface StockReadDeps {
	stock: Pick<StockRepository, 'listVisibleTo' | 'findVisibleTo' | 'piecesVisibleTo'>;
	directory: Pick<ContactDirectoryReads, 'listVisibleTo'>;
	ownPeople: Pick<OwnPersonReads, 'membersOwnPeople'>;
	gifts: Pick<GiftRepository, 'listForContactVisibleTo'>;
	notes: Pick<NoteRepository, 'listForContactVisibleTo'>;
	ties: Pick<RelationshipTieReads, 'listForContactVisibleTo'>;
	facts: PersonFactReads;
}

/** How many more the household gives to are offered beside the shortlist, and in all. */
const MORE_MOST = 12;
const PEOPLE_MOST = 20;
const LISTED_MOST = 5;
const NOTE_LIMIT = 200;
const GIVEN_YEARS = 3;

type Occasion = (typeof STOCK_OCCASIONS)[number];

const Words = v.pipe(v.string(), v.trim(), v.minLength(1));
const NOT_FITTING = { error: ARGUMENTS_NOT_FITTING };
const StockArgs = v.object({
	free: v.optional(v.boolean(), false),
	full: v.optional(v.boolean(), false)
});
const SuggestSchema = v.pipe(
	v.object({
		stockId: v.optional(Words),
		personId: v.optional(Words),
		occasion: v.optional(v.picklist(STOCK_OCCASIONS))
	}),
	v.check((args) => (args.stockId === undefined) !== (args.personId === undefined))
);

/** Every item the member sees, with the pieces they see. */
export async function stockOf(deps: StockReadDeps, viewer: Viewer) {
	const reads = await deps.stock.listVisibleTo(viewer);
	const pieces = await deps.stock.piecesVisibleTo(
		viewer,
		reads.map(({ item }) => item.id)
	);
	return reads.map((read) => entryOf(read, pieces));
}
type Entry = Awaited<ReturnType<typeof stockOf>>[number];

/** `whole` hands out the description uncut. */
const itemView = (entry: Entry, whole: boolean) => ({
	id: entry.id,
	title: entry.title,
	note: entry.note,
	count: entry.count,
	free: entry.free,
	ageFrom: entry.ageFrom,
	ageTo: entry.ageTo,
	place: entry.storedAt,
	value: entry.value,
	boughtOn: entry.boughtOn,
	boughtAt: entry.boughtAt,
	ean: entry.ean,
	addedOn: entry.addedOn,
	description:
		whole || entry.description === null ? entry.description : cut(entry.description, NOTE_LIMIT),
	pieces: entry.pieces.map(({ contactId, giftId }) => ({ personId: contactId, id: giftId }))
});

export async function listStock(
	deps: StockReadDeps,
	viewer: Viewer,
	freeOnly: boolean,
	whole: boolean
) {
	const entries = await stockOf(deps, viewer);
	const shown = entries.filter((one) => !freeOnly || one.free > 0);
	return { items: shown.map((one) => itemView(one, whole)) };
}

/** Everyone the member may give to: not the reader's own person, not somebody departed. */
export async function candidates(deps: StockReadDeps, viewer: Viewer) {
	const [directory, own] = await Promise.all([
		deps.directory.listVisibleTo(viewer),
		deps.ownPeople.membersOwnPeople(viewer.householdId)
	]);
	const names = new Map(directory.map((one) => [one.id, one.firstName ?? one.displayName]));
	const found = await Promise.all(
		directory
			.filter((one) => !own.some((o) => o.memberId === viewer.id && o.contactId === one.id))
			.map(async ({ id, recordedBirth, birthYearEstimate }) => {
				const [person, facts, gifts] = await Promise.all([
					deps.facts.recordedPerson(viewer, id),
					deps.facts.recordedFacts(viewer, id),
					deps.gifts.listForContactVisibleTo(viewer, id)
				]);
				return person && !person.deceased
					? [{ id, recordedBirth, birthYearEstimate: birthYearEstimate ?? null, facts, gifts }]
					: [];
			})
	);
	return { people: found.flat(), names, own, directory };
}
export type Candidate = Awaited<ReturnType<typeof candidates>>['people'][number];
export type Known = Awaited<ReturnType<typeof candidates>>;

const givenLately = ({ gifts }: Candidate, today: string) => {
	const since = `${Number(today.slice(0, 4)) - GIVEN_YEARS}${today.slice(4)}`;
	return gifts.filter((one) => one.state === 'given' && (one.givenOn ?? '') >= since);
};

function ageOf(
	{ recordedBirth, birthYearEstimate }: Candidate,
	today: string
): number | string | null {
	if (recordedBirth === null) return null;
	const day = partialDateOfDay(recordedBirth);
	const year = day?.precision === 'month_day' ? birthYearEstimate : day ? null : recordedBirth;
	if (day && year === null) return ageOn(day, today);
	return year ? `about ${Number(today.slice(0, 4)) - Number(year)}` : null;
}

/** The soonest birthday or Christmas, or the one asked for. */
function nextOccasion({ recordedBirth }: Candidate, today: string, asked: Occasion | undefined) {
	const birth = recordedBirth ? partialDateOfDay(recordedBirth) : null;
	return (
		(asked ? [asked] : (['birthday', 'christmas'] as const))
			.flatMap((occasion) => {
				const on = stockWhen(occasion, birth, today)?.on;
				return on ? [{ occasion, on, inDays: daysBetween(today, on) }] : [];
			})
			.sort((a, b) => a.on.localeCompare(b.on))[0] ?? null
	);
}

/** What a member's own person calls them: *daughter of Anna*. */
async function kinshipOf(deps: StockReadDeps, viewer: Viewer, known: Known, id: string) {
	const said = await Promise.all(
		known.own.map(async ({ contactId }) => {
			const ties = await deps.ties.listForContactVisibleTo(viewer, contactId);
			const name = known.names.get(contactId);
			return ties
				.filter((tie) => tie.otherContactId === id && name)
				.map((tie) => `${tie.label.toLowerCase()} of ${name}`);
		})
	);
	return [...new Set(said.flat())];
}

/** What a model is told of one person. */
export async function factsFor(
	deps: StockReadDeps,
	viewer: Viewer,
	known: Known,
	person: Candidate,
	today: string,
	occasion?: Occasion
) {
	const notes = await deps.notes.listForContactVisibleTo(viewer, person.id);
	return {
		personId: person.id,
		firstName: known.names.get(person.id) ?? '',
		age: ageOf(person, today),
		next: nextOccasion(person, today, occasion),
		kinship: await kinshipOf(deps, viewer, known, person.id),
		ideas: person.gifts
			.filter((one) => one.state === 'idea')
			.slice(0, LISTED_MOST)
			.map((one) => one.title),
		given: givenLately(person, today)
			.slice(0, LISTED_MOST)
			.map((one) => one.title),
		school: person.facts.school,
		// The member's own private notes stay with them.
		notes: notes
			.filter((one) => one.visibility === 'shared')
			.sort((a, b) => b.createdAt - a.createdAt)
			.slice(0, LISTED_MOST)
			.map((one) => mentionSnippet(one.body, (id) => known.names.get(id) ?? null, NOTE_LIMIT))
	};
}

export interface SuggestArgs {
	stockId?: string | undefined;
	personId?: string | undefined;
	occasion?: Occasion | undefined;
}

/** Whom an item is weighed for: its shortlist, then who was given something lately; nobody holding an open piece. */
export function peopleOfferedFor(
	known: Pick<Known, 'people'>,
	entry: Entry,
	today: string,
	occasion?: Occasion
): Candidate[] {
	const holders = holdersOf(entry.pieces);
	const free = known.people.filter((one) => !holders.includes(one.id));
	const fits = peopleFor(
		entry,
		free.map((person) => ({
			id: person.id,
			recordedBirth: person.recordedBirth,
			birthYearEstimate: person.birthYearEstimate,
			own: false,
			gone: false,
			holds: false,
			person
		})),
		today,
		occasion === 'birthday' || occasion === 'christmas' ? [occasion] : undefined
	).map(({ person }) => person.person);
	const more = free
		.filter((one) => !fits.includes(one) && givenLately(one, today).length > 0)
		.slice(0, MORE_MOST);
	return [...fits, ...more].slice(0, PEOPLE_MOST);
}

async function forItem(
	deps: StockReadDeps,
	viewer: Viewer,
	known: Known,
	entry: Entry,
	today: string,
	occasion: Occasion | undefined
) {
	const chosen = peopleOfferedFor(known, entry, today, occasion);
	return {
		item: itemView(entry, true),
		candidates: await Promise.all(
			chosen.map((one) => factsFor(deps, viewer, known, one, today, occasion))
		)
	};
}

/** For an item the people it could suit, for a person the free items that could suit them; null for an id the member cannot use. */
export async function suggestStock(
	deps: StockReadDeps,
	viewer: Viewer,
	{ stockId, personId, occasion }: SuggestArgs,
	today: string
) {
	const known = await candidates(deps, viewer);
	const entries = await stockOf(deps, viewer);
	if (stockId !== undefined) {
		const entry = entries.find((one) => one.id === stockId);
		return entry ? forItem(deps, viewer, known, entry, today, occasion) : null;
	}
	const person = known.people.find((one) => one.id === personId);
	if (!person) return null;
	const on = nextOccasion(person, today, occasion)?.on;
	const open = entries.filter((one) => !holdersOf(one.pieces).includes(person.id));
	const items = itemsFor(
		person,
		open,
		person.gifts.filter((one) => one.state === 'given'),
		occasion && occasion !== 'now' && on ? on : today
	);
	return {
		person: await factsFor(deps, viewer, known, person, today, occasion),
		items: items.map(({ item, givenOn }) => ({ ...itemView(item, false), givenOn }))
	};
}

export type StockResult =
	Awaited<ReturnType<typeof listStock>> | NonNullable<Awaited<ReturnType<typeof suggestStock>>>;

/** One stock read as a tool call, its arguments checked. */
export async function readStock(
	deps: StockReadDeps,
	viewer: Viewer,
	call: Pick<ToolCall, 'name' | 'arguments'>,
	today: string
): Promise<StockResult | { error: string }> {
	if (call.name === 'list_stock') {
		const args = v.safeParse(StockArgs, call.arguments);
		return args.success ? listStock(deps, viewer, args.output.free, args.output.full) : NOT_FITTING;
	}
	const args = v.safeParse(SuggestSchema, call.arguments);
	if (!args.success) return NOT_FITTING;
	const found = await suggestStock(deps, viewer, args.output, today);
	return found ?? { error: 'No stock item or person the member may match has that id.' };
}
