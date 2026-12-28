import type { JsonCommand } from '../commands/commands';
import { foldName } from '../immich/match';
import {
	isNewPersonId,
	isProposedNew,
	newPersonId,
	newPersonName,
	type PersonChoice
} from './people';
import { isPersonRecord, notYetLines, type CommandFrame } from './proposals';
import { fieldKey } from './review-records';
import type { Review } from './review';

// Who a review's names mean: settled by the member, new to Stella, and the moment's people.

/** What was written, else whom Stella took it for. */
export const choiceKey = (choice: PersonChoice) =>
	choice.status === 'open' ? choice.said : (choice.said ?? choice.written ?? choice.id);

/** The choice with the member's pick laid over it, or a new person for a whole name nobody has. */
export function personOf(review: Review, choice: PersonChoice): PersonChoice {
	const id = review.settled[foldName(choiceKey(choice))];
	if (id) {
		const { candidateIds } = choice;
		return candidateIds?.length ? { status: 'known', id, candidateIds } : { status: 'known', id };
	}
	if (choice.status !== 'open') return choice;
	const newId = newPersonId(choice.said);
	const found = review.found[newId];
	if (found) return { ...choice, candidateIds: [...found] };
	return isProposedNew(choice) ? { status: 'known', id: newId } : choice;
}

/** As `personOf`, for a change that needs a record already there: a name nobody has stays open. */
export function recordedOf(review: Review, choice: PersonChoice): PersonChoice {
	const found = personOf(review, choice);
	if (found.status !== 'known' || !isNewPersonId(found.id)) return found;
	return choice.status === 'open'
		? choice
		: { status: 'open', said: choiceKey(choice), candidateIds: [] };
}

/** A person a change set adds, one for each new name. */
export interface NewPerson {
	key: string;
	/** What `settledAs` knows them by. */
	personKey: string;
	/** Open once somebody of that name turned out to be on record. */
	choice: PersonChoice;
	firstName: string;
	lastName: string;
	ticked: boolean;
	savable: boolean;
}

/** The names a text only says to be new. */
const addedOnly = (review: Review): PersonChoice[] =>
	review.sorted.notYet.flatMap(({ action, person }) => (action === 'person.add' ? [person] : []));

/** Every name a change uses, as written, with those only said to be new. */
function namesUsed(review: Review): PersonChoice[] {
	return [
		...review.sorted.proposals.flatMap((one) => {
			const { kind, person, giver, other, together = [], coGivers = [] } = one;
			// Nobody is added to be archived, deleted or merged.
			if (isPersonRecord(kind)) return [];
			const gives = (said: PersonChoice) => !review.noGivers.includes(foldName(choiceKey(said)));
			return [
				person,
				...(giver && gives(giver) ? [giver] : []),
				...(other ? [other] : []),
				...together,
				...coGivers.filter(gives)
			];
		}),
		...addedOnly(review)
	];
}

/** Whom the set would add, or had to ask about instead. */
export function newPeopleOf(review: Review): NewPerson[] {
	const people = new Map<string, NewPerson>();
	const saidNew = new Set(addedOnly(review));
	for (const written of namesUsed(review)) {
		const choice = personOf(review, written);
		const said = choiceKey(written);
		const id = choice.status === 'known' ? choice.id : newPersonId(choice.said);
		// Said to be new by a first name alone, they have no other row to be asked in.
		const asked =
			choice.status === 'known' ? isNewPersonId(id) : id in review.found || saidNew.has(written);
		if (!asked || people.has(id)) continue;
		const read = newPersonName(said);
		const firstName = review.edits[fieldKey(id, 'firstName')] ?? read.firstName;
		const lastName = review.edits[fieldKey(id, 'lastName')] ?? read.lastName;
		const ticked = !review.unticked.includes(id);
		people.set(id, {
			key: id,
			personKey: said,
			choice,
			firstName,
			lastName,
			ticked,
			savable: ticked && choice.status === 'known' && lastName.trim() !== ''
		});
	}
	return [...people.values()];
}

/** Whether `choice` is a new person the set will not add. */
export const isLacking = (added: readonly NewPerson[], choice: PersonChoice | null) =>
	choice?.status === 'known' &&
	isNewPersonId(choice.id) &&
	!added.some((one) => one.key === choice.id && one.savable);

export interface MomentPeopleInput {
	/** The page's person, or null on Home. */
	anchorId: string | null;
	/** The people the text already links with `@`, in order. */
	referenced: readonly string[];
	/** The chips already beside the moment. */
	subjectIds: readonly string[];
	/** Whether the moment's audience may name the person (`allowedForAudience`). */
	allowed: (id: string) => boolean;
}

/** A moment linking nobody goes to the first person recognised; the others join the chips unless the audience may not name them. */
export function momentPeople(
	review: Review,
	at: MomentPeopleInput
): { anchorId: string | null; subjectIds: string[] } {
	const added = newPeopleOf(review);
	const known = [
		...new Set(
			review.sorted.people
				.map((choice) => personOf(review, choice))
				.flatMap((choice) =>
					choice.status === 'known' && !isLacking(added, choice) ? [choice.id] : []
				)
		)
	];
	// A new person takes the composer's visibility, so the moment may always name them.
	const allowed = (id: string) => isNewPersonId(id) || at.allowed(id);
	const anchorId =
		at.anchorId ?? (at.referenced.length === 0 ? (known.find(allowed) ?? null) : null);
	const taken = new Set([...(anchorId ? [anchorId] : []), ...at.referenced]);
	const subjectIds = [...at.subjectIds];
	for (const id of known)
		if (!taken.has(id) && !subjectIds.includes(id) && allowed(id)) subjectIds.push(id);
	return { anchorId, subjectIds };
}

/** A command of a set; `as` is what the other commands call the person it adds. */
export interface SetCommand {
	key: string;
	command: JsonCommand;
	as?: string;
}

export function addCommandOf(person: NewPerson, frame: CommandFrame): SetCommand {
	const { id, issuedAt, visibility } = frame;
	const { key, firstName, lastName } = person;
	const payload = {
		firstName: firstName.trim() || null,
		lastName: lastName.trim(),
		nickname: null,
		description: null,
		howWeMet: null,
		metPlace: null,
		birthDate: null,
		birthYearEstimate: null,
		gender: null,
		visibility,
		isSelf: false
	};
	return { key, as: key, command: { id, issuedAt, type: 'contact.add', payload } };
}

/** What is not possible yet; a new person's row says that one itself. */
export const notYetShown = (review: Review) =>
	notYetLines(review.sorted).filter((line) => line.action !== 'person.add');

/** How many suggestions there are: the changes and the people to add. */
export const suggestionCount = (review: Review) =>
	review.sorted.proposals.length + newPeopleOf(review).length;
