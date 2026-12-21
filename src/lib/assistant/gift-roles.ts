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

/** One word of the sentence with what stands around it, as the role patterns read it. */
interface Spot {
	all: readonly string[];
	index: number;
	before: string | undefined;
	prior: string | undefined;
	after: string | undefined;
	/** The role word before it: the preposition past an article, else the word right before. */
	lead: string;
	gives: boolean;
	receives: boolean;
	/** A subject stands earlier in the sentence. */
	subjectSeen: boolean;
}

/**
 * What a pattern says of the word it matches: *member* — the member is the subject; *subject* — the
 * one who gets it with *bekommen*, the one who gives it otherwise; *recipient* — the one who gets it;
 * *from* — the giver with *bekommen*, or when no subject is named; *possessive* — whose, no role.
 */
const ROLE = {
	member: 'member',
	subject: 'subject',
	recipient: 'recipient',
	from: 'from',
	possessive: 'possessive'
} as const;
type PatternRole = (typeof ROLE)[keyof typeof ROLE];

/** The word a pattern reads: the member's `ich`/`wir` or an `@` handle. */
const ON = { member: 'member', handle: 'handle' } as const;

interface RolePattern {
	/** The sentence shape the pattern stands for. */
	example: string;
	/** What it reads: the member's `ich`/`wir` or an `@` handle. */
	on: (typeof ON)[keyof typeof ON];
	role: PatternRole;
	matches: (spot: Spot) => boolean;
}

/** *Die Gotte von @B*: a *von* after a noun says whose, not who gives. */
function possessive({ all, index, before, lead }: Spot): boolean {
	const ahead = all[(before === lead ? index - 1 : index - 2) - 1];
	return ahead !== undefined && !isVerb(ahead) && !HANDLE.test(ahead);
}

/** A later handle after a dative word: then a *der @A* right after the verb is the subject (*hat der @A der @B …*). */
const datedLater = ({ all, index }: Spot) =>
	all.some((later, at) => at > index && HANDLE.test(later) && TO.has(leadOf(all, at)));

/**
 * The whitelist (owner decision 2026-12-21): the only role patterns read as sure, tried in order, the
 * first match deciding. A name no pattern matches has no role, and a sentence whose names stand
 * together, share a role or hold both is not sure: then the model's reading stands
 * (docs/dev/features/2.28-assistant.md, *Who gives, who gets*).
 */
export const ROLE_PATTERNS: readonly RolePattern[] = [
	{
		example: 'ich/wir next to the verb: *wir haben @B … geschenkt*',
		on: ON.member,
		role: ROLE.member,
		matches: ({ before, after }) => isVerb(before) || isVerb(after)
	},
	{
		example: '*von @A*, *von der @A* with *bekommen*, or not after a noun',
		on: ON.handle,
		role: ROLE.from,
		matches: (spot) => FROM.has(spot.lead) && (spot.receives || !possessive(spot))
	},
	{
		example: '*Die Gotte von @A* with *schenken*: whose, not who gives',
		on: ON.handle,
		role: ROLE.possessive,
		matches: ({ lead }) => FROM.has(lead)
	},
	{
		example: 'subject before the verb: *@A hat …*, *Der @A hat …* (never after *dem*/*den*/*für*)',
		on: ON.handle,
		role: ROLE.subject,
		matches: ({ after, lead }) => isVerb(after) && !DATIVE.has(lead)
	},
	{
		example: 'first name right after the verb: *Gestern hat @A …* (not after a participle)',
		on: ON.handle,
		role: ROLE.subject,
		matches: ({ subjectSeen, before }) => !subjectSeen && opensClause(before)
	},
	{
		example: 'article subject right after the verb: *hat die @A …*, *hat der @A der @B …*',
		on: ON.handle,
		role: ROLE.subject,
		matches: (spot) =>
			!spot.subjectSeen &&
			isVerb(spot.prior) &&
			(SUBJECT_ARTICLES.has(spot.lead) || (NOMINATIVE.has(spot.lead) && datedLater(spot)))
	},
	{
		example: '*dem*/*der*/*den*/*für*/*to @B*, also past an article (*für die @B*)',
		on: ON.handle,
		role: ROLE.recipient,
		matches: ({ lead }) => TO.has(lead)
	},
	{
		example: 'object after the verb or its member subject: *@A schenkt @B …*, *haben wir @B …*',
		on: ON.handle,
		role: ROLE.recipient,
		matches: ({ gives, receives, before, prior, lead }) =>
			gives && !receives && (opensClause(before) || (MEMBER.has(lead) && isVerb(prior)))
	}
];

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
		const handle = HANDLE.exec(word)?.[1];
		const on = handle ? ON.handle : MEMBER.has(word) ? ON.member : null;
		if (!on) return;
		const [before, prior, after] = [all[index - 1], all[index - 2], all[index + 1]];
		const spot: Spot = {
			all,
			index,
			before,
			prior,
			after,
			lead: leadOf(all, index),
			gives,
			receives,
			subjectSeen
		};
		const role = ROLE_PATTERNS.find((pattern) => pattern.on === on && pattern.matches(spot))?.role;
		if (role === ROLE.member) {
			subjectSeen = true;
			if (gives && !receives) memberGives = true;
		} else if (!handle) return;
		else if (role === ROLE.from) fromHandles.push(handle);
		// *Die Gotte von @B hat …*: the noun before the *von* is the subject.
		else if (role === ROLE.possessive && isVerb(after)) subjectSeen = true;
		else if (role === ROLE.subject) {
			subjectSeen = true;
			if (receives) recipients.push(handle);
			else if (gives) givers.push(handle);
		} else if (role === ROLE.recipient) recipients.push(handle);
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
