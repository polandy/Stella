import { MENTION_TOKEN_RE, mentionToken, type MentionCandidate } from '../mentions/mentions';
import { asTyped } from '../mentions/picks';
import { handleFor } from '../mentions/picker';

// A moment's or a note's text as a row shows it, and back as it is stored, so no mention is lost (docs/dev/02 §2.28.16).

/** One mention a stored text holds, in the order it stands there. */
export interface Handle {
	id: string;
	/** `@LeaMuster`, as the editors show it. */
	handle: string;
	/** The name a sentence would say instead. */
	name: string;
}

/** The mentions of `stored` the member can be told; a person they do not see keeps the token. */
export function handlesIn(stored: string, people: readonly MentionCandidate[]): Handle[] {
	return [...stored.matchAll(MENTION_TOKEN_RE)].flatMap(([, id]) => {
		const person = people.find((one) => one.id === id);
		return person ? [{ id: person.id, handle: handleFor(person), name: person.displayName }] : [];
	});
}

const peopleOf = (handles: readonly Handle[]) =>
	handles.map(({ id, handle }) => ({ id, displayName: handle }));

/** The stored text with each mention as its handle. */
export const shownText = (stored: string, handles: readonly Handle[] = []): string =>
	asTyped(stored, peopleOf(handles));

/** The stored text with each mention as the name, to find it by. */
export const spokenText = (stored: string, handles: readonly Handle[] = []): string =>
	stored.replace(
		MENTION_TOKEN_RE,
		(token, id: string) => handles.find((one) => one.id === id)?.name ?? token
	);

/** The text as it is stored: each handle it held names whom it named, namesakes in the order they stood. */
export function storedText(shown: string, handles: readonly Handle[] = []): string {
	let text = shown;
	for (const handle of new Set(handles.map((one) => one.handle))) {
		const ids = handles.filter((one) => one.handle === handle).map(({ id }) => id);
		let at = 0;
		text = text.replace(
			new RegExp(`(?<![\\p{L}\\p{N}@\\\\])${handle}(?![\\p{L}\\p{N}])`, 'gu'),
			() => mentionToken(ids[Math.min(at++, ids.length - 1)] ?? '')
		);
	}
	return text;
}
