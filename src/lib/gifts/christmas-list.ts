import { addDays } from '../dates/month';

// Who is on the household's Christmas list and where each stands (docs/dev/02 §2.25.18).

export type ListState = 'nothing' | 'toBuy' | 'ready';

export interface ChristmasPerson {
	contactId: string;
	state: ListState;
	ideas: number;
	bought: number;
}

export interface ChristmasInput {
	/** The coming 24 December, ISO. */
	eve: string;
	entries: readonly { contactId: string; onList: boolean }[];
	/** The open gifts filed under `eve`. */
	planned: readonly { contactId: string; state: 'idea' | 'bought' }[];
	/** Given gifts whose occasion is Christmas. */
	lastGiven: readonly { contactId: string; givenOn: string }[];
}

/** A Christmas gift given this long before the eve still puts a person on the list. */
const LAST_GIVEN_DAYS = 400;

const order: Record<ListState, number> = { nothing: 0, toBuy: 1, ready: 2 };

export function christmasPeople({
	eve,
	entries,
	planned,
	lastGiven
}: ChristmasInput): ChristmasPerson[] {
	const people = new Map<string, ChristmasPerson>();
	const add = (contactId: string) => {
		if (!people.has(contactId))
			people.set(contactId, { contactId, state: 'nothing', ideas: 0, bought: 0 });
	};
	for (const gift of planned) {
		add(gift.contactId);
		const person = people.get(gift.contactId)!;
		if (gift.state === 'bought') person.bought += 1;
		else person.ideas += 1;
	}
	const takenOff = new Set(entries.filter((e) => !e.onList).map((e) => e.contactId));
	for (const entry of entries) if (entry.onList) add(entry.contactId);
	const since = addDays(eve, -LAST_GIVEN_DAYS);
	for (const gift of lastGiven)
		if (gift.givenOn >= since && !takenOff.has(gift.contactId)) add(gift.contactId);
	for (const person of people.values())
		person.state = person.bought > 0 ? 'ready' : person.ideas > 0 ? 'toBuy' : 'nothing';
	return [...people.values()].sort((a, b) => order[a.state] - order[b.state]);
}

export function christmasCounts(people: readonly Pick<ChristmasPerson, 'state'>[]): {
	ready: number;
	toBuy: number;
	nothing: number;
} {
	const count = (state: ListState) => people.filter((p) => p.state === state).length;
	return { ready: count('ready'), toBuy: count('toBuy'), nothing: count('nothing') };
}
