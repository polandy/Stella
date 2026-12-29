import { MENTION_TOKEN_RE, mentionToken, type MentionCandidate } from './mentions';
import { handleFor } from './picker';
import { newPersonMentionId, type MomentNewPerson } from '../commands/commands';

// A handle cannot say which Thomas was meant, so the pick is remembered against its text range and stored as the id token (docs/dev/02 §2.20.1).

/** The person picked for the handle at `text[start, end)`. */
export interface MentionPick {
	start: number;
	end: number;
	id: string;
}

const NAME_CHAR = /[\p{L}\p{N}]/u;
const WHOLE_HANDLE = /^@\p{L}[\p{L}\p{N}]*$/u;

/** A pick before the edit stays, after it moves, and one the edit touches (a name character typed onto its end too) is let go. */
export function shiftPicks(
	before: string,
	after: string,
	picks: readonly MentionPick[]
): MentionPick[] {
	let prefix = 0;
	while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix])
		prefix++;
	let suffix = 0;
	while (
		suffix < before.length - prefix &&
		suffix < after.length - prefix &&
		before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
	)
		suffix++;
	const changedUntil = before.length - suffix;
	const delta = after.length - before.length;

	return picks.flatMap((pick) => {
		const endsBefore =
			pick.end < prefix || (pick.end === prefix && !NAME_CHAR.test(after[prefix] ?? ''));
		if (endsBefore) return [pick];
		if (pick.start >= changedUntil)
			return [{ ...pick, start: pick.start + delta, end: pick.end + delta }];
		return [];
	});
}

/** `picks` with `picked` in place of every pick it overlaps: one place names one person, the latest. */
function withPick(picks: readonly MentionPick[], picked: MentionPick): MentionPick[] {
	return [...picks.filter((p) => p.end <= picked.start || p.start >= picked.end), picked];
}

/** The picks once `before` reads `after`, with the one just made there, if any. */
export function picksAfter(
	before: string,
	after: string,
	picks: readonly MentionPick[],
	picked?: MentionPick
): MentionPick[] {
	const shifted = shiftPicks(before, after, picks);
	return picked ? withPick(shifted, picked) : shifted;
}

function holdsHandle(text: string, { start, end }: MentionPick): boolean {
	return (
		WHOLE_HANDLE.test(text.slice(start, end)) &&
		!NAME_CHAR.test(text[end] ?? '') &&
		!/[\p{L}\p{N}@\\]/u.test(text[start - 1] ?? '')
	);
}

/** Handles nobody picked stay as typed, for the server to look up by name; of overlapping picks the latest counts. */
export function toStored(text: string, picks: readonly MentionPick[]): string {
	const standing = picks.filter((pick) => holdsHandle(text, pick)).reduce(withPick, []);
	let out = text;
	for (const pick of standing.sort((a, b) => b.start - a.start))
		out = out.slice(0, pick.start) + mentionToken(pick.id) + out.slice(pick.end);
	return out;
}

/** A token `handleOf` cannot name stays a token, so editing around it does not lose the person. */
export function toEditable(
	body: string,
	handleOf: (id: string) => string | null
): { text: string; picks: MentionPick[] } {
	let text = '';
	const picks: MentionPick[] = [];
	let last = 0;
	for (const match of body.matchAll(MENTION_TOKEN_RE)) {
		const start = match.index ?? 0;
		text += body.slice(last, start);
		const handle = handleOf(match[1]);
		if (handle) {
			picks.push({ start: text.length, end: text.length + handle.length, id: match[1] });
			text += handle;
		} else {
			text += match[0];
		}
		last = start + match[0].length;
	}
	return { text: text + body.slice(last), picks };
}

/** A stored body read back as typed, handles for tokens — for text shown rather than edited. */
export function asTyped(body: string, people: readonly MentionCandidate[]): string {
	return toEditable(body, (id) => {
		const person = people.find((p) => p.id === id);
		return person ? handleFor(person) : null;
	}).text;
}

/** Id for a bare name an older build queued; never written as a token, only listed. */
const QUEUED_NAME_PREFIX = 'new-name:';

/** Whether a listed person is a name an older build queued, found by name rather than by id. */
export function isQueuedName(id: string): boolean {
	return id.startsWith(QUEUED_NAME_PREFIX);
}

/** Under the placeholder id their mention carries until Stella has them. */
export function newPeopleAsCandidates(
	newPeople: readonly (string | MomentNewPerson)[]
): MentionCandidate[] {
	return newPeople.map((person) =>
		typeof person === 'string'
			? { id: QUEUED_NAME_PREFIX + person, displayName: person, firstName: null, lastName: null }
			: {
					id: newPersonMentionId(person.key),
					displayName: [person.firstName, person.lastName].filter(Boolean).join(' '),
					firstName: person.firstName,
					lastName: person.lastName
				}
	);
}
