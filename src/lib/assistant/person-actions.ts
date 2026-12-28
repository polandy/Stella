import type { ContactKind } from './contact-values';

// The changes to a person a row can make, by name (docs/dev/02 §2.28.11 to §2.28.15); `person-change.ts` re-exports them.

export type PersonAction =
	| 'name.set'
	| 'person.died'
	| 'description.set'
	| 'gender.set'
	| `${ContactKind}.set`
	| `${ContactKind}.remove`
	| RelatedAction
	| RecordAction
	| PersonRecordAction
	| AddedAction;
/** The person's whole record: put out of the way, deleted or merged. */
export type PersonRecordAction = 'person.archive' | 'person.delete' | 'person.merge';
/** Changes to a record already there, named by the command that makes them. */
export type RecordAction =
	| 'gift.markBought'
	| 'gift.markGiven'
	| 'gift.remove'
	| 'todo.tick'
	| 'todo.remove'
	| 'plan.done'
	| 'plan.remove'
	| 'note.remove'
	| 'date.remove'
	| 'gift.assign'
	| 'gift.edit'
	| 'todo.edit'
	| 'plan.edit'
	| 'plan.book'
	| 'stock.assign'
	| 'journal.edit'
	| 'journal.remove'
	| 'note.edit';
/** Additions no single item command files. */
export type AddedAction = 'interaction.log' | 'giftGroup.add' | 'stock.add';
/** Changes to a link between two people, a circle or a tag. */
export type RelatedAction =
	| 'relationship.set'
	| 'relationship.end'
	| 'relationship.remove'
	| 'circle.join'
	| 'circle.leave'
	| 'circle.create'
	| 'circle.rename'
	| 'circle.setRole'
	| 'tag.add'
	| 'tag.remove';
