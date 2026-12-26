import type { ReconcileReport } from '../domain/media/reconcile';
import type { Logger } from '../log/logger';

export interface StartUpTidyDeps {
	pruneReceipts(): Promise<number>;
	pruneChangeSets(): Promise<number>;
	pruneProposals(): Promise<number>;
	reconcileMedia(): Promise<ReconcileReport>;
	log: Logger;
}

/** Each step on its own: one failing is logged and never keeps the other from running or the server from starting (docs/dev/07 §7.9.1). */
export async function tidyAtStart({
	pruneReceipts,
	pruneChangeSets,
	pruneProposals,
	reconcileMedia,
	log
}: StartUpTidyDeps) {
	try {
		const pruned = await pruneReceipts();
		if (pruned > 0) log.info('pruned command receipts', { count: pruned });
	} catch (error) {
		log.error('pruning command receipts failed', {}, error);
	}
	try {
		const pruned = await pruneChangeSets();
		if (pruned > 0) log.info('pruned change sets', { count: pruned });
	} catch (error) {
		log.error('pruning change sets failed', {}, error);
	}
	try {
		const pruned = await pruneProposals();
		if (pruned > 0) log.info('pruned change proposals', { count: pruned });
	} catch (error) {
		log.error('pruning change proposals failed', {}, error);
	}
	try {
		const { removed, missing, heldBack } = await reconcileMedia();
		for (const key of removed) log.info('removed unused media file', { key });
		if (heldBack) log.warn('media files kept: no photo row names any, is this the right database?');
		if (missing.length > 0) {
			log.warn('rows without a media file', { count: missing.length, first: missing[0] });
		}
	} catch (error) {
		log.error('reconciling media failed', {}, error);
	}
}
