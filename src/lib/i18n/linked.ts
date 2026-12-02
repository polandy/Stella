import type { Translate } from './translate';

// Names are markers the language places in a whole sentence; nothing searches the text for a name, since a person may be called `1`.

/** Someone a sentence names, and the page that is theirs. */
export interface PersonRef {
	id: string;
	name: string;
}

/** One piece of a said sentence: the language's own words, or a person to follow. */
export type Segment = { readonly text: string } | { readonly person: PersonRef };

/** `people` is keyed by the same roles `say` receives, so message parameters and sentence slots are one and the same. */
export interface LinkedSentence<Slot extends string = string> {
	people: Readonly<Partial<Record<Slot, PersonRef>>>;
	say: (names: Record<Slot, string>) => string;
}

/** Like `Phrase`, but its names stay separable after it has been said. */
export type LinkedPhrase<Slot extends string = string> = (t: Translate) => LinkedSentence<Slot>;

// A unit separator: no name, message or translation can carry it.
const MARK = '';
const MARKED = /(\d+)/;
const marked = (slot: number) => `${MARK}${slot}${MARK}`;

/** A person named twice becomes two links to one page; dropping one would make the other read as somebody else. */
export function segmentsOf<Slot extends string>(sentence: LinkedSentence<Slot>): Segment[] {
	const slots = Object.keys(sentence.people) as Slot[];
	const markers = Object.fromEntries(slots.map((slot, index) => [slot, marked(index)]));
	const said = sentence.say(markers as Record<Slot, string>);

	// `split` on a capturing pattern alternates text and captures, so odd places are the slots.
	return said
		.split(MARKED)
		.map((piece, place) => {
			if (piece === '') return null; // A marker at either end leaves an empty edge.
			if (place % 2 === 0) return { text: piece };
			const person = sentence.people[slots[Number(piece)]!];
			return person ? { person } : null;
		})
		.filter((segment): segment is Segment => segment !== null);
}

/** The sentence as it reads, for somewhere that cannot hold a link — a title, a log line. */
export function textOf<Slot extends string>(sentence: LinkedSentence<Slot>): string {
	const slots = Object.keys(sentence.people) as Slot[];
	const names = Object.fromEntries(slots.map((slot) => [slot, sentence.people[slot]!.name]));
	return sentence.say(names as Record<Slot, string>);
}

/** A sentence around a list of people, every name a link; the language joins (`list`) and places (`say`) them. */
export function listSentence(
	named: readonly { id: string; displayName: string }[],
	list: (names: string[]) => string,
	say: (names: string) => string
): LinkedSentence {
	const people: Record<string, PersonRef> = {};
	named.forEach((person, index) => {
		people[`p${index}`] = { id: person.id, name: person.displayName };
	});
	return {
		people,
		say: (names) => say(list(Object.keys(people).map((slot) => names[slot]!)))
	};
}
