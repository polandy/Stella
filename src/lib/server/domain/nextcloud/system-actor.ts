import type { Viewer } from '../../access/visibility';

/** Who the activity log names for a change from the linked book: a household user nobody signs in as and never a member, made when first asked for (docs/dev/02 §2.16.3). */
export interface SystemActors {
	nextcloud(householdId: string): Promise<Viewer>;
}
