import type { Visibility } from '../../access/visibility';
import type { SkippedRecipient } from '../gifts/gift-groups';
import type { CapturedMoment } from '../moments/moments';

// What each command's handler returns once it is applied (docs/dev/04 §4.11.2).

export interface CommandResults {
	/** What a later photo needs to find its entry, too (`photos.ts`). */
	'moment.capture': CapturedMoment & { visibility: Visibility };
	/** The stored photo's id. */
	'moment.photo': string;
	/** Shaped like a moment's, so a photo following it lands the same way. */
	'journal.write': { entryId: string; anchorContactId: string; visibility: Visibility };
	'field.add': { fieldId: string };
	/** Null for a birthday, which lands in the profile (ADR-152). */
	'date.add': { dateId: string | null };
	'contact.birthEstimate': { contactId: string };
	'contact.setBirthday': { contactId: string };
	'contact.editName': { contactId: string };
	'contact.setJob': { contactId: string };
	'contact.setDeath': { contactId: string };
	'contact.archive': { contactId: string };
	'contact.restore': { contactId: string };
	'contact.remove': { contactId: string };
	/** The person who stays. */
	'contact.merge': { contactId: string };
	'field.edit': { fieldId: string };
	'field.remove': { fieldId: string };
	'note.remove': { noteId: string };
	'journal.edit': { entryId: string };
	'journal.remove': { entryId: string };
	'note.edit': { noteId: string };
	'contact.describe': { contactId: string };
	'contact.setGender': { contactId: string };
	'circle.create': { circleId: string };
	'circle.rename': { circleId: string };
	'circle.setRole': { circleId: string };
	'date.remove': { dateId: string };
	/** `changedFor`: how many people the member sees whose address this changed. */
	'home.changeLine': { homeId: string; changedFor: number };
	/** Where the photos following it go. */
	'gallery.add': { contactId: string; visibility: Visibility };
	/** The stored photo's id. */
	'gallery.photo': string;
	/** Where the photos following it go, with the role as the circle spells it. */
	'circleGallery.add': { circleId: string; role: string | null; visibility: Visibility };
	/** The stored photo's id. */
	'circleGallery.photo': string;
	'note.add': { noteId: string };
	'interaction.log': { interactionId: string };
	'gift.add': { giftId: string; changeSetId?: string };
	'gift.edit': { giftId: string };
	'gift.markGiven': { giftId: string };
	'gift.markBought': { giftId: string };
	'gift.assign': { giftId: string };
	'gift.move': { giftId: string };
	'gift.answerWhen': { giftId: string };
	'gift.remove': { giftId: string };
	/** Who got an idea, and who was left out and why (§2.25.11). */
	'giftGroup.add': { groupId: string; giftIds: string[]; skipped: SkippedRecipient[] };
	'giftGroup.addRecipients': { groupId: string; giftIds: string[]; skipped: SkippedRecipient[] };
	/** `kept`: the people whose idea kept its own when, the new one no longer fitting them (D6). */
	'giftGroup.edit': { groupId: string; giftIds: string[]; kept: string[] };
	'giftGroup.assignGiver': { groupId: string; giftIds: string[] };
	'giftGroup.markBought': { groupId: string; giftIds: string[] };
	'giftGroup.dissolve': { groupId: string; giftIds: string[] };
	'giftGroup.detach': { groupId: string; giftId: string };
	'giftGroup.removeOpen': { groupId: string; giftIds: string[] };
	/** `raisedBy`: how many more of an item already there; null for a new one. */
	'stock.add': { stockItemId: string; raisedBy: number | null };
	'stock.edit': { stockItemId: string };
	'stock.remove': { stockItemId: string };
	'stock.assign': { giftIds: string[] };
	/** `raisedBy` is null, so the photo following it replaces the picture. */
	'stock.pictureFor': { stockItemId: string; raisedBy: null };
	'stock.photo': string;
	'stock.photoRemove': { stockItemId: string };
	'todo.add': { todoId: string; changeSetId?: string };
	'todo.tick': { todoId: string };
	'todo.edit': { todoId: string };
	'todo.untick': { todoId: string };
	'todo.remove': { todoId: string };
	'plan.add': { planId: string; changeSetId?: string };
	'plan.book': { planId: string };
	'plan.done': { planId: string };
	'plan.edit': { planId: string };
	'plan.unbook': { planId: string };
	'plan.reopen': { planId: string };
	'plan.answerWhen': { planId: string };
	/** The new idea noted from the done one. */
	'plan.again': { planId: string };
	'plan.remove': { planId: string };
	'tag.assign': { tagId: string };
	'circle.join': { circleId: string };
	'relationship.add': { relationshipId: string };
	/** One id per picked person, in the order they were picked. */
	'relationship.addMany': { relationshipIds: string[] };
	'relationship.edit': { relationshipId: string };
	'relationship.remove': { relationshipId: string };
	'circle.leave': { circleId: string };
	'tag.remove': { tagId: string };
	'contact.add': { contactId: string };
}
