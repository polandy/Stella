import { foldName } from '../immich/match';
import { addPersonChange, addPersonRecord, NO_ITEM } from './person-proposals';
import { addRecordChange } from './record-proposals';
import type { PersonChoice } from './people';
import {
	isAddedKind,
	isPersonChange,
	isPersonRecord,
	isRecordChange,
	type AddedKind,
	isRelated,
	type ItemKind,
	type Proposal,
	type SettledChange
} from './proposals';
import type { FiledAction, NotYetAction } from './reading';
import { relatedRow } from './related-proposals';
import { isPronoun, LIES } from './settle';
import { awaitsBirthday, endOf, resolveWhen } from './when';
import { readItem } from './writes';

// The settled changes as rows to tick (docs/dev/02 §2.28.2): each action's kind, its words and its day.

/** The kinds a member can file from here; every other action is said, never turned into one of them. */
const KINDS: Record<FiledAction, Proposal['kind']> = {
	'gift.idea': 'gift',
	'gift.given': 'gift',
	'todo.add': 'todo',
	'note.add': 'note',
	'plan.add': 'plan',
	'date.add': 'date',
	'birthday.set': 'birthday',
	'school.set': 'school',
	'name.set': 'name',
	'field.set': 'contact',
	'field.remove': 'contactRemove',
	'person.died': 'death',
	'person.archive': 'personArchive',
	'person.delete': 'personDelete',
	'person.merge': 'personMerge',
	'relationship.set': 'link',
	'relationship.end': 'linkEnd',
	'relationship.remove': 'linkRemove',
	'circle.join': 'circleJoin',
	'circle.leave': 'circleLeave',
	'circle.create': 'circleCreate',
	'circle.rename': 'circleRename',
	'circle.setRole': 'circleRole',
	'tag.add': 'tagAdd',
	'tag.remove': 'tagRemove',
	'gift.bought': 'giftBought',
	'gift.remove': 'giftRemove',
	'todo.done': 'todoDone',
	'todo.remove': 'todoRemove',
	'plan.done': 'planDone',
	'plan.remove': 'planRemove',
	'note.remove': 'noteRemove',
	'date.remove': 'dateRemove',
	'interaction.log': 'contactLog',
	'giftGroup.add': 'giftGroup',
	'stock.add': 'stock',
	'stock.assign': 'stockGive',
	'gift.assign': 'giftAssign',
	'gift.edit': 'giftEdit',
	'todo.edit': 'todoEdit',
	'plan.edit': 'planEdit',
	'plan.book': 'planBook',
	'journal.edit': 'momentChange',
	'journal.remove': 'momentRemove',
	'note.edit': 'noteChange',
	'description.set': 'describe',
	'gender.set': 'gender'
};

const isFiled = (change: SettledChange): change is SettledChange<FiledAction> =>
	Object.hasOwn(KINDS, change.action);
const isNotYet = (change: SettledChange): change is SettledChange<NotYetAction> => !isFiled(change);
/** A pronoun that fits nobody is no name to say a change of. */
const isNameless = (choice: PersonChoice | null) =>
	choice?.status === 'open' && isPronoun(choice.said);

/** A fact keeps its words of time, which the model takes out of it: *zieht nach Bern (im März)*. */
const noteOf = ({ text, when }: SettledChange) =>
	text && when && !foldName(text).includes(foldName(when)) ? `${text} (${when})` : text;

/** What a yearly day is, by its own name (*Hochzeitstag*) or its words of time. */
function dateKindOf({ text, occasion }: SettledChange, today: string) {
	const said = resolveWhen(text, today, 'yearly', null).occasion ?? occasion;
	return said === 'birthday' || said === 'anniversary' ? said : 'custom';
}

/** The row's text as its kind has it. */
function textOf(change: SettledChange, kind: ItemKind): string {
	if (kind === 'note') return noteOf(change);
	// A date's own words may stand where its time does: *Hochzeitstag*.
	return kind === 'date' ? change.text || (change.when ?? '') : change.text;
}

/** A log entry, a group of ideas or a present for the stock; false without the words it needs. */
function addedRow(
	rows: Proposal[],
	kind: AddedKind,
	change: SettledChange,
	today: string
): boolean {
	const { person, together, said, day } = change;
	const text = change.text.trim();
	// A log entry may go without a title.
	if (!text && kind !== 'contactLog') return false;
	rows.push({
		...NO_ITEM,
		kind,
		text,
		day: kind === 'contactLog' ? (day ?? today) : day,
		said,
		dated: null,
		key: String(rows.length),
		person,
		...(together && { together })
	});
	return true;
}

/** The changes as rows to tick, those Stella cannot make yet, and how many did not make a row. */
export function proposalsOf(
	changes: readonly SettledChange[],
	today: string
): { proposals: Proposal[]; notYet: SettledChange<NotYetAction>[]; unread: number } {
	const proposals: Proposal[] = [];
	let unread = 0;
	for (const change of changes.filter(isFiled)) {
		const { action, person, other, day, month, when, occasion, age } = change;
		const kind = KINDS[action];
		if (isRelated(kind)) {
			const row = relatedRow(kind, change, today, proposals.length);
			if (row) proposals.push(row);
			else unread++;
			continue;
		}
		if (isAddedKind(kind)) {
			if (!addedRow(proposals, kind, change, today)) unread++;
			continue;
		}
		if (isRecordChange(kind)) {
			if (!addRecordChange(proposals, kind, change)) unread++;
			continue;
		}
		if (isPersonChange(kind)) {
			if (!addPersonChange(proposals, kind, change, today)) unread++;
			continue;
		}
		if (isPersonRecord(kind)) {
			if (!addPersonRecord(proposals, kind, change)) unread++;
			continue;
		}
		const given = action === 'gift.given';
		const item = readItem(
			{
				kind,
				text: textOf(change, kind),
				// A given gift's day waits for the recipient's birthday (`datedProposal`).
				day: given ? null : (day ?? (kind === 'todo' && month ? endOf(month) : null)),
				month,
				when,
				dateKind: dateKindOf(change, today),
				given,
				occasion,
				age
			},
			today
		);
		if (!item) {
			unread++;
			continue;
		}
		const waits = LIES[action] === 'ahead' && awaitsBirthday(when, today);
		proposals.push({
			...item,
			when: waits ? when : item.when,
			key: String(proposals.length),
			person,
			giver: given ? other : null,
			...(given && change.coGivers && { coGivers: change.coGivers }),
			...(given && change.withUs && { withUs: true }),
			dated: null,
			previous: null
		});
	}
	const asked = changes.filter(isNotYet);
	const notYet = asked.filter(({ person, other }) => !isNameless(person) && !isNameless(other));
	return { proposals, notYet, unread: unread + asked.length - notYet.length };
}
