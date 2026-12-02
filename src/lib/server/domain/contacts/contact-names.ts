import type { Viewer } from '../../access/visibility';
import type { ContactFace, ContactName } from './contacts';

// Names for a page: written @-mentions use the visibility scope so archived people keep their names, offers use the browsing scope (docs/dev/03 §3.3).

export interface ContactNameReads {
	/** Those of `ids` the viewer may see — archived ones included. */
	listNamesAmongVisibleTo(viewer: Viewer, ids: readonly string[]): Promise<ContactFace[]>;
	/** Those of `ids` the viewer may see and the household still browses — archived ones left out. */
	listBrowsableNamesAmong(viewer: Viewer, ids: readonly string[]): Promise<ContactName[]>;
}

export interface ContactNameDeps {
	contactNames: ContactNameReads;
}

/** Resolve the @-mentions of just the people a page names, archived ones included. */
export async function listContactNamesAmong(
	deps: ContactNameDeps,
	viewer: Viewer,
	ids: readonly string[]
): Promise<ContactFace[]> {
	const unique = [...new Set(ids)];
	return unique.length === 0 ? [] : deps.contactNames.listNamesAmongVisibleTo(viewer, unique);
}

/** Those of `ids` the viewer may see and the household still browses, with their names. */
export async function listBrowsableNamesAmong(
	deps: ContactNameDeps,
	viewer: Viewer,
	ids: readonly string[]
): Promise<ContactName[]> {
	const unique = [...new Set(ids)];
	return unique.length === 0 ? [] : deps.contactNames.listBrowsableNamesAmong(viewer, unique);
}
