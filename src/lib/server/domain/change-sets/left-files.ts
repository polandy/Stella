import type { Logger } from '../../log/logger';
import type { MediaStore } from '../media/avatars';

/** Deletes files whose rows are already gone for good: a failure is logged, and the start-up reconcile removes what is left. */
export async function deleteLeftFiles(
	{ media, log }: { media: Pick<MediaStore, 'delete'>; log: Pick<Logger, 'error'> },
	files: readonly string[]
): Promise<void> {
	for (const file of files) {
		try {
			await media.delete(file);
		} catch (err) {
			log.error('deleting a media file failed', { file }, err);
		}
	}
}
