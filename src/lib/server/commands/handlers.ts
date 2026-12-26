import type { Remover, Viewer } from '../access/visibility';
import { prepareCirclePhotoUpload } from '../domain/circles/circle-photos';
import { joinCircleByName } from '../domain/circles/circles';
import { removeMember } from '../domain/circles/members';
import type {
	CommandActor,
	CommandHandlers,
	CommandReceiptRepository
} from '../domain/commands/dispatch';
import {
	attachCirclePhoto,
	attachGalleryPhoto,
	attachMomentPhoto,
	type EntryOwnership
} from '../domain/commands/photos';
import { writeReferringToImmich } from '../domain/commands/immich-references';
import { afterCommit } from '../domain/commands/partially-applied';
import {
	addContactField,
	editContactField,
	removeContactField
} from '../domain/contact-fields/contact-fields';
import { addPerson } from '../domain/contacts/add-person';
import { archiveContact, restoreContact } from '../domain/contacts/contacts';
import { mergeCounted, removeCounted } from '../domain/contacts/remove-contact';
import { editNameParts } from '../domain/contacts/name-parts';
import { setDeath, setJob } from '../domain/contacts/profile';
import {
	ContactGoneError,
	onVisibleContact,
	requireVisibleContact
} from '../domain/contacts/require-visible';
import { changeHomeLine } from '../domain/homes/homes';
import { addImportantDate, removeImportantDate } from '../domain/dates/important-dates';
import { setBirthEstimate } from '../domain/dates/birth-estimate';
import {
	addGift,
	answerIdeaWhen,
	editGift,
	markGiftGiven,
	removeGift
} from '../domain/gifts/gifts';
import { markGiftBought } from '../domain/gifts/bought';
import { assignGift } from '../domain/gifts/giver';
import { moveGift } from '../domain/gifts/move';
import {
	addToGiftGroup,
	detachFromGiftGroup,
	dissolveGiftGroup,
	editGiftGroup,
	markGiftGroupBought,
	removeOpenOfGiftGroup
} from '../domain/gifts/gift-group-follow-up';
import { addGiftGroup } from '../domain/gifts/gift-groups';
import { addStockItem, editStockItem, removeStockItem } from '../domain/gifts/stock';
import { assignFromStock } from '../domain/gifts/stock-assign';
import { logInteractionChecked } from '../domain/interactions/log-checked';
import { writeJournalEntry } from '../domain/journal/write-entry';
import { withNamesakeContext } from '../domain/mentions/namesake-context';
import { captureMoment } from '../domain/moments/moments';
import { NoteGoneError } from '../domain/notes/notes';
import { removeNote } from '../domain/notes/remove-note';
import { writeNote } from '../domain/notes/write-note';
import { addRelationshipChecked } from '../domain/relationships/add-checked';
import { addRelationshipsOrRefuse } from '../domain/relationships/add-many';
import { editRelationshipChecked } from '../domain/relationships/edit';
import { removeRelationship, RelationshipGoneError } from '../domain/relationships/relationships';
import { assignTagByName, pruneOrphanTags, unassignTag } from '../domain/tags/tags';
import { addTodo, editTodo, removeTodo, tickTodo, untickTodo } from '../domain/todos/todos';
import { addPlan, answerPlanWhen, editPlan, removePlan } from '../domain/plans/plans';
import { bookPlan, donePlan, reopenPlan, unbookPlan } from '../domain/plans/progress';
import { againPlan, linkPlanMoment } from '../domain/plans/afterwards';
import type { AppServices } from '../services/app-services';

// Which use-case applies each command (docs/dev/04 §4.11.2), wired once per process by `services/offline.ts`; the `CommandHandlers` type and `handlers.test.ts` catch one left out.

export type HandlerContexts = Pick<
	AppServices,
	| 'auth'
	| 'people'
	| 'relationships'
	| 'circles'
	| 'media'
	| 'story'
	| 'notes'
	| 'records'
	| 'gifts'
	| 'todos'
	| 'plans'
	| 'immich'
>;

/** The offline context's repositories a photo reads to find what it follows. */
export interface HandlerRepositories {
	receipts: Pick<CommandReceiptRepository, 'find'>;
	entries: EntryOwnership;
}

function viewerOf(actor: Pick<CommandActor, 'userId' | 'householdId'>): Viewer {
	return { id: actor.userId, householdId: actor.householdId };
}

/** Who removes: an admin only where the edge says so. */
const removerOf = (actor: CommandActor): Remover => ({
	...viewerOf(actor),
	isAdmin: actor.isAdmin === true
});

/** The person a use-case wrote to; one it could not see (any more) refuses the command. */
function writtenTo(contactId: string, written: boolean) {
	if (!written) throw new ContactGoneError();
	return { contactId };
}

export function createCommandHandlers(
	{
		auth,
		people,
		relationships,
		circles,
		media,
		story,
		notes,
		records,
		gifts,
		todos,
		plans,
		immich
	}: HandlerContexts,
	{ receipts, entries }: HandlerRepositories
): CommandHandlers {
	const { contacts, directory, contactNames, contactDeps, namesakeContextDeps, standings } = people;
	const { captureMomentDeps, interactionDeps, journalDeps } = story;
	const { contactFieldDeps, homeDeps, importantDateDeps, tagDeps } = records;
	const relationshipDeps = { ...relationships.relationshipDeps, contacts };
	const immichPhotoDeps = immich?.entryImmichPhotoDeps ?? null;
	return {
		// A moment's visibility is also the default for anyone it creates inline and for a photo sent after it.
		'moment.capture': async (actor, payload) => {
			const captured = await writeReferringToImmich(
				immichPhotoDeps,
				viewerOf(actor),
				payload.immichTokens,
				() =>
					withNamesakeContext(namesakeContextDeps, viewerOf(actor), () =>
						captureMoment(
							captureMomentDeps,
							{
								userId: actor.userId,
								householdId: actor.householdId,
								locale: actor.locale,
								defaultVisibility: payload.visibility
							},
							payload
						)
					)
			);
			// A moment for a done outing idea (docs/dev/02 §2.27.8) links to it on its person.
			if (payload.planId) {
				const planId = payload.planId;
				await afterCommit(() =>
					linkPlanMoment(plans.planDeps, actor, {
						contactId: captured.anchorContactId,
						planId,
						momentId: captured.entryId
					})
				);
			}
			return { ...captured, visibility: payload.visibility };
		},
		'tag.assign': onVisibleContact(contacts, async (actor, payload) => ({
			tagId: await assignTagByName(
				tagDeps,
				actor.householdId,
				payload.contactId,
				payload.name,
				payload.color,
				payload.tagId
			)
		})),
		'circle.join': onVisibleContact(contacts, async (actor, payload) => ({
			circleId: await joinCircleByName(
				circles.circleDeps,
				{ ...actor, defaultVisibility: 'shared' },
				payload.contactId,
				payload.circleName,
				payload.role,
				payload.circleId
			)
		})),
		'contact.add': (actor, payload) =>
			addPerson({ ...contactDeps, accounts: auth.accounts }, actor, payload),
		'relationship.add': (actor, payload) =>
			addRelationshipChecked(relationshipDeps, actor, payload),
		'relationship.addMany': (actor, payload) =>
			addRelationshipsOrRefuse(relationshipDeps, actor, payload),
		'interaction.log': (actor, payload) =>
			logInteractionChecked({ ...interactionDeps, contacts, contactNames }, actor, payload),
		// Noted on a phone or online alike (docs/dev/02 §2.25); the rest wait for Stella.
		'gift.add': (actor, payload) => addGift(gifts.giftDeps, actor, payload),
		'gift.edit': (actor, payload) => editGift(gifts.giftDeps, actor, payload),
		'gift.markGiven': (actor, payload) => markGiftGiven(gifts.giftDeps, actor, payload),
		'gift.markBought': (actor, payload) => markGiftBought(gifts.giftDeps, actor, payload),
		'gift.assign': (actor, payload) => assignGift(gifts.giftDeps, actor, payload),
		'gift.move': (actor, payload) => moveGift(gifts.giftDeps, actor, payload),
		'gift.answerWhen': (actor, payload) => answerIdeaWhen(gifts.giftDeps, actor, payload),
		'gift.remove': (actor, payload) => removeGift(gifts.giftDeps, actor, payload),
		'giftGroup.add': (actor, payload) => addGiftGroup(gifts.giftGroupDeps, actor, payload),
		'giftGroup.addRecipients': (actor, payload) =>
			addToGiftGroup(gifts.giftGroupDeps, actor, payload),
		'giftGroup.edit': (actor, payload) => editGiftGroup(gifts.giftGroupDeps, actor, payload),
		'giftGroup.markBought': (actor, payload) =>
			markGiftGroupBought(gifts.giftGroupDeps, actor, payload),
		'giftGroup.dissolve': (actor, payload) =>
			dissolveGiftGroup(gifts.giftGroupDeps, actor, payload),
		'giftGroup.detach': (actor, payload) =>
			detachFromGiftGroup(gifts.giftGroupDeps, actor, payload),
		'giftGroup.removeOpen': (actor, payload) =>
			removeOpenOfGiftGroup(gifts.giftGroupDeps, actor, payload),
		// Added on a phone or online (docs/dev/02 §2.25.17); a rewrite or a removal waits for Stella.
		'stock.add': (actor, payload) => addStockItem(gifts.stockDeps, actor, payload),
		'stock.edit': (actor, payload) => editStockItem(gifts.stockDeps, actor, payload),
		'stock.remove': (actor, payload) => removeStockItem(gifts.stockDeps, actor, payload),
		'stock.assign': (actor, payload) =>
			assignFromStock({ ...gifts.stockDeps, ...gifts.giftDeps }, actor, payload),
		// Noted and ticked on a phone or online (docs/dev/02 §2.26); the rest wait for Stella.
		'todo.add': (actor, payload) => addTodo(todos.todoDeps, actor, payload),
		'todo.tick': (actor, payload) => tickTodo(todos.todoDeps, actor, payload),
		'todo.edit': (actor, payload) => editTodo(todos.todoDeps, actor, payload),
		'todo.untick': (actor, payload) => untickTodo(todos.todoDeps, actor, payload),
		'todo.remove': (actor, payload) => removeTodo(todos.todoDeps, actor, payload),
		'plan.add': (actor, payload) => addPlan(plans.planDeps, actor, payload),
		'plan.book': (actor, payload) => bookPlan(plans.planDeps, actor, payload),
		'plan.done': (actor, payload) => donePlan(plans.planDeps, actor, payload),
		'plan.edit': (actor, payload) => editPlan(plans.planDeps, actor, payload),
		'plan.unbook': (actor, payload) => unbookPlan(plans.planDeps, actor, payload),
		'plan.reopen': (actor, payload) => reopenPlan(plans.planDeps, actor, payload),
		'plan.answerWhen': (actor, payload) => answerPlanWhen(plans.planDeps, actor, payload),
		'plan.again': (actor, payload) => againPlan(plans.planDeps, actor, payload),
		'plan.remove': (actor, payload) => removePlan(plans.planDeps, actor, payload),
		'note.add': (actor, payload) =>
			withNamesakeContext(namesakeContextDeps, viewerOf(actor), () =>
				writeNote({ ...notes.noteDeps, contacts, directory }, actor, payload)
			),
		'moment.photo': (actor, payload) =>
			attachMomentPhoto({ receipts, entries, photos: media.journalPhotoDeps }, actor, payload),
		'journal.write': (actor, payload) =>
			writeReferringToImmich(immichPhotoDeps, viewerOf(actor), payload.immichTokens, () =>
				withNamesakeContext(namesakeContextDeps, viewerOf(actor), () =>
					writeJournalEntry({ ...journalDeps, contacts, directory }, actor, payload)
				)
			),
		'field.add': onVisibleContact(contacts, async (_actor, payload) => ({
			fieldId: await addContactField(contactFieldDeps, payload)
		})),
		'date.add': onVisibleContact(contacts, async (_actor, payload) => ({
			dateId: await addImportantDate(importantDateDeps, payload)
		})),
		'contact.birthEstimate': async (actor, payload) => {
			await setBirthEstimate(importantDateDeps, viewerOf(actor), payload);
			return { contactId: payload.contactId };
		},
		'contact.editName': async (actor, { contactId, ...edit }) =>
			writtenTo(
				contactId,
				await editNameParts(people.nameDeps, viewerOf(actor), contactId, edit, actor.locale)
			),
		'contact.setJob': async (actor, { contactId, ...job }) =>
			writtenTo(contactId, await setJob(contactDeps, viewerOf(actor), contactId, job)),
		'contact.setDeath': async (actor, { contactId, ...death }) =>
			writtenTo(
				contactId,
				await setDeath(
					{
						...contactDeps,
						dates: importantDateDeps.dates,
						guardTakeBack: relationships.guardTakeBack
					},
					viewerOf(actor),
					contactId,
					death
				)
			),
		'contact.archive': async (actor, { contactId }) =>
			writtenTo(contactId, await archiveContact(contactDeps, viewerOf(actor), contactId)),
		'contact.restore': async (actor, { contactId }) =>
			writtenTo(contactId, await restoreContact(contactDeps, viewerOf(actor), contactId)),
		'contact.remove': async (actor, payload) => {
			await removeCounted({ ...people.deleteContactDeps, standings }, removerOf(actor), payload);
			// Their tag assignments went by cascade, so a tag they last carried is orphaned (docs/dev/02 §2.8).
			await afterCommit(() => pruneOrphanTags(tagDeps, actor.householdId));
			return { contactId: payload.contactId };
		},
		'contact.merge': async (actor, payload) => {
			await mergeCounted({ ...contactDeps, standings }, removerOf(actor), payload);
			return { contactId: payload.contactId };
		},
		'field.edit': async (actor, payload) => {
			await editContactField(contactFieldDeps, viewerOf(actor), payload);
			return { fieldId: payload.fieldId };
		},
		'field.remove': async (actor, payload) => {
			await removeContactField(contactFieldDeps, viewerOf(actor), payload);
			return { fieldId: payload.fieldId };
		},
		'note.remove': async (actor, { contactId, noteId }) => {
			await requireVisibleContact(contacts, actor, contactId);
			if (!(await removeNote(notes.noteDeps, removerOf(actor), noteId))) throw new NoteGoneError();
			return { noteId };
		},
		'date.remove': async (actor, { contactId, dateId }) => {
			await removeImportantDate(importantDateDeps, viewerOf(actor), { contactId, dateId });
			return { dateId };
		},
		'home.changeLine': async (actor, payload) => ({
			homeId: payload.homeId,
			...(await changeHomeLine(homeDeps, viewerOf(actor), payload))
		}),
		'relationship.edit': (actor, payload) =>
			editRelationshipChecked(relationshipDeps, viewerOf(actor), payload),
		'relationship.remove': async (actor, { relationshipId }) => {
			if (!(await removeRelationship(relationshipDeps, viewerOf(actor), relationshipId)))
				throw new RelationshipGoneError();
			return { relationshipId };
		},
		// A membership the member cannot see is left alone, as re-roling leaves it (docs/dev/03 §3.7).
		'circle.leave': onVisibleContact(contacts, async (actor, { contactId, circleId }) => {
			await removeMember(circles.memberRemovalDeps, viewerOf(actor), circleId, contactId);
			return { circleId };
		}),
		'tag.remove': onVisibleContact(contacts, async (actor, { contactId, tagId }) => {
			await unassignTag(tagDeps, actor.householdId, contactId, tagId);
			return { tagId };
		}),
		// Checks the person once; the photos following it land where it says (`photos.ts`).
		'gallery.add': onVisibleContact(contacts, async (_actor, payload) => ({
			contactId: payload.contactId,
			visibility: payload.visibility
		})),
		'gallery.photo': (actor, payload) =>
			attachGalleryPhoto({ receipts, contacts, photos: media.galleryUploadDeps }, actor, payload),
		// Checks the circle and the role once; the photos following it land where it says.
		'circleGallery.add': (actor, payload) =>
			prepareCirclePhotoUpload(circles.circlePhotoDeps, viewerOf(actor), payload),
		'circleGallery.photo': (actor, payload) =>
			attachCirclePhoto(
				{ receipts, circles: circles.circles, photos: circles.circlePhotoDeps },
				actor,
				payload
			)
	};
}
