import { foldName } from '../immich/match';
import { samePerson, type AnswerItem, type NamedPerson, type ReadAnswer } from './answer';

// Who gives a gift and who gets it is read off the sentence's role words, never the order the names come in (docs/dev/02 §2.28.2).

/** What one sentence says of a gift's people, by their `@` handles without the `@`. */
export interface GiftRoles {
	/** The one who gets it: the dative object (*dem @B*), *für @B*, the subject of *bekommen*. */
	recipient: string | null;
	/** The one who gives it: the subject of *hat … geschenkt*, *von @A*. */
	giver: string | null;
	/** The member gives it (*ich*, *wir*): no giver to name. */
	memberGives: boolean;
}

const words = (list: string) => new Set(list.split(' '));
const GIVE = words(
	'schenkt schenken schenkte schenkten schenke schenkst geschenkt gibt geben gab gaben gegeben gives give gave given gifted gift gifts'
);
const RECEIVE = words(
	'bekommen bekommt bekam bekamen erhalten erhält erhielt erhielten kriegt kriegte gekriegt got gets get received receives'
);
const AUX = words('hat haben hatte hatten habe hast has have had');
const MEMBER = words('ich wir i we');
const TO = words('dem der den für for to');
/** Never a subject: a handle after one is the one who gets it, wherever it stands. *den* is the object before the verb too. */
const DATIVE = words('dem den für for to');
/** *der* before a handle may be a subject (*Der @A hat …*), not only a dative. */
const NOMINATIVE = words('der');
/** *die*, *das* right after the verb with no subject yet open the subject (*hat die @B … bekommen*). */
const SUBJECT_ARTICLES = words('die das');
/** Names joined by these share one role, so neither is the sure one. */
const AND = words('und and');
const FROM = words('von vom from by');
const ARTICLES = words('der die das dem den the');
/** Prepositions an article may stand between and a name: *von der @A*, *für die @B*, *to the @B*. */
const PREPOSITIONS = words('von vom from by für for to');

/** A handle as the text writes it: `@` and letters or digits, at a word's start. */
const HANDLE = /^@([\p{L}\p{N}]+)$/u;

/** The sentence's words, lower case, a handle kept with its `@` and case. */
function wordsOf(sentence: string): string[] {
	return sentence
		.split(/\s+/)
		.map((word) => word.replace(/^[^\p{L}\p{N}@]+|[^\p{L}\p{N}]+$/gu, ''))
		.filter(Boolean)
		.map((word) => (HANDLE.test(word) ? word : word.toLowerCase()));
}

/** The role word before the handle at `index`: the preposition past an article (*von der @A* → *von*), else the word right before. */
function leadOf(all: readonly string[], index: number): string {
	const before = all[index - 1] ?? '';
	const prior = all[index - 2] ?? '';
	return ARTICLES.has(before) && PREPOSITIONS.has(prior) ? prior : before;
}

/** A participle closes its clause: a name after it starts the next one, never its object. */
const PARTICIPLES = words('geschenkt gegeben given gifted');
const opensClause = (word: string | undefined) => isVerb(word) && !PARTICIPLES.has(word ?? '');

const isVerb = (word: string | undefined) =>
	word !== undefined && (AUX.has(word) || GIVE.has(word) || RECEIVE.has(word));

/** What a sentence says when its role words are not sure: nothing, so the model's reading stands. */
const NO_ROLES: GiftRoles = { recipient: null, giver: null, memberGives: false };

/** The roles one sentence gives its `@` handles: role words before or after each, so *@B hat von @A …* and *hat @A dem @B …* read alike. */
export function giftRolesIn(sentence: string): GiftRoles {
	const all = wordsOf(sentence);
	const gives = all.some((word) => GIVE.has(word));
	const receives = all.some((word) => RECEIVE.has(word));
	// Two names standing together (*@A und @C haben …*) share a role: no role is sure.
	const together = all.some(
		(word, index) =>
			HANDLE.test(word) &&
			(HANDLE.test(all[index + 1] ?? '') ||
				(AND.has(all[index + 1] ?? '') && HANDLE.test(all[index + 2] ?? '')))
	);
	if (together) return NO_ROLES;
	const recipients: string[] = [];
	const givers: string[] = [];
	/** Handles after *von*: the giver with *bekommen*, otherwise only when no subject is named. */
	const fromHandles: string[] = [];
	let memberGives = false;
	let subjectSeen = false;
	all.forEach((word, index) => {
		const [before, prior, after] = [all[index - 1], all[index - 2], all[index + 1]];
		if (MEMBER.has(word)) {
			if (isVerb(before) || isVerb(after)) {
				subjectSeen = true;
				if (gives && !receives) memberGives = true;
			}
			return;
		}
		const handle = HANDLE.exec(word)?.[1];
		if (!handle) return;
		const article = leadOf(all, index);
		if (FROM.has(article)) {
			// *Die Gotte von @B*: a *von* after a noun says whose, not who gives.
			const at = before === article ? index - 1 : index - 2;
			const ahead = all[at - 1];
			const possessive = ahead !== undefined && !isVerb(ahead) && !HANDLE.test(ahead);
			if (receives || !possessive) fromHandles.push(handle);
			// *Die Gotte von @B hat …*: the noun before the *von* is the subject.
			else if (isVerb(after)) subjectSeen = true;
			return;
		}
		// A later handle after a dative word: then a *der @A* right after the verb is the subject (*hat der @A der @B …*).
		const datedLater = all.some(
			(later, at) => at > index && HANDLE.test(later) && TO.has(leadOf(all, at))
		);
		const opensSubject =
			!subjectSeen &&
			isVerb(prior) &&
			(SUBJECT_ARTICLES.has(article) || (NOMINATIVE.has(article) && datedLater));
		const subject =
			(isVerb(after) && !DATIVE.has(article)) ||
			(!subjectSeen && opensClause(before)) ||
			opensSubject;
		if (subject) {
			subjectSeen = true;
			if (receives) recipients.push(handle);
			else if (gives) givers.push(handle);
		} else if (TO.has(article)) recipients.push(handle);
		// An object right after the verb or its subject: *@A schenkt @B …*, *gestern haben wir @B … geschenkt*.
		else if (gives && !receives && (opensClause(before) || (MEMBER.has(article) && isVerb(prior))))
			recipients.push(handle);
	});
	if (receives || (givers.length === 0 && !memberGives)) givers.push(...fromHandles);
	// Two names for one role, or one name for both: the model's reading stands.
	if (new Set(recipients.map(foldName)).size > 1 || new Set(givers.map(foldName)).size > 1)
		return NO_ROLES;
	const recipient = recipients[0] ?? null;
	const giver = givers[0] ?? null;
	if (recipient !== null && giver !== null && foldName(recipient) === foldName(giver))
		return NO_ROLES;
	return { recipient, giver: memberGives ? null : giver, memberGives };
}

/** A sentence ends at . ! ? ; before a space or the end, or at a line break; a full stop after a digit is a date's (*14.6.*). */
const SENTENCE_END = /(?<!\d)[.!?;]+(?=\s|$)|\n+/;
const giftWords = (sentence: string) =>
	wordsOf(sentence).some((word) => GIVE.has(word) || RECEIVE.has(word));

/** The sentence that tells of `title`: the one naming it, else the only one telling of a gift. */
function sentenceOf(text: string, title: string): string | null {
	const told = text.split(SENTENCE_END).filter(giftWords);
	const folded = foldName(title);
	const naming = told.filter((sentence) => folded !== '' && foldName(sentence).includes(folded));
	if (naming.length === 1) return naming[0] ?? null;
	return told.length === 1 ? (told[0] ?? null) : null;
}

/** Whether a name the model gave is this handle, the way a mention writes a whole name run together. */
const isHandle = (name: string, handle: string) =>
	foldName(name).replaceAll(' ', '') === foldName(handle).replaceAll(' ', '');

/** A gift's people as its sentence's role words say; the model's ref kept where it named the same person. */
function withRoles(item: AnswerItem, roles: GiftRoles, handles: readonly string[]): AnswerItem {
	const own: NamedPerson = { name: item.name, ref: item.ref };
	const named: NamedPerson[] = [own, ...(item.giver ? [item.giver] : [])];
	const personFor = (handle: string): NamedPerson => {
		const same = named.find((person) => isHandle(person.name, handle));
		return { name: `@${handle}`, ref: same?.ref ?? null };
	};
	let recipient: NamedPerson = roles.recipient ? personFor(roles.recipient) : own;
	// Only the giver is told and the model put the gift on them: the other one it named gets it,
	// but only a mention of the sentence; anyone else and the model's reading stands.
	if (!roles.recipient && roles.giver && isHandle(recipient.name, roles.giver)) {
		const other = item.giver;
		if (!other || !handles.some((handle) => isHandle(other.name, handle))) return item;
		recipient = other;
	}
	let giver = roles.memberGives ? null : roles.giver ? personFor(roles.giver) : item.giver;
	if (giver && samePerson(giver, recipient)) giver = null;
	return { ...item, name: recipient.name, ref: recipient.ref, giver };
}

/** Each gift's giver and recipient as the text's role words say, where they say it; the model's reading where they do not. */
export function withGiftRoles(answer: ReadAnswer, text: string): ReadAnswer {
	return {
		...answer,
		items: answer.items.map((item) => {
			if (item.kind !== 'gift') return item;
			const sentence = sentenceOf(text, item.text);
			if (!sentence) return item;
			const roles = giftRolesIn(sentence);
			const handles = wordsOf(sentence).flatMap((word) => HANDLE.exec(word)?.[1] ?? []);
			return roles.recipient || roles.giver || roles.memberGives
				? withRoles(item, roles, handles)
				: item;
		})
	};
}
