import type { MomentPeople, SaveExtras } from './composer-send';
import type { ComposerState } from './composer-state';
import { subjectsAdded } from './composer-subjects';

/** Whom the moment goes to: what Save brought, else what a saved set left behind. */
export function peopleOf(state: ComposerState, extras: SaveExtras | undefined): MomentPeople {
	if (extras) return { anchorId: extras.anchorId, subjectIds: extras.subjectIds };
	const read = state.people?.body === state.body ? state.people : null;
	const anchorId = read?.anchorId ?? state.anchorId;
	return {
		anchorId,
		subjectIds: subjectsAdded(read?.subjectIds ?? [], state.subjectIds, anchorId)
	};
}

/** The server wants an anchor or a mention, so chips left without both promote the first. */
export function anchored(people: MomentPeople, namesNobody: boolean): MomentPeople {
	const [first, ...rest] = people.subjectIds;
	if (!namesNobody || people.anchorId || !first) return people;
	return { anchorId: first, subjectIds: rest };
}
