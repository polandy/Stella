import type { Viewer } from '../../access/visibility';
import type { CircleWithCount } from './circles';

/** The circles overview, read through the access layer. */
export interface CircleDirectoryReads {
	/** The circles the viewer may see, by name, with their visible members counted. */
	listVisibleTo(viewer: Viewer): Promise<CircleWithCount[]>;
}

export interface CircleDirectoryDeps {
	directory: CircleDirectoryReads;
}

export async function listCircles(
	deps: CircleDirectoryDeps,
	viewer: Viewer
): Promise<CircleWithCount[]> {
	return deps.directory.listVisibleTo(viewer);
}
