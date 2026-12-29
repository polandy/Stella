import type { Viewer } from '../../access/visibility';
import { isKnownByAFirstNameOnly } from '../../../people/namesakes';
import type { ContactSummary, DistinguishableContact } from './contacts';

// The people lists, a read model apart from `ContactRepository`; every read is scoped to the viewer (docs/dev/03 §3.7).

export interface ContactDirectoryReads {
	/** The people the household browses — archived ones left out (docs/dev/02 §2.2) — by name. */
	listVisibleTo(viewer: Viewer): Promise<ContactSummary[]>;
	/** The archived ones, which every other list leaves out (docs/dev/02 §2.2). */
	listArchivedVisibleTo(viewer: Viewer): Promise<ContactSummary[]>;
	/** How many `listArchivedVisibleTo` would list. */
	countArchivedVisibleTo(viewer: Viewer): Promise<number>;
	/** Up to `limit` browsable ids in no order, for asking only whether anybody (else) is there. */
	listSomeBrowsableIdsVisibleTo(viewer: Viewer, limit: number): Promise<string[]>;
	/** The browsable people who died, whom no present is suggested for (§2.25.17). */
	listDepartedIdsVisibleTo(viewer: Viewer): Promise<string[]>;
	/** What tells each browsable person apart (docs/dev/02 §2.2.3), without the rest of the record. */
	listDistinguishableVisibleTo(viewer: Viewer): Promise<DistinguishableContact[]>;
}

export interface ContactDirectoryDeps {
	directory: ContactDirectoryReads;
}

export async function listContacts(
	deps: ContactDirectoryDeps,
	viewer: Viewer
): Promise<ContactSummary[]> {
	return deps.directory.listVisibleTo(viewer);
}

export async function listDepartedIds(
	deps: ContactDirectoryDeps,
	viewer: Viewer
): Promise<string[]> {
	return deps.directory.listDepartedIdsVisibleTo(viewer);
}

/** How many browsable people go by a first name alone, by the clean-up list's own rule (docs/dev/02 §2.2.3). */
export async function countKnownByAFirstNameOnly(
	deps: ContactDirectoryDeps,
	viewer: Viewer
): Promise<number> {
	return (await deps.directory.listDistinguishableVisibleTo(viewer)).filter(isKnownByAFirstNameOnly)
		.length;
}

/** Two browsable ids, one more than the self record can be; Home asks every visit, so it must not read everyone. */
export async function listPeopleEnoughForFirstRun(
	deps: ContactDirectoryDeps,
	viewer: Viewer
): Promise<string[]> {
	return deps.directory.listSomeBrowsableIdsVisibleTo(viewer, 2);
}

/** How many archived people the viewer may see — what the archive chip says. */
export async function countArchivedContacts(
	deps: ContactDirectoryDeps,
	viewer: Viewer
): Promise<number> {
	return deps.directory.countArchivedVisibleTo(viewer);
}

/** List the archived contacts — the only read that shows them as a list. */
export async function listArchivedContacts(
	deps: ContactDirectoryDeps,
	viewer: Viewer
): Promise<ContactSummary[]> {
	return deps.directory.listArchivedVisibleTo(viewer);
}
