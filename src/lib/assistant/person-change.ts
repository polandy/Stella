import type { CommandPayloads } from '../commands/commands';
import type { GiftOccasionPreset } from '../gifts/gifts';
import type { Locale } from '../i18n/locales';
import { foldName } from '../immich/match';
import { withNameEdit, type NamePartsChange, type StoredName } from '../people/display-name';
import type { ContactKind } from './contact-values';
import type { AddedAction, PersonAction, RecordAction } from './person-actions';
import { slips } from './people';
import type { HoldingPartner } from '../people/identity-card';
import type { Phrase } from '../i18n/phrase';
import type { RecordEntry } from './records';
import type { WorkedOut } from './relations';
import {
	deathValue,
	JOB_PARTS,
	joinedValues,
	NAME_PARTS,
	type RecordedPerson
} from './person-facts';

// What a change to the person itself shows and sends (docs/dev/02 §2.28.11), worked out from the raw reading, the record and the member's choices alone.

export type * from './person-actions';

/** A value of such a change; `text` fields and choices are the member's to change. */
export interface PersonField {
	name:
		| (typeof NAME_PARTS)[number]
		| (typeof JOB_PARTS)[number]
		| Exclude<ContactKind, 'job'>
		| 'contactKind'
		| 'which'
		| 'scope'
		| 'died'
		| 'atPerson'
		| 'atOther'
		| 'ended'
		| 'since'
		| 'circle'
		| 'role'
		| 'tag'
		| 'title'
		| 'fact'
		| 'task'
		| 'label'
		| 'kind'
		| 'record'
		| 'place'
		| 'value'
		| 'author'
		| 'date'
		| 'occasion'
		/** Of a delete or a merge: the counts, and who stays and goes. */
		| 'lost'
		| 'joined'
		| 'stays'
		| 'goes'
		| 'logKind'
		| 'count'
		| 'stockOccasion'
		| 'text'
		| 'description'
		| 'gender';
	before: string | null;
	after: string;
	/** `lines` is text that may hold line breaks. */
	edit: 'text' | 'lines' | 'optionalText' | 'day' | readonly PersonOption[] | null;
	/** Of a link: whose page the line is on, and whom it is about. */
	page?: string;
	about?: string;
	/** Of a choice of record: what each fits. */
	records?: readonly RecordEntry[];
}

/** One answer of a choice; `label` is said in place of the value or beside it. */
export interface PersonOption {
	value: string;
	label: string | null;
}

type PersonCommandType =
	| 'contact.editName'
	| 'contact.setJob'
	| 'contact.setDeath'
	| 'field.add'
	| 'field.edit'
	| 'field.remove'
	| 'home.changeLine'
	| 'relationship.add'
	| 'relationship.edit'
	| 'relationship.remove'
	| 'circle.join'
	| 'circle.leave'
	| 'circle.create'
	| 'circle.rename'
	| 'circle.setRole'
	| 'tag.assign'
	| 'tag.remove'
	| 'contact.archive'
	| 'contact.remove'
	| 'contact.merge'
	| 'contact.describe'
	| 'contact.setGender'
	| RecordAction
	| AddedAction;
/** A command without its frame. */
export type PersonCommand = {
	[T in PersonCommandType]: { type: T; payload: CommandPayloads[T] };
}[PersonCommandType];

export type PersonBlocked =
	| 'onRecord'
	| 'empty'
	| 'noName'
	| 'checkDay'
	| 'gone'
	| 'sharedHome'
	/** The other person of a link is open. */
	| 'other'
	/** Several links, circles or tags fit. */
	| 'choose'
	/** The person is in no such circle, so there is no role to set. */
	| 'notInCircle'
	/** No link to end or to remove. */
	| 'noLink'
	/** Today's rules refuse the link; `link.refusal` says why. */
	| 'refused'
	/** No record fits the words, or none the member may see. */
	| 'noRecord'
	/** A note or a moment somebody else wrote: only its author changes or removes it. */
	| 'notMine'
	/** A moment that holds photos: `page` leads to where it can be removed. */
	| 'hasPhotos'
	/** The words to change are not in the text; the member corrects it in the row. */
	| 'reword'
	/** A value that is no whole number. */
	| 'badValue'
	/** Only an admin deletes or merges. */
	| 'notAdmin'
	/** The record that would go is the member's own person. */
	| 'ownPerson'
	/** A merge that would hide shared records, or show private ones before the member confirmed it. */
	| 'wouldHide'
	| 'revealsPrivate'
	/** An assigned gift nobody gives. */
	| 'noGiver'
	/** A group gift for one person alone. */
	| 'groupOfOne'
	/** A count outside 1 to 99. */
	| 'badCount'
	/** A contact log whose kind no word tells. */
	| 'chooseKind'
	/** A stock item with no free piece, one this person holds already, or no birthday to name. */
	| 'noneFree'
	| 'holdsOne'
	| 'noBirthday';

export interface PersonChange {
	action: PersonAction;
	fields: PersonField[];
	/** What the server is to find on record; null for nothing. */
	expect: string | null;
	/** Null while `blocked` says why nothing can be sent. */
	command: PersonCommand | null;
	blocked: PersonBlocked | null;
	/** Sent right after `command`, ticked and undone with it: a booking after its new day. */
	then?: PersonCommand;
	/** Who gives an assigned gift so far, as the record says. */
	givenBy?: string | null;
	/** Whom of those the member sees else lives at the address that changes. */
	livesWith: string[];
	/** Of a link: what Stella works out between the two, whether that contradicts it, and why it is refused. */
	link?: { workedOut: WorkedOut | null; doubtful: boolean; refusal: Phrase | null };
	/** Of a merge: who stays and who goes, and what today's rules say of a private one. */
	merge?: {
		keepId: string;
		mergedId: string;
		reveals: boolean;
		confirmed: boolean;
		refusal: Phrase | null;
	};
	/** The partnership a death would end; null once one is on record. */
	widows?: HoldingPartner | null;
	/** Of a gift given on an idea: the day the idea was noted. */
	fromIdea?: string;
	/** The page a change that cannot be made here is made on. */
	page?: string;
}

/** The member's own words and picks laid over a change, by field name. */
export interface Picks {
	/** Whom the change is for; `''` while nobody is picked. */
	contactId: string;
	text(name: string): string | undefined;
	choice(name: string): string | undefined;
	/** `''` once the member took the day out. */
	day: string | undefined;
	/** The occasion the member chose for a gift given; null is none. */
	occasion?: GiftOccasionPreset | null | undefined;
}

const NICKNAME_SAID =
	/spitzname|rufname|\bnenn(?:en|t|e)\b|genannt|\bgoes by\b|nickname|\bcalls?\b|known as/i;
const FIRST_NAME_SAID = /vorname|first name/i;
const LAST_NAME_SAID = /nachname|familienname|last name|surname/i;
const PARTICLE = /^(?:von|van|de|del|della|di|du|da|le|la|zu|zum|zur|ter|ten|den|der)\s/i;
/** The slips a corrected first name may hold, as in `people.ts`. */
const mayDiffer = (length: number) => (length <= 3 ? 0 : length <= 5 ? 1 : 2);

/** Whether a word is a corrected spelling of `first` rather than of `last`. */
function correctsFirst(said: string, first: string, last: string): boolean {
	const word = foldName(said);
	const one = foldName(first);
	const other = foldName(last);
	if (!one) return false;
	const count = slips(word, one);
	return (
		count <= mayDiffer(Math.min(word.length, one.length)) && (!other || count < slips(word, other))
	);
}

/** Which part of the name `text` is, told by the member's own sentence, else by the name on record. */
export function renamedParts(
	text: string,
	said: string,
	person: Pick<StoredName, 'displayName' | 'firstName' | 'lastName'>
): NamePartsChange {
	const name = text.replace(/^["„“”«»']+|["„“”«»']+$/gu, '').trim();
	const first = person.firstName ?? person.displayName.split(/\s+/)[0] ?? '';
	const startsWithFirst = first !== '' && foldName(name).startsWith(`${foldName(first)} `);
	if (startsWithFirst) return { lastName: name.slice(first.length).trim() };
	if (NICKNAME_SAID.test(said)) return { nickname: name };
	if (FIRST_NAME_SAID.test(said)) return { firstName: name };
	if (LAST_NAME_SAID.test(said) || PARTICLE.test(name)) return { lastName: name };
	const [word = '', ...rest] = name.split(/\s+/);
	if (rest.length > 0) return { firstName: word, lastName: rest.join(' ') };
	return correctsFirst(name, first, person.lastName ?? '')
		? { firstName: name }
		: { lastName: name };
}

const asText = (value: string | null | undefined) => value ?? '';

/** A new name: the parts that change, and the replaced last name offered as the former one. */
export function nameChange(
	text: string,
	said: string,
	person: RecordedPerson,
	picks: Picks
): PersonChange {
	const told = renamedParts(text, said, person);
	const parts = (['firstName', 'lastName', 'nickname'] as const).filter(
		(part) => told[part] !== undefined
	);
	const fields: PersonField[] = parts.map((name) => ({
		name,
		before: person[name],
		after: picks.text(name) ?? asText(told[name]),
		edit: 'text'
	}));
	const next = (part: (typeof parts)[number]) =>
		(fields.find((field) => field.name === part)?.after ?? asText(person[part])).trim();
	const renamed = parts.some((part) => next(part) !== asText(person[part]));
	const replaced = person.lastName && next('lastName') !== person.lastName ? person.lastName : null;
	if (replaced)
		fields.push({
			name: 'formerName',
			before: person.formerName,
			after: picks.text('formerName') ?? replaced,
			edit: 'text'
		});
	const nameless = !next('firstName') && !next('lastName') && !next('nickname');
	const blocked = nameless
		? 'noName'
		: parts.some((part) => !next(part))
			? 'empty'
			: renamed
				? null
				: 'onRecord';
	return {
		action: 'name.set',
		fields,
		expect: joinedValues(
			NAME_PARTS.filter((part) => fields.some((field) => field.name === part)).map(
				(part) => person[part]
			)
		),
		command: blocked
			? null
			: {
					type: 'contact.editName',
					payload: {
						contactId: picks.contactId,
						...Object.fromEntries(fields.map(({ name, after }) => [name, after.trim() || null])),
						keepFormerName: false
					}
				},
		blocked,
		livesWith: []
	};
}

/** The shown name a new name makes, in the reader's language. */
export function shownAfter(
	person: RecordedPerson,
	fields: readonly PersonField[],
	locale: Locale
): string {
	const change: NamePartsChange = Object.fromEntries(
		fields.filter(({ name }) => name !== 'formerName').map(({ name, after }) => [name, after])
	);
	return withNameEdit(person, change, person.displayName, locale)?.displayName ?? '';
}

/** A day before a full birthday or after today is none anybody died on. */
const canHaveDied = (day: string, today: string, birthday: string | null) =>
	day <= today && !(birthday && !birthday.startsWith('--') && day < birthday);

export function deathChange(
	saidDay: string | null,
	today: string,
	person: RecordedPerson,
	picks: Picks
): PersonChange {
	const day = (picks.day ?? saidDay) || null;
	const before = deathValue(person);
	const onRecord = person.deceased && (day === null || day === person.deathDay);
	const blocked = onRecord
		? 'onRecord'
		: day && !canHaveDied(day, today, person.birthday)
			? 'checkDay'
			: null;
	return {
		action: 'person.died',
		fields: [{ name: 'died', before, after: day ?? '', edit: 'day' }],
		expect: before,
		command: blocked
			? null
			: { type: 'contact.setDeath', payload: { contactId: picks.contactId, deceased: true, day } },
		blocked,
		livesWith: [],
		widows: person.deceased ? null : person.partner
	};
}
