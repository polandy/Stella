import type { Viewer } from '../../access/visibility';

// A cheap stamp of the people the shell carries, made of counts and change times, so a kept page can tell if its list is current (docs/dev/04 §4.9).

/** The markers of everything the shell's people and their context are read from. */
export interface PeopleStampReads {
	markersVisibleTo(viewer: Viewer): Promise<string>;
}

export interface PeopleStampDeps {
	stamps: PeopleStampReads;
}

/** The stamp's inputs: the markers, plus who the reader is and today's date, which the namesake context reads beyond the database. */
export async function peopleStampOf(
	deps: PeopleStampDeps,
	viewer: Viewer,
	input: { selfContactId: string | null; today: string }
): Promise<string> {
	const markers = await deps.stamps.markersVisibleTo(viewer);
	return JSON.stringify([markers, input.selfContactId, input.today]);
}
