import type { MessageKey } from '../i18n/translate';
import type { PersonChoice } from './people';
import type { PersonAction, PersonBlocked, PersonField, PersonOption } from './person-change';
import { JOB_PARTS, NAME_PARTS } from './person-facts';
import type { RecordEntry } from './records';
import type { Action } from './reading';

// What a row of the preview holds and what it is called (docs/dev/02 §2.28.1).

/** Every change a row can be today. */
export type SetAction =
	| Extract<
			Action,
			| 'gift.given'
			| 'gift.idea'
			| 'note.add'
			| 'todo.add'
			| 'plan.add'
			| 'date.add'
			| 'birthday.set'
			| 'school.set'
	  >
	| 'contact.add'
	| PersonAction;

export type Risk = 'adds' | 'changes' | 'removes';
/** Why a row cannot be saved: an open person or giver, nobody for the moment, or what the change itself says. */
export type Blocked =
	| 'photos'
	| 'person'
	| 'giver'
	| 'noPerson'
	| 'newPerson'
	| 'newCircle'
	| 'noLastName'
	| PersonBlocked;

export type FieldName =
	| 'title'
	| 'from'
	| 'occasion'
	| 'date'
	| 'fact'
	| 'task'
	| 'due'
	| 'kind'
	| 'label'
	| 'school'
	| 'shownAs'
	| 'with'
	| 'logKind'
	| 'count'
	| 'stockOccasion'
	| PersonField['name'];

export type FieldEdit =
	| { type: 'text'; optional?: boolean; lines?: boolean }
	| {
			type: 'day';
			day: string;
			/** The same day in the years offered; empty when no year is open. */
			years: readonly string[];
			/** The household's today, for a day whose distance is told. */
			today: string | null;
			/** A yearly day may leave its year open. */
			yearless: boolean;
			/** The day may be left out. */
			optional: boolean;
	  }
	| {
			type: 'person';
			choice: PersonChoice | null;
			/** What `settledAs` and `withoutGiver` know them by. */
			key: string;
			given: boolean;
			exclude: string | undefined;
			/** Only somebody on record fits, so nobody is offered as new. */
			recordedOnly?: boolean;
	  }
	| {
			type: 'choice';
			/** What can be chosen; absent for a gift's occasions. */
			options?: readonly PersonOption[];
	  };

export interface PreviewField {
	name: FieldName;
	/** Where the review keeps what the member says of it; the row's own key when absent. */
	key?: string;
	/** Null when nothing is replaced. */
	before: string | null;
	/** As stored: text, a day, a year, an occasion or a person's id, empty for none. */
	after: string;
	/** Null when the value cannot be changed here. */
	edit: FieldEdit | null;
	/** Of a link: whose page the line is on, and whom it is about. */
	page?: string;
	about?: string;
	/** Of a choice of record: what each one is. */
	records?: readonly RecordEntry[];
}

export type Effect =
	| { type: 'given'; personId: string }
	/** Kept from the member it is for (§2.25.12). */
	| { type: 'surprise'; personId: string }
	| { type: 'stillFound'; personId: string; name: string }
	| { type: 'livesWith'; scope: 'only' | 'everyone'; names: string[] }
	| { type: 'died' }
	| { type: 'unknownName' }
	| { type: 'widows'; kind: 'marriage' | 'partnership'; name: string }
	| { type: 'bothPages' }
	/** A gift given that marks an idea of that day given. */
	| { type: 'fromIdea'; on: string }
	/** Words of time no link keeps, as written. */
	| { type: 'timeLost'; words: string }
	/** What Stella works out itself; `differs` from what the row says. */
	| {
			type: 'worksOut';
			personId: string;
			role: string;
			via: string[];
			differs: boolean;
	  }
	| { type: 'keptWith'; personIds: string[]; open: string[]; also: boolean }
	/** The moment's text would show these members what is kept from them. */
	| { type: 'surpriseRead'; personIds: string[] }
	| { type: 'noPerson'; open: boolean }
	/** Of an archive, a delete and a merge: what it means for the person. */
	| { type: 'archives' }
	| { type: 'noWayBack'; action: 'delete' | 'merge'; personId: string }
	| { type: 'onlyRecords' }
	| { type: 'onlyChanges' }
	| { type: 'onlyRemovals' };

export interface PreviewRow {
	key: string;
	action: SetAction | 'moment';
	person: { choice: PersonChoice; key: string } | null;
	fields: PreviewField[];
	effects: Effect[];
	risk: Risk;
	/** The member's tick or the default; a blocked row shows none. */
	ticked: boolean;
	/** Its tick cannot be changed. */
	locked: boolean;
	blockedBy: Blocked | null;
	/** What the server is to find for a change to the person; other rows compare one field (`COMPARED`). */
	expect?: string | null;
	/** A save found the value changed meanwhile, or why the last one refused this row. */
	changed?: boolean;
	refused?: string | null;
	/** Why today's rules refuse the link the row would write. */
	refusal?: string | null;
	/** A change to a record that found none, which may add the gift idea or the to-do instead. */
	instead?: boolean;
	/** The page a change that cannot be made here is made on. */
	page?: string;
	/** Its person has to be on record: the row adds nobody. */
	recordedOnly?: boolean;
	/** Saved without any other row, and without an undo. */
	alone?: boolean;
	/** Of a merge: who stays, whom *Swap* would keep, and whether the member confirmed what it reveals. */
	merge?: { keepId: string; mergedId: string; reveal: string | null; confirmed: boolean };
	/** How many items of the change set the row sends; one unless said. */
	size?: number;
}

/** What a row and the saved list call each change: as it adds, and as it replaces a value. */
const TITLES = {
	moment: ['assistant.kind.moment'],
	'note.add': ['assistant.kind.note'],
	'gift.idea': ['assistant.kind.gift'],
	'gift.given': ['assistant.kind.giftGiven'],
	'todo.add': ['assistant.kind.todo'],
	'date.add': ['assistant.kind.date'],
	'plan.add': ['assistant.kind.plan'],
	'birthday.set': ['assistant.kind.birthday', 'assistant.kind.birthdayChange'],
	'school.set': ['assistant.kind.school', 'assistant.kind.schoolChange'],
	'contact.add': ['assistant.kind.newPerson'],
	'name.set': ['assistant.kind.name'],
	'person.died': ['assistant.kind.died'],
	'person.archive': ['assistant.kind.personArchive'],
	'person.delete': ['assistant.kind.personDelete'],
	'person.merge': ['assistant.kind.personMerge'],
	'phone.set': ['assistant.kind.phone', 'assistant.kind.phoneChange'],
	'email.set': ['assistant.kind.email', 'assistant.kind.emailChange'],
	'address.set': ['assistant.kind.address', 'assistant.kind.addressChange'],
	'url.set': ['assistant.kind.url', 'assistant.kind.urlChange'],
	'social.set': ['assistant.kind.social', 'assistant.kind.socialChange'],
	'job.set': ['assistant.kind.job', 'assistant.kind.jobChange'],
	'phone.remove': ['assistant.kind.phoneRemove'],
	'email.remove': ['assistant.kind.emailRemove'],
	'address.remove': ['assistant.kind.addressRemove'],
	'url.remove': ['assistant.kind.urlRemove'],
	'social.remove': ['assistant.kind.socialRemove'],
	'job.remove': ['assistant.kind.jobRemove'],
	'relationship.set': ['assistant.kind.relationship', 'assistant.kind.relationshipChange'],
	'relationship.end': ['assistant.kind.relationshipEnd'],
	'relationship.remove': ['assistant.kind.relationshipRemove'],
	'circle.join': ['assistant.kind.circleJoin'],
	'circle.leave': ['assistant.kind.circleLeave'],
	'circle.create': ['assistant.kind.circleCreate'],
	'circle.rename': ['assistant.kind.circleRename'],
	'circle.setRole': ['assistant.kind.circleRole', 'assistant.kind.circleRoleChange'],
	'tag.add': ['assistant.kind.tagAdd'],
	'tag.remove': ['assistant.kind.tagRemove'],
	'gift.markBought': ['assistant.kind.giftBought'],
	'gift.markGiven': ['assistant.kind.giftMarkGiven'],
	'gift.remove': ['assistant.kind.giftRemove'],
	'todo.tick': ['assistant.kind.todoTick'],
	'todo.remove': ['assistant.kind.todoRemove'],
	'plan.done': ['assistant.kind.planDone'],
	'plan.remove': ['assistant.kind.planRemove'],
	'note.remove': ['assistant.kind.noteRemove'],
	'date.remove': ['assistant.kind.dateRemove'],
	'gift.assign': ['assistant.kind.giftAssign'],
	'gift.edit': ['assistant.kind.giftEdit'],
	'todo.edit': ['assistant.kind.todoEdit'],
	'plan.edit': ['assistant.kind.planEdit'],
	'plan.book': ['assistant.kind.planBook'],
	'stock.assign': ['assistant.kind.stockGive'],
	'journal.edit': ['assistant.kind.momentChange'],
	'journal.remove': ['assistant.kind.momentRemove'],
	'note.edit': ['assistant.kind.noteChange'],
	'description.set': ['assistant.kind.describe', 'assistant.kind.describeChange'],
	'gender.set': ['assistant.kind.gender', 'assistant.kind.genderChange'],
	'interaction.log': ['assistant.kind.contactLog'],
	'giftGroup.add': ['assistant.kind.giftGroup'],
	'stock.add': ['assistant.kind.stockAdd']
} as const satisfies Record<SetAction | 'moment', readonly MessageKey[]>;

export function titleOf(action: SetAction | 'moment', changes: boolean) {
	const [adds, replaces = adds] = TITLES[action];
	return changes ? replaces : adds;
}

/** The fields that say in words what a row is about. */
const WORDS: readonly FieldName[] = [
	...(['title', 'fact', 'task', 'label', 'school', 'shownAs'] as const),
	...(['text', 'description', 'gender'] as const),
	...(['phone', 'email', 'address', 'url', 'social', 'atPerson', 'circle', 'role', 'tag'] as const),
	...JOB_PARTS,
	...NAME_PARTS
];

/** The value, or how the option chosen for it reads. */
const chosenIn = ({ edit, after }: PreviewField): string =>
	(edit?.type === 'choice' && edit.options?.find(({ value }) => value === after)?.label) || after;

/** Who goes and who stays in a merge, whichever of them the text named first; null for any other row. */
export function mergeNamesOf({
	action,
	fields
}: Pick<PreviewRow, 'action' | 'fields'>): { goes: string; stays: string } | null {
	if (action !== 'person.merge') return null;
	const named = (one: FieldName) => fields.find(({ name }) => name === one)?.after ?? '';
	return { goes: named('goes'), stays: named('stays') };
}

/** What a row is about, or what it takes off; empty for one told by its day alone. */
export function wordsOf({
	action,
	fields,
	risk
}: Pick<PreviewRow, 'fields' | 'risk'> & { action?: PreviewRow['action'] }): string {
	if (action === 'contact.add')
		return fields
			.map(({ after }) => after)
			.filter(Boolean)
			.join(' ');
	// Of a merge the record that goes is named beside the one that stays.
	if (action === 'person.merge') return mergeNamesOf({ action, fields })?.goes ?? '';
	if (action === 'stock.add') {
		const of = (name: FieldName) => fields.find((one) => one.name === name)?.after ?? '';
		return `${of('count')} × ${of('title')}`;
	}
	const told = fields.filter(({ name }) => WORDS.includes(name));
	const values = told.map((one) => (risk === 'removes' ? one.before : chosenIn(one)) ?? '');
	const shown = fields.find(({ name }) => name === 'shownAs');
	return shown ? shown.after : values.filter(Boolean).join(', ');
}

/** The day a row is named by when it has no words. */
export const dayOf = ({ fields }: Pick<PreviewRow, 'fields'>): string =>
	fields.find(({ name }) => name === 'date' || name === 'died')?.after ?? '';

const WAITING: readonly (Blocked | null)[] = ['person', 'giver', 'other', 'choose', 'noGiver'];
/** The rows a set writes, each once: a row that sends two commands reads as one saved line. */
export const rowsSent = (
	items: readonly { key: string }[],
	preview: readonly PreviewRow[]
): PreviewRow[] =>
	[...new Set(items.map(({ key }) => key))].flatMap(
		(key) => preview.find((row) => row.key === key) ?? []
	);

/** Whether a row waits for the member to say who or what is meant. */
export const isWaiting = (blocked: Blocked | null): boolean => WAITING.includes(blocked);

/** The rows waiting for a member to say who is meant. */
export const openQuestionsOf = (rows: readonly PreviewRow[]): number =>
	rows.filter((row) => isWaiting(row.blockedBy)).length;
