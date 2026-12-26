import { foldName } from '../immich/match';
import type { PersonCommand } from './person-change';
import type { PersonChoice } from './people';
import type { CommandFrame, Proposal } from './proposals';
import type { Review, ReviewRow } from './review';
import { choiceKey, personOf } from './review-people';

// Those named beside a row's person, and what the frame adds to a change row's command (docs/dev/02 §2.28.14).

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

export const besideOf = (
	{ withUs = false }: Proposal,
	giver: PersonChoice | null,
	alongside: ReviewRow['alongside']
) => ({
	giverId: giver?.status === 'known' ? giver.id : null,
	otherIds: alongside.flatMap(({ choice }) => (choice.status === 'known' ? [choice.id] : [])),
	withUs
});

/** The member's choice for the whole text reaches what a change row adds. */
export const seenBy = (
	command: PersonCommand,
	visibility: CommandFrame['visibility']
): PersonCommand =>
	command.type === 'interaction.log'
		? { ...command, payload: { ...command.payload, visibility } }
		: command.type === 'giftGroup.add'
			? { ...command, payload: { ...command.payload, visibility } }
			: command.type === 'stock.add'
				? { ...command, payload: { ...command.payload, visibility } }
				: command;

/** The command a savable row becomes for the person it is about. */
