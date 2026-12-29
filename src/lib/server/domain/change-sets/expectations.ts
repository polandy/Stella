import type { Command, CommandPayloads } from '../../../commands/commands';
import { isSameService, sameContact } from '../../../assistant/contact-values';
import { isCalled } from '../../../assistant/people';
import {
	ARCHIVED,
	deathValue,
	JOB_PARTS,
	joinedValues,
	NAME_PARTS
} from '../../../assistant/person-facts';
import type { Viewer } from '../../access/visibility';
import { linksBetween, linkValue } from '../../../assistant/relations';
import { dateTitleOf } from '../../../assistant/records';
import { decodeRelationshipChoice } from '../../../relationships/type-options';
import { recordedTiesOf, type RelatedReads } from '../assistant/weigh-links';
import type { PersonFactReads } from '../assistant/person-fact-reads';
import { circleNameKey } from '../../../circles/name-key';
import type { ContactLookup, ContactSummary } from '../contacts/contacts';
import { ContactGoneError } from '../contacts/require-visible';
import type { ContactDirectoryReads } from '../contacts/directory';
import type { ImportantDateRepository } from '../dates/important-dates';
import type { GiftRepository } from '../gifts/gifts';
import { entryOf, stockItemToRaise, type StockRepository } from '../gifts/stock';
import { AmbiguousMentionError, resolveForAudience } from '../mentions/resolve-for-audience';
import type { JournalRepository } from '../journal/journal';
import type { NoteRepository } from '../notes/notes';
import type { PlanRepository } from '../plans/plans';
import type { TodoRepository } from '../todos/todos';

// What a change set compares with the *before* the preview showed (docs/dev/02 §2.28.5), read as the member.

/** The reads an item is compared through. */
export interface ExpectationReads {
	/** Whom a typed mention in a note can name. */
	directory: Pick<ContactDirectoryReads, 'listVisibleTo'>;
	/** A person's own columns. */
	people: ContactLookup;
	moments: Pick<JournalRepository, 'listForContactVisibleTo'>;
	/** Birthday, estimated birth year and school, as the preview weighs them. */
	facts: PersonFactReads;
	notes: Pick<NoteRepository, 'listForContactVisibleTo'>;
	gifts: Pick<GiftRepository, 'listForContactVisibleTo'>;
	todos: Pick<TodoRepository, 'listOpenForContactVisibleTo' | 'findVisibleTo'>;
	plans: Pick<PlanRepository, 'listForContactVisibleTo'>;
	dates: Pick<ImportantDateRepository, 'listForContactVisibleTo'>;
	stock: Pick<StockRepository, 'findVisibleTo' | 'listVisibleTo'>;
	/** Links, circles and tags, as the preview weighs them. */
	related: RelatedReads;
}

/** The person of an item; `applyChangeSet` has refused a set about somebody the member does not see. */
async function personOf(reads: ExpectationReads, viewer: Viewer, contactId: string) {
	const person = await reads.facts.recordedPerson(viewer, contactId);
	if (!person) throw new ContactGoneError();
	return person;
}

const same = (a: string | null, b: string | null): boolean =>
	(a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/** The first of `records` with that title. */
const titled = (records: readonly { title: string }[], title: string) => ({
	current: records.find((record) => same(record.title, title))?.title ?? null
});

/** The note's text as `writeNote` would store it; one it would refuse stays as typed, so the handler gives the reason. */
function storedBody(people: ContactSummary[], note: CommandPayloads['note.add']): string {
	try {
		return resolveForAudience(people, note.visibility, note.body).body;
	} catch (err) {
		if (err instanceof AmbiguousMentionError) return note.body;
		throw err;
	}
}

/** What is on record where `command` would write: for a single value that value, for an addition the same record if it is there already; `current` is null for nothing, and the answer itself is null for a command no change set takes. */
export async function currentValue(
	reads: ExpectationReads,
	viewer: Viewer,
	command: Command
): Promise<{ current: string | null } | null> {
	switch (command.type) {
		// Whoever has the new person's name by now, as ids.
		case 'contact.add': {
			const { firstName, lastName } = command.payload;
			const name = [firstName, lastName].filter(Boolean).join(' ');
			const people = await reads.directory.listVisibleTo(viewer);
			const ids = people.filter((person) => isCalled(person, name)).map((person) => person.id);
			return { current: ids.sort().join(' ') || null };
		}
		case 'note.add': {
			const body = storedBody(await reads.directory.listVisibleTo(viewer), command.payload);
			const notes = await reads.notes.listForContactVisibleTo(viewer, command.payload.contactId);
			return { current: notes.find((note) => same(note.body, body))?.body ?? null };
		}
		case 'gift.add': {
			const { contactId, state, title, givenOn } = command.payload;
			const gifts = await reads.gifts.listForContactVisibleTo(viewer, contactId);
			// An idea has no day, so its title alone tells it.
			const sameDay = (day: string | null) => state === 'idea' || same(day, givenOn);
			const alike = gifts.filter((gift) => gift.state === state && sameDay(gift.givenOn));
			return titled(alike, title);
		}
		case 'todo.add': {
			const { contactId, title } = command.payload;
			return titled(await reads.todos.listOpenForContactVisibleTo(viewer, contactId), title);
		}
		case 'plan.add': {
			const { contactId, title } = command.payload;
			const plans = await reads.plans.listForContactVisibleTo(viewer, contactId);
			const open = plans.filter((plan) => plan.doneAt === null);
			return titled(open, title);
		}
		case 'date.add': {
			const { contactId, kind, label, date } = command.payload;
			if (kind === 'birthday') {
				const { birthday, birthYear } = await reads.facts.recordedFacts(viewer, contactId);
				// A yearless birthday leaves the estimated year in place, so it replaces nothing.
				return { current: birthday ?? (date.trim().startsWith('--') ? null : birthYear) };
			}
			const dates = await reads.dates.listForContactVisibleTo(viewer, contactId);
			const alike = dates.filter((one) => one.kind === kind && same(one.label, label));
			return { current: (alike.find((one) => one.date === date) ?? alike[0])?.date ?? null };
		}
		case 'contact.setBirthday': {
			const { contactId, date } = command.payload;
			const { birthday, birthYear } = await reads.facts.recordedFacts(viewer, contactId);
			// A yearless birthday leaves the estimated year in place, so it replaces nothing more.
			const yearless = typeof date === 'string' && date.trim().startsWith('--');
			return { current: birthday ?? (yearless || date === undefined ? null : birthYear) };
		}
		case 'contact.birthEstimate': {
			const facts = await reads.facts.recordedFacts(viewer, command.payload.contactId);
			return { current: facts.birthday ?? facts.birthYear };
		}
		case 'field.add': {
			const { contactId, kind, label, value } = command.payload;
			if (kind === 'school')
				return { current: (await reads.facts.recordedFacts(viewer, contactId)).school };
			const { fields, homes } = await personOf(reads, viewer, contactId);
			const alike = [
				...fields
					.filter((field) => field.kind === kind)
					.filter((field) => kind !== 'social' || isSameService(field.label, label)),
				...(kind === 'address' ? homes : [])
			];
			return { current: alike.find((one) => sameContact(kind, one.value, value))?.value ?? null };
		}
		case 'contact.editName': {
			const { payload } = command;
			const person = await personOf(reads, viewer, payload.contactId);
			const named = NAME_PARTS.filter((part) => payload[part] !== undefined);
			return { current: joinedValues(named.map((part) => person[part])) };
		}
		case 'contact.setJob': {
			const { payload } = command;
			const person = await personOf(reads, viewer, payload.contactId);
			const named = JOB_PARTS.filter((part) => payload[part] !== undefined);
			return { current: joinedValues(named.map((part) => person[part])) };
		}
		case 'contact.setDeath':
			return { current: deathValue(await personOf(reads, viewer, command.payload.contactId)) };
		case 'contact.archive':
		case 'contact.restore': {
			const { archived } = await personOf(reads, viewer, command.payload.contactId);
			return { current: archived ? ARCHIVED : null };
		}
		case 'field.edit':
		case 'field.remove': {
			const { contactId, fieldId } = command.payload;
			const { fields } = await personOf(reads, viewer, contactId);
			return { current: fields.find(({ id }) => id === fieldId)?.value ?? null };
		}
		case 'home.changeLine': {
			const { contactId, homeId } = command.payload;
			const { homes } = await personOf(reads, viewer, contactId);
			return { current: homes.find(({ id }) => id === homeId)?.value ?? null };
		}
		case 'relationship.add': {
			const { contactId, targetId, typeChoice } = command.payload;
			const choice = decodeRelationshipChoice(typeChoice);
			const links = linksBetween(
				await recordedTiesOf(reads.related, viewer, contactId),
				contactId,
				targetId
			);
			// A type that reads alike from both ends is stored from either.
			const alike = links.find(
				(link) =>
					link.typeId === choice?.typeId &&
					(link.side === choice.side || link.label === link.otherLabel)
			);
			return { current: alike ? linkValue(alike) : null };
		}
		case 'relationship.edit':
		case 'relationship.remove': {
			const { contactId, relationshipId } = command.payload;
			const ties = await recordedTiesOf(reads.related, viewer, contactId);
			const link = ties.find(({ id }) => id === relationshipId);
			return { current: link ? linkValue(link) : null };
		}
		case 'circle.join':
		case 'circle.leave': {
			const { contactId, circleId } = command.payload;
			const { circles, memberships } = reads.related;
			const circle = (await circles.listVisibleTo(viewer)).find(({ id }) => id === circleId);
			if (!circle) return { current: null };
			const members = await memberships.listMembersVisibleTo(viewer, circle.id);
			const isIn = members.some((one) => one.contactId === contactId);
			return { current: isIn ? circle.name : null };
		}
		case 'tag.assign':
		case 'tag.remove': {
			const { contactId, tagId } = command.payload;
			const carried = await reads.related.tags.listForContactVisibleTo(viewer, contactId);
			return { current: carried.find(({ id }) => id === tagId)?.name ?? null };
		}
		// Always new records.
		case 'interaction.log':
		case 'giftGroup.add':
			return { current: null };
		// How many the item it would raise holds, as the member is shown it.
		case 'stock.add': {
			const found = await stockItemToRaise(reads.stock, viewer, command.payload);
			return { current: found ? String(entryOf(found).count) : null };
		}
		case 'stock.assign': {
			const found = await reads.stock.findVisibleTo(viewer, command.payload.stockItemId);
			return { current: found && entryOf(found).free > 0 ? found.item.title : null };
		}
		case 'gift.assign':
		case 'gift.edit':
		case 'gift.markBought':
		case 'gift.markGiven':
		case 'gift.remove': {
			const { contactId, giftId } = command.payload;
			const gifts = await reads.gifts.listForContactVisibleTo(viewer, contactId);
			const gift = gifts.find(({ id }) => id === giftId);
			const open: readonly string[] =
				command.type === 'gift.markBought'
					? ['idea']
					: command.type === 'gift.markGiven' || command.type === 'gift.assign'
						? ['idea', 'bought']
						: [];
			return {
				current: gift && (open.length === 0 || open.includes(gift.state)) ? gift.title : null
			};
		}
		case 'todo.edit':
		case 'todo.tick':
		case 'todo.remove': {
			const { contactId, todoId } = command.payload;
			const todo = await reads.todos.findVisibleTo(viewer, contactId, todoId);
			const open = command.type === 'todo.remove' || todo?.doneAt === null;
			return { current: todo && open ? todo.title : null };
		}
		case 'plan.edit':
		case 'plan.book':
		case 'plan.done':
		case 'plan.remove': {
			const { contactId, planId } = command.payload;
			const plans = await reads.plans.listForContactVisibleTo(viewer, contactId);
			const plan = plans.find(({ id }) => id === planId);
			const open =
				command.type === 'plan.remove' ||
				(plan?.doneAt === null && (command.type !== 'plan.book' || plan.bookedAt === null));
			return { current: plan && open ? plan.title : null };
		}
		case 'note.remove': {
			const { contactId, noteId } = command.payload;
			const notes = await reads.notes.listForContactVisibleTo(viewer, contactId);
			return { current: notes.find(({ id }) => id === noteId)?.body ?? null };
		}
		case 'date.remove': {
			const { contactId, dateId } = command.payload;
			const dates = await reads.dates.listForContactVisibleTo(viewer, contactId);
			const date = dates.find(({ id }) => id === dateId);
			return { current: date ? dateTitleOf(date) : null };
		}
		// A moment or note somebody else wrote reads like any other: the handler gives the reason.
		case 'journal.edit':
		case 'journal.remove': {
			const { contactId, entryId } = command.payload;
			const entries = await reads.moments.listForContactVisibleTo(viewer, contactId);
			const entry = entries.find(({ id }) => id === entryId);
			if (!entry) return { current: null };
			// A title given replaces the one there, so it is compared too.
			const titled = command.type === 'journal.edit' && command.payload.title !== null;
			return { current: titled ? joinedValues([entry.body, entry.title]) : entry.body };
		}
		case 'note.edit': {
			const { contactId, noteId } = command.payload;
			const notes = await reads.notes.listForContactVisibleTo(viewer, contactId);
			const note = notes.find(({ id }) => id === noteId);
			return { current: note ? joinedValues([note.body, note.title]) : null };
		}
		case 'contact.describe':
		case 'contact.setGender': {
			const person = await reads.people.findByIdVisibleTo(viewer, command.payload.contactId);
			if (!person) throw new ContactGoneError();
			const { description, gender } = person;
			return { current: command.type === 'contact.describe' ? description : gender };
		}
		case 'circle.create': {
			const key = circleNameKey(command.payload.name);
			const circles = await reads.related.circles.listVisibleTo(viewer);
			return { current: circles.find(({ name }) => circleNameKey(name) === key)?.name ?? null };
		}
		case 'circle.rename': {
			const circles = await reads.related.circles.listVisibleTo(viewer);
			return { current: circles.find(({ id }) => id === command.payload.circleId)?.name ?? null };
		}
		case 'circle.setRole': {
			const { contactId, circleId } = command.payload;
			const members = await reads.related.memberships.listMembersVisibleTo(viewer, circleId);
			return { current: members.find((one) => one.contactId === contactId)?.role ?? null };
		}
		default:
			return null;
	}
}
