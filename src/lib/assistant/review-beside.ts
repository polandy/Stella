import type { JsonCommand } from '../commands/commands';
import { foldName } from '../immich/match';
import type { PersonCommand } from './person-change';
import type { PersonChoice } from './people';
import {
	commandOf,
	isAddedKind,
	isPersonChange,
	isPersonRecord,
	isRecordChange,
	isRelated,
	type CommandFrame,
	type ItemProposal,
	type Proposal
} from './proposals';
import type { Review, ReviewRow } from './review';
import { newCircleRef } from './memberships';
import { choiceKey, personOf, type SetCommand } from './review-people';

// Those named beside a row's person, and what the frame adds to a row's command (docs/dev/02 §2.28.14).

/** Those a group is for beside the person, or those giving beside the giver; the person and repeats left out. */
export function alongsideOf(
	review: Review,
	proposal: Proposal,
	person: PersonChoice,
	giver: PersonChoice | null
): ReviewRow['alongside'] {
	const noOne = (choice: PersonChoice) => review.noGivers.includes(foldName(choiceKey(choice)));
	const taken = new Set(
		[person, giver].flatMap((one) => (one?.status === 'known' ? [one.id] : []))
	);
	const written = proposal.together ?? (proposal.coGivers ?? []).filter((one) => !noOne(one));
	return written.flatMap((original) => {
		const choice = personOf(review, original);
		if (choice.status === 'known') {
			if (taken.has(choice.id)) return [];
			taken.add(choice.id);
		}
		return [{ choice, key: choiceKey(original) }];
	});
}

export function besideOf(
	{ giver: named, withUs = false }: Proposal,
	giver: PersonChoice | null,
	alongside: ReviewRow['alongside']
) {
	// A named giver taken out leaves nobody to write, so that somebody is picked.
	const takenOut = !!named && !giver;
	const others = takenOut ? [] : alongside;
	return {
		giverId: giver?.status === 'known' ? giver.id : null,
		otherIds: others.flatMap(({ choice }) => (choice.status === 'known' ? [choice.id] : [])),
		withUs: withUs && !takenOut,
		waiting: alongside.some(({ choice }) => choice.status === 'open')
	};
}

/** The member's choice for the whole text reaches what a change row adds. */
const seenBy = (command: PersonCommand, visibility: CommandFrame['visibility']): PersonCommand =>
	command.type === 'interaction.log'
		? { ...command, payload: { ...command.payload, visibility } }
		: command.type === 'giftGroup.add'
			? { ...command, payload: { ...command.payload, visibility } }
			: command.type === 'stock.add'
				? { ...command, payload: { ...command.payload, visibility } }
				: command;

const isItem = (row: Proposal): row is ItemProposal =>
	!isPersonChange(row.kind) &&
	!isRelated(row.kind) &&
	!isRecordChange(row.kind) &&
	!isPersonRecord(row.kind) &&
	!isAddedKind(row.kind);

function sentBy(row: ReviewRow, contactId: string, frame: CommandFrame): JsonCommand {
	if (isItem(row)) return commandOf({ ...row, text: row.text.trim() }, contactId, frame);
	if (!row.change?.command) throw new Error(`Row ${row.key} has nothing to send`);
	return {
		id: frame.id,
		issuedAt: frame.issuedAt,
		...seenBy(row.change.command, frame.visibility)
	};
}

/** The commands a ticked row sends, under its key: a booking follows its new day. */
export function filedBy(
	row: ReviewRow,
	contactId: string,
	framed: () => CommandFrame
): SetCommand[] {
	const command = sentBy(row, contactId, framed());
	// The joins of the circle it makes call it by this name.
	const first = {
		key: row.key,
		command,
		...(command.type === 'circle.create' && { as: newCircleRef(command.payload.name) })
	};
	const then = row.change?.then;
	if (!then) return [first];
	const { id, issuedAt } = framed();
	return [first, { key: row.key, command: { id, issuedAt, ...then } }];
}
