import {
	buildStockPrompt,
	readStockAnswer,
	settleStockMatches,
	type PromptItem,
	type PromptPerson,
	type StockPromptInput
} from '../../../assistant/stock-prompt';
import { fitsPerson } from '../../../gifts/stock-fit';
import { stockPick, suggestedOccasion } from '../../../gifts/stock-pick';
import type { StockOccasion } from '../../../gifts/stock-assign';
import type { StockSuggestions } from '../../../gifts/stock-suggest';
import type { Locale } from '../../../i18n/locales';
import type { Viewer } from '../../access/visibility';
import { abortFailure, AssistantAnswerUnreadableError, type LanguageModel } from './ports';
import {
	candidates,
	factsFor,
	peopleOfferedFor,
	stockOf,
	type Candidate,
	type Known,
	type StockReadDeps
} from './stock-reads';

// *Who could this suit?* and *Ask the assistant* (docs/dev/02 §2.28.18): one call over what the member shares with the household; nothing is written, stored or logged.

const ITEMS_MOST = 30;

export interface StockSuggestDeps {
	model: LanguageModel;
	reads: StockReadDeps;
	/** A new signal that fires when one request's time is up. */
	deadline: () => AbortSignal;
}

export interface StockSuggestInput {
	/** The item to find people for, or the person to find items for. */
	stockId?: string;
	personId?: string;
	/** Today in the household zone, `YYYY-MM-DD`. */
	today: string;
	language: Locale;
	/** Fires when the browser gives the request up. */
	signal: AbortSignal;
}

interface OfferedPerson extends PromptPerson {
	person: Candidate;
}
interface OfferedItem extends PromptItem {
	id: string;
}
interface Offer extends Pick<StockPromptInput, 'subject'> {
	people: OfferedPerson[];
	items: OfferedItem[];
	occasionOf(person: Candidate, said: StockOccasion | null): ReturnType<typeof suggestedOccasion>;
	/** The day an age counts on. */
	ageDay(occasionOn: string | null): string;
}

/** Everyone under a first name alone, and only what the household shares of them: a reason is read by whoever looks at the screen too. */
async function sharedPeople(deps: StockSuggestDeps, viewer: Viewer): Promise<Known> {
	const known = await candidates(deps.reads, viewer);
	return {
		...known,
		names: new Map(
			known.directory.map(({ id, firstName, displayName }) => [
				id,
				firstName?.trim() || displayName.trim().split(/\s+/)[0]!
			])
		),
		people: known.people.map((person) => ({
			...person,
			gifts: person.gifts.filter((gift) => gift.visibility === 'shared')
		}))
	};
}

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whole words only, so *Muster* leaves *Musterung* alone. */
const wordsOf = (text: string) =>
	new RegExp(`(?<![\\p{L}\\p{N}])${literal(text)}(?![\\p{L}\\p{N}])`, 'gu');

/** Takes the last names out of a note: *Nina Probst* reads *Nina*, and *Probst* alone *…*. */
function firstNamesOnly({ directory, names }: Known): (text: string) => string {
	const firstNames = new Set(names.values());
	const whole = directory.flatMap(({ id, displayName, firstName, lastName }) =>
		[displayName, firstName && lastName ? `${firstName} ${lastName}` : ''].map(
			(full): [string, string] => [full.trim(), names.get(id)!]
		)
	);
	const alone = directory.map(({ lastName }): [string, string] => [lastName?.trim() ?? '', '…']);
	const swaps = [
		...whole.sort(([a], [b]) => b.length - a.length),
		...alone.sort(([a], [b]) => b.length - a.length)
	]
		.filter(([said]) => said !== '' && !firstNames.has(said))
		.map(([said, instead]): [RegExp, string] => [wordsOf(said), instead]);
	return (text) => swaps.reduce((told, [said, instead]) => told.replace(said, () => instead), text);
}

/** What the model is offered; null for an item or a person the member cannot match. */
async function offerOf(
	deps: StockSuggestDeps,
	viewer: Viewer,
	{ stockId, personId, today }: StockSuggestInput
): Promise<Offer | null> {
	const known = await sharedPeople(deps, viewer);
	const plain = firstNamesOnly(known);
	const entries = await stockOf(deps.reads, viewer);
	const told = async (person: Candidate): Promise<OfferedPerson> => {
		const facts = await factsFor(deps.reads, viewer, known, person, today);
		return { ...facts, name: facts.firstName, notes: facts.notes.map(plain), person };
	};
	const offered = (
		{ id, title, note, ageFrom, ageTo, value }: (typeof entries)[number],
		givenOn: string | null
	): OfferedItem => ({
		...{ id, title, ageFrom, ageTo, value, givenOn },
		note: note === null ? null : plain(note)
	});

	if (stockId !== undefined) {
		const entry = entries.find((one) => one.id === stockId);
		if (!entry) return null;
		const people = entry.free > 0 ? peopleOfferedFor(known, entry, today) : [];
		return {
			subject: 'item',
			people: await Promise.all(people.map(told)),
			items: [offered(entry, null)],
			occasionOf: (person, said) => suggestedOccasion(person, said, today),
			ageDay: (on) => on ?? today
		};
	}
	const person = known.people.find((one) => one.id === personId);
	if (!person) return null;
	// The picker's own list and occasion, so a suggestion agrees with the rows above it; only what is private to the member is not told.
	const pick = stockPick(
		entries.filter((one) => one.visibility === 'shared'),
		{ ...person, own: false, gone: false },
		person.gifts.filter((gift) => gift.state === 'given'),
		today
	)!;
	return {
		subject: 'person',
		people: [await told(person)],
		items: [...pick.fitting, ...pick.others]
			.slice(0, ITEMS_MOST)
			.map((item) => offered(item, item.givenOn)),
		occasionOf: () => suggestedOccasion(person, null, today),
		ageDay: () => pick.next?.on ?? today
	};
}

export async function suggestForStock(
	deps: StockSuggestDeps,
	viewer: Viewer,
	input: StockSuggestInput
): Promise<StockSuggestions | null> {
	const { today, language } = input;
	const signal = AbortSignal.any([input.signal, deps.deadline()]);
	const offer = await offerOf(deps, viewer, input);
	if (!offer) return null;
	const { subject, people, items, occasionOf, ageDay } = offer;
	if (people.length === 0 || items.length === 0) return { cards: [], leftOut: 0 };
	if (signal.aborted) throw abortFailure(signal);

	const prompt = buildStockPrompt({ subject, people, items, today, language });
	const reading = readStockAnswer(await deps.model.complete({ ...prompt, signal }));
	if (!reading) throw new AssistantAnswerUnreadableError();
	const { cards, leftOut } = settleStockMatches(reading, { people, items }, (one, item, said) =>
		fitsPerson(item, one.person, ageDay(occasionOf(one.person, said).on))
	);
	return {
		cards: cards.map(({ person: { person }, item, reason, occasion }) => ({
			contactId: person.id,
			stockItemId: item.id,
			reason,
			...occasionOf(person, occasion)
		})),
		leftOut
	};
}
