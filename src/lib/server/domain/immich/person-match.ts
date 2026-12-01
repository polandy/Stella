import { likelyMatchFor } from '../../../immich/match';
import type { Viewer } from '../../access/visibility';
import type { ImmichFailure } from './gateway';
import { faceUrlFor } from './glimpse';
import { allPeople, matchListed, type ImmichMatchingDeps } from './matching';

// The whole *Find your people* list cut to one person, not a matcher of its own: likeliness depends on everyone else and on ignored pairs. A maybe stays in Settings.

export type PersonMatchDeps = Pick<
	ImmichMatchingDeps,
	'gateway' | 'links' | 'ignores' | 'directory' | 'signer'
>;

/** The face proposed for the person, ready for the card. */
export interface PersonMatch {
	personId: string;
	/** The name in Immich, which may be spelled differently from Stella's. */
	name: string;
	/** How many photos they are in, or null when the key may not count them. */
	photoCount: number | null;
	/** The face through the signed proxy, signed for this person (docs/dev/04 ADR-097). */
	faceUrl: string;
}

export type PersonMatchOutcome =
	/** The viewer may not see the person (or they are archived): nothing is said about them. */
	| { kind: 'notVisible' }
	| { kind: 'failed'; failure: ImmichFailure }
	/** `match` is null when there is no likely face — also for a person linked already. */
	| { kind: 'answered'; match: PersonMatch | null };

/** The likely Immich face for `contactId`, as *Find your people* would propose it. */
export async function findLikelyMatchFor(
	deps: PersonMatchDeps,
	viewer: Viewer,
	contactId: string
): Promise<PersonMatchOutcome> {
	const [contacts, linkedContactIds] = await Promise.all([
		deps.directory.listVisibleTo(viewer),
		deps.links.linkedContactIdsVisibleTo(viewer)
	]);
	if (!contacts.some((contact) => contact.id === contactId)) return { kind: 'notVisible' };
	// Linked already: nothing to propose, and Immich need not be asked at all.
	if (linkedContactIds.has(contactId)) return { kind: 'answered', match: null };

	const listed = await allPeople(deps.gateway);
	if (!listed.ok) return { kind: 'failed', failure: listed.failure };
	const { matches } = await matchListed(deps, viewer, {
		contacts,
		linkedContactIds,
		listed: listed.value
	});

	const personId = likelyMatchFor(matches, contactId);
	if (personId === null) return { kind: 'answered', match: null };
	const person = listed.value.find((candidate) => candidate.id === personId)!;
	const [statistics, faceUrl] = await Promise.all([
		deps.gateway.personStatistics(personId),
		faceUrlFor(deps.signer, contactId, personId)
	]);
	return {
		kind: 'answered',
		match: {
			personId,
			name: person.name,
			photoCount: statistics.ok ? statistics.value.assets : null,
			faceUrl
		}
	};
}
