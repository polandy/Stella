import type { Viewer } from '../access/visibility';
import type { LinkSyncRequest, NextcloudLink } from '../domain/nextcloud/link';

// The page never waits (docs/dev/02 §2.16.3); an unreachable book is said on the import page, a failing sync only logged by its message, never the password.

/** When due; the promise settles when it has, and never rejects. */
export function syncOnOpen(
	link: NextcloudLink,
	viewer: Viewer,
	request: LinkSyncRequest,
	log: (message: string) => void = (message) => console.warn(message)
): Promise<void> {
	return link.syncIfDue(viewer.householdId, request).then(
		(result) => {
			if (result && !result.ok) log('Nextcloud: the address book could not be reached');
		},
		(err: unknown) => {
			log(`Nextcloud: the sync failed: ${err instanceof Error ? err.message : 'unknown error'}`);
		}
	);
}
